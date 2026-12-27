// Where the Tết market's stalls stand (market.ts builds them): pure data and arithmetic, so tests can check the layout
// without a scene. Each stall stands beside a designed path (layout.ts pathGraph), its counter facing the path across a
// strip of grass; its footprint blocks the player as a row of circles; its keeper stands behind the counter.
import type { XZ } from "./layout.ts";

export type Kind = "banhmut" | "caudoi" | "lixi" | "hoa" | "banhchung" | "denlong" | "denca" | "tra" | "nguqua" | "keobong" | "tohe";
export type Body = "stall" | "booth" | "cart" | "lot" | "table";
/** Each body's footprint in its own frame (front +z, origin on the floor): half width, depth in front of and behind the
 *  origin (the cart's takes in its umbrella and the stools beside it). */
export const FOOT: Record<Body, { w: number; f: number; b: number }> = {
  stall: { w: 1.7, f: 1.38, b: 1.38 }, booth: { w: 1.3, f: 0.82, b: 0.7 }, cart: { w: 1.5, f: 1.0, b: 1.08 },
  lot: { w: 2.2, f: 1.0, b: 1.25 }, table: { w: 1.15, f: 1.1, b: 1.1 },
};
/** Where the keeper stands in each body's frame: behind the counter, beside the cart's cabinet (its top would cross
 *  their face), in front of the lot's trees (their crowns would hide them) with an aisle through the pots to them. */
export const KEEPER: Record<Body, XZ> = { stall: [0.25, -0.45], booth: [0.2, -0.25], cart: [1.2, -0.5], lot: [0.55, 0.0], table: [0.2, -0.75] };
/** The kit model each body needs (no stall where the kit lacks it). */
export const BODY_MODEL: Record<Body, string> = { stall: "env_market_stall", booth: "env_game_booth", cart: "env_cart_umbrella", lot: "env_tet_kumquat", table: "env_banhchung_table" };
export const KINDS: Record<Kind, { body: Body; sign: string }> = {
  banhmut: { body: "stall", sign: "CAKES · CANDIED FRUIT" },
  caudoi: { body: "stall", sign: "COUPLETS · CALLIGRAPHY" },
  lixi: { body: "stall", sign: "RED ENVELOPES · DECOR" },
  hoa: { body: "lot", sign: "TẾT FLOWERS · KUMQUATS" },
  banhchung: { body: "stall", sign: "RICE CAKES · PORK ROLLS" },
  denlong: { body: "booth", sign: "LANTERNS · TOYS" },
  denca: { body: "booth", sign: "FISH & SPINNING LANTERNS" },
  tra: { body: "cart", sign: "TEA · SUGARCANE JUICE" },
  nguqua: { body: "stall", sign: "FIVE-FRUIT TRAYS" },
  keobong: { body: "cart", sign: "COTTON CANDY · CRACKERS" },
  tohe: { body: "table", sign: "DOUGH TOYS" },
};

/** The stalls: along path edge [a, b] (pathGraph's nodes), s metres from a, on its left (L: the side of (-dz, dx) for
 *  the direction d from a to b) or right, facing the path; the awning's tint (null: the kit's own red) and who minds it
 *  (a rig id). tests/market.test.ts checks them against the paths, the props and each other. */
export const SLOTS: { kind: Kind; edge: [string, string]; s: number; side: "L" | "R"; tint: string | null; keeper: string; gap?: number }[] = [
  // the ring's south side, west and east of the gate: on its inner side, and a cart on its outer side
  { kind: "banhmut", edge: ["RS", "W1"], s: 12, side: "R", tint: null, keeper: "couple_woman" },
  { kind: "hoa", edge: ["RS", "W1"], s: 24, side: "R", tint: null, keeper: "grandpa" },
  { kind: "tra", edge: ["RS", "W1"], s: 8, side: "L", tint: null, keeper: "vendor_cart", gap: 0.72 },
  { kind: "lixi", edge: ["RS", "E1"], s: 12, side: "L", tint: "#c2306e", keeper: "teen_girl" },
  { kind: "banhchung", edge: ["RS", "E1"], s: 24, side: "L", tint: "#2f7a3a", keeper: "grandma" },
  { kind: "keobong", edge: ["RS", "E1"], s: 8, side: "R", tint: null, keeper: "man_hoodie", gap: 0.72 },
  // the cross path from Cây Nêu to the market
  { kind: "caudoi", edge: ["H", "XW"], s: 17, side: "L", tint: "#8c1c1c", keeper: "vendor_corn" },   // (the calligrapher writes at the scholar's desk)
  { kind: "nguqua", edge: ["H", "XW"], s: 29, side: "L", tint: "#d9731f", keeper: "woman_jacket" },
  { kind: "tohe", edge: ["H", "XW"], s: 22, side: "R", tint: null, keeper: "worker" },
  { kind: "banhmut", edge: ["H", "XW"], s: 33, side: "R", tint: "#c9962a", keeper: "vendor_tea" },
  // the cross path from Cây Nêu to the games square
  { kind: "denlong", edge: ["H", "XE"], s: 17, side: "R", tint: null, keeper: "vendor_darts" },
  { kind: "hoa", edge: ["H", "XE"], s: 29, side: "R", tint: null, keeper: "woman_dress" },
  { kind: "lixi", edge: ["H", "XE"], s: 22, side: "L", tint: "#6a3fa0", keeper: "couple_man" },
  { kind: "nguqua", edge: ["H", "XE"], s: 31, side: "L", tint: "#2a8a8a", keeper: "hijab_woman" },
  // the ring's east side, on the games square's side
  { kind: "denca", edge: ["E3", "XE"], s: 7, side: "R", tint: "#2f6fc8", keeper: "office_man" },
];
/** Trodden ground between a path's edge and a stall's front (m): where browsers stand, out of the walkers' way (a
 *  little less for the two carts on the ring's outer side, whose backs come near the paths by the gate). */
export const GAP = 0.8;
/** Browsers stand this far in front of a stall's counter (on that ground, off the path), ... */
export const BROWSE = 0.45;
/** ... spread along it this far either side of its middle (a pair stands in the middle). */
export const BROWSE_SPREAD = 0.75;
/** Bare ground round each footprint (and the ground in front, up to the path) so the meadow's grass buries no feet. */
export const GROUND_PAD = 0.45;

export interface Place {
  slot: (typeof SLOTS)[number]; kind: Kind; body: Body; sign: string;
  /** Its origin and the way its front faces (yaw 0: +z; the model's +z goes to (sin yaw, cos yaw)). */
  x: number; z: number; yaw: number;
  foot: { w: number; f: number; b: number };
  keeper: XZ;
  /** In front of the counter (off the path), where browsers stand, and the path's direction there. */
  front: XZ; along: XZ;
  /** Its footprint as circles across its width, each as deep as it (the corners covered, a little over its sides). */
  circles: { x: number; z: number; r: number }[];
  /** A point in the stall's frame (x right, z front) to the field's. */
  toWorld(lx: number, lz: number): XZ;
}

/** The stalls' places on the path graph's nodes; width(a, b): the path's width along edge a-b. */
export function placeStalls(nodes: Record<string, XZ>, width: (a: string, b: string) => number, has: (model: string) => boolean = () => true): Place[] {
  const out: Place[] = [];
  for (const slot of SLOTS) {
    const { body, sign } = KINDS[slot.kind], foot = FOOT[body];
    const a = nodes[slot.edge[0]], b = nodes[slot.edge[1]];
    if (!a || !b || !has(BODY_MODEL[body])) continue;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]), d: XZ = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
    const side = slot.side === "L" ? 1 : -1, n: XZ = [-d[1] * side, d[0] * side];   // from the path toward the stall
    const gap = slot.gap ?? GAP, off = width(slot.edge[0], slot.edge[1]) / 2 + gap + foot.f;
    const x = a[0] + d[0] * slot.s + n[0] * off, z = a[1] + d[1] * slot.s + n[1] * off;
    const yaw = Math.atan2(-n[0], -n[1]), cy = Math.cos(yaw), sy = Math.sin(yaw);
    const toWorld = (lx: number, lz: number): XZ => [x + lx * cy + lz * sy, z - lx * sy + lz * cy];
    const D = foot.f + foot.b, mid = (foot.f - foot.b) / 2, count = Math.ceil((foot.w * 2) / Math.min(0.8, D / 2));
    const step = (foot.w * 2) / count, r = Math.hypot(D / 2, step / 2);
    const circles = Array.from({ length: count }, (_, i) => { const o = toWorld(-foot.w + step * (i + 0.5), mid); return { x: o[0], z: o[1], r }; });
    out.push({
      slot, kind: slot.kind, body, sign, x, z, yaw, foot, keeper: toWorld(...KEEPER[body]),
      front: toWorld(0, foot.f + BROWSE), along: [cy, -sy], circles, toWorld,
    });
  }
  return out;
}

/** The bare ground under the stalls, as path segments for the grass ([a x, a z, b x, b z, width]: a capsule, see
 *  grass.setPaths): one along each side of each path that has stalls, from the path's edge to past the stalls' backs and
 *  ends, so its rounded ends still take in the outer stalls' back corners. One per side, not per stall: the grass draws
 *  at most 32 segments, the paths themselves take most of them. */
export function grounds(places: Place[], nodes: Record<string, XZ>, width: (a: string, b: string) => number): [number, number, number, number, number][] {
  const groups = new Map<string, Place[]>();
  for (const p of places) { const k = `${p.slot.edge.join("-")}|${p.slot.side}`; groups.set(k, [...(groups.get(k) ?? []), p]); }
  const out: [number, number, number, number, number][] = [];
  for (const ps of groups.values()) {
    const { edge, side } = ps[0].slot, a = nodes[edge[0]], b = nodes[edge[1]];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]), d: XZ = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
    const sg = side === "L" ? 1 : -1, n: XZ = [-d[1] * sg, d[0] * sg];
    const hw = width(edge[0], edge[1]) / 2;
    // across: from just inside the path's edge to the deepest stall's back; along: the stalls' ends
    const lo = hw - 0.2, hi = Math.max(...ps.map((p) => hw + (p.slot.gap ?? GAP) + p.foot.f + p.foot.b)) + GROUND_PAD;
    const s0 = Math.min(...ps.map((p) => p.slot.s - p.foot.w)) - GROUND_PAD, s1 = Math.max(...ps.map((p) => p.slot.s + p.foot.w)) + GROUND_PAD;
    const r = (hi - lo) / 2, c = (hi + lo) / 2;
    // the segment's ends: a rounded end of radius r still covers the corner (s0, hi) when it is this far in
    // (s0 + pad, hi - pad), the outer back corner, 0.25 m inside (the dirt's edge wanders): the end's centre at most k in
    const k = Math.min((s1 - s0) / 2, GROUND_PAD + Math.sqrt(Math.max(0, (r - 0.27) ** 2 - (r - GROUND_PAD) ** 2)));
    const e0 = s0 + k, e1 = Math.max(e0, s1 - k);
    const at = (s: number): XZ => [a[0] + d[0] * s + n[0] * c, a[1] + d[1] * s + n[1] * c];
    const A = at(e0), B = at(e1);
    out.push([A[0], A[1], B[0], B[1], r * 2]);
  }
  return out;
}
