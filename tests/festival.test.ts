// Phase 1 logic tests (GDD v2 QA05, QA24–QA27 and the save rules): run with `npm test` (node --test, type stripping).
import { test } from "node:test";
import assert from "node:assert/strict";
import { ACTIVITIES, NIGHT } from "../src/festival/data.ts";
import { createStore, fresh, migrate, TOTAL, KEY, KEY_V1, WISH_MAX, RELEASED_MAX } from "../src/festival/save.ts";
import { record, journalView } from "../src/festival/journal.ts";
import { equip, openTable, pips, release } from "../src/festival/lantern.ts";
import { createNight, formatClock } from "../src/festival/night.ts";
import { createActivityHost } from "../src/festival/activity.ts";
import { cueKit, dragKit, restKit, ringScore, throwKit } from "../src/festival/kits.ts";
import { createGround } from "../src/festival/ground.ts";
import { ANCHOR, CANAL, HILL, PIER, atPier } from "../src/festival/layout.ts";

const memory = () => { const m = new Map<string, string>(); return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) }; };
const bankZ = (x: number) => -54 + 1.5 * Math.sin(0.045 * x + 2.2) + 0.7 * Math.sin(0.11 * x + 0.7);   // riverside.ts

test("registry: 14 activities, A05 retired, A15 in, every part known, anchors for all", () => {
  assert.equal(TOTAL, 14);
  assert.ok(!ACTIVITIES.some((a) => (a.id as string) === "A05"));
  assert.ok(ACTIVITIES.some((a) => a.id === "A15"));
  for (const a of ACTIVITIES) assert.ok(ANCHOR[a.id], a.id);
});

test("save: fresh round-trips; corrupt and newer saves fall back with a backup", () => {
  const st = memory(), store = createStore(st);
  const s = fresh(); s.completedActivityIds.push("A01");
  assert.ok(store.write(s));
  assert.deepEqual(store.load().save, s);
  st.setItem(KEY, "{not json");
  assert.equal(store.load().notice, "corrupt");
  st.setItem(KEY, JSON.stringify({ schemaVersion: 9 }));
  const out = store.load();
  assert.equal(out.notice, "newer");
  assert.equal(st.getItem(`${KEY}.backup`), JSON.stringify({ schemaVersion: 9 }));
  assert.deepEqual(out.save, fresh());
});

test("save: no storage and a throwing storage still play (QA: private mode)", () => {
  assert.equal(createStore(null).load().notice, null);
  const bad = { getItem: () => { throw new Error("denied"); }, setItem: () => { throw new Error("denied"); }, removeItem: () => {} };
  const store = createStore(bad);
  assert.deepEqual(store.load().save, fresh());
  assert.equal(store.write(fresh()), false);
  assert.equal(store.available, false);
});

test("QA27: a v1 save with A05 migrates; A05 goes to legacy, the denominator stays 14", () => {
  const st = memory();
  st.setItem(KEY_V1, JSON.stringify({ schemaVersion: 1, completedActivityIds: ["A01", "A05", "A03", "A03", "A99"], bestScores: { A03: 120, A05: 3 }, wish: "Cả nhà khoẻ" }));
  const { save, notice } = createStore(st).load();
  assert.equal(notice, "migrated");
  assert.deepEqual(save.completedActivityIds, ["A01", "A03"]);
  assert.deepEqual(save.legacyActivityIds, ["A05"]);
  assert.equal(save.bestScores.A03, 120);
  assert.equal((save.bestScores as Record<string, number>).A05, undefined);
  assert.ok(save.unlockedParts.includes("frame.star"), "A03's part given for the stamp");
  assert.ok(save.unlockedParts.includes("wish.tag"), "a written wish gives the tag");
  assert.equal(journalView(save).length, 14);
});

test("save: invalid fields are repaired, wishes are cleaned and capped", () => {
  const { save } = migrate({ schemaVersion: 2, wish: "a\u0000b" + "x".repeat(300), lantern: { frame: "frame.star", word: "nope" }, settings: { quality: "ultra", audio: "yes" }, night: { clockMin: 5000 }, released: Array.from({ length: 12 }, (_, i) => ({ night: i })) });
  assert.equal([...save.wish!].length, WISH_MAX);
  assert.ok(!save.wish!.includes("\u0000"));
  assert.equal(save.lantern.frame, "frame.lotus", "a locked frame is not kept");
  assert.equal(save.lantern.word, null);
  assert.equal(save.settings.quality, "auto");
  assert.equal(save.settings.audio, true);
  assert.equal(save.night.clockMin, NIGHT.midnight);
  assert.equal(save.released.length, RELEASED_MAX);
});

test("QA05: a run's result is recorded once; late and repeated callbacks change nothing", () => {
  const s = fresh(), seen: string[] = [];
  const host = createActivityHost(s, { onResult: (r) => seen.push(r.runId) });
  const run = host.begin("A01")!;
  assert.ok(run);
  assert.equal(host.begin("A12"), null, "one activity at a time");
  host.play(run);
  assert.ok(host.finish(run, { outcome: "complete", completed: true })?.newlyDiscovered);
  assert.equal(host.finish(run, { outcome: "complete", completed: true }), null);
  host.exit(run);
  const again = host.begin("A01")!;
  host.play(again);
  const o = host.finish(again, { outcome: "complete", completed: true })!;
  assert.equal(o.newlyDiscovered, false);
  assert.equal(host.finish(run, { outcome: "complete", completed: true }), null, "an old run's late callback");
  assert.deepEqual(s.completedActivityIds, ["A01"]);
  assert.equal(seen.length, 2);
  assert.equal(host.begin("A02"), null, "planned activities do not open yet");
});

test("journal: cancel records nothing; score 0 completes; gold only at its threshold; choice required", () => {
  const s = fresh();
  assert.equal(record(s, { activityId: "A03", runId: "r", outcome: "cancel", completed: false }).ok, false);
  const zero = record(s, { activityId: "A03", runId: "r1", outcome: "complete", completed: true, score: 0 });
  assert.ok(zero.newlyDiscovered);
  assert.deepEqual(s.goldParts, []);
  record(s, { activityId: "A03", runId: "r2", outcome: "complete", completed: true, score: 260 });
  assert.deepEqual(s.goldParts, ["frame.star"]);
  assert.equal(s.bestScores.A03, 260);
  assert.equal(record(s, { activityId: "A09", runId: "r3", outcome: "complete", completed: true }).reason, "bad-choice");
  record(s, { activityId: "A09", runId: "r4", outcome: "complete", completed: true, choice: "word.an" });
  assert.ok(s.unlockedParts.includes("word.an") && !s.unlockedParts.includes("word.phuc"));
  assert.ok(s.unlockedCosmetics.includes("cosmetic.album") && s.unlockedCosmetics.includes("cosmetic.duck-hat") === false);
});

test("QA26: the table's draft is thrown away on cancel; only unlocked parts equip", () => {
  const s = fresh(); s.unlockedParts.push("frame.star", "word.phuc", "wish.tag");
  const before = structuredClone(s);
  const table = openTable(s);
  assert.ok(table.equip("frame.star"));
  assert.ok(table.equip("word.phuc"));
  assert.equal(table.equip("frame.carp"), false, "locked");
  assert.equal(table.equip("wish.tag"), false, "no wish written yet");
  table.cancel();
  assert.deepEqual(s, before);
  table.equip("frame.star"); table.undo();
  assert.equal(table.draft.frame, "frame.lotus");
  table.equip("frame.star"); table.commit();
  assert.equal(s.lantern.frame, "frame.star");
  assert.deepEqual(pips(s.lantern), { frame: true, offering: false, message: false, light: false });
  assert.equal(equip(s, s.lantern, "nope"), null);
});

test("QA25: nine nights of releases keep 7 on the river and 9 in the album; once per night", () => {
  const s = fresh(), night = createNight(s);
  for (let i = 0; i < 9; i++) {
    const r = release(s, i);
    assert.ok(r.ok);
    assert.equal(r.firstEver, i === 0);
    assert.equal(release(s, i).ok, false, "twice in one night");
    night.finishMidnight(); night.nextNight();
  }
  assert.equal(s.released.length, RELEASED_MAX);
  assert.equal(s.album.filter((a) => a.kind === "lantern").length, 9);
  assert.equal(s.night.index, 10);
  assert.ok(s.unlockedCosmetics.includes("cosmetic.frame-giaothua"));
});

test("night: 36 real minutes; holds at 23:45 until the pier; events fire once; skip marks what it jumps", () => {
  const s = fresh(), night = createNight(s);
  assert.equal(night.label, "21:00");
  let t = 0, events: string[] = [], midnight = false, held = 0;
  while (t < 36 * 60 + 1) { const o = night.tick({ dt: 1, atPier: false }); events.push(...o.events); if (o.holding) held++; t++; }
  assert.equal(night.label, "23:45", "held without the player at the pier");
  assert.ok(held > 0);
  assert.equal(new Set(events).size, events.length);
  assert.ok(events.includes("lion-parade") && events.includes("gather"));
  for (let i = 0; i < 200 && !midnight; i++) midnight = night.tick({ dt: 1, atPier: true }).midnight;
  assert.ok(midnight);
  assert.equal(night.label, "00:00");
  // a new night: skip from 22:00 to 23:55, the skipped events are not played
  night.finishMidnight(); night.nextNight();
  assert.equal(night.canSkip, false);
  while (night.clock < NIGHT.skipFrom) night.tick({ dt: 1, atPier: false });
  assert.ok(night.skip());
  assert.equal(formatClock(night.clock), "23:55");
  assert.deepEqual(night.tick({ dt: 0.1, atPier: true }).events, []);
  // the slow and stopped clock
  s.settings.clockSpeed = "stop"; const c = night.clock; night.tick({ dt: 10, atPier: true }); assert.equal(night.clock, c);
});

test("night: real time from 21:00 to 23:45 is 33 minutes at normal speed", () => {
  const s = fresh(), night = createNight(s);
  let t = 0;
  while (night.clock < NIGHT.hold) { night.tick({ dt: 0.5, atPier: true }); t += 0.5; }
  assert.ok(Math.abs(t - 33 * 60) <= 1, String(t));
});

test("bánh chưng: 30 night minutes; wrapped after 23:30 it is ready at once", () => {
  const s = fresh(), night = createNight(s);
  assert.equal(night.startBanhChung(), "boiling");
  while (night.clock < NIGHT.start + 29) night.tick({ dt: 1, atPier: true });
  assert.equal(night.banhChungState(), "boiling");
  while (night.clock < NIGHT.start + 30) night.tick({ dt: 1, atPier: true });
  assert.equal(night.banhChungState(), "ready");
  while (night.clock < NIGHT.banhChungSwapAfter) night.tick({ dt: 5, atPier: true });
  assert.equal(night.startBanhChung(), "ready");
});

test("kits: throw, cue, drag and rest complete without precision; assist widens", () => {
  const th = throwKit(); th.setAim(0, 0); th.press(); th.update(1.4);
  const shot = th.release()!;
  assert.ok(shot.power > 0.99);
  assert.equal(ringScore(shot.x, shot.y), 50);
  assert.equal(ringScore(2, 0), 0);
  const chart = [1, 2, 3, 4];
  const cue = cueKit(chart);
  assert.equal(cue.press(1.0), "perfect");
  assert.equal(cue.press(2.1), "good");
  assert.equal(cue.press(2.6), null);
  cue.update(10);
  assert.ok(cue.done);
  assert.deepEqual(cue.tally, { perfect: 1, good: 1, miss: 2 });
  const assisted = cueKit(chart, { assist: true });
  assert.equal(assisted.press(1.2), "good", "inside the wider window");
  const line: [number, number][] = [[0, 0], [1, 0]];
  const d = dragKit(line);
  d.start([0, 0]); for (let x = 0; x <= 1; x += 0.02) d.move([x, 0.03]); d.end();
  assert.ok(d.complete);
  assert.ok(d.score() > 90);
  const wobbly = dragKit(line); wobbly.start([0, 0.5]); wobbly.move([1, 0.5]); wobbly.end();
  assert.equal(wobbly.complete, false);
  const rest = restKit(3); rest.start(); rest.update(2); rest.cancel(); rest.start(); assert.equal(rest.update(2.9), false); assert.ok(rest.update(0.2)); assert.ok(rest.done);
});

test("ground: the pier is walkable and raised, the river and the canal are not, the hill and footbridge rise", () => {
  const g = createGround(bankZ);
  const [px, pz] = g.constrain(0, bankZ(0) - 8);
  assert.equal(px, 0); assert.ok(pz < bankZ(0) - 7, "on the deck");
  assert.ok(Math.abs(g.y(0, bankZ(0) - 6) - PIER.top) < 1e-9);
  assert.ok(g.onPier(0, bankZ(0) - 6) && atPier(0, bankZ(0) - 6, bankZ));
  const [, endZ] = g.constrain(0, bankZ(0) - 40);
  assert.ok(Math.abs(endZ - (bankZ(0) - PIER.length + 0.28)) < 1e-9, "not off the end");
  const [, rz] = g.constrain(20, bankZ(20) - 3);
  assert.ok(rz >= bankZ(20) + 0.7 - 1e-9, "the river beside the pier");
  // the canal: into the water is pushed out; the footbridge and the promenade bridge are walkable
  const mid = (CANAL.x0 + CANAL.x1) / 2;
  const [cx, cz] = g.constrain(mid, -30);
  assert.ok(!g.inCanal(cx, cz) && (cx <= CANAL.x0 || cx >= CANAL.x1 || cz >= CANAL.south || Math.abs(cz - CANAL.bridgeZ) <= CANAL.bridgeHalf));
  assert.deepEqual(g.constrain(mid, CANAL.bridgeZ), [mid, CANAL.bridgeZ]);
  assert.ok(g.y(mid, CANAL.bridgeZ) > 0.6);
  const onPromBridge = bankZ(mid) + 3;
  assert.deepEqual(g.constrain(mid, onPromBridge), [mid, onPromBridge]);
  assert.ok(Math.abs(g.y(HILL.c[0], HILL.c[1]) - HILL.top) < 1e-9);
  assert.equal(g.y(0, -20), 0);
  // walking across the canal from the west wall never ends up in the water
  for (let z = -47; z <= -25; z += 0.5) for (let x = CANAL.x0 - 1; x <= CANAL.x1 + 1; x += 0.5) {
    const [qx, qz] = g.constrain(x, z);
    assert.ok(!g.inCanal(qx, qz), `${x},${z} → ${qx},${qz}`);
  }
});

// ------------------------------------------------------------ phase 2: the P0 slice
import { DARTS, DART_RINGS, DISHES, dartLanding, dartScore, dartSway, hangWish, hintFor, moodAt, taste } from "../src/festival/slice.ts";

test("A03 darts: a full-power throw at the bull scores 50; five bulls reach gold; a weak throw drops; any score completes", () => {
  const still = { x: 0, y: 0 };
  assert.equal(dartScore(dartLanding({ x: 0, y: 0 }, 1, still)), 50);
  assert.equal(DARTS.count * DART_RINGS[0][1], 250);
  const gold = ACTIVITIES.find((a) => a.id === "A03")!.goldAt!;
  assert.ok(gold <= DARTS.count * DART_RINGS[0][1] && gold > DARTS.count * DART_RINGS[1][1], "gold needs some bulls");
  const weak = dartLanding({ x: 0, y: 0 }, 0, still);
  assert.ok(weak.y > 0.5 && dartScore(weak) <= 20);
  assert.ok(Math.abs(dartLanding({ x: 0, y: 0 }, 0, still, true).y) < weak.y, "assist drops less");
  assert.ok(Math.hypot(dartSway(1.3, true).x, dartSway(1.3, true).y) < Math.hypot(dartSway(1.3).x, dartSway(1.3).y));
  const s = fresh();
  assert.ok(record(s, { activityId: "A03", runId: "a", outcome: "complete", completed: true, score: 0 }).newParts.includes("frame.star"));
});

test("A07 tasting: each dish once; the first completes A07 and gives the offering", () => {
  const s = fresh();
  assert.deepEqual(taste(s, DISHES[0].id), { isNew: true, count: 1 });
  assert.deepEqual(taste(s, DISHES[0].id), { isNew: false, count: 1 });
  assert.equal(taste(s, "nope").count, 1);
  assert.ok(record(s, { activityId: "A07", runId: "b", outcome: "complete", completed: true }).newParts.includes("offering.sweets"));
});

test("A10 wish: empty refused, cleaned and capped, then the tag equips", () => {
  const s = fresh();
  assert.equal(hangWish(s, "   "), null);
  assert.equal(hangWish(s, "  Cả nhà\nbình an  "), "Cả nhà bình an");
  assert.equal([...hangWish(s, "🌸".repeat(200))!].length, WISH_MAX);
  record(s, { activityId: "A10", runId: "c", outcome: "complete", completed: true });
  assert.ok(equip(s, s.lantern, "wish.tag"));
});

test("moods: festive until 23:00, quiet until midnight, then the new year", () => {
  assert.equal(moodAt(NIGHT.start, false), "festive");
  assert.equal(moodAt(23 * 60, false), "quiet");
  assert.equal(moodAt(NIGHT.midnight, false), "newyear");
  assert.equal(moodAt(NIGHT.start, true), "newyear");
});

test("Vịt's hints: frame, offering, wish, the table, light, what is left, the lion, skip, the pot, the pier, the next night", () => {
  const s = fresh();
  assert.match(hintFor(s), /darts/);
  record(s, { activityId: "A03", runId: "1", outcome: "complete", completed: true, score: 10 });
  assert.match(hintFor(s), /Star isn't on the lantern/);
  s.lantern.frame = "frame.star";
  assert.match(hintFor(s), /floating market/);
  record(s, { activityId: "A07", runId: "2", outcome: "complete", completed: true }); s.lantern.offering = "offering.sweets";
  assert.match(hintFor(s), /Wishing Tree/);
  hangWish(s, "An lành"); record(s, { activityId: "A10", runId: "3", outcome: "complete", completed: true });
  assert.match(hintFor(s), /Wish Tag isn't on the lantern/);
  s.lantern.wish = "wish.tag";
  assert.match(hintFor(s), /fireflies/);
  record(s, { activityId: "A02", runId: "4", outcome: "complete", completed: true }); s.lantern.light = "light.firefly";
  assert.match(hintFor(s), /Tết Journal: 9/);
  s.night.clockMin = 22 * 60 + 5; assert.match(hintFor(s), /lion parade/);
  for (const a of ["A01", "A04", "A06", "A08", "A09", "A11", "A12", "A13", "A15"]) s.completedActivityIds.push(a as never);
  s.night.clockMin = 21 * 60 + 30; assert.match(hintFor(s), /22:00/);
  s.night.clockMin = 22 * 60 + 10; assert.match(hintFor(s), /Skip to midnight/);
  s.banhChung = { state: "boiling", startClockMin: 21 * 60 + 30 }; assert.match(hintFor(s), /rice cake is ready/);
  s.banhChung = { state: "taken", startClockMin: 21 * 60 + 30 };
  s.night.clockMin = NIGHT.hold; assert.match(hintFor(s), /Go to the pier/);
  s.night.midnightDone = true; assert.match(hintFor(s), /New night/);
});

test("the slice's run: three slots filled from the P0 activities and released, all in one night", () => {
  const s = fresh(), night = createNight(s), host = createActivityHost(s);
  for (const [id, extra] of [["A01", {}], ["A03", { score: 120 }], ["A07", {}], ["A12", {}]] as const) {
    const r = host.begin(id)!; host.play(r); host.finish(r, { outcome: "complete", completed: true, ...extra }); host.exit(r);
  }
  hangWish(s, "Bình an"); { const r = host.begin("A10")!; host.play(r); host.finish(r, { outcome: "complete", completed: true }); host.exit(r); }
  const t = openTable(s); t.equip("frame.star"); t.equip("offering.sweets"); t.equip("wish.tag"); t.commit();
  assert.deepEqual(pips(s.lantern), { frame: true, offering: true, message: true, light: false });
  // play until 22:00, skip, wait on the pier: under 15 real minutes
  let real = 0;
  while (night.clock < NIGHT.skipFrom) { night.tick({ dt: 1, atPier: false }); real++; }
  assert.ok(night.skip());
  let mid = false; while (!mid) { mid = night.tick({ dt: 1, atPier: true }).midnight; real++; }
  assert.ok(real < 15 * 60, `${real}s`);
  const r = host.begin("A14")!; host.play(r);
  assert.ok(release(s, 1).ok); night.finishMidnight();
  host.finish(r, { outcome: "complete", completed: true }); host.exit(r);
  assert.equal(s.completedActivityIds.length, 6);
  assert.equal(s.released[0].wishText, "Bình an");
});
