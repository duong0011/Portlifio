// Memory journal (Sổ Tết): records an activity's result exactly once, unlocks its lantern parts and the milestone
// cosmetics, keeps personal bests. Idempotent: replays and repeated callbacks change nothing twice (GDD QA05).
import { ACTIVITY, ACTIVITIES, ALL_FRAMES_COSMETIC, MILESTONES, PART, isActivityId, type ActivityId } from "./data.ts";
import type { SaveV2 } from "./save.ts";

export interface ActivityResult {
  activityId: ActivityId;
  runId: string;
  outcome: "complete" | "cancel" | "error";
  /** The activity's own completion rule was met (a score of 0 still completes). */
  completed: boolean;
  score?: number;
  /** For activities with a choice (A09's word, A15's branch): the part picked. */
  choice?: string;
}

export interface RecordOutcome {
  ok: boolean;
  reason?: "unknown-activity" | "not-completed" | "bad-choice";
  newlyDiscovered: boolean;
  newParts: string[];
  newGold: string[];
  newCosmetics: string[];
  best: boolean;
}

const add = (list: string[], v: string) => (list.includes(v) ? false : (list.push(v), true));

export function record(save: SaveV2, r: ActivityResult): RecordOutcome {
  const none: RecordOutcome = { ok: false, newlyDiscovered: false, newParts: [], newGold: [], newCosmetics: [], best: false };
  if (!isActivityId(r.activityId)) return { ...none, reason: "unknown-activity" };
  if (r.outcome !== "complete" || !r.completed) return { ...none, reason: "not-completed" };
  const def = ACTIVITY.get(r.activityId)!;
  let parts = def.parts;
  if (def.pick) {
    if (!r.choice || !def.parts.includes(r.choice)) return { ...none, reason: "bad-choice" };
    parts = [r.choice];
  }
  const out: RecordOutcome = { ok: true, newlyDiscovered: false, newParts: [], newGold: [], newCosmetics: [], best: false };
  out.newlyDiscovered = add(save.completedActivityIds, r.activityId);
  for (const p of parts) if (add(save.unlockedParts, p)) out.newParts.push(p);
  if (typeof r.score === "number" && Number.isFinite(r.score)) {
    const prev = save.bestScores[r.activityId];
    if (prev === undefined || r.score > prev) { save.bestScores[r.activityId] = r.score; out.best = prev !== undefined; }
    if (def.goldAt !== undefined && r.score >= def.goldAt) for (const p of parts) if (add(save.goldParts, p)) out.newGold.push(p);
  }
  out.newCosmetics = grantCosmetics(save);
  return out;
}

/** Milestone cosmetics for the stamps and frames held now; each granted once. */
export function grantCosmetics(save: SaveV2): string[] {
  const got: string[] = [];
  const n = save.completedActivityIds.length;
  for (const [count, id] of MILESTONES) if (n >= count && add(save.unlockedCosmetics, id)) got.push(id);
  const frames = [...PART.values()].filter((p) => p.slot === "frame").map((p) => p.id);
  if (frames.every((f) => save.unlockedParts.includes(f)) && add(save.unlockedCosmetics, ALL_FRAMES_COSMETIC)) got.push(ALL_FRAMES_COSMETIC);
  return got;
}

/** The journal page: every activity with its stamp, in registry order. */
export function journalView(save: SaveV2) {
  return ACTIVITIES.map((a) => ({ id: a.id, name: a.name, zone: a.zone, status: a.status, done: save.completedActivityIds.includes(a.id), best: save.bestScores[a.id] ?? null }));
}
