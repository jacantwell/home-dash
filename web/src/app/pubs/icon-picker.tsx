import { useState } from "react";

import { PUB_SPRITE_NAMES, type PubSprite } from "@/lib/pub-sprites";

import { PubSpriteIcon } from "./pub-sprite";

interface IconPickerProps {
  current: PubSprite;
  onPick: (icon: PubSprite) => Promise<void>;
}

// The hanging sign; tap it to choose what the pub looks like on the map.
export function IconPicker({ current, onPick }: IconPickerProps) {
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState<PubSprite | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function pick(icon: PubSprite) {
    if (saving) return;
    setSaving(icon);
    setError(null);
    try {
      await onPick(icon);
      setOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Try again.");
    } finally {
      setSaving(null);
    }
  }

  return (
    <>
      <button
        type="button"
        className="pubs-sign"
        aria-label="Change icon"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <PubSpriteIcon name={saving ?? current} size={64} />
        <span className="pubs-sign-tag" aria-hidden>
          Change
        </span>
      </button>
      {open && (
        <div className="pubs-icons" role="group" aria-label="Pick an icon">
          {PUB_SPRITE_NAMES.map((name) => (
            <button
              key={name}
              type="button"
              aria-label={name}
              aria-pressed={name === current}
              disabled={saving !== null}
              onClick={() => pick(name)}
            >
              <PubSpriteIcon name={name} size={32} />
            </button>
          ))}
          {error && <p role="alert">{error}</p>}
        </div>
      )}
    </>
  );
}
