import { describe, expect, it, vi } from "vitest";

import {
  createPub,
  deletePub,
  displayName,
  ApiError,
  clampDuration,
  type Comment,
  DEFAULT_DURATION_S,
  etchClear,
  etchMove,
  formatDuration,
  getEtchState,
  listComments,
  listMessages,
  listPubs,
  listSprites,
  type Message,
  paletteColor,
  postComment,
  type Pub,
  ratePub,
  saveSprite,
  sendMessage,
  setPubIcon,
  type Sprite,
  SPRITE_CELLS,
} from "./api";

const message: Message = {
  id: 1,
  text: "hi",
  color: "#FF8C00",
  duration_s: 10,
  status: "sent",
  error: null,
  sender_name: "Jasper",
  created_at: "2026-09-06T12:00:00Z",
};

function fakeFetch(status: number, body: unknown) {
  return vi.fn<typeof fetch>(async () => new Response(JSON.stringify(body), { status }));
}

describe("sendMessage", () => {
  it("returns the created message on 202 and sends the bearer token", async () => {
    const fetchImpl = fakeFetch(202, message);
    const result = await sendMessage(
      "tok",
      { text: "hi", color: "#FF8C00", duration_s: 10 },
      fetchImpl,
    );

    expect(result).toEqual(message);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe("/api/messages");
    expect(init?.method).toBe("POST");
    expect(init?.headers).toMatchObject({
      Authorization: "Bearer tok",
      "content-type": "application/json",
    });
    expect(JSON.parse(String(init?.body))).toEqual({
      text: "hi",
      color: "#FF8C00",
      duration_s: 10,
    });
  });

  it.each([
    [401, { detail: "Missing bearer token" }, "Missing bearer token"],
    [422, { detail: [{ msg: "text too long" }, { msg: "bad color" }] }, "text too long; bad color"],
    [429, { detail: "Slow down" }, "Slow down"],
    [502, { detail: "Board unreachable" }, "Board unreachable"],
    [500, "not json at all", "Request failed (500)"],
  ])("throws ApiError with detail on %i", async (status, body, expected) => {
    const fetchImpl = vi.fn<typeof fetch>(
      async () => new Response(typeof body === "string" ? body : JSON.stringify(body), { status }),
    );

    const promise = sendMessage("tok", { text: "hi", color: null, duration_s: null }, fetchImpl);
    await expect(promise).rejects.toBeInstanceOf(ApiError);
    await expect(promise).rejects.toMatchObject({ status, message: expected });
  });
});

describe("listMessages", () => {
  it("unwraps the messages array and passes limit", async () => {
    const fetchImpl = fakeFetch(200, { messages: [message] });
    await expect(listMessages("tok", 5, fetchImpl)).resolves.toEqual([message]);
    expect(fetchImpl.mock.calls[0][0]).toBe("/api/messages?limit=5");
    expect(fetchImpl.mock.calls[0][1]?.headers).toMatchObject({ Authorization: "Bearer tok" });
  });

  it.each([
    [401, "Invalid token"],
    [502, "Upstream down"],
  ])("throws ApiError on %i", async (status, detail) => {
    const fetchImpl = fakeFetch(status, { detail });
    await expect(listMessages("tok", 20, fetchImpl)).rejects.toMatchObject({
      status,
      message: detail,
    });
  });
});

describe("clampDuration", () => {
  it.each([
    [10, 10],
    [1, 1],
    [60, 60],
    [0, 1],
    [-4, 1],
    [61, 60],
    [99999, 60],
    [12.6, 13],
    [Number.NaN, DEFAULT_DURATION_S],
    [Number.POSITIVE_INFINITY, DEFAULT_DURATION_S],
  ])("clamps %s to %i", (input, expected) => {
    expect(clampDuration(input)).toBe(expected);
  });
});

describe("formatDuration", () => {
  it.each([
    [5, "5s"],
    [45, "45s"],
    [60, "1m"],
    [300, "5m"],
    [120, "2m"],
    [90, "90s"],
  ])("formats %i as %s", (seconds, expected) => {
    expect(formatDuration(seconds)).toBe(expected);
  });
});

const comment: Comment = {
  id: 7,
  post_slug: "hello-world",
  color: "#e0281e",
  text: "first",
  created_at: "2026-09-06T12:00:00Z",
  expires_at: "2026-09-13T12:00:00Z",
};

describe("listComments", () => {
  it("fetches the post's comments without any auth header", async () => {
    const fetchImpl = fakeFetch(200, { comments: [comment] });
    const result = await listComments("hello-world", fetchImpl);

    expect(result).toEqual([comment]);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe("/api/chatroom/hello-world/comments");
    expect(init?.method).toBe("GET");
    expect(init?.headers).not.toHaveProperty("Authorization");
  });

  it("url-encodes the slug", async () => {
    const fetchImpl = fakeFetch(200, { comments: [] });
    await listComments("a b/c", fetchImpl);
    expect(fetchImpl.mock.calls[0][0]).toBe("/api/chatroom/a%20b%2Fc/comments");
  });
});

describe("postComment", () => {
  it("posts text and colour and returns the created comment", async () => {
    const fetchImpl = fakeFetch(201, comment);
    const result = await postComment("hello-world", { text: "first", color: "#e0281e" }, fetchImpl);

    expect(result).toEqual(comment);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe("/api/chatroom/hello-world/comments");
    expect(init?.method).toBe("POST");
    expect(init?.headers).not.toHaveProperty("Authorization");
    expect(JSON.parse(String(init?.body))).toEqual({ text: "first", color: "#e0281e" });
  });

  it.each([
    [422, { detail: [{ msg: "text must not be empty" }] }, "text must not be empty"],
    [503, { detail: "DATABASE_URL is not configured" }, "DATABASE_URL is not configured"],
    [500, "nope", "Request failed (500)"],
  ])("throws ApiError with detail on %i", async (status, body, expected) => {
    const fetchImpl = vi.fn<typeof fetch>(
      async () => new Response(typeof body === "string" ? body : JSON.stringify(body), { status }),
    );
    await expect(postComment("x", { text: "hi", color: "#000000" }, fetchImpl)).rejects.toThrow(
      expected,
    );
  });
});

const etchState = { w: 128, h: 32, x: 64, y: 16, lit: 1, pixels_b64: "AAA=" };

describe("getEtchState", () => {
  it("returns the sketch state without any auth header", async () => {
    const fetchImpl = fakeFetch(200, etchState);
    await expect(getEtchState(fetchImpl)).resolves.toEqual(etchState);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe("/api/etch");
    expect(init?.headers).not.toHaveProperty("Authorization");
  });

  it("throws ApiError when the Pi is unreachable", async () => {
    const fetchImpl = fakeFetch(502, { detail: "ConnectError: nope" });
    await expect(getEtchState(fetchImpl)).rejects.toMatchObject({
      status: 502,
      message: "ConnectError: nope",
    });
  });
});

describe("etchMove", () => {
  it("posts the nudge and returns the cursor", async () => {
    const fetchImpl = fakeFetch(200, { x: 68, y: 16 });
    await expect(etchMove(4, 0, fetchImpl)).resolves.toEqual({ x: 68, y: 16 });
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe("/api/etch/move");
    expect(JSON.parse(String(init?.body))).toEqual({ dx: 4, dy: 0 });
  });
});

describe("etchClear", () => {
  it("clears and returns the stylus position", async () => {
    const fetchImpl = fakeFetch(200, { cleared: true, x: 68, y: 16 });
    await expect(etchClear(fetchImpl)).resolves.toEqual({ cleared: true, x: 68, y: 16 });
    expect(fetchImpl.mock.calls[0][0]).toBe("/api/etch/clear");
  });
});

const sprite: Sprite = {
  name: "smiley",
  author_name: "Jasper",
  w: 16,
  h: 16,
  pixels: "b" + ".".repeat(SPRITE_CELLS - 1),
  created_at: "2026-09-11T12:00:00Z",
};

describe("listSprites", () => {
  it("fetches the catalog without any auth header and passes limit", async () => {
    const fetchImpl = fakeFetch(200, { sprites: [sprite] });
    expect(await listSprites(50, fetchImpl)).toEqual([sprite]);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe("/api/sprites?limit=50");
    expect(init?.headers).not.toHaveProperty("Authorization");
  });
});

describe("saveSprite", () => {
  it("posts name and pixels with the bearer token", async () => {
    const fetchImpl = fakeFetch(201, sprite);
    const result = await saveSprite("tok", { name: "smiley", pixels: sprite.pixels }, fetchImpl);
    expect(result).toEqual(sprite);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe("/api/sprites");
    expect(init?.method).toBe("POST");
    expect(init?.headers).toMatchObject({ Authorization: "Bearer tok" });
    expect(JSON.parse(String(init?.body))).toEqual({ name: "smiley", pixels: sprite.pixels });
  });

  it("surfaces a 409 as an ApiError with the detail", async () => {
    const fetchImpl = fakeFetch(409, { detail: "a sprite called 'smiley' already exists" });
    await expect(
      saveSprite("tok", { name: "smiley", pixels: sprite.pixels }, fetchImpl),
    ).rejects.toMatchObject({ status: 409, message: "a sprite called 'smiley' already exists" });
  });
});

describe("paletteColor", () => {
  it.each([
    [".", null],
    ["0", "#000000"],
    ["a", "#ff0000"],
    ["f", "#ff00ff"],
    ["g", null],
  ])("maps %s to %s", (cell, expected) => {
    expect(paletteColor(cell)).toBe(expected);
  });
});

describe("displayName", () => {
  it.each([
    ["Jasper", "Jasper"],
    ["", "someone"],
    [null, "someone"],
    [undefined, "someone"],
    ["user_2BzdY4CpVa1QGRZHCTmukdWRl", "someone"],
  ])("%s -> %s", (input, expected) => {
    expect(displayName(input)).toBe(expected);
  });
});

describe("pubs", () => {
  const pub: Pub = {
    id: "p1",
    name: "The Mayflower",
    address: null,
    lat: 51.5,
    lng: -0.05,
    osm_ref: "node/1",
    icon: null,
    added_by_name: "Jasper",
    deletable: true,
    created_at: "2026-12-01T00:00:00Z",
    ratings: [],
  };

  it.each([
    ["anonymous", null, undefined],
    ["signed in", "tok", "Bearer tok"],
  ])("lists pubs %s", async (_, token, header) => {
    const fetchImpl = fakeFetch(200, { pubs: [pub] });
    expect(await listPubs(token, fetchImpl)).toEqual([pub]);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe("/api/pubs");
    expect((init?.headers as Record<string, string>).Authorization).toBe(header);
  });

  it.each([
    [
      "createPub",
      () =>
        createPub(
          "tok",
          { name: "The Mayflower", address: null, lat: 51.5, lng: -0.05, osm_ref: "node/1" },
          fakeFetch(201, pub),
        ),
    ],
    [
      "ratePub",
      () => ratePub("tok", "p1", { scores: { beer: 4 }, note: null }, fakeFetch(200, pub)),
    ],
  ])("%s returns the pub", async (_, call) => {
    expect(await call()).toEqual(pub);
  });

  it("rates with PUT on the pub's rating", async () => {
    const fetchImpl = fakeFetch(200, pub);
    await ratePub("tok", "a b", { scores: { aesthetic: 5 }, note: "lush" }, fetchImpl);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe("/api/pubs/a%20b/rating");
    expect(init?.method).toBe("PUT");
    expect(JSON.parse(String(init?.body))).toEqual({ scores: { aesthetic: 5 }, note: "lush" });
  });

  it("sets the icon with PUT", async () => {
    const fetchImpl = fakeFetch(200, pub);
    expect(await setPubIcon("tok", "p1", "pie", fetchImpl)).toEqual(pub);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe("/api/pubs/p1/icon");
    expect(init?.method).toBe("PUT");
    expect(JSON.parse(String(init?.body))).toEqual({ icon: "pie" });
  });

  it("deletes on 204 and surfaces a 403", async () => {
    const ok = vi.fn<typeof fetch>(async () => new Response(null, { status: 204 }));
    await expect(deletePub("tok", "p1", ok)).resolves.toBeUndefined();
    expect(ok.mock.calls[0][1]?.method).toBe("DELETE");

    const denied = fakeFetch(403, { detail: "only whoever added a pub can remove it" });
    await expect(deletePub("tok", "p1", denied)).rejects.toMatchObject({
      status: 403,
      message: "only whoever added a pub can remove it",
    });
  });
});
