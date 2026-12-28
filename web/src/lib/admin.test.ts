import { expect, it } from "vitest";

import { isAdmin } from "./admin";

it.each([
  ["listed", "user_a", "user_a", true],
  ["one of several", "user_b", "user_a, user_b", true],
  ["not listed", "user_c", "user_a,user_b", false],
  ["only a prefix", "user_a", "user_ab", false],
  ["signed out", null, "user_a", false],
  ["signed out, none set", null, "", false],
  ["none set", "user_a", "", false],
])("isAdmin: %s", (_, userId, ids, expected) => {
  expect(isAdmin(userId, ids)).toBe(expected);
});
