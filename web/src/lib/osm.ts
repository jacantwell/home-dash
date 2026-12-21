// Finding pubs in OpenStreetMap, straight from the browser: Overpass for "near me" (with a
// Nominatim fallback, public Overpass servers are flaky), Nominatim for search by name.
// Nominatim is submit-only; its usage policy bans search-as-you-type.
import { distanceM } from "./pubs";

export interface PubCandidate {
  osm_ref: string;
  name: string;
  address: string | null;
  lat: number;
  lng: number;
}

// Asked together, first good answer wins.
export const OVERPASS_URLS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
];
export const NOMINATIM_URL = "https://nominatim.openstreetmap.org/search";
export const NEARBY_RADIUS_M = 250;
const NEARBY_LIMIT = 30;
const SEARCH_LIMIT = 10;
const LOOKUP_TIMEOUT_MS = 4000;
const METRES_PER_DEGREE = 111_320;
// Greater London; biases search results without ruling out the rest of the world.
const LONDON_VIEWBOX = "-0.51,51.69,0.33,51.28";
const PUBBY = new Set(["pub", "bar", "biergarten"]);

export class LookupError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LookupError";
  }
}

type FetchLike = typeof fetch;
type Json = Record<string, unknown>;

function isObject(value: unknown): value is Json {
  return typeof value === "object" && value !== null;
}

function str(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function num(value: unknown): number | null {
  const n = typeof value === "string" ? Number(value) : value;
  return typeof n === "number" && Number.isFinite(n) ? n : null;
}

function joinAddress(houseNumber: unknown, street: unknown, postcode: unknown): string | null {
  const line = [str(houseNumber), str(street)].filter(Boolean).join(" ");
  return [line, str(postcode)].filter(Boolean).join(", ") || null;
}

export function overpassQuery(lat: number, lng: number, radius = NEARBY_RADIUS_M): string {
  return (
    `[out:json][timeout:10];` +
    `nwr(around:${radius},${lat},${lng})["amenity"~"^(pub|bar|biergarten)$"]["name"];` +
    `out center ${NEARBY_LIMIT};`
  );
}

export function parseOverpass(body: unknown): PubCandidate[] {
  if (!isObject(body) || !Array.isArray(body.elements)) return [];
  return body.elements.flatMap((el: unknown) => {
    if (!isObject(el)) return [];
    const tags = isObject(el.tags) ? el.tags : {};
    const centre = isObject(el.center) ? el.center : el;
    const name = str(tags.name);
    const lat = num(centre.lat);
    const lng = num(centre.lon);
    const type = str(el.type);
    const id = num(el.id);
    if (!name || lat === null || lng === null || !type || id === null) return [];
    return [
      {
        osm_ref: `${type}/${id}`,
        name,
        address: joinAddress(tags["addr:housenumber"], tags["addr:street"], tags["addr:postcode"]),
        lat,
        lng,
      },
    ];
  });
}

export function parseNominatim(body: unknown): PubCandidate[] {
  if (!Array.isArray(body)) return [];
  const all = body.flatMap((place: unknown) => {
    if (!isObject(place)) return [];
    const address = isObject(place.address) ? place.address : {};
    const name = str(place.name);
    const lat = num(place.lat);
    const lng = num(place.lon);
    const type = str(place.osm_type);
    const id = num(place.osm_id);
    if (!name || lat === null || lng === null || !type || id === null) return [];
    const candidate: PubCandidate = {
      osm_ref: `${type}/${id}`,
      name,
      address: joinAddress(address.house_number, address.road, address.postcode),
      lat,
      lng,
    };
    return [{ candidate, pubby: place.category === "amenity" && PUBBY.has(String(place.type)) }];
  });
  // Pubs only, unless nothing pub-shaped matched at all.
  const pubs = all.filter((p) => p.pubby);
  return (pubs.length ? pubs : all).map((p) => p.candidate);
}

// Rejects on a bad status, a hang, or a body that isn't JSON (some mirrors send HTML with a 200).
async function getJson(url: string, init: RequestInit, fetchImpl: FetchLike): Promise<unknown> {
  const res = await fetchImpl(url, { ...init, signal: AbortSignal.timeout(LOOKUP_TIMEOUT_MS) });
  if (!res.ok) throw new Error(`${url} answered ${res.status}`);
  return res.json();
}

// Nominatim viewbox (left,top,right,bottom) of a square `radius` metres around a point.
export function boxAround(lat: number, lng: number, radius = NEARBY_RADIUS_M): string {
  const dLat = radius / METRES_PER_DEGREE;
  const dLng = radius / (METRES_PER_DEGREE * Math.cos((lat * Math.PI) / 180));
  return [lng - dLng, lat + dLat, lng + dLng, lat - dLat].map((n) => n.toFixed(5)).join(",");
}

function overpassNearby(lat: number, lng: number, fetchImpl: FetchLike) {
  return Promise.any(
    OVERPASS_URLS.map(async (url) => {
      const body = new URLSearchParams({ data: overpassQuery(lat, lng) });
      const json = await getJson(url, { method: "POST", body }, fetchImpl);
      if (!isObject(json) || !Array.isArray(json.elements)) throw new Error(`${url}: not Overpass`);
      return parseOverpass(json);
    }),
  );
}

async function nominatimNearby(lat: number, lng: number, fetchImpl: FetchLike) {
  const params = new URLSearchParams({
    q: "pub",
    format: "jsonv2",
    addressdetails: "1",
    limit: String(NEARBY_LIMIT),
    viewbox: boxAround(lat, lng),
    bounded: "1",
  });
  const json = await getJson(`${NOMINATIM_URL}?${params}`, {}, fetchImpl);
  if (!Array.isArray(json)) throw new Error("not Nominatim");
  return parseNominatim(json);
}

export async function nearbyPubs(
  lat: number,
  lng: number,
  fetchImpl: FetchLike = fetch,
): Promise<PubCandidate[]> {
  const found = await overpassNearby(lat, lng, fetchImpl)
    .catch(() => nominatimNearby(lat, lng, fetchImpl))
    .catch(() => {
      throw new LookupError("Couldn't reach OpenStreetMap. Try searching instead.");
    });
  const here: [number, number] = [lat, lng];
  return found.sort((a, b) => distanceM(here, [a.lat, a.lng]) - distanceM(here, [b.lat, b.lng]));
}

export async function searchPubs(
  query: string,
  fetchImpl: FetchLike = fetch,
): Promise<PubCandidate[]> {
  const params = new URLSearchParams({
    q: query,
    format: "jsonv2",
    addressdetails: "1",
    limit: String(SEARCH_LIMIT),
    viewbox: LONDON_VIEWBOX,
    countrycodes: "gb",
  });
  const json = await getJson(`${NOMINATIM_URL}?${params}`, {}, fetchImpl).catch(() => null);
  if (!Array.isArray(json))
    throw new LookupError("Search is down right now. Try again in a minute.");
  return parseNominatim(json);
}
