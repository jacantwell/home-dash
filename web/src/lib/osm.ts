// Finding pubs in OpenStreetMap, straight from the browser: Overpass for "near me",
// Nominatim for search by name (submit only; its usage policy bans search-as-you-type).
import { distanceM } from "./pubs";

export interface PubCandidate {
  osm_ref: string;
  name: string;
  address: string | null;
  lat: number;
  lng: number;
}

export const OVERPASS_URL = "https://overpass-api.de/api/interpreter";
export const NOMINATIM_URL = "https://nominatim.openstreetmap.org/search";
export const NEARBY_RADIUS_M = 250;
const NEARBY_LIMIT = 30;
const SEARCH_LIMIT = 10;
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

export async function nearbyPubs(
  lat: number,
  lng: number,
  fetchImpl: FetchLike = fetch,
): Promise<PubCandidate[]> {
  const res = await fetchImpl(OVERPASS_URL, {
    method: "POST",
    body: new URLSearchParams({ data: overpassQuery(lat, lng) }),
  }).catch(() => null);
  if (!res?.ok) throw new LookupError("Couldn't reach OpenStreetMap. Try searching instead.");
  const here: [number, number] = [lat, lng];
  return parseOverpass(await res.json().catch(() => null)).sort(
    (a, b) => distanceM(here, [a.lat, a.lng]) - distanceM(here, [b.lat, b.lng]),
  );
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
  const res = await fetchImpl(`${NOMINATIM_URL}?${params}`, {
    headers: { Accept: "application/json" },
  }).catch(() => null);
  if (!res?.ok) throw new LookupError("Search is down right now. Try again in a minute.");
  return parseNominatim(await res.json().catch(() => null));
}
