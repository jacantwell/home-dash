import { useAuth } from "@clerk/nextjs";
import { auth } from "@clerk/nextjs/server";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Account } from "@/lib/api";

import { AccountsClient } from "./accounts-client";
import AdminPage from "./page";

vi.mock("@clerk/nextjs/server", () => ({ auth: vi.fn() }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("404");
  },
}));

const fetchMock = vi.fn<typeof fetch>();
const getToken = vi.fn(async () => "test-token");
const accounts: Account[] = [
  { id: "user_a", email: "a@example.com", clerk_name: "Ada L", name: "Ada" },
  { id: "user_b", email: "b@example.com", clerk_name: "", name: null },
];

function reply(status: number, body: unknown) {
  fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(body), { status }));
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.mocked(useAuth).mockReturnValue({ isLoaded: true, getToken } as unknown as ReturnType<
    typeof useAuth
  >);
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("ADMIN_USER_IDS", "user_admin");
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("page", () => {
  it.each([
    ["signed out", null],
    ["someone else", "user_b"],
  ])("is a 404 when %s", async (_, userId) => {
    vi.mocked(auth).mockResolvedValue({ userId } as never);
    await expect(AdminPage()).rejects.toThrow("404");
  });

  it("opens for the admin", async () => {
    vi.mocked(auth).mockResolvedValue({ userId: "user_admin" } as never);
    reply(200, { accounts });
    render(await AdminPage());
    expect(await screen.findByText("a@example.com")).toBeInTheDocument();
  });
});

describe("accounts", () => {
  it.each([
    ["sets a name", "b@example.com", "Big Dave", "Big Dave", "Saved", "2 accounts · 2 named"],
    ["clears a name", "a@example.com", "", null, "Cleared", "2 accounts · 0 named"],
  ])("%s", async (_, email, typed, saved, status, summary) => {
    reply(200, { accounts });
    render(<AccountsClient />);
    const input = await screen.findByRole("textbox", { name: `Name for ${email}` });
    await userEvent.clear(input);
    if (typed) await userEvent.type(input, typed);
    reply(200, { name: saved });
    await userEvent.type(input, "{Enter}");

    expect(await screen.findByText(status)).toBeInTheDocument();
    expect(screen.getByText(summary)).toBeInTheDocument();
    const [url, init] = fetchMock.mock.calls[1];
    const id = accounts.find((a) => a.email === email)?.id;
    expect(url).toBe(`/api/admin/accounts/${id}/name`);
    expect(init?.method).toBe("PUT");
    expect(JSON.parse(String(init?.body))).toEqual({ name: typed });
  });

  it("says why a save failed and keeps the text", async () => {
    reply(200, { accounts });
    render(<AccountsClient />);
    const input = await screen.findByRole("textbox", { name: "Name for b@example.com" });
    reply(503, { detail: "database is down" });
    await userEvent.type(input, "Dave{Enter}");
    expect(await screen.findByText("database is down")).toBeInTheDocument();
    expect(input).toHaveValue("Dave");
  });

  it("says why the list failed", async () => {
    reply(502, { detail: "could not list accounts" });
    render(<AccountsClient />);
    expect(await screen.findByRole("alert")).toHaveTextContent("could not list accounts");
  });
});
