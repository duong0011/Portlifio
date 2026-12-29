// Khám phá Bến Xuân: the field's exploration quests, filling the meadows the festival's map leaves open (the front
// meadows either side of the axis, the woods west of Sân Hội, the corners by the market). Four quests, kept apart from
// the Sổ Tết's 14 stamps and from the night (found once, kept across nights):
//   Q1 Lì xì thất lạc  — red envelopes dropped in the grass, picked up by walking over them;
//   Q2 Vịt con lạc mẹ  — ducklings that follow the player (E) and are home once brought to their mother at the pond;
//   Q3 Hái hoa xuân     — glowing spring flowers, picked (E);
//   Q4 Dấu chân Bến Xuân — places found by walking into them.
// Pure data and logic: explore.ts puts it in the scene, the node tests check it. Its own save key, so the festival's
// save schema stays as it is.
import { CANAL, HILL, POND, type XZ } from "./layout.ts";

export type QuestId = "envelopes" | "ducks" | "flowers" | "places";
export interface Place { id: string; name: string; c: XZ; r: number; note: string }
export interface Item { id: string; at: XZ }

/** The places Q4 counts: the new corners (explore.ts dresses them) and two of the festival's own out-of-the-way ones. */
export const PLACES: Place[] = [
  { id: "maidao", name: "Blossom Garden", c: [62, -7], r: 8, note: "Yellow apricot and pink peach in bloom on New Year's Eve." },
  { id: "campfire", name: "Campfire", c: [-62, -6], r: 7, note: "The fire crackles; sit down and hear a story." },
  { id: "woods", name: "Old Grove", c: [-84, -37], r: 9, note: "Thick branches, and something glittering at the roots." },
  { id: "wildflowers", name: "Wildflower Field", c: [-44, -4], r: 7, note: "The Year of the Goat mascot stands among the flowers." },
  { id: "rockgarden", name: "Bonsai Rock Garden", c: [47, -3], r: 5, note: "Rocks, a potted apricot and a small kumquat by a stone lamp." },
  { id: "starhill", name: "Stargazing Hill", c: HILL.c, r: HILL.r, note: "The highest spot in the Spring Garden." },
  { id: "footbridge", name: "Floating Market Bridge", c: [(CANAL.x0 + CANAL.x1) / 2, CANAL.bridgeZ], r: 4, note: "Stand on the arched bridge and look at the market boats." },
];

/** Q1: red envelopes, two or so per corner and a few in the gaps between the stalls. */
export const ENVELOPES: Item[] = [
  { id: "e1", at: [67, -0.5] }, { id: "e2", at: [81, 1] }, { id: "e3", at: [-91, 1] }, { id: "e4", at: [-88, -42] },
  { id: "e5", at: [-48, -13] }, { id: "e6", at: [34.5, 1.5] }, { id: "e7", at: [50, -19] }, { id: "e8", at: [20, -42] },
  { id: "e9", at: [-14.5, -19.5] }, { id: "e10", at: [-73, -16] },
];
/** Q2: the ducklings, one in each far corner; their mother swims on the firefly pond. */
export const DUCKLINGS: Item[] = [
  { id: "d1", at: [-76, -8] }, { id: "d2", at: [-90, -34] }, { id: "d3", at: [44.6, -1.6] }, { id: "d4", at: [47, -44] }, { id: "d5", at: [12, -44] },
];
/** Bare earth under the campfire, round the year's goat and under the rock garden's tiles (a duckling waits there) (the grass's paths, [a x, a z, b x, b z, width]: a segment
 *  of no length is a round patch), so the fire's foot and the goat's ring of flowers read out of the meadow. */
export const DIRT: readonly (readonly [number, number, number, number, number])[] = [
  [-62, -6, -62, -6, 3.4], [-44, -6, -44, -6, 4.2], [47, -3, 47, -3, 4.8],
];
export const MOTHER: XZ = [POND.c[0] + 1.5, POND.c[1] - 0.5];
/** How near the pond's middle the line of ducklings must come to be home (the pond's edge and a step). */
export const HOME_REACH = POND.r + 3;
/** Q3: glowing flowers. */
export const FLOWERS: Item[] = [
  { id: "f1", at: [-41, -1] }, { id: "f2", at: [-48, -7.5] }, { id: "f3", at: [55.5, -1.5] }, { id: "f4", at: [-79, -30] },
  { id: "f5", at: [77, -14] }, { id: "f6", at: [-31, 1.5] },
];

export const QUESTS: { id: QuestId; name: string; goal: string; total: number; reward: string }[] = [
  { id: "envelopes", name: "Lost Red Envelopes", goal: "Pick up the red envelopes lost in the grass", total: ENVELOPES.length, reward: "A full pouch of envelopes: luck all year" },
  { id: "ducks", name: "Lost Ducklings", goal: "Lead the ducklings to their mother at the firefly pond", total: DUCKLINGS.length, reward: "Mother Duck leads the family round the pond" },
  { id: "flowers", name: "Spring Flowers", goal: "Pick the glowing flowers in the meadows", total: FLOWERS.length, reward: "A spring bouquet, fragrant all night" },
  { id: "places", name: "Footprints on the Wharf", goal: "Visit every hidden corner of the wharf", total: PLACES.length, reward: "Explorer of the Spring Wharf" },
];
export const QUEST = new Map(QUESTS.map((q) => [q.id, q]));

// ------------------------------------------------------------ progress
export interface ExploreSave {
  v: 1;
  places: string[];
  envelopes: string[];
  flowers: string[];
  /** Ducklings brought home (the ones following the player are not saved: they wait at their spot again). */
  ducks: string[];
  /** Quests whose reward was given (each once). */
  done: QuestId[];
}
export const EXPLORE_KEY = "ttd.festival.explore.v1";
export const freshExplore = (): ExploreSave => ({ v: 1, places: [], envelopes: [], flowers: [], ducks: [], done: [] });

const LISTS: Record<QuestId, { key: Exclude<keyof ExploreSave, "v" | "done">; ids: readonly string[] }> = {
  envelopes: { key: "envelopes", ids: ENVELOPES.map((e) => e.id) },
  ducks: { key: "ducks", ids: DUCKLINGS.map((e) => e.id) },
  flowers: { key: "flowers", ids: FLOWERS.map((e) => e.id) },
  places: { key: "places", ids: PLACES.map((e) => e.id) },
};

/** A stored save, validated: unknown ids and anything malformed dropped, never throws. */
export function parseExplore(raw: string | null): ExploreSave {
  const s = freshExplore();
  if (!raw) return s;
  let v: unknown;
  try { v = JSON.parse(raw); } catch { return s; }
  if (typeof v !== "object" || v === null) return s;
  const o = v as Record<string, unknown>;
  for (const [, { key, ids }] of Object.entries(LISTS)) {
    const a = o[key];
    if (Array.isArray(a)) s[key] = [...new Set(a.filter((x): x is string => typeof x === "string" && ids.includes(x)))];
  }
  if (Array.isArray(o.done)) s.done = [...new Set(o.done.filter((x): x is QuestId => typeof x === "string" && QUEST.has(x as QuestId)))];
  return s;
}

export const progress = (s: ExploreSave, q: QuestId) => s[LISTS[q].key].length;

/** Mark one item of a quest found. Returns null when it was already (or is not one of the quest's), else the count
 *  now and whether that finished the quest (the reward: given once, recorded in done). */
export function collect(s: ExploreSave, q: QuestId, id: string): { count: number; total: number; finished: boolean } | null {
  const { key, ids } = LISTS[q];
  if (!ids.includes(id) || s[key].includes(id)) return null;
  s[key].push(id);
  const count = s[key].length, total = ids.length;
  const finished = count >= total && !s.done.includes(q);
  if (finished) s.done.push(q);
  return { count, total, finished };
}

/** The place a point is in (the first whose circle holds it), or null. */
export function placeAt(x: number, z: number): Place | null {
  for (const p of PLACES) if (Math.hypot(x - p.c[0], z - p.c[1]) <= p.r) return p;
  return null;
}

/** All four done. */
export const allDone = (s: ExploreSave) => QUESTS.every((q) => s.done.includes(q.id));

// ------------------------------------------------------------ the campfire's hint: where the nearest thing still to find is
const DIRS = ["east", "northeast", "north", "northwest", "west", "southwest", "south", "southeast"];
/** The way from a point to another in words, with the map north-up (the river at the top, -z), +x east. */
export function direction(from: XZ, to: XZ): string {
  const a = Math.atan2(-(to[1] - from[1]), to[0] - from[0]);   // east 0, north π/2
  return DIRS[((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8];
}
/** The thing still to find nearest `from` (an envelope, a flower, a duckling not home, a place), or null when all are. */
export function nearestLeft(s: ExploreSave, from: XZ, following: readonly string[] = []): { q: QuestId; at: XZ; name: string } | null {
  const left: { q: QuestId; at: XZ; name: string }[] = [
    ...ENVELOPES.filter((e) => !s.envelopes.includes(e.id)).map((e) => ({ q: "envelopes" as const, at: e.at, name: "a red envelope" })),
    ...FLOWERS.filter((e) => !s.flowers.includes(e.id)).map((e) => ({ q: "flowers" as const, at: e.at, name: "a glowing flower" })),
    ...DUCKLINGS.filter((e) => !s.ducks.includes(e.id) && !following.includes(e.id)).map((e) => ({ q: "ducks" as const, at: e.at, name: "a duckling" })),
    ...PLACES.filter((p) => !s.places.includes(p.id)).map((p) => ({ q: "places" as const, at: p.c, name: p.name })),
  ];
  let best: (typeof left)[number] | null = null, bd = Infinity;
  for (const l of left) { const d = Math.hypot(l.at[0] - from[0], l.at[1] - from[1]); if (d < bd) { bd = d; best = l; } }
  return best;
}
