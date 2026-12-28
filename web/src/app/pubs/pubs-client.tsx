"use client";

import { SignInButton, useAuth } from "@clerk/nextjs";
import { type KeyboardEvent, useCallback, useEffect, useMemo, useState } from "react";

import { StatusBar, ToolButton, ToolSeparator } from "@/components/xp";
import {
  ApiError,
  createPub,
  deletePub,
  listPubs,
  type NewPub,
  type Pub,
  ratePub,
  setPubIcon,
} from "@/lib/api";
import {
  CATEGORIES,
  categoryScore,
  formatScore,
  pubScore,
  rankPubs,
  type Scores,
  type SortKey,
} from "@/lib/pubs";

import { AddPubDialog } from "./add-pub";
import { PubMap } from "./pub-map";
import { errorMessage, PubSheet } from "./pub-sheet";

type View = "map" | "table";

type Column = Exclude<SortKey, "newest">;

const COLUMNS: { key: Column; label: string }[] = [
  { key: "score", label: "Overall" },
  ...CATEGORIES,
];
const SORTS: { key: SortKey; label: string }[] = [...COLUMNS, { key: "newest", label: "Newest" }];

function columnScore(pub: Pub, key: Column): number | null {
  return key === "score" ? pubScore(pub) : categoryScore(pub, key);
}

export function PubsClient() {
  const { isLoaded, isSignedIn, getToken } = useAuth();
  return <PubTracker authLoaded={isLoaded} signedIn={Boolean(isSignedIn)} getToken={getToken} />;
}

interface PubTrackerProps {
  authLoaded: boolean;
  signedIn: boolean;
  getToken: () => Promise<string | null>;
}

export function PubTracker({ authLoaded, signedIn, getToken }: PubTrackerProps) {
  const [pubs, setPubs] = useState<Pub[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [view, setView] = useState<View>("map");
  const [sort, setSort] = useState<SortKey>("score");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  // Wait for Clerk so a signed-in visit sends its token and sees which ratings are theirs.
  useEffect(() => {
    if (!authLoaded) return;
    let live = true;
    (async () => {
      try {
        const token = signedIn ? await getToken() : null;
        const list = await listPubs(token);
        if (live) setPubs(list);
      } catch (err) {
        if (live) setLoadError(errorMessage(err));
      }
    })();
    return () => {
      live = false;
    };
  }, [authLoaded, signedIn, getToken]);

  useEffect(() => {
    function onKey(e: globalThis.KeyboardEvent) {
      if (e.key !== "Escape") return;
      if (adding) setAdding(false);
      else setSelectedId(null);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [adding]);

  const requireToken = useCallback(async () => {
    const token = await getToken();
    if (!token) throw new ApiError(401, "You've been signed out. Sign in and try again.");
    return token;
  }, [getToken]);

  function upsert(pub: Pub) {
    setPubs((prev) => {
      const list = prev ?? [];
      return list.some((p) => p.id === pub.id)
        ? list.map((p) => (p.id === pub.id ? pub : p))
        : [pub, ...list];
    });
  }

  async function add(newPub: NewPub) {
    const pub = await createPub(await requireToken(), newPub);
    upsert(pub);
    setAdding(false);
    setSelectedId(pub.id);
  }

  async function rate(id: string, scores: Scores, note: string | null) {
    upsert(await ratePub(await requireToken(), id, { scores, note }));
  }

  async function changeIcon(id: string, icon: string) {
    upsert(await setPubIcon(await requireToken(), id, icon));
  }

  async function remove(id: string) {
    await deletePub(await requireToken(), id);
    setPubs((prev) => prev?.filter((p) => p.id !== id) ?? prev);
    setSelectedId(null);
  }

  const all = useMemo(() => pubs ?? [], [pubs]);
  const ranked = useMemo(() => rankPubs(all, sort), [all, sort]);
  const selected = all.find((p) => p.id === selectedId) ?? null;
  const rated = all.filter((p) => p.ratings.length > 0).length;
  const best = rankPubs(all, "score")[0];

  const addButton = <ToolButton icon="pint" label="Add pub" onClick={() => setAdding(true)} />;

  return (
    <div className="pubs">
      <div className="xp-toolbar">
        {signedIn ? addButton : <SignInButton mode="redirect">{addButton}</SignInButton>}
        <ToolSeparator />
        <ToolButton
          icon="pin"
          label="Map"
          aria-pressed={view === "map"}
          onClick={() => setView("map")}
        />
        <ToolButton
          icon="table"
          label="Table"
          aria-pressed={view === "table"}
          onClick={() => setView("table")}
        />
      </div>

      {loadError && (
        <div className="xp-infobar" role="alert">
          Couldn&apos;t load the pubs: {loadError}
        </div>
      )}

      {view === "map" ? (
        <PubMap pubs={all} selectedId={selectedId} onSelect={setSelectedId} />
      ) : (
        <PubTable
          pubs={ranked}
          sort={sort}
          onSort={setSort}
          selectedId={selectedId}
          onSelect={setSelectedId}
          loading={pubs === null && !loadError}
        />
      )}

      <StatusBar>
        <span>{pubs === null ? "Loading pubs..." : `${all.length} pubs · ${rated} rated`}</span>
        {best && best.ratings.length > 0 && (
          <span>
            Top: {best.name} ({formatScore(pubScore(best))})
          </span>
        )}
      </StatusBar>

      {selected && (
        <PubSheet
          key={selected.id}
          pub={selected}
          signedIn={signedIn}
          onClose={() => setSelectedId(null)}
          onRate={(scores, note) => rate(selected.id, scores, note)}
          onIcon={(icon) => changeIcon(selected.id, icon)}
          onDelete={() => remove(selected.id)}
        />
      )}

      {adding && (
        <AddPubDialog
          pubs={all}
          onAdd={add}
          onExisting={(id) => {
            setAdding(false);
            setSelectedId(id);
          }}
          onClose={() => setAdding(false)}
        />
      )}
    </div>
  );
}

interface PubTableProps {
  pubs: Pub[];
  sort: SortKey;
  onSort: (sort: SortKey) => void;
  selectedId: string | null;
  onSelect: (id: string) => void;
  loading: boolean;
}

function PubTable({ pubs, sort, onSort, selectedId, onSelect, loading }: PubTableProps) {
  // Phones only have room for one score column: the one you sorted by.
  const column: Column = sort === "newest" ? "score" : sort;
  const colClass = (key: Column) =>
    `pubs-col-num${key === column ? "" : " pubs-col-wide"}${key === sort ? " pubs-col-sorted" : ""}`;

  function onRowKey(e: KeyboardEvent, id: string) {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onSelect(id);
    }
  }

  return (
    <div className="pubs-table-wrap">
      <label className="pubs-sort">
        Sort by
        <select
          className="xp-select"
          value={sort}
          onChange={(e) => onSort(e.target.value as SortKey)}
        >
          {SORTS.map((s) => (
            <option key={s.key} value={s.key}>
              {s.label}
            </option>
          ))}
        </select>
      </label>
      <table className="xp-list pubs-table">
        <thead>
          <tr>
            <th className="pubs-col-rank">#</th>
            <th>Pub</th>
            {COLUMNS.map((c) => (
              <th
                key={c.key}
                className={colClass(c.key)}
                aria-sort={c.key === sort ? "descending" : undefined}
              >
                <button type="button" onClick={() => onSort(c.key)}>
                  {c.label}
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {pubs.map((pub, i) => {
            const value = columnScore(pub, column);
            return (
              <tr
                key={pub.id}
                tabIndex={0}
                aria-selected={pub.id === selectedId}
                onClick={() => onSelect(pub.id)}
                onKeyDown={(e) => onRowKey(e, pub.id)}
              >
                <td className="pubs-col-rank muted">{value === null ? "–" : i + 1}</td>
                <td>
                  <b className="pubs-table-name">{pub.name}</b>
                  <div className="pubs-table-address muted">{pub.address ?? "No address"}</div>
                </td>
                {COLUMNS.map((c) => (
                  <td key={c.key} className={colClass(c.key)}>
                    {formatScore(columnScore(pub, c.key))}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
      {!loading && pubs.length === 0 && (
        <p className="p-3">No pubs yet. Hit &ldquo;Add pub&rdquo; next time you&apos;re out.</p>
      )}
    </div>
  );
}
