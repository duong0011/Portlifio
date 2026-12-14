// Phases 3 and 4 (GDD v2, P1 and P2): the pure rules behind the eight activities after the slice, and the timed world
// they live in. A04 ring toss, A11 the lion drum, A08 wrapping bánh chưng, A09 the scholar's word, A13 stargazing, A02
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

// ------------------------------------------------------------ A11 the lion drum (Cue kit)
export const DRUM = { bpm: 104, leadIn: 2 };
/** The drum chart: four bars of the lion's beat (tùng tùng cắc), in seconds from the start. */
export function drumChart(): number[] {
  const beat = 60 / DRUM.bpm;
  // per bar, the beats (in quarter notes) that are struck
  const bars = [[0, 1, 2, 3], [0, 1, 2, 2.5, 3], [0, 0.5, 1, 2, 3], [0, 1, 1.5, 2, 2.5, 3]];
  const out: number[] = [];
  for (let rep = 0; rep < 1; rep++)
    bars.forEach((bar, b) => { for (const q of bar) out.push(DRUM.leadIn + (b * 4 + q) * beat); });
  // a closing roll on the last bar's downbeat
  out.push(DRUM.leadIn + 16 * beat, DRUM.leadIn + 17 * beat);
  return out;
}

// ------------------------------------------------------------ A08 bánh chưng (Drag kit): fill, fold, tie, then the pot
/** What goes on the leaves, in order: two leaves, rice, beans, pork, beans, rice. */
export const WRAP_ORDER = ["la", "la", "gao", "dau", "thit", "dau", "gao"] as const;
export type WrapItem = (typeof WRAP_ORDER)[number];
export const WRAP_NAME: Record<WrapItem, string> = { la: "Lá dong", gao: "Gạo nếp", dau: "Đỗ xanh", thit: "Thịt" };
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
  { part: "word.phuc", text: "Phúc", meaning: "may mắn, đủ đầy" },
  { part: "word.loc", text: "Lộc", meaning: "tài lộc, làm ăn thuận" },
  { part: "word.an", text: "An", meaning: "bình an" },
  { part: "word.tam", text: "Tâm", meaning: "tấm lòng" },
  { part: "word.tho", text: "Thọ", meaning: "sống lâu, khoẻ mạnh" },
  { part: "word.duyen", text: "Duyên", meaning: "gặp gỡ, nhân duyên" },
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

// ------------------------------------------------------------ A13 stargazing (Drag kit): join a constellation's stars
/** Vietnamese folk names; stars in the sky window (0..1, y down), joined in order. */
export const CONSTELLATIONS: { id: string; name: string; note: string; stars: P2[] }[] = [
  { id: "bac-dau", name: "Sao Bắc Đẩu", note: "Bảy ngôi sao hình cái gáo, chỉ hướng bắc.",
    stars: [[0.18, 0.3], [0.3, 0.34], [0.41, 0.4], [0.52, 0.47], [0.56, 0.64], [0.75, 0.66], [0.78, 0.48]] },
  { id: "sao-cay", name: "Sao Cày", note: "Ba sao thẳng hàng là lưỡi cày; người xưa xem để biết mùa.",
    stars: [[0.3, 0.2], [0.36, 0.42], [0.47, 0.5], [0.55, 0.53], [0.63, 0.56], [0.7, 0.78]] },
  { id: "than-nong", name: "Sao Thần Nông", note: "Hình con bọ cạp, sao Tâm đỏ ở giữa; mùa màng theo nó.",
    stars: [[0.15, 0.25], [0.25, 0.32], [0.33, 0.42], [0.42, 0.5], [0.5, 0.6], [0.58, 0.72], [0.7, 0.78], [0.8, 0.7], [0.84, 0.58]] },
];
/** The next constellation to show: the first not yet joined, then round again. */
export function nextConstellation(done: string[], night = 1) {
  const left = CONSTELLATIONS.filter((c) => !done.includes(c.id));
  return left[0] ?? CONSTELLATIONS[(night - 1 + done.length) % CONSTELLATIONS.length];
}
/** Faint stars around the constellation, seeded per constellation (kept off its own stars). */
export function skyStars(id: string, n = 70): { p: P2; r: number }[] {
  const c = CONSTELLATIONS.find((q) => q.id === id) ?? CONSTELLATIONS[0];
  const r = rng(id.length * 977 + id.charCodeAt(0));
  const out: { p: P2; r: number }[] = [];
  while (out.length < n) {
    const p: P2 = [r(), r()];
    if (c.stars.some((s) => Math.hypot(s[0] - p[0], s[1] - p[1]) < 0.06)) continue;
    out.push({ p, r: 0.4 + r() * 1.1 });
  }
  return out;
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
export const FLOWERS = { mai: { part: "offering.mai", name: "Cành mai", color: "#f6c945" }, dao: { part: "offering.dao", name: "Cành đào", color: "#f28fb0" } };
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
export const SECRETS = [{ id: "secret.golden-carp", name: "Cá chép vàng dưới cầu gỗ", stay: 3 }];
export const secretCarpOk = (min: number, x: number, z: number, bridge: { x: number; z: number }) =>
  min >= 23 * 60 && Math.abs(x - bridge.x) < 1.6 && Math.abs(z - bridge.z) < 1.4;
/** Mùng Một's gift from Vịt (once): a red envelope. */
export const LIXI_COSMETIC = "cosmetic.lixi";

/** A lantern in words for the postcard: its parts' names. */
export const partName = (id: string | null) => (id ? PART.get(id)?.name ?? id : null);
