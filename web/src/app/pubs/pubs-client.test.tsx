import { useAuth } from "@clerk/nextjs";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Pub } from "@/lib/api";

import { PubsClient } from "./pubs-client";

// jsdom can't draw tiles; pins become buttons so taps can be simulated.
vi.mock("./pub-map", () => ({
  PubMap: ({ pubs, onSelect }: { pubs: Pub[]; onSelect: (id: string) => void }) => (
    <div aria-label="Map of pubs">
      {pubs.map((p) => (
        <button key={p.id} type="button" onClick={() => onSelect(p.id)}>
          pin: {p.name}
        </button>
      ))}
    </div>
  ),
}));

function pub(id: string, name: string, overrides: Partial<Pub> = {}): Pub {
  return {
    id,
    name,
    address: null,
    lat: 51.5,
    lng: -0.1,
    osm_ref: `node/${id}`,
    icon: null,
    added_by_name: "Jasper",
    deletable: false,
    created_at: "2026-12-01T00:00:00Z",
    ratings: [],
    ...overrides,
  };
}

const mayflower = pub("1", "The Mayflower", {
  deletable: true,
  ratings: [
    {
      rater_name: "Her",
      scores: { beer: 5, aesthetic: 5 },
      note: "river!",
      mine: false,
      updated_at: "2026-12-02T00:00:00Z",
    },
  ],
});
const grapes = pub("2", "The Grapes", {
  ratings: [
    {
      rater_name: "Her",
      scores: { beer: 3, aesthetic: 2 },
      note: null,
      mine: false,
      updated_at: "2026-12-02T00:00:00Z",
    },
  ],
});
const unrated = pub("3", "Unrated Arms");

type Route = (url: string, init?: RequestInit) => Response | undefined;

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status });
}

const fetchMock = vi.fn<typeof fetch>();
const getToken = vi.fn(async (): Promise<string | null> => "test-token");

function routes(...handlers: Route[]) {
  fetchMock.mockImplementation(async (input, init) => {
    const url = String(input);
    for (const handle of handlers) {
      const res = handle(url, init);
      if (res) return res;
    }
    throw new Error(`unexpected fetch ${init?.method ?? "GET"} ${url}`);
  });
}

const listing =
  (pubs: Pub[]): Route =>
  (url, init) =>
    url === "/api/pubs" && (init?.method ?? "GET") === "GET" ? json(200, { pubs }) : undefined;

function calls(method: string, prefix: string) {
  return fetchMock.mock.calls.filter(
    ([url, init]) => String(url).startsWith(prefix) && (init?.method ?? "GET") === method,
  );
}

function signedIn(yes: boolean) {
  vi.mocked(useAuth).mockReturnValue({
    isLoaded: true,
    isSignedIn: yes,
    userId: yes ? "user_test" : null,
    getToken,
  } as unknown as ReturnType<typeof useAuth>);
}

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset();
  getToken.mockClear();
  signedIn(true);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

async function renderLoaded(pubs: Pub[] = [mayflower, grapes, unrated], ...extra: Route[]) {
  routes(listing(pubs), ...extra);
  render(<PubsClient />);
  await screen.findByText(
    `${pubs.length} pubs · ${pubs.filter((p) => p.ratings.length).length} rated`,
  );
}

describe("loading", () => {
  it.each([
    ["signed in", true, "Bearer test-token"],
    ["signed out", false, undefined],
  ])("lists pubs when %s", async (_, isIn, header) => {
    signedIn(isIn);
    await renderLoaded();

    const [[, init]] = calls("GET", "/api/pubs");
    expect((init?.headers as Record<string, string>).Authorization).toBe(header);
    expect(screen.getByText("Top: The Mayflower (5.0)")).toBeInTheDocument();
  });

  it("shows a load error", async () => {
    routes(() => json(503, { detail: "DATABASE_URL is not configured" }));
    render(<PubsClient />);
    expect(await screen.findByRole("alert")).toHaveTextContent("DATABASE_URL is not configured");
  });
});

describe("table", () => {
  function names() {
    return screen
      .getAllByRole("row")
      .slice(1)
      .map((row) => within(row).getByText(/^The|^Unrated/).textContent);
  }

  it.each([
    ["score", ["The Mayflower", "The Grapes", "Unrated Arms"]],
    ["aesthetic", ["The Mayflower", "The Grapes", "Unrated Arms"]],
    ["newest", ["The Mayflower", "The Grapes", "Unrated Arms"]],
  ])("ranks by %s, unrated last", async (sort, expected) => {
    await renderLoaded();
    await userEvent.click(screen.getByRole("button", { name: "Table" }));
    await userEvent.selectOptions(screen.getByRole("combobox"), sort);
    expect(names()).toEqual(expected);
  });

  it("sorts from a column header", async () => {
    await renderLoaded();
    await userEvent.click(screen.getByRole("button", { name: "Table" }));
    const header = screen.getByRole("columnheader", { name: "Toilets" });
    expect(header).not.toHaveAttribute("aria-sort");
    await userEvent.click(within(header).getByRole("button"));
    expect(header).toHaveAttribute("aria-sort", "descending");
    expect(screen.getByRole("combobox")).toHaveValue("toilets");
  });

  it("keeps the columns in the same order whatever the sort", async () => {
    await renderLoaded();
    await userEvent.click(screen.getByRole("button", { name: "Table" }));
    const headers = () => screen.getAllByRole("columnheader").map((th) => th.textContent);
    const before = headers();
    await userEvent.selectOptions(screen.getByRole("combobox"), "staff");
    expect(headers()).toEqual(before);
  });

  it("opens a pub from its row", async () => {
    await renderLoaded();
    await userEvent.click(screen.getByRole("button", { name: "Table" }));
    await userEvent.click(screen.getByText("The Grapes"));
    expect(screen.getByRole("dialog", { name: "The Grapes" })).toBeInTheDocument();
  });
});

describe("pub sheet", () => {
  it("shows the score, each rating and a sign-in prompt when signed out", async () => {
    signedIn(false);
    await renderLoaded();
    await userEvent.click(screen.getByRole("button", { name: "pin: The Mayflower" }));

    const sheet = screen.getByRole("dialog", { name: "The Mayflower" });
    expect(within(sheet).getByTestId("pub-score")).toHaveTextContent("5.0");
    expect(within(sheet).getByText("river!")).toBeInTheDocument();
    expect(within(sheet).getByRole("button", { name: "Sign in to rate" })).toBeInTheDocument();
    expect(within(sheet).queryByRole("button", { name: "Change icon" })).not.toBeInTheDocument();
    expect(within(sheet).queryByRole("form", { name: "Your rating" })).not.toBeInTheDocument();
  });

  it("closes", async () => {
    await renderLoaded();
    await userEvent.click(screen.getByRole("button", { name: "pin: The Grapes" }));
    await userEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("saves my scores and note, and clears a category", async () => {
    const rated = pub("3", "Unrated Arms", {
      ratings: [
        { rater_name: "Me", scores: { beer: 7.5 }, note: "ok", mine: true, updated_at: "x" },
      ],
    });
    await renderLoaded(undefined, (url, init) =>
      url === "/api/pubs/3/rating" && init?.method === "PUT" ? json(200, rated) : undefined,
    );
    await userEvent.click(screen.getByRole("button", { name: "pin: Unrated Arms" }));

    const save = screen.getByRole("button", { name: "Save rating" });
    expect(save).toBeDisabled();
    fireEvent.change(screen.getByRole("slider", { name: "Beer choice" }), {
      target: { value: "7.5" },
    });
    // a tap on the resting thumb counts as a score
    await userEvent.click(screen.getByRole("slider", { name: "Toilets" }));
    expect(screen.getByText("5.5/10")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Clear Toilets" }));
    await userEvent.type(screen.getByRole("textbox"), "  ok  ");
    await userEvent.click(save);

    expect(await screen.findByText("Saved. Cheers!")).toBeInTheDocument();
    const [[, init]] = calls("PUT", "/api/pubs/3/rating");
    expect(init?.headers).toMatchObject({ Authorization: "Bearer test-token" });
    expect(JSON.parse(String(init?.body))).toEqual({ scores: { beer: 7.5 }, note: "ok" });
    expect(screen.getByText("Me (you)")).toBeInTheDocument();
    expect(screen.getByText("3 pubs · 3 rated")).toBeInTheDocument();
  });

  it("prefills my existing rating", async () => {
    const mine = pub("9", "Mine", {
      ratings: [
        { rater_name: "Me", scores: { aesthetic: 6.5 }, note: "cosy", mine: true, updated_at: "x" },
      ],
    });
    await renderLoaded([mine]);
    await userEvent.click(screen.getByRole("button", { name: "pin: Mine" }));
    expect(screen.getByRole("slider", { name: "Aesthetic" })).toHaveValue("6.5");
    expect(screen.getByRole("textbox")).toHaveValue("cosy");
  });

  it.each([
    ["saves the picked icon and closes the picker", 200, false],
    ["keeps the picker open and says why when it fails", 503, true],
  ])("%s", async (_, code, stillOpen) => {
    await renderLoaded(undefined, (url, init) =>
      url === "/api/pubs/2/icon" && init?.method === "PUT"
        ? json(code, code === 200 ? { ...grapes, icon: "pie" } : { detail: "db down" })
        : undefined,
    );
    await userEvent.click(screen.getByRole("button", { name: "pin: The Grapes" }));
    await userEvent.click(screen.getByRole("button", { name: "Change icon" }));
    expect(screen.getByRole("button", { name: "wine" })).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(screen.getByRole("button", { name: "pie" }));

    const [[, init]] = calls("PUT", "/api/pubs/2/icon");
    expect(JSON.parse(String(init?.body))).toEqual({ icon: "pie" });
    if (stillOpen) {
      expect(await screen.findByRole("alert")).toHaveTextContent("db down");
    } else {
      await waitFor(() =>
        expect(screen.queryByRole("group", { name: "Pick an icon" })).not.toBeInTheDocument(),
      );
      await userEvent.click(screen.getByRole("button", { name: "Change icon" }));
      expect(screen.getByRole("button", { name: "pie" })).toHaveAttribute("aria-pressed", "true");
    }
  });

  it("removes a pub I added after confirming", async () => {
    await renderLoaded(undefined, (url, init) =>
      url === "/api/pubs/1" && init?.method === "DELETE"
        ? new Response(null, { status: 204 })
        : undefined,
    );
    await userEvent.click(screen.getByRole("button", { name: "pin: The Mayflower" }));
    await userEvent.click(screen.getByRole("button", { name: "Remove pub..." }));
    await userEvent.click(screen.getByRole("button", { name: "Remove" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.queryByRole("button", { name: "pin: The Mayflower" })).not.toBeInTheDocument();
  });

  it("only offers removal on my own pubs", async () => {
    await renderLoaded();
    await userEvent.click(screen.getByRole("button", { name: "pin: The Grapes" }));
    expect(screen.queryByRole("button", { name: "Remove pub..." })).not.toBeInTheDocument();
  });
});

describe("adding a pub", () => {
  const prospect = {
    osm_type: "node",
    osm_id: 77,
    lat: "51.507",
    lon: "-0.051",
    name: "The Prospect of Whitby",
    category: "amenity",
    type: "pub",
    address: { house_number: "57", road: "Wapping Wall" },
  };
  const created = pub("77", "The Prospect of Whitby", { address: "57 Wapping Wall" });

  const nominatim =
    (results: unknown[]): Route =>
    (url) =>
      url.startsWith("https://nominatim.openstreetmap.org/") ? json(200, results) : undefined;
  const createRoute: Route = (url, init) =>
    url === "/api/pubs" && init?.method === "POST" ? json(201, created) : undefined;

  async function searchFor(query: string) {
    await userEvent.click(screen.getByRole("button", { name: "Add pub" }));
    await userEvent.type(screen.getByRole("searchbox", { name: "Pub name" }), query);
    await userEvent.click(screen.getByRole("button", { name: "Search" }));
  }

  it("searches OSM and adds the picked pub, then opens it", async () => {
    await renderLoaded(undefined, nominatim([prospect]), createRoute);
    await searchFor("prospect");
    await userEvent.click(await screen.findByRole("button", { name: /The Prospect of Whitby/ }));

    expect(await screen.findByRole("dialog", { name: "The Prospect of Whitby" })).toBeVisible();
    expect(screen.queryByRole("dialog", { name: "Add a pub" })).not.toBeInTheDocument();
    const [[, init]] = calls("POST", "/api/pubs");
    expect(JSON.parse(String(init?.body))).toEqual({
      osm_ref: "node/77",
      name: "The Prospect of Whitby",
      address: "57 Wapping Wall",
      lat: 51.507,
      lng: -0.051,
    });
  });

  it("opens the existing pub instead of adding a duplicate", async () => {
    const known = pub("77", "The Prospect of Whitby", { osm_ref: "node/77" });
    await renderLoaded([known], nominatim([prospect]));
    await searchFor("prospect");
    await userEvent.click(await screen.findByRole("button", { name: /already on the map/ }));

    expect(screen.getByRole("dialog", { name: "The Prospect of Whitby" })).toBeInTheDocument();
    expect(calls("POST", "/api/pubs")).toHaveLength(0);
  });

  it("says when the search finds nothing", async () => {
    await renderLoaded(undefined, nominatim([]));
    await searchFor("zzz");
    expect(await screen.findByText("No pubs found.")).toBeInTheDocument();
  });

  it("shows the server's error when adding fails", async () => {
    await renderLoaded(undefined, nominatim([prospect]), (url, init) =>
      url === "/api/pubs" && init?.method === "POST"
        ? json(409, { detail: "The Prospect of Whitby is already on the map" })
        : undefined,
    );
    await searchFor("prospect");
    await userEvent.click(await screen.findByRole("button", { name: /The Prospect of Whitby/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("already on the map");
  });

  describe("near me", () => {
    const overpass: Route = (url) =>
      url === "https://overpass-api.de/api/interpreter"
        ? json(200, {
            elements: [
              { type: "node", id: 5, lat: 51.5001, lon: -0.1, tags: { name: "Corner Pub" } },
            ],
          })
        : undefined;

    function stubLocation(result: "ok" | "denied") {
      vi.stubGlobal("navigator", {
        ...navigator,
        geolocation: {
          getCurrentPosition: (ok: PositionCallback, fail: PositionErrorCallback) =>
            result === "ok"
              ? ok({ coords: { latitude: 51.5, longitude: -0.1 } } as GeolocationPosition)
              : fail({ code: 1, PERMISSION_DENIED: 1 } as GeolocationPositionError),
        },
      });
    }

    it("lists pubs around me with distances", async () => {
      stubLocation("ok");
      await renderLoaded(undefined, overpass);
      await userEvent.click(screen.getByRole("button", { name: "Add pub" }));
      await userEvent.click(screen.getByRole("button", { name: /I'm here/ }));

      const result = await screen.findByRole("button", { name: /Corner Pub/ });
      expect(result).toHaveTextContent("10 m");
    });

    it("adds an unlisted pub where I'm stood", async () => {
      stubLocation("ok");
      await renderLoaded(undefined, overpass, createRoute);
      await userEvent.click(screen.getByRole("button", { name: "Add pub" }));
      await userEvent.click(screen.getByRole("button", { name: /I'm here/ }));
      await screen.findByRole("button", { name: /Corner Pub/ });
      await userEvent.type(screen.getByRole("searchbox"), "Pop-up Bar");
      await userEvent.click(screen.getByRole("button", { name: /Add “Pop-up Bar” here/ }));

      await screen.findByRole("dialog", { name: "The Prospect of Whitby" });
      const [[, init]] = calls("POST", "/api/pubs");
      expect(JSON.parse(String(init?.body))).toEqual({
        name: "Pop-up Bar",
        address: null,
        lat: 51.5,
        lng: -0.1,
        osm_ref: null,
      });
    });

    it("explains a blocked location", async () => {
      stubLocation("denied");
      await renderLoaded();
      await userEvent.click(screen.getByRole("button", { name: "Add pub" }));
      await userEvent.click(screen.getByRole("button", { name: /I'm here/ }));
      expect(await screen.findByRole("alert")).toHaveTextContent("Location is blocked");
    });
  });
});
