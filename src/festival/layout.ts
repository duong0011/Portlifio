// Map v2 in field coordinates (metres), measured in phase 0's block-out. The camera looks toward -z (the river); +x is
// screen-right. Map v2 is mirrored left to right here: the games square on the left (-x, where fair.ts's booths are), the
// market and its canal on the right (+x). The bank is river.bankZ(x), about -54; the player keeps to z <= 3.
// Pure data: the block-out draws it, the ground (ground.ts) walks on it, the festival places its activities on it.
import type { ActivityId, ZoneId } from "./data.ts";

export type XZ = [number, number];

export const BOUNDS = { minX: -94, maxX: 84, maxZ: 3 };   // as player.ts
export const SPAWN: XZ = [0, 1];
export const AXIS = { x: 0, width: 5, from: 1 };
export const GATE = { z: -3, half: 4, height: 7.5 };   // the beam above the camera (about 5 m up, close behind the player) so it never hides the hub
export const HUB = { c: [0, -26] as XZ, r: 14, neu: 14 };
export const RING = { x: 40, south: -10, corner: 10, width: 4 };
/** The pier: a deck from the bank into the river, its top a little above the promenade. */
export const PIER = { half: 5, length: 12, top: 0.3 };
/** The canal: water from the bank into the market; the promenade bridges its mouth, a footbridge crosses at bridgeZ. */
export const CANAL = { x0: 56, x1: 68, south: -24, bridgeZ: -36, bridgeHalf: 1.5 };
export const HILL = { c: [28, -3.5] as XZ, r: 6, top: 1.5, h: 2.5 };
/** The stone bench at the hill's top (stage.ts puts it there): its middle, the way a sitter faces (the river and the sky
 *  over it), the height of its foot. A13 sits the player on it to look at the stars. */
export const STAR_BENCH = { c: [HILL.c[0] - 0.6, HILL.c[1] + 0.4] as XZ, yaw: Math.PI, y: HILL.top - 0.07 };
export const POND = { c: [-26, -3.5] as XZ, r: 4 };
/** Where the field's grass and soil are cut away so the sunken water shows (grass.setClear): the canal from its south
 *  wall to past the bank, and the pond. */
export const GRASS_CLEAR: readonly (readonly [number, number, number, number])[] = [
  [(CANAL.x0 + CANAL.x1) / 2, (CANAL.south - 62) / 2, (CANAL.x1 - CANAL.x0) / 2, (CANAL.south + 62) / 2],
  [POND.c[0], POND.c[1], POND.r, -1],
];
/** Side zones' centres (the hub's cross paths run straight to them). */
export const MARKET: XZ = [48, -36];
export const GAMES: XZ = [-56, -36];

/** Where each activity is played (its interaction anchor). */
export const ANCHOR: Record<ActivityId, XZ> = {
  A01: [0, GATE.z], A02: [-26, -3.5], A03: [-50, -44], A04: [-62, -44], A06: [-72, -24], A07: [54, -46], A08: [48, -22],
  A09: [7, -31], A10: [6, -21], A11: [-58, -30], A12: [16, -50], A13: [20, -3.5], A14: [0, -58], A15: [74, -36],
};

/** Which zone a point is in (for the HUD and the companion). */
export function zoneAt(x: number, z: number, bankZ: (x: number) => number): ZoneId {
  if (Math.hypot(x - HUB.c[0], z - HUB.c[1]) < HUB.r) return "hub";
  if (z < bankZ(x) + 6) return "river";
  if (x > RING.x + 2) return "market";
  if (x < -RING.x - 2) return "games";
  if (z > RING.south) return "garden";
  return "hub";
}

/** On the pier or at its foot on the promenade: where the clock's wait at 23:45 ends. */
export function atPier(x: number, z: number, bankZ: (x: number) => number) {
  return Math.abs(x - AXIS.x) <= PIER.half + 1 && z <= bankZ(AXIS.x) + 4;
}

// ------------------------------------------------------------ path graph (designed paths; the player can also cut across the grass)
/** The designed paths as a graph: nodes, edges, lengths, shortest path, the main loop's length (block-out and stage). */
export function pathGraph(bank: (x: number) => number) {
  const prom = (x: number): XZ => [x, bank(x) + 3];
  const n: Record<string, XZ> = {
    S: SPAWN, G: [0, GATE.z], RS: [0, RING.south], H: HUB.c, HN: [0, HUB.c[1] - HUB.r], PM: prom(0), Q: [0, -52.5],
    PIER: [0, bank(0) - PIER.length + 1],
    // ring, west (+x) and east (-x): the south side rounds its corners
    W1: [RING.x - RING.corner, RING.south], W2: [RING.x - 2.9, RING.south - 2.9], W3: [RING.x, RING.south - RING.corner],
    RW: [RING.x, -36], RNW: prom(RING.x),
    // the cross paths: straight from Cây Nêu to each side zone, crossing the ring (z where the line meets x = ±40)
    XW: [RING.x, -26 - (RING.x / 48) * 10], XE: [-RING.x, -26 - (RING.x / 56) * 10],
    E1: [-(RING.x - RING.corner), RING.south], E2: [-(RING.x - 2.9), RING.south - 2.9], E3: [-RING.x, RING.south - RING.corner],
    RE: [-RING.x, -36], RNE: prom(-RING.x),
    W: [48, -36], FB0: [CANAL.x0 - 1, CANAL.bridgeZ], FB1: [CANAL.x1 + 1, CANAL.bridgeZ], A15: [74, -36],
    E: [-56, -36], T: [20, -4], F: [-20, -4],
  };
  const e: [string, string][] = [
    ["S", "G"], ["G", "RS"], ["RS", "H"], ["H", "HN"], ["HN", "PM"], ["PM", "Q"], ["Q", "PIER"],
    ["RS", "W1"], ["W1", "W2"], ["W2", "W3"], ["W3", "XW"], ["XW", "RW"], ["RW", "RNW"], ["RNW", "PM"],
    ["RS", "E1"], ["E1", "E2"], ["E2", "E3"], ["E3", "XE"], ["XE", "RE"], ["RE", "RNE"], ["RNE", "PM"],
    ["H", "XW"], ["XW", "W"], ["H", "XE"], ["XE", "E"],
    ["RW", "W"], ["W", "FB0"], ["FB0", "FB1"], ["FB1", "A15"], ["RE", "E"], ["G", "T"], ["G", "F"],
  ];
  const d = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const adj = new Map<string, [string, number][]>();
  for (const [a, b] of e) {
    const w = d(n[a], n[b]);
    adj.set(a, [...(adj.get(a) ?? []), [b, w]]);
    adj.set(b, [...(adj.get(b) ?? []), [a, w]]);
  }
  const path = (from: string, to: string) => {
    const dist = new Map<string, number>([[from, 0]]), done = new Set<string>();
    while (true) {
      let u: string | null = null;
      for (const [k, v] of dist) if (!done.has(k) && (u === null || v < dist.get(u)!)) u = k;
      if (u === null) return Infinity;
      if (u === to) return dist.get(u)!;
      done.add(u);
      for (const [v, w] of adj.get(u) ?? []) if ((dist.get(v) ?? Infinity) > dist.get(u)! + w) dist.set(v, dist.get(u)! + w);
    }
  };
  const loop = ["RS", "W1", "W2", "W3", "XW", "RW", "RNW", "PM", "RNE", "RE", "XE", "E3", "E2", "E1", "RS"];
  let loopLen = 0;
  for (let i = 1; i < loop.length; i++) loopLen += d(n[loop[i - 1]], n[loop[i]]);
  return { n, e, d, path, loopLen };
}
