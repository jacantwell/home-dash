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
  it.each<[string, PubSprite]>([
    ["The Red Lion", "lion"],
    ["Fox & Hounds", "fox"],
    ["The White Hart", "stag"],
    ["THE MAYFLOWER", "ship"],
    ["The Angel", "ghost"],
  ])("%s gets the %s", (name, sprite) => {
    expect(pubSprite({ id: "1", name })).toBe(sprite);
  });

  it("only matches whole words", () => {
    const picks = Array.from({ length: 50 }, (_, i) => pubSprite({ id: `${i}`, name: "Hartley" }));
    expect(new Set(picks).size).toBeGreaterThan(1);
  });

  it("keeps the same sprite for the same id", () => {
    const pick = pubSprite({ id: "abc", name: "The Grapes" });
    expect(pubSprite({ id: "abc", name: "The Globe" })).toBe(pick);
  });
});

describe("spriteSvg", () => {
  it.each(Object.keys(SPRITES) as SpriteName[])("%s is a 16x16 grid of known colours", (sprite) => {
    const rows = SPRITES[sprite].trim().split("\n");
    expect(rows.map((r) => r.length)).toEqual(Array(16).fill(16));
    expect(spriteSvg(sprite)).not.toContain("undefined");
  });
});
