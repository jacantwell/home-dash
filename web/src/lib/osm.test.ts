import { describe, expect, it, vi } from "vitest";

import { distanceM } from "./pubs";
import {
  boxAround,
  LookupError,
  NOMINATIM_URL,
  nearbyPubs,
  OVERPASS_URLS,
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
  const [MAIN, MIRROR] = OVERPASS_URLS;
  const nominatimPub = {
    osm_type: "node",
    osm_id: 9,
    lat: "51.5",
    lon: "-0.1",
    name: "Fallback Tavern",
    category: "amenity",
    type: "pub",
  };
  type Answer = number | "html" | "offline" | unknown[] | Record<string, unknown>;

  // Each host answers with a status, an HTML page, a network error, or a JSON body.
  function hosts(answers: { main: Answer; mirror: Answer; nominatim: Answer }) {
    return vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      const answer =
        url === MAIN ? answers.main : url === MIRROR ? answers.mirror : answers.nominatim;
      if (answer === "offline") throw new TypeError("offline");
      if (answer === "html") return new Response("<html>error</html>", { status: 200 });
      if (typeof answer === "number") return new Response("", { status: answer });
      return new Response(JSON.stringify(answer), { status: 200 });
    });
  }

  it("POSTs the Overpass query to every server and sorts by distance", async () => {
    const fetchImpl = hosts({ main: overpassBody, mirror: overpassBody, nominatim: 500 });
    const result = await nearbyPubs(51.5, -0.1, fetchImpl);

    expect(result.map((c) => c.name)).toEqual(["Near Inn", "Far Arms"]);
    expect(fetchImpl.mock.calls.map(([url]) => url)).toEqual(OVERPASS_URLS);
    const [, init] = fetchImpl.mock.calls[0];
    expect(init?.method).toBe("POST");
    expect(String(init?.body)).toContain(encodeURIComponent("around:250,51.5,-0.1"));
  });

  it.each<[string, Answer, Answer]>([
    ["main is down", 502, overpassBody],
    ["main sends HTML", "html", overpassBody],
    ["main is unreachable", "offline", overpassBody],
    ["mirror is down", overpassBody, 504],
    ["mirror sends HTML", overpassBody, "html"],
  ])("uses whichever Overpass works when %s", async (_, main, mirror) => {
    const result = await nearbyPubs(51.5, -0.1, hosts({ main, mirror, nominatim: 500 }));
    expect(result.map((c) => c.name)).toEqual(["Near Inn", "Far Arms"]);
  });

  it("falls back to a boxed Nominatim pub search when Overpass is down", async () => {
    const fetchImpl = hosts({ main: 502, mirror: "html", nominatim: [nominatimPub] });
    const result = await nearbyPubs(51.5, -0.1, fetchImpl);

    expect(result.map((c) => c.name)).toEqual(["Fallback Tavern"]);
    const url = new URL(String(fetchImpl.mock.calls.at(-1)?.[0]));
    expect(`${url.origin}${url.pathname}`).toBe(NOMINATIM_URL);
    expect(url.searchParams.get("q")).toBe("pub");
    expect(url.searchParams.get("bounded")).toBe("1");
    expect(url.searchParams.get("viewbox")).toBe(boxAround(51.5, -0.1));
  });

  it.each<[string, Answer]>([
    ["errors", 503],
    ["sends junk", { not: "a list" }],
    ["is unreachable", "offline"],
  ])("throws a LookupError when everything is down and Nominatim %s", async (_, nominatim) => {
    const fetchImpl = hosts({ main: 502, mirror: "offline", nominatim });
    await expect(nearbyPubs(51.5, -0.1, fetchImpl)).rejects.toBeInstanceOf(LookupError);
  });
});

it("boxes roughly the radius around a point", () => {
  const [left, top, right, bottom] = boxAround(51.5, -0.1, 250).split(",").map(Number);
  expect(distanceM([51.5, left], [51.5, right])).toBeCloseTo(500, -1);
  expect(distanceM([top, -0.1], [bottom, -0.1])).toBeCloseTo(500, -1);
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

  it.each([
    ["a bad status", new Response("{}", { status: 429 })],
    ["an HTML page", new Response("<html>oops</html>", { status: 200 })],
    ["not a list", new Response("{}", { status: 200 })],
  ])("throws a LookupError on %s", async (_, response) => {
    const fetchImpl = vi.fn<typeof fetch>(async () => response);
    await expect(searchPubs("x", fetchImpl)).rejects.toBeInstanceOf(LookupError);
  });
});

it("filters Overpass to named pubs, bars and beer gardens", () => {
  expect(overpassQuery(1, 2, 100)).toContain(
    'nwr(around:100,1,2)["amenity"~"^(pub|bar|biergarten)$"]["name"]',
  );
});
