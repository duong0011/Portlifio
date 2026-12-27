// Phases 3 and 4 (GDD v2, P1 and P2): the pure rules behind the eight activities after the slice, and the timed world
// they live in. A04 ring toss, A11 the lion drum, A08 wrapping bánh chưng, A09 the scholar's word, A13 stargazing (now only stargaze.ts), A02
// fireflies, A06 lô tô, A15 the flower market; the lion parade's route by the clock; the secret; Mùng Một.
// No engine: the dialogs (games.ts) and the scene (festival.ts) use these, the tests check them.
import { NIGHT, PART } from "./data.ts";
import type { P2 } from "./kits.ts";
import type { XZ } from "./layout.ts";

/** A small seeded generator (mulberry32), so a round can be replayed and tested. */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ------------------------------------------------------------ A04 ring toss (Throw kit)
/** Six bottles in three rows, seen from the throwing line: x across (-1..1), d how far (0 at the line, 1 at the back). */
export const RING_PEGS: { x: number; d: number; pts: number }[] = [
  { x: -0.42, d: 0.4, pts: 10 }, { x: 0, d: 0.4, pts: 10 }, { x: 0.42, d: 0.4, pts: 10 },
  { x: -0.21, d: 0.63, pts: 20 }, { x: 0.21, d: 0.63, pts: 20 },
  { x: 0, d: 0.86, pts: 30 },
];
export const RINGS = { count: 5, period: 1.3, ringer: 0.07, leaner: 0.14 };
/** Where a ring lands: across by the aim, as far as the power (0..1 of the table), with the hand's wobble. */
export function ringLanding(aimX: number, power: number, wobble: { x: number; d: number }, assist = false) {
  const k = assist ? 0.5 : 1;
  return { x: aimX + wobble.x * k, d: Math.min(1.1, Math.max(0, power)) + wobble.d * k };
}
/** A ringer (over the bottle's neck) scores the bottle; close enough to lean on it scores 5; else 0. */
export function ringScoreAt(p: { x: number; d: number }, assist = false): { pts: number; peg: number | null; ringer: boolean } {
  const ringer = RINGS.ringer * (assist ? 1.5 : 1), leaner = RINGS.leaner * (assist ? 1.3 : 1);
  let best = -1, bestD = Infinity;
  RING_PEGS.forEach((g, i) => { const dd = Math.hypot(p.x - g.x, (p.d - g.d) * 1.4); if (dd < bestD) { bestD = dd; best = i; } });
  if (bestD <= ringer) return { pts: RING_PEGS[best].pts, peg: best, ringer: true };
  if (bestD <= leaner) return { pts: 5, peg: best, ringer: false };
  return { pts: 0, peg: null, ringer: false };
}
export const ringWobble = (t: number, assist = false) => { const a = assist ? 0.04 : 0.09; return { x: a * Math.sin(t * 2.3), d: a * 0.6 * Math.sin(t * 1.6 + 1) }; };

// ------------------------------------------------------------ A11 the lion drum: a dance on the beat
// Each measure (4 beats) shows a row of arrows. The player types them in order (arrows or WASD; a wrong key empties the
// row, to type again while there is time), then strikes the drum (Space) as the metronome's cursor crosses the 4th beat.
// The strike's timing error gives the judgement; an unfinished row or no strike in the window is a Miss. There is no
// fail state: the song always plays to its end.
export const DRUM = { bpm: 104, beats: 4, hitBeat: 3, measures: 16, countIn: 1 };
export type Arrow = "left" | "up" | "right" | "down";
export const ARROWS: readonly Arrow[] = ["left", "up", "right", "down"];
export type DanceJudge = "perfect" | "great" | "cool" | "bad" | "miss";
/** The timing windows (ms, either side of the beat), widest last. */
export const DANCE_WINDOW = { perfect: 45, great: 90, cool: 140, bad: 200 } as const;
export const DANCE_POINTS: Record<DanceJudge, number> = { perfect: 100, great: 80, cool: 50, bad: 20, miss: 0 };
export const drumBeat = () => 60 / DRUM.bpm;
export const drumMeasureLen = () => DRUM.beats * drumBeat();
/** How many arrows measure m (0-based) asks for: 3 at the start, rising to 7 over the song. */
export const danceLength = (m: number) => Math.min(7, 3 + Math.floor((m * 5) / DRUM.measures));
/**
 * The song: per measure its arrows, when its row opens for typing (s, from the start; the first row opens at once,
 * the next ones as the strike window before them closes) and the beat to strike on. One count-in measure first.
 */
export function drumMeasures(seed: number) {
  const r = rng(seed), measure = drumMeasureLen(), beat = drumBeat(), close = DANCE_WINDOW.bad / 1000;
  const out: { arrows: Arrow[]; open: number; hit: number }[] = [];
  for (let m = 0; m < DRUM.measures; m++) {
    const arrows: Arrow[] = [];
    for (let k = 0; k < danceLength(m); k++) {
      let a: Arrow;
      do a = ARROWS[Math.floor(r() * 4)]; while (k >= 2 && a === arrows[k - 1] && a === arrows[k - 2]);   // no three alike
      arrows.push(a);
    }
    const hit = (DRUM.countIn + m) * measure + DRUM.hitBeat * beat;
    out.push({ arrows, open: m === 0 ? 0 : out[m - 1].hit + close, hit });
  }
  return out;
}
/** A strike's timing error (ms, early or late) as a judgement; assist widens every window by half. */
export function judgeTiming(ms: number, assist = false): DanceJudge {
  const k = assist ? 1.5 : 1, e = Math.round(Math.abs(ms) * 100) / 100;   // to 0.01 ms: no float dust on a window's edge
  return e <= DANCE_WINDOW.perfect * k ? "perfect" : e <= DANCE_WINDOW.great * k ? "great" : e <= DANCE_WINDOW.cool * k ? "cool" : e <= DANCE_WINDOW.bad * k ? "bad" : "miss";
}
/**
 * Score of a run of judgements, 0..100: each move's points, Perfect and Great chains adding 10 % per move in the chain
 * after the first (up to +50 %); Cool, Bad and Miss break the chain. Also the combo now, the best combo and the
 * current chain of Perfects ("Perfect ×3").
 */
export function comboScore(judges: readonly DanceJudge[], measures = DRUM.measures) {
  const bonus = (c: number) => 1 + 0.1 * Math.min(5, Math.max(0, c - 1));
  let raw = 0, combo = 0, best = 0, perfects = 0, max = 0;
  for (let i = 0; i < measures; i++) max += DANCE_POINTS.perfect * bonus(i + 1);
  for (const j of judges) {
    if (j === "perfect" || j === "great") combo++; else combo = 0;
    perfects = j === "perfect" ? perfects + 1 : 0;
    best = Math.max(best, combo);
    raw += DANCE_POINTS[j] * (combo ? bonus(combo) : 1);
  }
  return { score: Math.round((100 * raw) / max), combo, best, perfects };
}
/** A run of the song: rows typed and strikes judged (times in s from the start). */
export function danceState(seed: number, assist = false) {
  return { measures: drumMeasures(seed), assist, m: 0, typed: 0, judges: [] as DanceJudge[], wrong: 0 };
}
type Dance = ReturnType<typeof danceState>;
/** The row being typed at time t (null between the last strike and the end, or once all are judged). */
export const danceRow = (s: Dance, t: number) => (s.m < s.measures.length && t >= s.measures[s.m].open ? s.measures[s.m] : null);
const windowS = (s: Dance) => (DANCE_WINDOW.bad * (s.assist ? 1.5 : 1)) / 1000;
/** An arrow key: "ok" (lit), "done" (the row is complete), "wrong" (the row empties), or null (no row, or already complete). */
export function danceKey(s: Dance, t: number, a: Arrow): "ok" | "done" | "wrong" | null {
  const row = danceRow(s, t);
  if (!row || s.typed >= row.arrows.length) return null;
  if (row.arrows[s.typed] !== a) { s.typed = 0; s.wrong++; return "wrong"; }
  s.typed++;
  return s.typed === row.arrows.length ? "done" : "ok";
}
/** The drum (Space): judged when inside the strike window of the current row; null outside it (no penalty). */
export function danceStrike(s: Dance, t: number): DanceJudge | null {
  const row = danceRow(s, t);
  if (!row || Math.abs(t - row.hit) > windowS(s)) return null;
  const j = s.typed < row.arrows.length ? "miss" : judgeTiming((t - row.hit) * 1000, s.assist);
  s.judges.push(j); s.m++; s.typed = 0;
  return j;
}
/** Time passes: a row whose strike window has closed without a strike is a Miss. Returns the misses added. */
export function danceUpdate(s: Dance, t: number): number {
  let n = 0;
  while (s.m < s.measures.length && t > s.measures[s.m].hit + windowS(s)) { s.judges.push("miss"); s.m++; s.typed = 0; n++; }
  return n;
}
/** The song is over (every row judged). */
export const danceDone = (s: Dance) => s.m >= s.measures.length;

// ------------------------------------------------------------ A08 bánh chưng (Drag kit): fill, fold, tie, then the pot
/** What goes on the leaves, in order: two leaves, rice, beans, pork, beans, rice. */
export const WRAP_ORDER = ["la", "la", "gao", "dau", "thit", "dau", "gao"] as const;
export type WrapItem = (typeof WRAP_ORDER)[number];
export const WRAP_NAME: Record<WrapItem, string> = { la: "Leaf", gao: "Sticky rice", dau: "Mung beans", thit: "Pork" };
/** Folding: trace the square (unit square, 0..1); tying: two strings across. */
export const WRAP_SQUARE: P2[] = [[0.2, 0.2], [0.8, 0.2], [0.8, 0.8], [0.2, 0.8], [0.2, 0.2]];
export const WRAP_TIES: P2[][] = [[[0.5, 0.08], [0.5, 0.92]], [[0.08, 0.5], [0.92, 0.5]]];
export type WrapStage = "fill" | "fold" | "tie" | "done";
export function wrapState() { return { stage: "fill" as WrapStage, filled: 0, tie: 0, mistakes: 0 }; }
/** Put an item on the leaves: the right next one goes on (true); a wrong one is only counted (no fail). */
export function wrapAdd(s: ReturnType<typeof wrapState>, item: WrapItem): boolean {
  if (s.stage !== "fill") return false;
  if (WRAP_ORDER[s.filled] !== item) { s.mistakes++; return false; }
  s.filled++;
  if (s.filled >= WRAP_ORDER.length) s.stage = "fold";
  return true;
}
/** The fold or a tie was traced: move on. */
export function wrapNext(s: ReturnType<typeof wrapState>) {
  if (s.stage === "fold") s.stage = "tie";
  else if (s.stage === "tie") { s.tie++; if (s.tie >= WRAP_TIES.length) s.stage = "done"; }
  return s.stage;
}
/** The night minute the pot is ready: 30 minutes, but never after 23:45 (the player is at the pier from then). */
export const banhChungReadyAt = (start: number) => Math.min(start + NIGHT.banhChungCook, NIGHT.hold);

// ------------------------------------------------------------ A09 the scholar's word (Drag kit)
export const WORDS: { part: string; text: string; meaning: string }[] = [
  { part: "word.phuc", text: "Blessing", meaning: "luck and plenty" },
  { part: "word.loc", text: "Fortune", meaning: "wealth, good business" },
  { part: "word.an", text: "Peace", meaning: "safe and calm" },
  { part: "word.tam", text: "Heart", meaning: "kindness" },
  { part: "word.tho", text: "Long Life", meaning: "years of good health" },
  { part: "word.duyen", text: "Affinity", meaning: "fated meetings" },
];
/**
 * The brush stroke the player traces under the scholar's word (unit square): one sweeping stroke per word, a different
 * shape each, from a thick start (left) to a flying tail (right).
 */
export function brushGuide(part: string): P2[] {
  const i = Math.max(0, WORDS.findIndex((w) => w.part === part));
  const amp = 0.08 + 0.025 * (i % 3), waves = 1 + (i % 2) * 0.5, lift = 0.05 * ((i % 4) - 1.5);
  const pts: P2[] = [];
  for (let k = 0; k <= 24; k++) {
    const u = k / 24;
    pts.push([0.12 + 0.76 * u, 0.62 + lift * u - amp * Math.sin(Math.PI * waves * u) * (1 - 0.4 * u)]);
  }
  return pts;
}

// ------------------------------------------------------------ A06 lô tô (Cue kit): mark the called numbers on your card
export const LOTO = { rows: 3, perRow: 5, calls: 15, onCard: 10, gap: 2.6, assistGap: 3.6 };
/** A card (3 rows of 5 numbers, 1..90, each row sorted) and the caller's numbers, most of them on the card. */
export function lotoRound(seed: number) {
  const r = rng(seed), pool = Array.from({ length: 90 }, (_, i) => i + 1);
  const take = () => pool.splice(Math.floor(r() * pool.length), 1)[0];
  const card: number[][] = Array.from({ length: LOTO.rows }, () => Array.from({ length: LOTO.perRow }, take).sort((a, b) => a - b));
  const flat = card.flat();
  // make sure one row can be completed: all of row (seeded) is called, then other card numbers, then some not on the card
  const full = card[Math.floor(r() * LOTO.rows)];
  const others = flat.filter((n) => !full.includes(n)).sort(() => r() - 0.5).slice(0, LOTO.onCard - full.length);
  const off = Array.from({ length: LOTO.calls - LOTO.onCard }, take);
  const calls = [...full, ...others, ...off].sort(() => r() - 0.5);
  return { card, calls };
}
/** Marking state: a called number can be marked until the next number is called (the window). */
export function lotoState(round: ReturnType<typeof lotoRound>) {
  return { round, called: 0, marked: new Set<number>(), missed: 0, wrong: 0 };
}
/** The caller calls the next number (closing the last one's window). Returns the number or null at the end. */
export function lotoCall(s: ReturnType<typeof lotoState>): number | null {
  const last = s.round.calls[s.called - 1];
  if (last !== undefined && s.round.card.flat().includes(last) && !s.marked.has(last)) s.missed++;
  if (s.called >= s.round.calls.length) return null;
  return s.round.calls[s.called++];
}
/** Mark a number: only the one just called counts. */
export function lotoMark(s: ReturnType<typeof lotoState>, n: number): "ok" | "late" | "wrong" {
  if (s.marked.has(n)) return "ok";
  const current = s.round.calls[s.called - 1];
  if (n === current && s.round.card.flat().includes(n)) { s.marked.add(n); return "ok"; }
  if (s.round.calls.slice(0, s.called - 1).includes(n)) return "late";
  s.wrong++;
  return "wrong";
}
/** A row all marked: "Kinh!". */
export const lotoKinh = (s: ReturnType<typeof lotoState>) => s.round.card.some((row) => row.every((n) => s.marked.has(n)));
/** 0..100: the card numbers called that were marked; a kinh adds 20 (capped). */
export function lotoScore(s: ReturnType<typeof lotoState>) {
  const flat = s.round.card.flat(), on = s.round.calls.slice(0, s.called).filter((n) => flat.includes(n)).length;
  return Math.min(100, Math.round((100 * s.marked.size) / Math.max(1, on)) + (lotoKinh(s) ? 20 : 0));
}

// ------------------------------------------------------------ A15 the flower market (Drag kit): dress a branch
export const BRANCH_SPOTS: P2[] = [[0.26, 0.56], [0.36, 0.44], [0.47, 0.36], [0.56, 0.48], [0.66, 0.3], [0.75, 0.4]];
export const FLOWERS = { mai: { part: "offering.mai", name: "Apricot Branch", color: "#f6c945" }, dao: { part: "offering.dao", name: "Peach Branch", color: "#f28fb0" } };
/** Drop a blossom at p: it sets on the nearest free bud within reach (0.09; assist 0.14). */
export function placeBlossom(filled: boolean[], p: P2, assist = false): number | null {
  const reach = assist ? 0.14 : 0.09;
  let best: number | null = null, bd = Infinity;
  BRANCH_SPOTS.forEach((s, i) => { const d = Math.hypot(s[0] - p[0], s[1] - p[1]); if (!filled[i] && d <= reach && d < bd) { bd = d; best = i; } });
  if (best !== null) filled[best] = true;
  return best;
}

// ------------------------------------------------------------ the lion parade (GDD v2 night: 22:00 to 22:30)
/** From the market, round the south of the ring past the gate, to the games square's lion yard. */
export const LION_ROUTE: XZ[] = [[38, -36], [38, -16], [32, -12], [-32, -12], [-38, -16], [-38, -30], [-52, -30]];
export const LION = { start: 22 * 60, arrive: 22 * 60 + 10, rest: 22 * 60 + 30, yard: [-58, -30] as XZ };
export type LionMode = "wait" | "parade" | "perform" | "rest";
/** Where the lion is at a night minute, and what it does: before 22:00 it waits at the market end of its route. */
export function lionAt(min: number): { x: number; z: number; heading: number; mode: LionMode } {
  const lens = [0];
  for (let i = 1; i < LION_ROUTE.length; i++) lens.push(lens[i - 1] + Math.hypot(LION_ROUTE[i][0] - LION_ROUTE[i - 1][0], LION_ROUTE[i][1] - LION_ROUTE[i - 1][1]));
  const total = lens[lens.length - 1];
  const at = (d: number) => {
    let i = 1; while (i < lens.length - 1 && lens[i] < d) i++;
    const a = LION_ROUTE[i - 1], b = LION_ROUTE[i], u = Math.min(1, Math.max(0, (d - lens[i - 1]) / (lens[i] - lens[i - 1] || 1)));
    return { x: a[0] + (b[0] - a[0]) * u, z: a[1] + (b[1] - a[1]) * u, heading: Math.atan2(b[0] - a[0], b[1] - a[1]) };
  };
  if (min < LION.start) return { ...at(0), mode: "wait" };
  if (min < LION.arrive) return { ...at((total * (min - LION.start)) / (LION.arrive - LION.start)), mode: "parade" };
  const end = at(total);
  return { ...end, heading: -Math.PI / 2, mode: min < LION.rest ? "perform" : "rest" };
}
/** The parade's length (m) and speed at normal clock speed (m/s), for the tests and the GDD. */
export function lionPace() {
  let total = 0;
  for (let i = 1; i < LION_ROUTE.length; i++) total += Math.hypot(LION_ROUTE[i][0] - LION_ROUTE[i - 1][0], LION_ROUTE[i][1] - LION_ROUTE[i - 1][1]);
  const seconds = (LION.arrive - LION.start) / NIGHT.rate;
  return { total, seconds, speed: total / seconds };
}

// ------------------------------------------------------------ A02 fireflies: more of them in the quiet hour
export const fireflyCount = (min: number) => (min >= 23 * 60 ? 60 : min >= 22 * 60 ? 36 : 22);

// ------------------------------------------------------------ the secret and Mùng Một
/** Stand still at the top of the canal's footbridge in the quiet hour: a golden carp leaps. */
export const SECRETS = [{ id: "secret.golden-carp", name: "The golden carp under the wooden bridge", stay: 3 }];
export const secretCarpOk = (min: number, x: number, z: number, bridge: { x: number; z: number }) =>
  min >= 23 * 60 && Math.abs(x - bridge.x) < 1.6 && Math.abs(z - bridge.z) < 1.4;
/** Mùng Một's gift from Vịt (once): a red envelope. */
export const LIXI_COSMETIC = "cosmetic.lixi";

/** A lantern in words for the postcard: its parts' names. */
export const partName = (id: string | null) => (id ? PART.get(id)?.name ?? id : null);
