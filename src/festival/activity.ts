// Activity lifecycle (GDD v2 "Kiến trúc"): one activity runs at a time; each run has an id, and a run's result is
// handed to the journal exactly once (late or repeated callbacks of an old run are dropped: QA05). States:
//   idle → intro → play → result → idle;  cancel from intro/play returns to idle without a result.
import { ACTIVITY, type ActivityId } from "./data.ts";
import { record, type ActivityResult, type RecordOutcome } from "./journal.ts";
import type { SaveV2 } from "./save.ts";

export type RunState = "idle" | "intro" | "play" | "result";

export interface ActivityHooks {
  /** A result was recorded (newly or again); the scene shows the result card and saves. */
  onResult?(r: ActivityResult, o: RecordOutcome): void;
  onState?(state: RunState, id: ActivityId | null): void;
}

let seq = 0;
const newRunId = (id: ActivityId) => `${id}-${Date.now().toString(36)}-${(++seq).toString(36)}`;

export function createActivityHost(save: SaveV2, hooks: ActivityHooks = {}) {
  let state: RunState = "idle";
  let current: { id: ActivityId; runId: string } | null = null;
  const finished = new Set<string>();
  const set = (s: RunState) => { state = s; hooks.onState?.(s, current?.id ?? null); };

  return {
    get state() { return state; },
    get current() { return current; },
    /** Open an activity. Refused while another runs, or for a planned (not yet built) one. */
    begin(id: ActivityId): string | null {
      const def = ACTIVITY.get(id);
      if (!def || def.status === "planned" || state !== "idle") return null;
      current = { id, runId: newRunId(id) };
      set("intro");
      return current.runId;
    },
    play(runId: string) { if (current?.runId === runId && state === "intro") { set("play"); return true; } return false; },
    /** The activity's result for a run. Only the current run's first result counts. */
    finish(runId: string, r: Omit<ActivityResult, "activityId" | "runId">): RecordOutcome | null {
      if (!current || current.runId !== runId || finished.has(runId) || (state !== "play" && state !== "intro")) return null;
      finished.add(runId);
      const result: ActivityResult = { ...r, activityId: current.id, runId };
      const outcome = record(save, result);
      set("result");
      hooks.onResult?.(result, outcome);
      return outcome;
    },
    /** Leave: from the result card, or a cancel (Esc) mid-run, which records nothing. */
    exit(runId?: string) {
      if (!current || (runId && current.runId !== runId)) return false;
      current = null;
      set("idle");
      return true;
    },
  };
}
export type ActivityHost = ReturnType<typeof createActivityHost>;
