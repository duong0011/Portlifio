// Night director (GDD v2 "Đêm giao thừa"): the clock from 21:00 to midnight, its phases and timed events, the wait at
// 23:45 until the player is at the pier, "Đón giao thừa ngay", the bánh chưng pot, and starting the next night.
// Pure logic over the save; the scene asks it each frame and reacts to what it returns.
import { EVENTS, NIGHT, PHASES, type PhaseId } from "./data.ts";
import type { SaveV2 } from "./save.ts";

export interface TickInput { dt: number; atPier: boolean; /** an activity's own UI is open: the clock waits */ paused?: boolean }
export interface TickOutput { events: string[]; phase: PhaseId; phaseChanged: boolean; holding: boolean; midnight: boolean }

export const phaseAt = (min: number): PhaseId => {
  let id: PhaseId = "market";
  for (const p of PHASES) if (min >= p.at) id = p.id;
  return id;
};
export const formatClock = (min: number) => {
  const m = Math.floor(min) % (24 * 60);
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};

export function createNight(save: SaveV2) {
  let phase = phaseAt(save.night.clockMin);
  // events already passed in a loaded night are not replayed
  for (const e of EVENTS) if (e.at < save.night.clockMin && !save.night.fired.includes(e.id)) save.night.fired.push(e.id);

  function advanceTo(min: number, play: boolean): string[] {
    const n = save.night, out: string[] = [];
    n.clockMin = Math.min(NIGHT.midnight, min);
    for (const e of EVENTS) if (e.at <= n.clockMin && !n.fired.includes(e.id)) { n.fired.push(e.id); if (play) out.push(e.id); }
    return out;
  }

  return {
    get clock() { return save.night.clockMin; },
    get phase() { return phase; },
    get label() { return formatClock(save.night.clockMin); },
    /** Minutes left until midnight (night time). */
    get left() { return NIGHT.midnight - save.night.clockMin; },
    get canSkip() { return !save.night.midnightDone && save.night.clockMin >= NIGHT.skipFrom && save.night.clockMin < NIGHT.skipTo; },

    tick({ dt, atPier, paused }: TickInput): TickOutput {
      const n = save.night;
      const rate = NIGHT.rate * NIGHT.speeds[save.settings.clockSpeed];
      let target = n.clockMin + (paused || n.midnightDone ? 0 : dt * rate);
      // the wait: at 23:45 the clock holds until the player stands at the pier; there it runs on to midnight
      const holding = !n.midnightDone && target >= NIGHT.hold && !atPier;
      if (holding) target = Math.max(n.clockMin, Math.min(target, NIGHT.hold));
      const before = n.clockMin < NIGHT.midnight;
      const events = advanceTo(target, true);
      const next = phaseAt(n.clockMin), phaseChanged = next !== phase;
      phase = next;
      const midnight = before && n.clockMin >= NIGHT.midnight && !n.midnightDone;
      return { events, phase, phaseChanged, holding, midnight };
    },

    /** "Đón giao thừa ngay": jump to 23:55. The events skipped over are marked, not played. */
    skip() {
      if (!this.canSkip) return false;
      advanceTo(NIGHT.skipTo, false);
      phase = phaseAt(save.night.clockMin);
      return true;
    },

    /** The lantern is on the water: this night is done. */
    finishMidnight() { save.night.midnightDone = true; save.night.clockMin = NIGHT.midnight; phase = "newyear"; },

    /** Start the next night: the clock back to 21:00; stamps, parts and the lantern stay. */
    nextNight() {
      save.night = { index: save.night.index + 1, clockMin: NIGHT.start, fired: [], midnightDone: false };
      save.banhChung = { state: "none", startClockMin: null };
      phase = phaseAt(NIGHT.start);
    },

    // -------------------------------------------------------- bánh chưng (A08): 30 night minutes in the pot
    startBanhChung() {
      const now = save.night.clockMin;
      // wrapped late, grandma swaps in one that is already cooked, so it is ready before midnight
      save.banhChung = now >= NIGHT.banhChungSwapAfter ? { state: "ready", startClockMin: now } : { state: "boiling", startClockMin: now };
      return save.banhChung.state;
    },
    banhChungState() {
      const b = save.banhChung;
      if (b.state === "boiling" && b.startClockMin !== null && save.night.clockMin >= this.banhChungReadyAt!) b.state = "ready";
      return b.state;
    },
    /** When the pot's bánh is ready (night minutes): 30 after wrapping, but by 23:45 at the latest. */
    get banhChungReadyAt(): number | null {
      const b = save.banhChung;
      return b.startClockMin === null ? null : Math.min(b.startClockMin + NIGHT.banhChungCook, NIGHT.hold);
    },
    /** Take the cooked bánh out of the pot (A08's stamp is given then). */
    takeBanhChung() {
      if (this.banhChungState() !== "ready") return false;
      save.banhChung = { ...save.banhChung, state: "taken" };
      return true;
    },
  };
}
export type Night = ReturnType<typeof createNight>;
