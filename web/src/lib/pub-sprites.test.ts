import { describe, expect, it } from "vitest";

import {
  CATEGORY_SPRITES,
  PUB_SPRITES,
  type PubSprite,
  pubSprite,
  type SpriteName,
  spriteSvg,
} from "./pub-sprites";

const SPRITES = { ...PUB_SPRITES, ...CATEGORY_SPRITES };

describe("pubSprite", () => {
  it.each<[string, string | null, PubSprite]>([
    ["The Crown", null, "crown"],
    ["THE MAYFLOWER", null, "anchor"],
    ["The Bell Inn", null, "bell"],
    ["The Grapes", null, "wine"],
    ["The Crown", "pie", "pie"],
  ])("%s with icon %s gets the %s", (name, icon, sprite) => {
    expect(pubSprite({ id: "1", name, icon })).toBe(sprite);
  });

  it("gives other pubs a mix, but never one that needs a matching name", () => {
    const picks = new Set(
      Array.from({ length: 50 }, (_, i) =>
        pubSprite({ id: `${i}`, name: "Kingsley Arms", icon: null }),
      ),
    );
    expect(picks.size).toBeGreaterThan(1);
    for (const named of ["crown", "anchor", "bell"] as const) expect(picks).not.toContain(named);
  });

  it.each([null, "owl"])("keeps the same sprite for the same id with icon %s", (icon) => {
    const pick = pubSprite({ id: "abc", name: "The Globe", icon: null });
    expect(pubSprite({ id: "abc", name: "The Lamb", icon })).toBe(pick);
  });
});

describe("spriteSvg", () => {
  it.each(Object.keys(SPRITES) as SpriteName[])("%s is a 16x16 grid of known colours", (sprite) => {
    const rows = SPRITES[sprite].trim().split("\n");
    expect(rows.map((r) => r.length)).toEqual(Array(16).fill(16));
    expect(spriteSvg(sprite)).not.toContain("undefined");
  });
});
