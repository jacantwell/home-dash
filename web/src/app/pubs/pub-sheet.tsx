"use client";

import { SignInButton } from "@clerk/nextjs";
import { type FormEvent, useId, useState } from "react";

import { PixelIcon } from "@/components/pixel-icon";
import { Button } from "@/components/xp";
import { displayName, type Pub } from "@/lib/api";
import { GREETINGS, VERDICTS } from "@/lib/pub-banter";
import { pubSprite } from "@/lib/pub-sprites";
import {
  CATEGORIES,
  type Category,
  categoryScore,
  directionsUrl,
  formatScore,
  MAX_PUB_NOTE_LENGTH,
  pubScore,
  ratingScore,
  type Scores,
  scoreTier,
  STARS,
} from "@/lib/pubs";

import { PubSpriteIcon } from "./pub-sprite";

export function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  return "Something went wrong. Try again.";
}

interface PubSheetProps {
  pub: Pub;
  signedIn: boolean;
  onClose: () => void;
  onRate: (scores: Scores, note: string | null) => Promise<void>;
  onDelete: () => Promise<void>;
}

export function PubSheet({ pub, signedIn, onClose, onRate, onDelete }: PubSheetProps) {
  const titleId = useId();
  const score = pubScore(pub);
  const tier = scoreTier(score);
  const count = pub.ratings.length;

  return (
    <section className="pubs-sheet" role="dialog" aria-labelledby={titleId}>
      <div className="xp-titlebar">
        <PixelIcon name="pint" size={16} />
        <h2 className="title" id={titleId}>
          {pub.name}
        </h2>
        <button type="button" className="pubs-close" aria-label="Close" onClick={onClose}>
          <span className="xp-caption-btn close" aria-hidden />
        </button>
      </div>
      <div className="pubs-sheet-body">
        <div className="pubs-wall">
          <div className="pubs-score">
            <div className="pubs-sign">
              <PubSpriteIcon name={pubSprite(pub)} size={64} />
            </div>
            <div className="pubs-greeting">
              <p className="pubs-bubble">{GREETINGS[tier]}</p>
              <p className="pubs-muted">
                {pub.address ?? "No address"} · added by {displayName(pub.added_by_name)}
              </p>
            </div>
            <div className="pubs-beermat" data-tier={tier}>
              <span className="pubs-score-big" data-testid="pub-score">
                {formatScore(score)}
              </span>
              <span>{count === 0 ? "Not rated" : `${count} rating${count === 1 ? "" : "s"}`}</span>
            </div>
          </div>

          {count > 0 && (
            <>
              <dl className="pubs-cats">
                {CATEGORIES.map((c) => (
                  <div key={c.key}>
                    <PubSpriteIcon name={c.key} size={32} />
                    <dt>{c.label}</dt>
                    <dd>{formatScore(categoryScore(pub, c.key))}</dd>
                  </div>
                ))}
              </dl>
              <ul className="pubs-ratings">
                {pub.ratings.map((r) => (
                  <li key={`${r.rater_name}-${r.updated_at}`}>
                    <div className="pubs-tab-head">
                      <b>
                        {displayName(r.rater_name)}
                        {r.mine && " (you)"}
                      </b>
                      <b>{formatScore(ratingScore(r.scores))}</b>
                    </div>
                    <div className="pubs-tab-scores">
                      {CATEGORIES.filter((c) => r.scores[c.key]).map((c) => (
                        <span key={c.key} role="img" aria-label={`${c.label} ${r.scores[c.key]}`}>
                          <PubSpriteIcon name={c.key} size={16} />
                          {r.scores[c.key]}
                        </span>
                      ))}
                    </div>
                    {r.note && <q className="pubs-note">{r.note}</q>}
                  </li>
                ))}
              </ul>
            </>
          )}

          <a
            className="xp-btn pubs-directions"
            href={directionsUrl(pub)}
            target="_blank"
            rel="noreferrer"
          >
            Directions
          </a>
        </div>

        <div className="pubs-bar">
          {signedIn ? (
            <RatingForm pub={pub} onRate={onRate} />
          ) : (
            <SignInButton mode="redirect">
              <Button className="default">Sign in to rate</Button>
            </SignInButton>
          )}

          {pub.deletable && <RemovePub onDelete={onDelete} />}
        </div>
      </div>
    </section>
  );
}

function RatingForm({ pub, onRate }: Pick<PubSheetProps, "pub" | "onRate">) {
  const mine = pub.ratings.find((r) => r.mine);
  const [scores, setScores] = useState<Scores>(() => ({ ...(mine?.scores ?? {}) }) as Scores);
  const [note, setNote] = useState(mine?.note ?? "");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  function set(category: Category, stars: number | undefined) {
    setStatus(null);
    setScores((prev) => {
      const next = { ...prev };
      if (stars === undefined) delete next[category];
      else next[category] = stars;
      return next;
    });
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy || Object.keys(scores).length === 0) return;
    setBusy(true);
    setStatus(null);
    try {
      await onRate(scores, note.trim() || null);
      setStatus("Saved. Cheers!");
    } catch (err) {
      setStatus(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const empty = Object.keys(scores).length === 0;

  return (
    <form className="pubs-rate" onSubmit={submit} aria-label="Your rating">
      <h3>{mine ? "Your rating" : "Rate it"}</h3>
      <p className="pubs-muted">
        Skip anything you didn&apos;t try. Tap the same one again to clear.
      </p>
      {CATEGORIES.map((c) => (
        <StarInput
          key={c.key}
          category={c.key}
          label={c.label}
          value={scores[c.key]}
          onChange={(v) => set(c.key, v)}
        />
      ))}
      <label className="pubs-note-field">
        Note
        <textarea
          className="xp-field"
          rows={2}
          maxLength={MAX_PUB_NOTE_LENGTH}
          value={note}
          onChange={(e) => {
            setNote(e.target.value);
            setStatus(null);
          }}
          placeholder="the scotch eggs tho"
        />
      </label>
      <div className="pubs-actions">
        <span role="status" className="pubs-muted">
          {status}
        </span>
        <Button type="submit" className="default" disabled={busy || empty}>
          {busy ? "Saving..." : "Save rating"}
        </Button>
      </div>
    </form>
  );
}

interface StarInputProps {
  category: Category;
  label: string;
  value: number | undefined;
  onChange: (value: number | undefined) => void;
}

function StarInput({ category, label, value, onChange }: StarInputProps) {
  const labelId = useId();
  return (
    <div className="pubs-star-row">
      <div>
        <b id={labelId}>{label}</b>
        <div className="pubs-verdict">
          {value === undefined ? "Didn't try it" : VERDICTS[category][value - 1]}
        </div>
      </div>
      <div role="radiogroup" aria-labelledby={labelId} className="pubs-stars">
        {Array.from({ length: STARS }, (_, i) => i + 1).map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={value === n}
            aria-label={`${label}: ${n} star${n === 1 ? "" : "s"}`}
            className="pubs-star"
            data-on={value !== undefined && n <= value ? "" : undefined}
            onClick={() => onChange(value === n ? undefined : n)}
          >
            <PubSpriteIcon name={category} size={32} />
          </button>
        ))}
      </div>
    </div>
  );
}

function RemovePub({ onDelete }: Pick<PubSheetProps, "onDelete">) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    setBusy(true);
    setError(null);
    try {
      await onDelete();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <div className="pubs-remove">
      {confirming ? (
        <>
          <span>Remove this pub and everyone&apos;s ratings?</span>
          <Button onClick={remove} disabled={busy}>
            {busy ? "Removing..." : "Remove"}
          </Button>
          <Button onClick={() => setConfirming(false)} disabled={busy}>
            Keep
          </Button>
        </>
      ) : (
        <Button onClick={() => setConfirming(true)}>Remove pub...</Button>
      )}
      {error && <span role="alert">{error}</span>}
    </div>
  );
}
