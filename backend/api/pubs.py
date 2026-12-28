from collections.abc import Iterator
from datetime import datetime
from typing import Annotated, Literal, Protocol
from uuid import UUID

import psycopg
from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb
from pydantic import BaseModel, Field, field_validator

from api.accounts import get_admins, require_admin
from api.auth import Claims, current_user, optional_user

# Shared with web/src/lib/pubs.ts.
Category = Literal["aesthetic", "beer", "toilets", "outside", "staff"]
CATEGORIES: tuple[str, ...] = Category.__args__
# Shared with web/src/lib/pub-sprites.ts.
Icon = Literal[
    "pint",
    "wine",
    "cocktail",
    "barrel",
    "dartboard",
    "eightball",
    "pie",
    "crisps",
    "fireplace",
    "crown",
    "anchor",
    "bell",
]
ICONS: tuple[str, ...] = Icon.__args__
SCORE_MIN, SCORE_MAX, SCORE_STEP = 1, 10, 0.5
NAME_MAX = 80
ADDRESS_MAX = 200
NOTE_MAX = 280
OSM_REF_PATTERN = r"^(node|way|relation)/[0-9]+$"

Score = Annotated[
    float,
    Field(strict=True, ge=SCORE_MIN, le=SCORE_MAX, multiple_of=SCORE_STEP, allow_inf_nan=False),
]

router = APIRouter(prefix="/api")


def _squash(value: str | None) -> str:
    return " ".join((value or "").split())


# --- storage ---


class RatingRow(BaseModel):
    pub_id: UUID
    clerk_user_id: str
    rater_name: str
    scores: dict[str, float]
    note: str | None
    updated_at: datetime


class PubRow(BaseModel):
    id: UUID
    name: str
    address: str | None
    lat: float
    lng: float
    osm_ref: str | None
    icon: str | None = None
    clerk_user_id: str
    added_by_name: str
    created_at: datetime
    ratings: list[RatingRow] = Field(default_factory=list)


class PubTaken(Exception):
    pass


class PubNotFound(Exception):
    pass


# A name set in the admin panel wins over the one stored with the row.
_SELECT_PUBS = """
    SELECT p.id, p.name, p.address, p.lat, p.lng, p.osm_ref, p.icon, p.clerk_user_id,
           COALESCE(n.name, p.added_by_name) AS added_by_name, p.created_at
      FROM pubs p LEFT JOIN account_names n USING (clerk_user_id)
"""
_SELECT_RATINGS = """
    SELECT r.pub_id, r.clerk_user_id, COALESCE(n.name, r.rater_name) AS rater_name,
           r.scores, r.note, r.updated_at
      FROM pub_ratings r LEFT JOIN account_names n USING (clerk_user_id)
"""


class PubRepo(Protocol):
    def list(self) -> list[PubRow]: ...

    def get(self, pub_id: UUID) -> PubRow | None: ...

    def create(
        self,
        *,
        name: str,
        address: str | None,
        lat: float,
        lng: float,
        osm_ref: str | None,
        clerk_user_id: str,
        added_by_name: str,
    ) -> PubRow: ...

    def delete(self, pub_id: UUID) -> None: ...

    def set_icon(self, pub_id: UUID, icon: str) -> None: ...

    def rate(
        self,
        *,
        pub_id: UUID,
        clerk_user_id: str,
        rater_name: str,
        scores: dict[str, float],
        note: str | None,
    ) -> None: ...


class PostgresPubRepo:
    def __init__(self, conn: psycopg.Connection) -> None:
        self._conn = conn

    def _with_ratings(self, pubs: list[dict], where: str = "", params: tuple = ()) -> list[PubRow]:
        rows = self._conn.execute(
            f"{_SELECT_RATINGS} {where} ORDER BY r.updated_at", params
        ).fetchall()
        by_pub: dict[UUID, list[RatingRow]] = {}
        for row in rows:
            by_pub.setdefault(row["pub_id"], []).append(RatingRow.model_validate(row))
        return [PubRow(**pub, ratings=by_pub.get(pub["id"], [])) for pub in pubs]

    def list(self) -> list[PubRow]:
        pubs = self._conn.execute(f"{_SELECT_PUBS} ORDER BY p.created_at DESC, p.id").fetchall()
        return self._with_ratings(pubs)

    def get(self, pub_id: UUID) -> PubRow | None:
        pub = self._conn.execute(f"{_SELECT_PUBS} WHERE p.id = %s", (pub_id,)).fetchone()
        if pub is None:
            return None
        return self._with_ratings([pub], "WHERE r.pub_id = %s", (pub_id,))[0]

    def create(self, **kwargs) -> PubRow:
        try:
            row = self._conn.execute(
                """
                INSERT INTO pubs (name, address, lat, lng, osm_ref, clerk_user_id, added_by_name)
                VALUES (%(name)s, %(address)s, %(lat)s, %(lng)s, %(osm_ref)s,
                        %(clerk_user_id)s, %(added_by_name)s)
                RETURNING id
                """,
                kwargs,
            ).fetchone()
        except psycopg.errors.UniqueViolation as exc:
            raise PubTaken(kwargs["osm_ref"]) from exc
        return self.get(row["id"])

    def delete(self, pub_id: UUID) -> None:
        self._conn.execute("DELETE FROM pubs WHERE id = %s", (pub_id,))

    def set_icon(self, pub_id: UUID, icon: str) -> None:
        self._conn.execute("UPDATE pubs SET icon = %s WHERE id = %s", (icon, pub_id))

    def rate(
        self,
        *,
        pub_id: UUID,
        clerk_user_id: str,
        rater_name: str,
        scores: dict[str, float],
        note: str | None,
    ) -> None:
        try:
            self._conn.execute(
                """
                INSERT INTO pub_ratings (pub_id, clerk_user_id, rater_name, scores, note)
                VALUES (%s, %s, %s, %s, %s)
                ON CONFLICT (pub_id, clerk_user_id) DO UPDATE
                  SET rater_name = EXCLUDED.rater_name, scores = EXCLUDED.scores,
                      note = EXCLUDED.note, updated_at = now()
                """,
                (pub_id, clerk_user_id, rater_name, Jsonb(scores), note),
            )
        except psycopg.errors.ForeignKeyViolation as exc:
            raise PubNotFound(pub_id) from exc


def get_pub_repo(request: Request) -> Iterator[PubRepo]:
    database_url: str = request.app.state.settings.database_url
    if not database_url:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "DATABASE_URL is not configured")
    with psycopg.connect(database_url, row_factory=dict_row) as conn:
        yield PostgresPubRepo(conn)


# --- API ---


class PubIn(BaseModel):
    name: str
    address: str | None = None
    lat: float = Field(ge=-90, le=90)
    lng: float = Field(ge=-180, le=180)
    osm_ref: str | None = Field(default=None, pattern=OSM_REF_PATTERN)

    @field_validator("name")
    @classmethod
    def _normalise_name(cls, value: str) -> str:
        value = _squash(value)
        if not value:
            raise ValueError("name must not be empty")
        if len(value) > NAME_MAX:
            raise ValueError(f"name must be at most {NAME_MAX} characters")
        return value

    @field_validator("address")
    @classmethod
    def _normalise_address(cls, value: str | None) -> str | None:
        value = _squash(value)
        if len(value) > ADDRESS_MAX:
            raise ValueError(f"address must be at most {ADDRESS_MAX} characters")
        return value or None


class RatingIn(BaseModel):
    scores: dict[Category, Score]
    note: str | None = None

    @field_validator("scores")
    @classmethod
    def _not_empty(cls, value: dict[str, float]) -> dict[str, float]:
        if not value:
            raise ValueError("rate at least one category")
        return value

    @field_validator("note")
    @classmethod
    def _normalise_note(cls, value: str | None) -> str | None:
        value = (value or "").strip()
        if len(value) > NOTE_MAX:
            raise ValueError(f"note must be at most {NOTE_MAX} characters")
        return value or None


class IconIn(BaseModel):
    icon: Icon


class Rating(BaseModel):
    rater_name: str
    scores: dict[str, float]
    note: str | None
    mine: bool
    updated_at: datetime


class Pub(BaseModel):
    id: UUID
    name: str
    address: str | None
    lat: float
    lng: float
    osm_ref: str | None
    icon: str | None
    added_by_name: str
    deletable: bool
    created_at: datetime
    ratings: list[Rating]


class PubList(BaseModel):
    pubs: list[Pub] = Field(default_factory=list)


def _name(claims: Claims) -> str:
    # never fall back to `sub`: the Clerk user id is not a display name
    return str(claims.get("name") or "")


def _pub_out(row: PubRow, sub: str | None, admins: frozenset[str]) -> Pub:
    ratings = [
        Rating(
            rater_name=r.rater_name,
            scores=r.scores,
            note=r.note,
            mine=r.clerk_user_id == sub,
            updated_at=r.updated_at,
        )
        for r in row.ratings
    ]
    return Pub(
        **row.model_dump(exclude={"clerk_user_id", "ratings"}),
        deletable=sub in admins,
        ratings=ratings,
    )


def _get_or_404(repo: PubRepo, pub_id: UUID) -> PubRow:
    row = repo.get(pub_id)
    if row is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "pub not found")
    return row


# anyone can look; a signed-in caller also learns which rating is theirs
@router.get("/pubs", response_model=PubList)
def list_pubs(
    claims: Annotated[Claims | None, Depends(optional_user)],
    repo: Annotated[PubRepo, Depends(get_pub_repo)],
    admins: Annotated[frozenset[str], Depends(get_admins)],
) -> PubList:
    sub = claims["sub"] if claims else None
    return PubList(pubs=[_pub_out(row, sub, admins) for row in repo.list()])


@router.post("/pubs", response_model=Pub, status_code=status.HTTP_201_CREATED)
def create_pub(
    body: PubIn,
    claims: Annotated[Claims, Depends(current_user)],
    repo: Annotated[PubRepo, Depends(get_pub_repo)],
    admins: Annotated[frozenset[str], Depends(get_admins)],
) -> Pub:
    try:
        row = repo.create(
            name=body.name,
            address=body.address,
            lat=body.lat,
            lng=body.lng,
            osm_ref=body.osm_ref,
            clerk_user_id=claims["sub"],
            added_by_name=_name(claims),
        )
    except PubTaken:
        raise HTTPException(
            status.HTTP_409_CONFLICT, f"{body.name} is already on the map"
        ) from None
    return _pub_out(row, claims["sub"], admins)


@router.put("/pubs/{pub_id}/rating", response_model=Pub)
def rate_pub(
    pub_id: UUID,
    body: RatingIn,
    claims: Annotated[Claims, Depends(current_user)],
    repo: Annotated[PubRepo, Depends(get_pub_repo)],
    admins: Annotated[frozenset[str], Depends(get_admins)],
) -> Pub:
    _get_or_404(repo, pub_id)
    try:
        repo.rate(
            pub_id=pub_id,
            clerk_user_id=claims["sub"],
            rater_name=_name(claims),
            scores=dict(body.scores),
            note=body.note,
        )
    except PubNotFound:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "pub not found") from None
    return _pub_out(_get_or_404(repo, pub_id), claims["sub"], admins)


@router.put("/pubs/{pub_id}/icon", response_model=Pub)
def set_pub_icon(
    pub_id: UUID,
    body: IconIn,
    claims: Annotated[Claims, Depends(current_user)],
    repo: Annotated[PubRepo, Depends(get_pub_repo)],
    admins: Annotated[frozenset[str], Depends(get_admins)],
) -> Pub:
    repo.set_icon(pub_id, body.icon)
    return _pub_out(_get_or_404(repo, pub_id), claims["sub"], admins)


@router.delete("/pubs/{pub_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_pub(
    pub_id: UUID,
    claims: Annotated[Claims, Depends(require_admin)],
    repo: Annotated[PubRepo, Depends(get_pub_repo)],
) -> Response:
    _get_or_404(repo, pub_id)
    repo.delete(pub_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
