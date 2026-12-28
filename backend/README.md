# home-dash-api

FastAPI service behind `/api/*`. Verifies Clerk session JWTs, stores messages in Neon and
forwards them to the ledboard on the Pi. Deployed by Vercel Services (`vercel.json`: root
`backend/`, framework `fastapi`, entrypoint `main:app`), so routes carry the full `/api/...` path.

## Run locally

```bash
cd backend
uv sync            # python 3.12 from .python-version, deps from uv.lock
make dev           # uvicorn on http://localhost:8000 with reload
make test          # pytest (no network, no DB)
make lint          # ruff check + format check
make fmt           # ruff format + autofix
make migrate       # alembic upgrade head against DATABASE_URL
```

## Schema

The schema lives in `migrations/versions/` as Alembic revisions written in plain SQL
(`op.execute`). Neon has no other source of truth: never create tables in the console.

- `make migration m="add foo"` scaffolds a revision; fill in `upgrade()`/`downgrade()`.
- `make migrate` applies pending revisions to whatever `DATABASE_URL` resolves to.
- CI applies the whole chain to a throwaway Postgres on every PR, so a broken revision
  fails the build before it gets near Neon.
- `.github/workflows/migrate.yml` runs `make migrate` against the staging branch on every
  push to `main`, and `promote-to-production.yml` calls it against production as part of
  every promote (the promote pushes with `GITHUB_TOKEN`, which never fires `push:` triggers),
  reading `DATABASE_URL` from the `db-staging` / `db-production` GitHub environments. It runs
  while Vercel is still building, so keep revisions backwards compatible with the
  version currently deployed (add columns nullable, drop things a release later).

`next dev` on :3000 rewrites `/api/:path*` to :8000, so the frontend talks to this straight away.

## Env vars

Read from the process env, then `../.env.local` (the repo's), then `backend/.env` (later wins).

| Var                                 | Purpose                                                                                                  |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                      | Neon connection string (pooled). One connection per request.                                             |
| `LEDBOARD_URL`                      | Base URL of the Pi daemon, default `http://localhost:8080`.                                              |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | Clerk issuer is derived from it (`pk_test_<b64(frontend-api-host$)>`).                                   |
| `CLERK_ISSUER`                      | Optional override of the derived issuer.                                                                 |
| `CLERK_AUTHORIZED_PARTIES`          | Comma list of origins allowed in the token's `azp` and in etch `Origin`/`Referer`. Empty = don't check.  |
| `CLERK_SECRET_KEY`                  | Lists accounts and their emails for the admin panel. Unset = that route answers `503`.                   |
| `ADMIN_USER_IDS`                    | Comma list of Clerk user ids allowed on `/api/admin/*` and `/admin`. Empty = nobody.                     |
| `GOOGLE_CALENDAR_ID`                | The house calendar's id (`...@group.calendar.google.com`). Preview/dev point at a test calendar.         |
| `GOOGLE_SERVICE_ACCOUNT_JSON`       | The `home-dash-writer` service account's whole json key, on one line.                                    |
| `PHOTOS_*`                          | Gallery storage: bucket, region, CloudFront URL/key pair id/private key, IAM key. See `infra/README.md`. |

Gallery routes answer `503` until every `PHOTOS_*` var is set.

Without an issuer the service still boots (`/api/healthz` works) and protected routes answer 503.

## Endpoints

| Method | Path                                      | Auth                      | Response                                               |
| ------ | ----------------------------------------- | ------------------------- | ------------------------------------------------------ |
| GET    | `/api/healthz`                            | no                        | `200 {"ok": true}`                                     |
| GET    | `/api/messages?limit=20`                  | yes                       | `200 {"messages": [Message]}` newest first, 1..100     |
| POST   | `/api/messages`                           | yes                       | `202 Message`; `429` passthrough if the Pi says so     |
| GET    | `/api/chatroom/{slug}/comments?limit=100` | no                        | `200 {"comments": [Comment]}` oldest first, 1..200     |
| POST   | `/api/chatroom/{slug}/comments`           | no                        | `201 Comment`                                          |
| GET    | `/api/etch`                               | frontend                  | `200` sketch state, proxied from the Pi                |
| POST   | `/api/etch/move`                          | frontend                  | `200 {"x","y"}`; nudges the stylus                     |
| POST   | `/api/etch/clear`                         | frontend                  | `200 {"cleared","x","y"}`; shakes the screen clean     |
| GET    | `/api/sprites?limit=200`                  | no                        | `200 {"sprites": [Sprite]}` newest first, 1..500       |
| POST   | `/api/sprites`                            | yes                       | `201 Sprite`; `409` if the name is taken               |
| GET    | `/api/events?limit=20`                    | yes                       | `200 {"events": [CalendarEvent]}` soonest, 1..100      |
| POST   | `/api/events`                             | yes                       | `201 CalendarEvent`; `502` if Google says no           |
| GET    | `/api/albums?limit=100`                   | yes                       | `200 {"albums": [AlbumSummary]}` latest activity first |
| POST   | `/api/albums`                             | yes                       | `201 AlbumSummary`                                     |
| GET    | `/api/albums/{id}`                        | yes                       | `200 Album` with ready photos and the layout           |
| DELETE | `/api/albums/{id}`                        | creator                   | `204`; S3 objects first, `502` if that fails           |
| PUT    | `/api/albums/{id}/layout`                 | yes                       | `200 {"layout"}`; unknown photo ids are dropped        |
| POST   | `/api/albums/{id}/photos`                 | yes                       | `201 UploadTicket`: a presigned POST per variant       |
| POST   | `/api/photos/{id}/complete`               | yes                       | `200 Photo`; `409` if a variant isn't in S3 yet        |
| DELETE | `/api/photos/{id}`                        | uploader or album creator | `204`                                                  |
| GET    | `/api/pubs`                               | optional                  | `200 {"pubs": [Pub]}` newest first                     |
| POST   | `/api/pubs`                               | yes                       | `201 Pub`; `409` if that OSM pub is already there      |
| PUT    | `/api/pubs/{id}/rating`                   | yes                       | `200 Pub`; sets (or replaces) the caller's rating      |
| PUT    | `/api/pubs/{id}/icon`                     | yes                       | `200 Pub`; sets the pub's map icon for everyone        |
| DELETE | `/api/pubs/{id}`                          | admin                     | `204`; its ratings go with it                          |

POST body: `{"text": "1..200 chars after trim", "color": "#rrggbb" | null, "duration_s": 1..60 | null}`.
`duration_s` is how many seconds the board shows it for (scrolling text loops until it elapses);
`null` leaves it to the board's default. The whole thing is sent to `${LEDBOARD_URL}/text` with the
caller's own bearer token (5s timeout); the row is inserted with `status` `sent` or `failed`
(+ `error`) and returned either way.

```
Message = {id, text, color, duration_s, status, error, sender_name, created_at}
```

### Etch-a-sketch

`GET /api/etch` returns the Pi's sketch buffer
(`{w, h, x, y, lit, pixels_b64}`, packed-bits bitmap, base64). `POST /api/etch/move`
takes `{"dx": -32..32, "dy": -32..32}` (not both zero) and returns the new cursor;
`POST /api/etch/clear` wipes the screen. All three are anonymous (no login) but
frontend-only: the request's `Origin`/`Referer` must match an entry in
`CLERK_AUTHORIZED_PARTIES`, otherwise it's a `403`. Add preview deployment origins
there when you need etch on a preview; empty means don't check (local dev).
The backend forwards the browser's `Origin`/`Referer` to `${LEDBOARD_URL}/etch/*`
(5s timeout) so the Pi can apply the same check: an unreachable Pi is a `502`,
a Pi error (e.g. `503` when its etch app is off) passes through with its status code.

Auth: `Authorization: Bearer <clerk session token>`. RS256 via the issuer's JWKS, `exp`/`iat`/`sub`
required, 5s leeway, `azp` must be in `CLERK_AUTHORIZED_PARTIES` when set. Failures are `401`.

### Chat room comments

Anonymous, no auth. `slug` matches `^[a-z0-9]+(?:-[a-z0-9]+)*$`, max 64. POST body:
`{"text": "1..200 chars, up to 5 lines", "color": "#rrggbb"}`. Nothing identifying is stored.
Comments older than 7 days are hidden from GET and deleted on the next POST.

```
Comment = {id, post_slug, color, text, created_at, expires_at}
```

The `messages` and `blog_comments` tables already exist in Neon; `schema.sql` is a reference copy,
nothing migrates. `blog_comments` keeps its name because renaming it would need a migration the
service does not run.

### Sprites

Little 16x16 pixel-art things, saved globally so everyone sees the same catalog (the plan is
to type them into board messages as `:name:`). POST body:
`{"name": "^[a-z0-9]+(?:_[a-z0-9]+)*$ max 32", "pixels": "256 chars"}` where each char is a
cell, row-major: `.` is transparent, `0`-`f` indexes the 16-colour palette in `api/sprites.py`.
An all-transparent sprite is a 422; a duplicate name is a 409. The author's Clerk name is
stored and returned, the Clerk user id is stored but never returned.

```
Sprite = {id, name, author_name, w, h, pixels, created_at}
```

### Calendar

Events live in a Google Calendar, not Neon, so people can add them from Google too. The backend
reads and writes it as a service account (`home-dash-writer`) the calendar is shared with at
"Make changes to events". The ledboard reads the same calendar with its own read-only account.

`POST /api/events` takes `{"title", "date": "YYYY-MM-DD", "start_time": "HH:MM" | null,
"end_time": "HH:MM" | null, "location": str | null}`, all Europe/London. No `start_time` means all
day; no `end_time` means an hour; an end before the start runs past midnight. `CalendarEvent` is
`{"id", "title", "start", "end", "all_day", "location", "link"}`, where `start`/`end` are ISO
dateTimes, or dates with an exclusive end when `all_day`. Both routes answer `503` until both
`GOOGLE_*` vars are set.

### Gallery

Albums and photos live in Neon, the bytes in S3 under `albums/<album>/<photo>/<variant>.<ext>`,
served through CloudFront URLs signed with a canned policy (expiry snapped to a 6h window, so
URLs are stable for caching). Uploading is three calls: `POST /api/albums/{id}/photos` with
`{"content_type", "bytes", "width", "height"}` reserves a pending photo and returns
`{"photo_id", "uploads": {"original"|"display"|"thumb": {"url", "fields"}}}`; the browser POSTs
each file to S3 (fields first, `file` last; original up to 50MB in its own type, display/thumb
JPEGs up to 10MB); then `POST /api/photos/{id}/complete` checks all three landed. Layout is
`{"items": {"<photo id>": {"x": 0..2400, "y": 0..1600, "r": -180..180, "s": 0.25..4, "z": int}}}`.

```
AlbumSummary = {id, title, created_by_name, photo_count, cover_url, deletable, created_at, updated_at}
Album        = AlbumSummary + {layout, photos: [Photo]}
Photo        = {id, album_id, uploader_name, content_type, bytes, width, height,
                thumb_url, display_url, original_url, deletable, created_at}
```

### Admin

Only for ids in `ADMIN_USER_IDS`; anyone else gets a `403`. `GET /api/admin/accounts` lists every Clerk
account as `{"accounts": [{id, email, clerk_name, name}]}`. `PUT /api/admin/accounts/{id}/name` takes
`{"name": ..40}`; blank clears it. A set name replaces `added_by_name` and `rater_name` on every pub.

### Pubs

A map of pubs and how each person rated them. Anyone can see the list; adding, rating and
removing need a login. A token sent to `GET /api/pubs` must be valid (else `401`) and marks the
caller's own rating with `mine`. `deletable` is true on every pub for ids in `ADMIN_USER_IDS`.

`POST /api/pubs` takes `{"name": 1..80, "address": ..200 | null, "lat", "lng", "osm_ref":
"node|way|relation/<id>" | null}`; `osm_ref` is unique so the same OpenStreetMap pub can't be
added twice. `PUT /api/pubs/{id}/rating` takes `{"scores": {"<category>": 1..10 in 0.5 steps}, "note": ..280 |
null}` with at least one of the categories `aesthetic`, `beer`, `toilets`, `outside`, `staff`; a second PUT
replaces the caller's rating. Averages are worked out in the frontend.

`PUT /api/pubs/{id}/icon` takes `{"icon": "<name>"}`, one of `ICONS` in `api/pubs.py`. `icon` is `null`
until someone picks one, and the frontend chooses.

```
Pub    = {id, name, address, lat, lng, osm_ref, icon, added_by_name, deletable, created_at, ratings: [Rating]}
Rating = {rater_name, scores, note, mine, updated_at}
```
