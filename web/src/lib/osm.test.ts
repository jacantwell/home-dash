import { describe, expect, it, vi } from "vitest";

import {
  LookupError,
  NOMINATIM_URL,
  nearbyPubs,
  OVERPASS_URL,
  overpassQuery,
  parseNominatim,
  parseOverpass,
  searchPubs,
} from "./osm";

function fakeFetch(status: number, body: unknown) {
  return vi.fn<typeof fetch>(async () => new Response(JSON.stringify(body), { status }));
}

const overpassBody = {
  elements: [
    {
      type: "node",
      id: 1,
      lat: 51.501,
      lon: -0.1,
      tags: {
        name: "Far Arms",
        "addr:housenumber": "1",
        "addr:street": "High St",
        "addr:postcode": "E1 1AA",
      },
    },
    { type: "way", id: 2, center: { lat: 51.5, lon: -0.1 }, tags: { name: "Near Inn" } },
    { type: "node", id: 3, lat: 51.5, lon: -0.1, tags: {} },
    { type: "node", id: 4, tags: { name: "No coords" } },
  ],
};

describe("parseOverpass", () => {
  it("keeps named pubs with coordinates, using a way's centre", () => {
    expect(parseOverpass(overpassBody)).toEqual([
      {
        osm_ref: "node/1",
        name: "Far Arms",
        address: "1 High St, E1 1AA",
        lat: 51.501,
        lng: -0.1,
      },
      { osm_ref: "way/2", name: "Near Inn", address: null, lat: 51.5, lng: -0.1 },
    ]);
  });

  it.each([null, {}, { elements: "nope" }, "garbage"])("survives %j", (body) => {
    expect(parseOverpass(body)).toEqual([]);
  });
});

describe("parseNominatim", () => {
  const pubPlace = {
    osm_type: "node",
    osm_id: 10,
    lat: "51.507",
    lon: "-0.051",
    name: "The Prospect of Whitby",
    category: "amenity",
    type: "pub",
    address: { house_number: "57", road: "Wapping Wall", postcode: "E1W 3SH" },
  };
  const street = { ...pubPlace, osm_type: "way", osm_id: 11, category: "highway", type: "road" };

  it("prefers pubs over other places", () => {
    expect(parseNominatim([street, pubPlace])).toEqual([
      {
        osm_ref: "node/10",
        name: "The Prospect of Whitby",
        address: "57 Wapping Wall, E1W 3SH",
        lat: 51.507,
        lng: -0.051,
      },
    ]);
  });

  it("falls back to anything named when nothing is a pub", () => {
    expect(parseNominatim([street]).map((c) => c.osm_ref)).toEqual(["way/11"]);
  });

  it.each([null, {}, [{ name: "" }], [{ ...pubPlace, lat: "x" }]])("drops junk %j", (body) => {
    expect(parseNominatim(body)).toEqual([]);
  });
});

describe("nearbyPubs", () => {
  it("POSTs an Overpass query and sorts by distance", async () => {
    const fetchImpl = fakeFetch(200, overpassBody);
    const result = await nearbyPubs(51.5, -0.1, fetchImpl);

    expect(result.map((c) => c.name)).toEqual(["Near Inn", "Far Arms"]);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe(OVERPASS_URL);
    expect(init?.method).toBe("POST");
    expect(String(init?.body)).toContain(encodeURIComponent("around:250,51.5,-0.1"));
  });

  it("throws a LookupError when Overpass fails", async () => {
    await expect(nearbyPubs(51.5, -0.1, fakeFetch(504, {}))).rejects.toBeInstanceOf(LookupError);
  });

  it("throws a LookupError when the network does", async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => {
      throw new TypeError("offline");
    });
    await expect(nearbyPubs(51.5, -0.1, fetchImpl)).rejects.toBeInstanceOf(LookupError);
  });
});

describe("searchPubs", () => {
  it("asks Nominatim with a London bias", async () => {
    const fetchImpl = fakeFetch(200, []);
    await searchPubs("prospect", fetchImpl);

    const url = new URL(String(fetchImpl.mock.calls[0][0]));
    expect(`${url.origin}${url.pathname}`).toBe(NOMINATIM_URL);
    expect(url.searchParams.get("q")).toBe("prospect");
    expect(url.searchParams.get("format")).toBe("jsonv2");
    expect(url.searchParams.get("viewbox")).toBeTruthy();
  });

  it("throws a LookupError on a bad status", async () => {
    await expect(searchPubs("x", fakeFetch(429, {}))).rejects.toBeInstanceOf(LookupError);
  });
});

it("filters Overpass to named pubs, bars and beer gardens", () => {
  expect(overpassQuery(1, 2, 100)).toContain(
    'nwr(around:100,1,2)["amenity"~"^(pub|bar|biergarten)$"]["name"]',
  );
});
