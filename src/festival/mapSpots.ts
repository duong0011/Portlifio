// The minimap's spots (minimap.ts draws them): everything the E prompt can start on the field, where it is, and how it
// stands by the night's clock and the save: done (greyed, a tick), now (its moment: a gentle pulse), open, or later
// (not yet: the lanterns at the pier wait for the gathering). Pure, so the tests can check it without a scene.
import { ACTIVITY, PHASES, type ActivityId } from "./data.ts";
import { ANCHOR, HILL, type XZ } from "./layout.ts";
import { lionAt } from "./rules.ts";
import { DISHES } from "./slice.ts";

export type SpotKind = "game" | "rest" | "food" | "craft" | "lantern" | "fair" | "explore";
export type SpotState = "done" | "now" | "open" | "later";
export interface MapSpot {
  id: string;
  /** The full name (the big map's label, the tooltip). */
  name: string;
  at: XZ;
  kind: SpotKind;
  state: SpotState;
}
/** A fair booth that plays one of the arcade's mini games (world/fair.ts, game.js knows where and whether it was played). */
export interface FairSpot { id: string; name: string; at: XZ; done: boolean }
export interface SpotInput {
  clockMin: number;
  midnightDone: boolean;
  completed: readonly string[];
  tasted: readonly string[];
  /** The bánh chưng pot (night.banhChungState()). */
  pot: "none" | "boiling" | "ready" | "taken";
  /** Dialog activities played at someone else's booth (the fair's darts and ring toss), where the player stands. */
  booths?: Partial<Record<ActivityId, XZ>>;
  fair?: readonly FairSpot[];
  /** The lantern table on Sân Đình. */
  table: XZ;
}

const at = (id: string) => PHASES.find((p) => p.id === id)!.at;
const KIND: Partial<Record<ActivityId, SpotKind>> = {
  A01: "rest", A02: "rest", A12: "rest", A13: "rest", A03: "game", A04: "game", A06: "game", A11: "game",
  A08: "craft", A09: "craft", A10: "craft", A15: "craft", A14: "lantern",
};
/** Where the prompt is offered for an activity (its anchor, the booth it is played at, the hill for the stars). */
export function spotAt(id: ActivityId, booths?: Partial<Record<ActivityId, XZ>>): XZ {
  if (booths?.[id]) return booths[id]!;
  if (id === "A13") return HILL.c;
  if (id === "A08") return [ANCHOR.A08[0], ANCHOR.A08[1] + 2.2];
  return ANCHOR[id];
}
/** Its moment by the clock: the loto's two calls, the lion's show in the yard, the quiet hour's fireflies and stars. */
export function isMoment(id: ActivityId, min: number, midnightDone: boolean): boolean {
  if (midnightDone) return false;
  switch (id) {
    case "A06": return (min >= 21 * 60 + 30 && min < 21 * 60 + 50) || (min >= at("loto") && min < at("loto") + 20);
    case "A11": return lionAt(min).mode === "perform";
    case "A02": case "A13": return min >= at("quiet");
    case "A14": return min >= at("gather");
    default: return false;
  }
}

export function mapSpots(s: SpotInput): MapSpot[] {
  const out: MapSpot[] = [];
  const done = (id: string) => s.completed.includes(id);
  for (const id of Object.keys(KIND) as ActivityId[]) {
    const name = ACTIVITY.get(id)!.name;
    let state: SpotState = done(id) ? "done" : isMoment(id, s.clockMin, s.midnightDone) ? "now" : "open";
    if (id === "A14" && !done(id) && state !== "now") state = s.midnightDone ? "done" : "later";
    if (id === "A08" && s.pot === "ready") state = "now";
    else if (id === "A08" && s.pot === "boiling") state = "later";
    out.push({ id, name: id === "A08" && s.pot === "ready" ? "Take the rice cake" : name, at: spotAt(id, s.booths), kind: KIND[id]!, state });
  }
  // A07: each dish at the floating market (the first one tasted stamps it)
  for (const d of DISHES) out.push({ id: `dish:${d.id}`, name: `Taste: ${d.name}`, at: d.at, kind: "food", state: s.tasted.includes(d.id) ? "done" : "open" });
  out.push({ id: "table", name: "Lantern Table", at: s.table, kind: "lantern", state: "open" });
  for (const f of s.fair ?? []) out.push({ id: `fair:${f.id}`, name: f.name, at: f.at, kind: "fair", state: f.done ? "done" : "open" });
  return out;
}

// ------------------------------------------------------------ the map's projection (north-up: the river at the top)
/** A field point to the minimap's pixels: centred on c (the player), s px per metre, -z (toward the river) up. */
export const toMap = (p: XZ, c: XZ, s: number, w: number, h: number): XZ => [w / 2 + (p[0] - c[0]) * s, h / 2 + (p[1] - c[1]) * s];
/**
 * A point off the map pulled to its edge, inset by m px, along the line from the centre (a pointer the way to go), and
 * the angle it points. null while the point is on the map (within the inset).
 */
export function edgeClamp(x: number, y: number, w: number, h: number, m: number): { x: number; y: number; a: number } | null {
  const cx = w / 2, cy = h / 2, dx = x - cx, dy = y - cy, hx = cx - m, hy = cy - m;
  if (Math.abs(dx) <= hx && Math.abs(dy) <= hy) return null;
  const k = Math.min(hx / Math.abs(dx || 1e-9), hy / Math.abs(dy || 1e-9));
  return { x: cx + dx * k, y: cy + dy * k, a: Math.atan2(dy, dx) };
}
