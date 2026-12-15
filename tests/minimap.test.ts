import { test } from "node:test";
import assert from "node:assert/strict";
import { ACTIVITIES } from "../src/festival/data.ts";
import { ANCHOR, HILL } from "../src/festival/layout.ts";
import { edgeClamp, isMoment, mapSpots, spotAt, toMap, type SpotInput } from "../src/festival/mapSpots.ts";
import { DISHES } from "../src/festival/slice.ts";

const base: SpotInput = { clockMin: 21 * 60, midnightDone: false, completed: [], tasted: [], pot: "none", table: [-6, -23] };

test("minimap: a pin for every activity, each dish, the table and the fair's booths", () => {
  const s = mapSpots({ ...base, fair: [{ id: "sack", name: "Nhảy bao bố", at: [-62.5, -50], done: true }] });
  for (const a of ACTIVITIES) if (a.id !== "A07") assert.ok(s.some((p) => p.id === a.id), a.id);
  for (const d of DISHES) assert.ok(s.some((p) => p.id === `dish:${d.id}`), d.id);
  assert.ok(s.some((p) => p.id === "table"));
  assert.equal(s.find((p) => p.id === "fair:sack")!.state, "done");
  assert.equal(new Set(s.map((p) => p.id)).size, s.length, "no id twice");
  // where the prompt is: the booth for darts, the hill for the stars, in front of the pot for A08
  assert.deepEqual(spotAt("A03", { A03: [-22.5, -48] }), [-22.5, -48]);
  assert.deepEqual(spotAt("A13"), HILL.c);
  assert.deepEqual(spotAt("A08"), [ANCHOR.A08[0], ANCHOR.A08[1] + 2.2]);
});

test("minimap: done, now, open and later by the save and the clock", () => {
  const st = (over: Partial<SpotInput>, id: string) => mapSpots({ ...base, ...over }).find((p) => p.id === id)!.state;
  assert.equal(st({ completed: ["A09"] }, "A09"), "done");
  assert.equal(st({ tasted: ["banh-xeo"] }, "dish:banh-xeo"), "done");
  assert.equal(st({}, "A09"), "open");
  // the loto's calls, the lion's show in the yard, the quiet hour, the gathering at the pier
  assert.equal(st({ clockMin: 21 * 60 + 35 }, "A06"), "now");
  assert.equal(st({ clockMin: 22 * 60 }, "A06"), "open");
  assert.equal(st({ clockMin: 22 * 60 + 15 }, "A11"), "now");
  assert.equal(st({ clockMin: 22 * 60 + 40 }, "A11"), "open");
  assert.equal(st({ clockMin: 23 * 60 + 5 }, "A13"), "now");
  assert.equal(st({ clockMin: 22 * 60 }, "A14"), "later");
  assert.equal(st({ clockMin: 23 * 60 + 40 }, "A14"), "now");
  assert.equal(st({ clockMin: 23 * 60 + 40, completed: ["A14"] }, "A14"), "done");
  // the pot: boiling is "later", ready is its moment
  assert.equal(st({ pot: "boiling" }, "A08"), "later");
  assert.equal(st({ pot: "ready" }, "A08"), "now");
  assert.equal(isMoment("A11", 22 * 60 + 15, true), false, "after midnight nothing is timed");
});

test("minimap: projection north-up and pointers on the edge", () => {
  // 60 m across 180 px: 3 px a metre; +x right, -z (the river) up
  assert.deepEqual(toMap([10, -30], [0, -26], 3, 180, 180), [120, 78]);
  assert.equal(edgeClamp(100, 80, 180, 180, 9), null);
  const e = edgeClamp(400, 90, 180, 180, 9)!;
  assert.equal(e.x, 171); assert.equal(e.y, 90); assert.equal(e.a, 0);
  const u = edgeClamp(90, -500, 180, 180, 9)!;
  assert.equal(u.y, 9); assert.ok(Math.abs(u.a + Math.PI / 2) < 1e-9);
  const c = edgeClamp(-1000, -1000, 180, 180, 9)!;
  assert.ok(Math.abs(c.x - 9) < 1e-9 && Math.abs(c.y - 9) < 1e-9, "a corner stays in the frame");
});
