// Phases 3 and 4 logic tests: the eight activities after the slice, the lion parade, the pot, the secret, and a whole
// night that completes all 14 stamps (GDD v2 roadmap: "12/14 independently, no P0 regression", then "14/14").
import { test } from "node:test";
import assert from "node:assert/strict";
import { ACTIVITIES, NIGHT } from "../src/festival/data.ts";
import { fresh, TOTAL } from "../src/festival/save.ts";
import { record } from "../src/festival/journal.ts";
import { createNight } from "../src/festival/night.ts";
import { createActivityHost } from "../src/festival/activity.ts";
import { cueKit, dragKit } from "../src/festival/kits.ts";
import { release } from "../src/festival/lantern.ts";
import {
  BRANCH_SPOTS, CONSTELLATIONS, LION, LION_ROUTE, RING_PEGS, WORDS, WRAP_ORDER, WRAP_SQUARE, WRAP_TIES, brushGuide, drumChart,
  lionAt, lionPace, lotoCall, lotoKinh, lotoMark, lotoRound, lotoScore, lotoState, nextConstellation, placeBlossom, ringLanding,
  ringScoreAt, secretCarpOk, skyStars, wrapAdd, wrapNext, wrapState,
} from "../src/festival/rules.ts";

const trace = (guide: [number, number][], steps = 200) => {
  const k = dragKit(guide, { tol: 0.04 });
  k.start(guide[0]);
  for (let i = 1; i < guide.length; i++) for (let s = 1; s <= steps / guide.length; s++) {
    const u = s / (steps / guide.length), a = guide[i - 1], b = guide[i];
    k.move([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]);
  }
  k.end();
  return k;
};

test("every activity is live now", () => {
  assert.deepEqual(ACTIVITIES.filter((a) => a.status !== "live").map((a) => a.id), []);
});

test("A04 ring toss: ringers score their bottle, near misses lean for 5, wide misses 0; a full-power throw goes past the back", () => {
  for (const [i, g] of RING_PEGS.entries()) assert.deepEqual(ringScoreAt({ x: g.x, d: g.d }), { pts: g.pts, peg: i, ringer: true });
  assert.equal(ringScoreAt({ x: RING_PEGS[0].x + 0.1, d: RING_PEGS[0].d }).pts, 5);
  assert.equal(ringScoreAt({ x: 0.95, d: 0.1 }).pts, 0);
  assert.ok(ringLanding(0, 1, { x: 0, d: 0 }).d > RING_PEGS[5].d);
  // the best round (5 ringers on the back bottle) is 150; gold needs 90
  const gold = ACTIVITIES.find((a) => a.id === "A04")!.goldAt!;
  assert.ok(gold <= 150 && gold >= 60);
});

test("A11 drum: the chart is 22 cues over about 12 s; perfect play scores 100, no presses 0 and still completes", () => {
  const chart = drumChart();
  assert.equal(chart.length, 22);
  assert.ok(chart[chart.length - 1] < 14);
  const all = cueKit(chart); for (const t of chart) all.press(t); assert.equal(all.score(), 100);
  const none = cueKit(chart); none.update(99); assert.equal(none.done, true); assert.equal(none.score(), 0);
});

test("A08 bánh chưng: fill in order (wrong items only counted), fold, two ties; the pot is ready by 23:45 at the latest", () => {
  const s = wrapState();
  assert.equal(wrapAdd(s, "thit"), false); assert.equal(s.mistakes, 1);
  for (const it of WRAP_ORDER) assert.ok(wrapAdd(s, it));
  assert.equal(s.stage, "fold");
  assert.ok(trace(WRAP_SQUARE).complete); wrapNext(s);
  for (const t of WRAP_TIES) { assert.ok(trace(t).complete); wrapNext(s); }
  assert.equal(s.stage, "done");
  // wrapped at 23:20: ready at 23:45 (not 23:50, when the clock is waiting at the pier)
  const save = fresh(), night = createNight(save);
  save.night.clockMin = 23 * 60 + 20; night.startBanhChung();
  assert.equal(night.banhChungReadyAt, NIGHT.hold);
  save.night.clockMin = NIGHT.hold; assert.equal(night.banhChungState(), "ready");
  assert.ok(night.takeBanhChung()); assert.equal(night.banhChungState(), "taken"); assert.equal(night.takeBanhChung(), false);
});

test("A09 the scholar's word: six words, each a traceable brush stroke; the part follows the choice", () => {
  assert.equal(WORDS.length, 6);
  const shapes = new Set(WORDS.map((w) => JSON.stringify(brushGuide(w.part).slice(8, 9))));
  assert.equal(shapes.size, 6);
  for (const w of WORDS) assert.ok(trace(brushGuide(w.part)).complete);
  const save = fresh();
  assert.equal(record(save, { activityId: "A09", runId: "x", outcome: "complete", completed: true, choice: "word.tam" }).newParts[0], "word.tam");
});

test("A13 stargazing: three constellations in turn, each joinable; the faint stars keep off them", () => {
  assert.equal(nextConstellation([]).id, CONSTELLATIONS[0].id);
  assert.equal(nextConstellation([CONSTELLATIONS[0].id]).id, CONSTELLATIONS[1].id);
  assert.ok(nextConstellation(CONSTELLATIONS.map((c) => c.id)));
  for (const c of CONSTELLATIONS) {
    assert.ok(trace(c.stars).complete, c.id);
    for (const f of skyStars(c.id)) for (const s of c.stars) assert.ok(Math.hypot(f.p[0] - s[0], f.p[1] - s[1]) >= 0.06);
  }
});

test("A06 lô tô: one row is always called in full; marking on time completes it (kinh), a missed call counts", () => {
  for (const seed of [1, 7, 42, 99]) {
    const r = lotoRound(seed), flat = r.card.flat();
    assert.equal(new Set(flat).size, 15);
    assert.ok(r.card.some((row) => row.every((n) => r.calls.includes(n))));
    const s = lotoState(r);
    let n: number | null;
    while ((n = lotoCall(s)) !== null) if (flat.includes(n)) assert.equal(lotoMark(s, n), "ok");
    assert.ok(lotoKinh(s)); assert.equal(lotoScore(s), 100);
  }
  const s = lotoState(lotoRound(5)), flat = s.round.card.flat();
  const first = lotoCall(s)!; const second = lotoCall(s)!;
  if (flat.includes(first)) { assert.equal(lotoMark(s, first), "late"); assert.equal(s.missed, 1); }
  assert.equal(lotoMark(s, flat.find((q) => !s.round.calls.includes(q)) ?? 0), "wrong");
  void second;
});

test("A15 the flower market: blossoms set on free buds in reach, one per bud", () => {
  const filled = BRANCH_SPOTS.map(() => false);
  assert.equal(placeBlossom(filled, [0.02, 0.02]), null);
  for (const [i, s] of BRANCH_SPOTS.entries()) assert.equal(placeBlossom(filled, [s[0] + 0.03, s[1]]), i);
  assert.equal(placeBlossom(filled, BRANCH_SPOTS[0]), null);
});

test("the lion parade: waits, walks its route 22:00–22:10 at a walking pace, performs, then rests in the yard", () => {
  assert.equal(lionAt(21 * 60).mode, "wait");
  assert.deepEqual([lionAt(21 * 60).x, lionAt(21 * 60).z], LION_ROUTE[0]);
  const mid = lionAt(22 * 60 + 5); assert.equal(mid.mode, "parade");
  const end = LION_ROUTE[LION_ROUTE.length - 1];
  assert.deepEqual([lionAt(LION.arrive).x, lionAt(LION.arrive).z], end);
  assert.equal(lionAt(22 * 60 + 20).mode, "perform");
  assert.equal(lionAt(23 * 60).mode, "rest");
  const pace = lionPace(); assert.ok(pace.speed > 0.6 && pace.speed < 1.6, `${pace.speed}`);
});

test("the secret: only in the quiet hour, only on the bridge top", () => {
  const b = { x: 62, z: -36 };
  assert.ok(!secretCarpOk(22 * 60 + 50, 62, -36, b));
  assert.ok(secretCarpOk(23 * 60 + 5, 62.5, -36.4, b));
  assert.ok(!secretCarpOk(23 * 60 + 5, 58, -36, b));
});

test("a whole night: all 14 stamps from one save, each activity independently, then the release", () => {
  const s = fresh(), night = createNight(s), host = createActivityHost(s);
  const extra: Record<string, object> = { A03: { score: 200 }, A04: { score: 95 }, A09: { choice: "word.an" }, A15: { choice: "offering.dao" }, A11: { score: 80 }, A06: { score: 60 } };
  for (const a of ACTIVITIES) {
    if (a.id === "A14") continue;
    const r = host.begin(a.id); assert.ok(r, a.id); host.play(r!);
    assert.ok(host.finish(r!, { outcome: "complete", completed: true, ...extra[a.id] })?.ok, a.id);
    host.exit(r!);
  }
  assert.equal(s.completedActivityIds.length, TOTAL - 1);
  while (night.tick({ dt: 30, atPier: true }).midnight === false && night.clock < NIGHT.midnight);
  const r = host.begin("A14")!; host.play(r); assert.ok(release(s, 1).ok); night.finishMidnight();
  host.finish(r, { outcome: "complete", completed: true }); host.exit(r);
  assert.equal(s.completedActivityIds.length, TOTAL);
  assert.ok(s.unlockedCosmetics.includes("cosmetic.postcard"));
  assert.ok(s.unlockedCosmetics.includes("cosmetic.duck-lantern-hat"));   // all five frames
  assert.ok(s.goldParts.includes("frame.carp") && s.goldParts.includes("frame.star"));
});
