import { describe, expect, it } from "vitest";

import type { Pub, PubRating } from "./api";
import { verdict } from "./pub-banter";
import {
  categoryScore,
  directionsUrl,
  distanceM,
  formatDistance,
  formatScore,
  pubScore,
  rankPubs,
  ratingScore,
  scoreTier,
  type SortKey,
} from "./pubs";

function rating(scores: Record<string, number>): PubRating {
  return { rater_name: "x", scores, note: null, mine: false, updated_at: "2026-12-01T00:00:00Z" };
}

function pub(name: string, ratings: Record<string, number>[] = [], created = "2026-12-01"): Pub {
  return {
    id: name,
    name,
    address: null,
    lat: 51.5,
    lng: -0.1,
    osm_ref: null,
    icon: null,
    added_by_name: "me",
    deletable: false,
    created_at: `${created}T00:00:00Z`,
    ratings: ratings.map(rating),
  };
}

describe("ratingScore", () => {
  it.each([
    [{ beer: 4, aesthetic: 2 }, 3],
    // toilets count half, but still stand alone
    [{ toilets: 1 }, 1],
    [{ beer: 9, toilets: 3 }, 7],
    [{ beer: 10, aesthetic: 10, outside: 10, staff: 10, toilets: 1 }, 9],
    [{}, null],
    [{ beer: 5, crisps: 1 }, 5],
  ])("%j -> %s", (scores, expected) => {
    expect(ratingScore(scores)).toBe(expected);
  });
});

describe("pubScore", () => {
  it.each<[string, Record<string, number>[], number | null]>([
    ["no ratings", [], null],
    ["one person", [{ beer: 4, aesthetic: 5 }], 4.5],
    // each person counts once, however many categories they filled in
    ["two people", [{ beer: 5, aesthetic: 5, outside: 5 }, { beer: 1 }], 3],
  ])("%s", (_, ratings, expected) => {
    expect(pubScore(pub("p", ratings))).toBe(expected);
  });
});

describe("categoryScore", () => {
  it.each([
    ["beer" as const, 3],
    ["aesthetic" as const, 5],
    ["toilets" as const, null],
  ])("%s", (category, expected) => {
    const p = pub("p", [{ beer: 2, aesthetic: 5 }, { beer: 4 }]);
    expect(categoryScore(p, category)).toBe(expected);
  });
});

describe("rankPubs", () => {
  const pubs = [
    pub("Crown", [{ beer: 3, aesthetic: 3 }], "2026-12-03"),
    pub("Anchor", [{ beer: 5, aesthetic: 1 }], "2026-12-01"),
    pub("Unrated", [], "2026-12-04"),
    pub("Bell", [{ beer: 2, aesthetic: 4 }], "2026-12-02"),
  ];

  it.each<[SortKey, string[]]>([
    ["score", ["Anchor", "Bell", "Crown", "Unrated"]],
    ["beer", ["Anchor", "Crown", "Bell", "Unrated"]],
    ["aesthetic", ["Bell", "Crown", "Anchor", "Unrated"]],
    ["newest", ["Unrated", "Crown", "Bell", "Anchor"]],
  ])("by %s", (key, expected) => {
    expect(rankPubs(pubs, key).map((p) => p.name)).toEqual(expected);
  });

  it("doesn't mutate its input", () => {
    const before = pubs.map((p) => p.name);
    rankPubs(pubs, "score");
    expect(pubs.map((p) => p.name)).toEqual(before);
  });
});

describe("formatting", () => {
  it.each([
    [null, "–", "none"],
    [1, "1.0", "low"],
    [4.99, "5.0", "low"],
    [5, "5.0", "mid"],
    [7.5, "7.5", "high"],
    [10, "10.0", "high"],
  ] as const)("score %s", (score, text, tier) => {
    expect(formatScore(score)).toBe(text);
    expect(scoreTier(score)).toBe(tier);
  });

  it.each([
    [44, "40 m"],
    [999, "1000 m"],
    [1000, "1.0 km"],
    [2345, "2.3 km"],
  ])("distance %s", (m, expected) => {
    expect(formatDistance(m)).toBe(expected);
  });
});

describe("verdict", () => {
  it.each([
    [1, "Warm tap water"],
    [2, "Warm tap water"],
    [2.5, "Two sad lagers"],
    [8, "Spoilt for choice"],
    [8.5, "Hop heaven"],
    [10, "Hop heaven"],
  ])("beer %s", (score, expected) => {
    expect(verdict("beer", score)).toBe(expected);
  });
});

describe("distanceM", () => {
  it("is zero for the same point", () => {
    expect(distanceM([51.5, -0.1], [51.5, -0.1])).toBe(0);
  });

  it("knows a degree of latitude is about 111 km", () => {
    expect(distanceM([51, 0], [52, 0])).toBeCloseTo(111_195, -2);
  });
});

it("builds a directions link from the pin", () => {
  expect(directionsUrl({ lat: 51.5, lng: -0.05 })).toBe(
    "https://www.google.com/maps/search/?api=1&query=51.5%2C-0.05",
  );
});
