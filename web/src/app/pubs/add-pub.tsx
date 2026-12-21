"use client";

import { type FormEvent, useState } from "react";

import { PixelIcon } from "@/components/pixel-icon";
import { Button, Dialog } from "@/components/xp";
import type { NewPub, Pub } from "@/lib/api";
import { nearbyPubs, type PubCandidate, searchPubs } from "@/lib/osm";
import { distanceM, formatDistance, MAX_PUB_NAME_LENGTH } from "@/lib/pubs";

import { errorMessage } from "./pub-sheet";

type Busy = "locating" | "searching" | "adding" | null;

interface AddPubDialogProps {
  pubs: Pub[];
  onAdd: (pub: NewPub) => Promise<void>;
  onExisting: (id: string) => void;
  onClose: () => void;
}

function locate(): Promise<[number, number]> {
  return new Promise((resolve, reject) => {
    if (!("geolocation" in navigator)) {
      reject(new Error("This browser can't share your location. Search instead."));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve([pos.coords.latitude, pos.coords.longitude]),
      (err) =>
        reject(
          new Error(
            err.code === err.PERMISSION_DENIED
              ? "Location is blocked. Allow it for this site, or search instead."
              : "Couldn't find you. Try again outside, or search instead.",
          ),
        ),
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 60_000 },
    );
  });
}

export function AddPubDialog({ pubs, onAdd, onExisting, onClose }: AddPubDialogProps) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<PubCandidate[] | null>(null);
  const [here, setHere] = useState<[number, number] | null>(null);
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState<string | null>(null);

  const known = new Map(pubs.filter((p) => p.osm_ref).map((p) => [p.osm_ref, p.id]));

  async function run(kind: Exclude<Busy, null>, task: () => Promise<void>) {
    setBusy(kind);
    setError(null);
    try {
      await task();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  function nearMe() {
    void run("locating", async () => {
      const coords = await locate();
      setHere(coords);
      setResults(await nearbyPubs(coords[0], coords[1]));
    });
  }

  function search(e: FormEvent) {
    e.preventDefault();
    const q = query.trim();
    if (!q || busy) return;
    void run("searching", async () => setResults(await searchPubs(q)));
  }

  function pick(c: PubCandidate) {
    const existing = known.get(c.osm_ref);
    if (existing) {
      onExisting(existing);
      return;
    }
    void run("adding", () => onAdd({ ...c }));
  }

  function addHere() {
    if (!here) return;
    const name = query.trim().slice(0, MAX_PUB_NAME_LENGTH);
    void run("adding", () =>
      onAdd({ name, address: null, lat: here[0], lng: here[1], osm_ref: null }),
    );
  }

  return (
    <Dialog
      title="Add a pub"
      icon="pint"
      actions={
        <Button onClick={onClose} disabled={busy === "adding"}>
          Cancel
        </Button>
      }
    >
      <div className="pubs-add">
        <Button className="default pubs-wide-btn" onClick={nearMe} disabled={busy !== null}>
          <PixelIcon name="pin" size={13} /> {busy === "locating" ? "Finding you..." : "I'm here"}
        </Button>

        <form className="pubs-search" onSubmit={search} role="search">
          <input
            className="xp-field"
            type="search"
            enterKeyHint="search"
            aria-label="Pub name"
            placeholder="or search: prospect of whitby"
            value={query}
            maxLength={MAX_PUB_NAME_LENGTH}
            onChange={(e) => setQuery(e.target.value)}
          />
          <Button type="submit" disabled={busy !== null || !query.trim()}>
            {busy === "searching" ? "..." : "Search"}
          </Button>
        </form>

        {error && (
          <p role="alert" className="pubs-error">
            {error}
          </p>
        )}

        {results !== null && (
          <ul className="pubs-results" aria-label="Pubs found">
            {results.length === 0 && <li className="pubs-muted">No pubs found.</li>}
            {results.map((c) => (
              <li key={c.osm_ref}>
                <button type="button" onClick={() => pick(c)} disabled={busy !== null}>
                  <b>{c.name}</b>
                  <span className="pubs-muted">
                    {[
                      here && formatDistance(distanceM(here, [c.lat, c.lng])),
                      c.address,
                      known.has(c.osm_ref) && "already on the map",
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}

        {here && (
          <p className="pubs-muted">
            Not listed?{" "}
            {query.trim() ? (
              <Button onClick={addHere} disabled={busy !== null}>
                Add &ldquo;{query.trim()}&rdquo; here
              </Button>
            ) : (
              "Type its name above to drop it where you're stood."
            )}
          </p>
        )}
      </div>
    </Dialog>
  );
}
