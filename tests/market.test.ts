// The Tết market's layout (festival/marketLayout.ts): every stall beside its path, clear of every path, of the props
// already on the field and of the other stalls; its keeper inside its footprint; the browse spot on the path.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ANCHOR, AXIS, HUB, POND, HILL, RING, pathGraph, type XZ } from "../src/festival/layout.ts";
import { placeStalls, grounds, BROWSE, BROWSE_SPREAD, GAP, KINDS, type Place } from "../src/festival/marketLayout.ts";

const bankZ = (x: number) => -54 + 1.5 * Math.sin(0.045 * x + 2.2) + 0.7 * Math.sin(0.11 * x + 0.7);   // riverside.ts
const g = pathGraph(bankZ);
// stage.ts's path widths and strips (the promenade's links and the footbridge are not dirt paths)
const width = (k: string) => ["G-T", "G-F", "W-FB0", "FB1-A15", "RW-W", "RE-E"].includes(k) ? 2.5 : ["H-XW", "XW-W", "H-XE", "XE-E"].includes(k) ? 3 : RING.width;
const skip = new Set(["S-G", "G-RS", "RS-H", "H-HN", "HN-PM", "PM-Q", "Q-PIER", "RNW-PM", "RNE-PM", "FB0-FB1"]);
const strips: [XZ, XZ, number][] = [
  [[AXIS.x, AXIS.from], [AXIS.x, bankZ(AXIS.x) + 5.8], AXIS.width],
  ...g.e.filter(([a, b]) => !skip.has(`${a}-${b}`)).map(([a, b]) => [g.n[a], g.n[b], width(`${a}-${b}`)] as [XZ, XZ, number]),
  [HUB.c, HUB.c, HUB.r * 2], [ANCHOR.A11, ANCHOR.A11, 14],   // the plaza, the lion yard
];
const places = placeStalls(g.n, (a, b) => width(`${a}-${b}`));

const segDist = (p: XZ, a: XZ, b: XZ) => {
  const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz;
  const t = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l2)) : 0;
  return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dz * t);
};
/** Points round a stall's footprint (every 10 cm) and across it. */
const outline = (p: Place) => {
  const out: XZ[] = [], { w, f, b } = p.foot;
  for (let x = -w; x <= w + 1e-6; x += 0.1) for (const z of [-b, f]) out.push(p.toWorld(x, z));
  for (let z = -b; z <= f + 1e-6; z += 0.1) for (const x of [-w, w]) out.push(p.toWorld(x, z));
  return out;
};
const inside = (p: Place, q: XZ, pad = 0) => {
  const dx = q[0] - p.x, dz = q[1] - p.z, cy = Math.cos(p.yaw), sy = Math.sin(p.yaw);
  const lx = dx * cy - dz * sy, lz = dx * sy + dz * cy;   // the inverse of toWorld
  return Math.abs(lx) < p.foot.w - pad && lz < p.foot.f - pad && lz > -p.foot.b + pad;
};

test("market: fifteen stalls of all eleven kinds", () => {
  assert.equal(places.length, 15);
  assert.deepEqual(new Set(places.map((p) => p.kind)), new Set(Object.keys(KINDS)));
});

test("market: every stall stands clear of every path (0.4 m of grass at least), its front toward its own", () => {
  for (const p of places) {
    for (const [a, b, w] of strips) for (const q of outline(p)) assert.ok(segDist(q, a, b) >= w / 2 + 0.4, `${p.kind} at ${p.x.toFixed(1)},${p.z.toFixed(1)} is on the path ${a}-${b}`);
    const [ea, eb] = p.slot.edge, hw = width(`${ea}-${eb}`) / 2;
    assert.ok(Math.abs(segDist(p.front, g.n[ea], g.n[eb]) - (hw + (p.slot.gap ?? GAP) - BROWSE)) < 1e-6 && (p.slot.gap ?? GAP) - BROWSE >= 0.25, `${p.kind}: its browse spot is just off its path`);
    // its front faces the path: the browse spot is in front of it
    const toFront = [p.front[0] - p.x, p.front[1] - p.z];
    assert.ok(toFront[0] * Math.sin(p.yaw) + toFront[1] * Math.cos(p.yaw) > p.foot.f, `${p.kind} faces its path`);
  }
});

test("market: stalls clear of each other and of the props already on the field", () => {
  for (const p of places) for (const o of places) {
    if (o === p) continue;
    for (const q of outline(p)) assert.ok(!inside(o, q) && Math.min(...outline(o).map((r) => Math.hypot(r[0] - q[0], r[1] - q[1]))) > 1.0, `${p.kind} at ${p.x.toFixed(1)},${p.z.toFixed(1)} touches ${o.kind}`);
  }
  // [x, z, clearance]: activity spots and what stands there, the meadow's trees (their crowns), the lantern table, the
  // market's and flower market's stalls, the lô tô stage, the lion yard's rim of lanterns
  const props: [number, number, number][] = [
    [...ANCHOR.A09, 1.6], [...ANCHOR.A10, 1.6], [...ANCHOR.A08, 2.2], [ANCHOR.A08[0] + 3.4, ANCHOR.A08[1], 1.0], [...ANCHOR.A13, 0.5],
    [...HILL.c, HILL.r], [...POND.c, POND.r + 0.8], [-6, -23, 1.3], [...ANCHOR.A06, 5.5], [...ANCHOR.A11, 8.2], [...ANCHOR.A12, 1], [...ANCHOR.A15, 1.5],
    [-30, -16, 2.1], [-38, -27, 1.0], [-33, -39, 2.1], [-46, -20, 0.9], [31, -18, 1.0], [39, -30, 2.1], [34, -42, 0.9], [47, -24, 2.1],
    ...[-46, -40, -30].map((z) => [49, z, 2.2] as [number, number, number]), ...[-44, -40, -32, -28].map((z) => [75, z, 2.0] as [number, number, number]),
  ];
  // the ring's lantern posts: every 12 m on its inner side (stage.ts)
  for (const [a, b] of g.e) {
    const k = `${a}-${b}`;
    if (skip.has(k) || width(k) !== RING.width) continue;
    const A = g.n[a], B = g.n[b], len = Math.hypot(B[0] - A[0], B[1] - A[1]);
    if (len < 6) continue;
    for (let s = 6; s < len; s += 12) {
      const u = s / len, x = A[0] + (B[0] - A[0]) * u, z = A[1] + (B[1] - A[1]) * u;
      const nx = -(B[1] - A[1]) / len, nz = (B[0] - A[0]) / len, side = Math.sign((HUB.c[0] - x) * nx + (HUB.c[1] - z) * nz) || 1;
      props.push([x + nx * side * (RING.width / 2 + 0.5), z + nz * side * (RING.width / 2 + 0.5), 0.6]);
    }
  }
  for (const p of places) for (const [x, z, r] of props) {
    assert.ok(!inside(p, [x, z]), `${p.kind} at ${p.x.toFixed(1)},${p.z.toFixed(1)} stands over the prop at ${x},${z}`);
    for (const q of outline(p)) assert.ok(Math.hypot(q[0] - x, q[1] - z) >= r, `${p.kind} at ${p.x.toFixed(1)},${p.z.toFixed(1)} is ${Math.hypot(q[0] - x, q[1] - z).toFixed(2)} m from the prop at ${x},${z}`);
  }
});

test("market: each keeper inside its stall and its circles; the circles cover the footprint's corners", () => {
  for (const p of places) {
    assert.ok(inside(p, p.keeper, 0.2), `${p.kind}'s keeper is inside it`);
    assert.ok(p.circles.some((c) => Math.hypot(p.keeper[0] - c.x, p.keeper[1] - c.z) < c.r - 0.3), `${p.kind}'s keeper is within its circles`);
    for (const q of outline(p)) assert.ok(p.circles.some((c) => Math.hypot(q[0] - c.x, q[1] - c.z) <= c.r + 1e-6), `${p.kind}: its outline is covered`);
    // no circle reaches the browse spots (a browser stands 0.3 m clear of them)
    for (const off of [-BROWSE_SPREAD, 0, BROWSE_SPREAD]) {
      const f: XZ = [p.front[0] + p.along[0] * off, p.front[1] + p.along[1] * off];
      for (const c of p.circles) assert.ok(Math.hypot(f[0] - c.x, f[1] - c.z) > c.r + 0.3, `${p.kind}: its browse spot is clear`);
    }
  }
});

test("market: bare ground under every stall and in front of it, in a few segments", () => {
  const gs = grounds(places, g.n, (a, b) => width(`${a}-${b}`));
  assert.ok(gs.length <= 9, `${gs.length} ground segments`);
  for (const p of places) {
    // its footprint and its browse spots well inside one segment (its edge wanders by up to 0.25 m)
    const pts = [...outline(p), ...[-BROWSE_SPREAD, 0, BROWSE_SPREAD].map((o): XZ => [p.front[0] + p.along[0] * o, p.front[1] + p.along[1] * o])];
    assert.ok(gs.some(([ax, az, bx, bz, w]) => pts.every((q) => segDist(q, [ax, az], [bx, bz]) <= w / 2 - 0.25)), `${p.kind} at ${p.x.toFixed(1)},${p.z.toFixed(1)} stands on bare ground`);
  }
});
