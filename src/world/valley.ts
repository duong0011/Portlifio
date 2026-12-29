// Lays the village and its gardens round the festival: where the houses, trees, lamps, boulders and flowers stand. What
// stands inside the field keeps off the designed paths, the market's stalls, the hub, the pond, the hill and the canal
// (the festival's own pure layout data), and hands back what blocks the player.
import type { Scene } from "@babylonjs/core/scene";
import type { Camera } from "@babylonjs/core/Cameras/camera";
import { Matrix } from "@babylonjs/core/Maths/math.vector";
import type { Geo } from "./riverside";
import type { FieldLight } from "./fieldLight";
import { boulder, house, postLantern, stoneLantern, tripleLamp } from "./village";
import { BLOOM, LEAF, type Foliage, type Plant } from "./foliage";
import { createMountains, landY } from "./mountains";
import { CANAL, HILL, HUB, POND, pathGraph } from "../festival/layout.ts";
import { placeStalls } from "../festival/marketLayout.ts";
import { endThing, startThing } from "./things.ts";

type Block = { x: number; z: number; r: number };
/** Houses by the paths: [x, z, yaw, width, depth, floors]. */
const NEAR: [number, number, number, number, number, number][] = [
  [-19.5, -42.4, 0.12, 8.4, 5, 2], [20.5, -42.6, -0.12, 8.4, 5, 2],
  [-83, -17, 1.35, 9, 6, 2], [80, -17, -1.4, 9, 6, 2],
];
export function dressValley(scene: Scene, camera: Camera, light: FieldLight, props: Geo, lights: Geo, plants: Foliage, bankZ: (x: number) => number, farZ: (x: number) => number, taken: readonly Block[]) {
  let s = 41; const rnd = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
  const pick = <T,>(a: readonly T[]) => a[Math.floor(rnd() * a.length)];
  const at = (x: number, z: number, yaw = 0, y = 0) => Matrix.RotationY(yaw).multiply(Matrix.Translation(x, y, z));
  const blocks: Block[] = [], out: Block[] = [];
  const block = (x: number, z: number, r: number) => { const o = { x, z, r }; blocks.push(o); out.push(o); };

  createMountains(scene, camera, light);

  // ------------------------------------------------------------ what is free inside the field
  const g = pathGraph(bankZ), width = (a: string, b: string) => ["G-T", "G-F", "W-FB0", "FB1-A15", "RW-W", "RE-E"].includes(`${a}-${b}`) ? 2.5 : ["H", "XW", "XE"].includes(a) && ["XW", "XE", "W", "E"].includes(b) ? 3 : 4;
  const edges = g.e.map(([a, b]) => ({ a: g.n[a], b: g.n[b], w: a === "S" || a === "G" && b === "RS" || a === "HN" ? 5 : width(a, b) }));
  const stalls = placeStalls(g.n, width);
  const toPath = (x: number, z: number) => Math.min(...edges.map(({ a, b, w }) => { const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t) - w / 2; }));
  const BOOTHS: Block[] = [{ x: -53, z: -18, r: 3 }, { x: -23, z: -22.5, r: 3 }, { x: 24.5, z: -22.5, r: 3 }, { x: 47, z: -12, r: 3 }, { x: -56, z: -36, r: 10 }, { x: -72, z: -24, r: 5 }, { x: 62, z: -7, r: 9 }, { x: -62, z: -6, r: 7.5 }, { x: -84, z: -37, r: 9 }, { x: -44, z: -4, r: 6 }, { x: 47, z: -3, r: 5.5 }, { x: 54, z: -46, r: 4 }, { x: 48, z: -22, r: 3.5 }, { x: 74, z: -36, r: 5 }];
  const free = (x: number, z: number, r: number) =>
    toPath(x, z) > r && z > bankZ(x) + 6.2 + r && Math.hypot(x - HUB.c[0], z - HUB.c[1]) > HUB.r + 1.2 + r && Math.hypot(x - POND.c[0], z - POND.c[1]) > POND.r + 1.1 + r && Math.hypot(x - HILL.c[0], z - HILL.c[1]) > HILL.r + 0.6 + r
    && !(x > CANAL.x0 - 1 - r && x < CANAL.x1 + 1 + r && z < CANAL.south + 1 + r) && Math.abs(x) > 3.4 + r
    && [...BOOTHS, ...blocks, ...taken].every((o) => Math.hypot(x - o.x, z - o.z) > o.r + r + 0.15)
    && stalls.every((p) => p.circles.every((c) => Math.hypot(x - c.x, z - c.z) > c.r + r + 0.5) && Math.hypot(x - p.front[0], z - p.front[1]) > 1.6 + r);

  // ------------------------------------------------------------ the houses
  for (const [x, z, yaw, w, d, floors] of NEAR) {
    house(props, lights, at(x, z, yaw), { x, z, yaw, w, d, floors, look: Math.floor(rnd() * 100) }, rnd);
    for (let i = -1.5; i <= 1.5; i++) for (const j of [-0.25, 0.3]) { const lx = (i / 1.5) * (w / 2 - d * 0.28), lz = j * d; block(x + lx * Math.cos(yaw) + lz * Math.sin(yaw), z - lx * Math.sin(yaw) + lz * Math.cos(yaw), d * 0.42); }
  }
  // across the river: a row on the bank, rows climbing the slope behind it, a lane in the middle
  let k = 0;
  for (const [back, gap, from] of [[11, 10.6, 8], [22, 12, 13], [36, 14, 9]] as const) for (const side of [-1, 1]) for (let x = from; x < 118; x += gap + rnd() * 2.4) {
    const X = side * x, z = farZ(X) - back - rnd() * 2.5, y = Math.max(0, landY(X, z + 2) - 0.3);
    house(props, lights, at(X, z, (rnd() - 0.5) * 0.35 - side * 0.12, y), { x: X, z, yaw: 0, w: 7 + rnd() * 2.6, d: 5.2 + rnd(), floors: back === 11 && k++ % 3 === 2 ? 1 : 2 }, rnd);
  }
  // round the other sides, looking in
  for (const side of [-1, 1]) for (let z = -46; z < 8; z += 12.5) { const x = side * (102 + rnd() * 3); house(props, lights, at(x, z, -side * Math.PI / 2 + (rnd() - 0.5) * 0.2, Math.max(0, landY(x, z) - 0.4)), { x, z, yaw: 0, floors: 2 }, rnd); }
  for (let x = -84; x < 84; x += 13 + rnd() * 3) { const z = 13.5 + rnd() * 3; house(props, lights, at(x, z, Math.PI + (rnd() - 0.5) * 0.25, Math.max(0, landY(x, z) - 0.4)), { x, z, yaw: 0, floors: 2 }, rnd); }

  // ------------------------------------------------------------ trees: the big ones where there is room, more beyond the edges
  const LEAVES = [LEAF.orange, LEAF.gold, LEAF.lime, LEAF.red, LEAF.green, LEAF.orange];
  const tree = (kind: Plant, x: number, z: number, sc: number, tint: readonly [number, number, number], r = 0.45) => { if (!free(x, z, r)) return; plants.add(kind, x, z, sc, tint); block(x, z, r); };
  for (const [kind, x, z, sc, tint] of [
    ["maple", -30.5, -43, 1.15, LEAF.orange], ["broad", 31.5, -43.5, 1.1, LEAF.gold], ["maple", -12.6, -44.6, 0.85, LEAF.gold], ["maple", 12.4, -44.8, 0.85, LEAF.red],
    ["broad", -35, -16, 1.05, LEAF.green], ["maple", 35.5, -18, 1.1, LEAF.orange], ["young", -9.5, -5.6, 1.0, LEAF.gold], ["young", 9.8, -5.4, 1.0, LEAF.orange],
    ["maple", -36.8, -30.5, 0.95, LEAF.red], ["broad", 36.5, -28.8, 1.0, LEAF.lime], ["maple", -16, 1.6, 1.1, LEAF.orange], ["broad", 15, 1.8, 1.0, LEAF.green], ["maple", 38, -5.5, 1.0, LEAF.gold], ["young", -34, -4, 1.1, LEAF.lime],
    ["broad", -47, -26, 1.1, LEAF.gold], ["maple", 44.5, -30, 1.05, LEAF.red], ["maple", -45, -45, 1.1, LEAF.gold], ["broad", 42.5, -45.5, 1.1, LEAF.orange], ["maple", 73, -24, 1.1, LEAF.gold], ["maple", -72, -14, 1.1, LEAF.orange], ["broad", 78, -46, 1.1, LEAF.green], ["maple", -76, -47, 1.1, LEAF.red],
  ] as [Plant, number, number, number, readonly [number, number, number]][]) tree(kind, x, z, sc, tint);
  for (let i = 0; i < 26; i++) { const x = -92 + rnd() * 174, z = bankZ(x) + 8 + rnd() * 44; if (toPath(x, z) > 3) tree(rnd() < 0.6 ? "maple" : "young", x, z, 0.8 + rnd() * 0.35, pick(LEAVES), 1.4); }
  // the far bank, and round the edges behind the houses
  for (let x = -118; x < 118; x += 4.6 + rnd() * 3) { const z = farZ(x) - 3 - rnd() * 3; if (Math.abs(x) > 3) plants.add("far", x, z, 0.62 + rnd() * 0.3, pick(LEAVES)); if (rnd() < 0.8) { const zz = z - 11 - rnd() * 8; plants.add("far", x + 2, zz, 0.95 + rnd() * 0.45, pick(LEAVES), null, Math.max(0, landY(x + 2, zz) - 0.2)); } }
  for (let x = -92; x < 92; x += 6.5 + rnd() * 3) { const z = 7.5 + rnd() * 2; plants.add("far", x, z, 0.75 + rnd() * 0.4, pick(LEAVES)); }
  for (const side of [-1, 1]) for (let z = -48; z < 8; z += 6) { const x = side * (side < 0 ? 96.5 : 89 + rnd() * 3); plants.add("far", x, z, 0.8 + rnd() * 0.4, pick(LEAVES)); }

  // ------------------------------------------------------------ gardens: along every path, thick by the axis and the hub
  const GREENS = [LEAF.green, LEAF.lime, LEAF.teal, LEAF.deep, LEAF.green], FLOWERS = Object.values(BLOOM);
  const garden = (x: number, z: number, big: boolean) => {
    const q = rnd();
    if (big && q < 0.3 && free(x, z, 0.62)) { plants.add("bush", x, z, 0.85 + rnd() * 0.5, pick(GREENS), rnd() < 0.72 ? pick(FLOWERS) : null); block(x, z, 0.5); }
    else if (q < 0.45 && free(x, z, 0.5)) { const r = 0.26 + rnd() * 0.3; boulder(props, at(x, z, rnd() * 6), r, rnd); if (r > 0.34) block(x, z, r); if (rnd() < 0.6) plants.add("flowers", x + r + 0.15, z + 0.1, 0.6, pick(GREENS), pick(FLOWERS)); }
    else if (q < 0.8 && free(x, z, 0.35)) plants.add("flowers", x, z, 0.7 + rnd() * 0.5, pick(GREENS), pick(FLOWERS));
    else if (free(x, z, 0.35)) plants.add("shrub", x, z, 0.7 + rnd() * 0.6, pick(GREENS));
  };
  for (const { a, b, w } of edges) {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]), d = [(b[0] - a[0]) / (len || 1), (b[1] - a[1]) / (len || 1)];
    for (let t = 0.6; t < len; t += 1.15) for (const sd of [-1, 1]) { const off = w / 2 + 0.55 + rnd() ** 2 * 2.4, x = a[0] + d[0] * t - d[1] * sd * off, z = a[1] + d[1] * t + d[0] * sd * off; garden(x, z, true); }
  }
  for (let i = 0; i < 84; i++) { const a = (i / 84) * 6.2832, r = HUB.r + 1.9 + rnd() * 1.6; garden(HUB.c[0] + Math.cos(a) * r, HUB.c[1] + Math.sin(a) * r, true); }
  for (let x = -92; x < 84; x += 1.5) garden(x + rnd(), bankZ(x) + 7 + rnd() * 1.6, true);
  for (const [x, z, yaw, w, d] of NEAR) for (let i = -5; i <= 5; i++) for (const q of [1, -1]) { const lx = (i / 5) * (w / 2 + 0.4), lz = q * (d / 2 + 1.35 + rnd() * 0.6), X = x + lx * Math.cos(yaw) + lz * Math.sin(yaw), Z = z - lx * Math.sin(yaw) + lz * Math.cos(yaw); if (Math.abs(i) > 1 || q < 0) garden(X, Z, true); }
  for (let i = 0; i < 420; i++) { const x = -93 + rnd() * 177, z = bankZ(x) + 7 + rnd() * 52; garden(x, Math.min(z, 6.5), rnd() < 0.5); }
  // the kerb of rough stones that holds the great path
  for (let z = -12; z > -48; z -= 0.86) if (Math.hypot(0 - HUB.c[0], z - HUB.c[1]) > HUB.r + 1) for (const sd of [-1, 1]) boulder(props, at(sd * (2.85 + rnd() * 0.12), z, rnd() * 6), 0.3 + rnd() * 0.12, rnd);
  for (let z = 0.5; z > -9; z -= 0.86) if (Math.abs(z + 3) > 1.2 && Math.abs(z + 4) > 1.6) for (const sd of [-1, 1]) boulder(props, at(sd * (2.85 + rnd() * 0.12), z, rnd() * 6), 0.28 + rnd() * 0.12, rnd);

  // ------------------------------------------------------------ lamps, each one thing (seeThrough.ts)
  const whole = (draw: () => void) => { props.stamp(); lights.stamp(); startThing(); draw(); props.stamp(); lights.stamp(); endThing(); };
  for (const [x, z, yaw] of [[-3.7, -46.2, 0], [3.7, -42.4, Math.PI]] as const) { whole(() => postLantern(props, lights, at(x, z, yaw))); block(x, z, 0.3); }
  for (const [x, z] of [[3.6, -46.6], [-3.6, -41.8]] as const) { whole(() => tripleLamp(props, lights, at(x, z))); block(x, z, 0.25); }
  for (const [x, z] of [[-6.2, -42.6], [6.4, -45], [-13.6, -13.4], [13.8, -13.2], [-28.4, -9], [22, -10.2]] as const) if (free(x, z, 0.4)) { whole(() => stoneLantern(props, lights, at(x, z))); block(x, z, 0.4); }
  return out;
}
