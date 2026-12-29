import { test } from "node:test";
import assert from "node:assert/strict";
import { ANCHOR, BOUNDS, HUB, POND } from "../src/festival/layout.ts";
import {
  DUCKLINGS, ENVELOPES, FLOWERS, PLACES, QUESTS, allDone, collect, direction, freshExplore, nearestLeft, parseExplore, placeAt, progress,
} from "../src/festival/quests.ts";

test("quests: each item counts once, the reward once, all four make allDone", () => {
  const s = freshExplore();
  assert.equal(collect(s, "envelopes", "nope"), null);
  for (const [i, e] of ENVELOPES.entries()) {
    const r = collect(s, "envelopes", e.id)!;
    assert.equal(r.count, i + 1);
    assert.equal(r.finished, i === ENVELOPES.length - 1);
    assert.equal(collect(s, "envelopes", e.id), null);
  }
  assert.deepEqual(s.done, ["envelopes"]);
  for (const d of DUCKLINGS) collect(s, "ducks", d.id);
  for (const f of FLOWERS) collect(s, "flowers", f.id);
  assert.equal(allDone(s), false);
  for (const p of PLACES) collect(s, "places", p.id);
  assert.equal(allDone(s), true);
  for (const q of QUESTS) assert.equal(progress(s, q.id), q.total);
});

test("quests: a stored save is validated (unknown ids, junk, bad JSON)", () => {
  assert.deepEqual(parseExplore(null), freshExplore());
  assert.deepEqual(parseExplore("{not json"), freshExplore());
  const s = parseExplore(JSON.stringify({ envelopes: ["e1", "e1", "zz", 3], ducks: "d1", places: ["woods"], done: ["places", "bogus"] }));
  assert.deepEqual(s.envelopes, ["e1"]);
  assert.deepEqual(s.ducks, []);
  assert.deepEqual(s.places, ["woods"]);
  assert.deepEqual(s.done, ["places"]);
});

test("quests: things lie inside the field, off the activities, and not in the hub or the pond", () => {
  const pts = [...ENVELOPES, ...FLOWERS, ...DUCKLINGS].map((i) => [i.id, i.at] as const);
  const ids = new Set(pts.map(([id]) => id));
  assert.equal(ids.size, pts.length, "ids are unique");
  for (const [id, [x, z]] of pts) {
    assert.ok(x > BOUNDS.minX + 1 && x < BOUNDS.maxX - 1 && z < BOUNDS.maxZ - 0.5, `${id} in bounds`);
    assert.ok(Math.hypot(x - HUB.c[0], z - HUB.c[1]) > HUB.r, `${id} off the hub`);
    assert.ok(Math.hypot(x - POND.c[0], z - POND.c[1]) > POND.r + 1, `${id} off the pond`);
    for (const [a, [ax, az]] of Object.entries(ANCHOR)) assert.ok(Math.hypot(x - ax, z - az) > 3, `${id} clear of ${a}`);
  }
  // the places do not overlap each other
  for (const a of PLACES) for (const b of PLACES) if (a !== b) assert.ok(Math.hypot(a.c[0] - b.c[0], a.c[1] - b.c[1]) > a.r + b.r, `${a.id}/${b.id}`);
  assert.equal(placeAt(PLACES[0].c[0], PLACES[0].c[1])?.id, PLACES[0].id);
  assert.equal(placeAt(0, -26), null);
});

test("quests: the campfire's hint names the nearest thing left and the way to it (river to the north)", () => {
  assert.equal(direction([0, 0], [10, 0]), "east");
  assert.equal(direction([0, 0], [0, -10]), "north");
  assert.equal(direction([0, 0], [-10, 10]), "southwest");
  const s = freshExplore();
  const e = ENVELOPES[0];
  assert.equal(nearestLeft(s, e.at)?.q, "envelopes");
  collect(s, "envelopes", e.id);
  assert.notDeepEqual(nearestLeft(s, e.at)?.at, e.at);
  // a duckling in tow is not "left"
  const d = DUCKLINGS[0];
  const n = nearestLeft(s, d.at, [d.id]);
  assert.ok(!(n?.q === "ducks" && n.at === d.at));
});
