import type { Pub } from "./api";

// Shared with backend/api/pubs.py.
export const CATEGORIES = [
  { key: "aesthetic", label: "Aesthetic" },
  { key: "beer", label: "Beer choice" },
  { key: "toilets", label: "Toilets" },
  { key: "outside", label: "Outside space" },
  { key: "staff", label: "Staff" },
] as const;

// How much a category counts towards the overall score; 1 unless listed.
const WEIGHTS: Partial<Record<Category, number>> = { toilets: 0.5 };

export type Category = (typeof CATEGORIES)[number]["key"];
export type Scores = Partial<Record<Category, number>>;
export type SortKey = "score" | Category | "newest";

// Shared with backend/api/pubs.py.
export const SCORE_MIN = 1;
export const SCORE_MAX = 10;
export const SCORE_STEP = 0.5;
export const MAX_PUB_NAME_LENGTH = 80;
export const MAX_PUB_NOTE_LENGTH = 280;
export const LONDON: [number, number] = [51.5074, -0.1278];

function mean(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((sum, v) => sum + v, 0) / values.length;
}

// One person's score: the weighted mean of the categories they filled in.
export function ratingScore(scores: Record<string, number>): number | null {
  let sum = 0;
  let total = 0;
  for (const { key } of CATEGORIES) {
    const score = scores[key];
    if (typeof score !== "number") continue;
    const weight = WEIGHTS[key] ?? 1;
    sum += score * weight;
    total += weight;
  }
  return total === 0 ? null : sum / total;
}

// The pub's score: every person counts once, however many categories they rated.
export function pubScore(pub: Pub): number | null {
  return mean(pub.ratings.map((r) => ratingScore(r.scores)).filter((v): v is number => v !== null));
}

export function categoryScore(pub: Pub, category: Category): number | null {
  return mean(
    pub.ratings.map((r) => r.scores[category]).filter((v): v is number => typeof v === "number"),
  );
}

function sortValue(pub: Pub, key: Exclude<SortKey, "newest">): number | null {
  return key === "score" ? pubScore(pub) : categoryScore(pub, key);
}

// Best first; unrated pubs sink to the bottom; ties go alphabetical.
export function rankPubs(pubs: Pub[], key: SortKey): Pub[] {
  if (key === "newest") {
    return [...pubs].sort((a, b) => b.created_at.localeCompare(a.created_at));
  }
  return [...pubs].sort((a, b) => {
    const va = sortValue(a, key);
    const vb = sortValue(b, key);
    if (va !== vb) {
      if (va === null) return 1;
      if (vb === null) return -1;
      return vb - va;
    }
    return a.name.localeCompare(b.name);
  });
}

export function formatScore(score: number | null): string {
  return score === null ? "–" : score.toFixed(1);
}

export type Tier = "none" | "low" | "mid" | "high";

export function scoreTier(score: number | null): Tier {
  if (score === null) return "none";
  if (score < 5) return "low";
  if (score < 7.5) return "mid";
  return "high";
}

const EARTH_RADIUS_M = 6_371_000;

export function distanceM(a: [number, number], b: [number, number]): number {
  const rad = Math.PI / 180;
  const dLat = (b[0] - a[0]) * rad;
  const dLng = (b[1] - a[1]) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(h));
}

export function formatDistance(metres: number): string {
  if (metres < 1000) return `${Math.round(metres / 10) * 10} m`;
  return `${(metres / 1000).toFixed(1)} km`;
}

// Opens the maps app on phones, Google Maps on desktop.
export function directionsUrl(pub: Pick<Pub, "lat" | "lng">): string {
  const query = encodeURIComponent(`${pub.lat},${pub.lng}`);
  return `https://www.google.com/maps/search/?api=1&query=${query}`;
}
