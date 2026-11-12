import { test } from "node:test";
import assert from "node:assert/strict";
import {
  normalizeDomains,
  blockRules,
  makeSession,
  sessionRecord,
  groupableTabs,
} from "./focus.js";
test("only domains accepted: no filter syntax, paths or code injection", () => {
  assert.deepEqual(normalizeDomains([" YouTube.com ", "youtube.com", ""]), [
    "youtube.com",
  ]);
  for (const domain of [
    "*",
    "https://youtube.com",
    "youtube.com/path",
    "||google.com^",
    "-evil.com",
    "javascript:alert(1)",
    "foo..com",
  ]) {
    assert.throws(() => normalizeDomains([domain]));
  }
  assert.throws(() => normalizeDomains(Array(101).fill("example.com")));
});
test("blocks only navigations on exact domain boundary", () => {
  assert.deepEqual(blockRules(["youtube.com"])[0].condition, {
    urlFilter: "||youtube.com^",
    resourceTypes: ["main_frame"],
  });
  assert.equal(blockRules(["a.com", "b.com"])[1].id, 2);
});
test("duration validated and deadline independent of tick rate", () => {
  for (const minutes of [0, -1, 181, 1.5, NaN])
    assert.throws(() => makeSession(minutes));
  const session = makeSession(25, 1_000);
  assert.equal(session.endsAt, 1_501_000);
  assert.equal(sessionRecord(session, session.endsAt + 100_000).duration, 25);
  assert.equal(
    sessionRecord(session, session.endsAt + 100_000).completed,
    true,
  );
  assert.equal(sessionRecord(session, 61_000, "cancelled").completed, false);
  assert.equal(sessionRecord(session, 61_000, "cancelled").duration, 1);
});
test("tab organization excludes pinned/internal tabs and singleton sites", () => {
  assert.deepEqual(
    groupableTabs([
      { id: 1, url: "https://www.github.com/a" },
      { id: 2, url: "https://github.com/b" },
      { id: 3, url: "https://github.com/c", pinned: true },
      { id: 4, url: "chrome://settings" },
      { id: 5, url: "https://example.com" },
      { id: 6 },
    ]),
    [["github.com", [1, 2]]],
  );
});
