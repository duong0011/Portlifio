// Câu cá (fishing), the fair's mini game on a 420 × 420 canvas: a side view of the river at night from the stone quay.
// Hold to charge the cast (the power swings up and down), let go to cast: the angler swings the bamboo rod, the line
// arcs out and the night float (its tip glows) lands farther with more power. Wait through the nibbles; when the float
// is pulled under and "!" pops, tap fast to hook. Then the reel: a fish icon darts up and down a wooden meter, and
// holding lifts the green catch bar (letting go lets it fall). Keep the fish inside the bar to fill the gauge beside
// it; full lands the fish, empty loses it. A landed fish bursts out of the water and flies in an arc into the angler's
// raised hand, and a card shows what it is. Five casts.
// Drawn as a cartoon like the sack race (src/game/sackRace.ts): a dark warm outline, Baloo 2 labels, a cached still
// background, wooden plaques with a gold rim. Used by src/game/minigames.js (the dialog, score bar, shared particles).
import { sfx } from "./sound.js";

const S = 420;
const FONT = "'Baloo 2', system-ui, sans-serif";
const INK = "#3A2418";   // the outline of everything drawn
const WATER = 168;       // the far bank's waterline
const QUAY = { edge: 138, top: 298, front: 318 };   // the quay: its river edge (x), its pavement's back and front (y)
const CX = 62, CY = 316;                             // the angler's feet
const ROD = 128;                                     // the rod's length
const CASTS = 5;
const HOOK_WINDOW = 0.62;                            // seconds to tap after the bite
// the reel meter: the frame, the track the fish and the catch bar move in, the progress gauge beside it
const FRAME = { x: 340, y: 58, w: 72, h: 318 };
const TRACK = { x: 352, y: 72, w: 34, h: 290 };
const GAUGE = { x: 393, y: 72, w: 11, h: 290 };
// the reel's tuning (pixels of the track, seconds)
export const TUNE = {
  bar: 82,          // the catch bar's height (28% of the track)
  lift: 760,        // its acceleration up while held (px/s²)
  gravity: 600,     // and down when let go
  vmax: 380,        // its top speed
  bounce: 0.45,     // how much speed it keeps bouncing off the bottom
  start: 0.3,       // the gauge when hooked
  fill: 0.25,       // the gauge's fill per second with the fish in the bar
  drain: 0.14,      // its drain per second outside, plus drainHard × difficulty
  drainHard: 0.06,
  grace: 0.8,       // no drain for this long after the hook
};

export interface FishingApi {
  add(n: number, x: number, y: number, quiet?: boolean): void;
  left(text: string): void;
  end(): void;
  readonly ended: boolean;
}
type Burst = (x: number, y: number, colors: string[], n?: number, speed?: number) => void;

/** How a fish moves on the meter: calm drifts, darts jump far and often, sinkers keep low, floaters high, lazy barely moves. */
export type Move = "calm" | "dart" | "sink" | "float" | "lazy";
interface Look {
  kind: "fish" | "boot" | "envelope";
  back: string; belly: string; fin: string; eye: string;
  depth: number;                                   // half the body's height, as a share of its length
  tail: "fork" | "round";
  dorsal: "spiny" | "long" | "peak";
  pattern: "bars" | "scales" | "blotch" | "line" | "none";
  barbels: 0 | 2 | 4;
}
export interface Species {
  id: string; vi: string; en: string;
  cm: [number, number];   // its size range
  pts: number;            // points for an average one (bigger ones a little more)
  d: number;              // difficulty, 0 … 1
  move: Move;
  weight: number;         // how often it bites
  rare?: boolean;
  note?: string;          // the card's line instead of a size
  look: Look;
}
const FISH = (o: Partial<Look>): Look => ({ kind: "fish", back: "#555", belly: "#ddd", fin: "#888", eye: "#F2C14E", depth: 0.2, tail: "fork", dorsal: "peak", pattern: "none", barbels: 0, ...o });
export const SPECIES: Species[] = [
  { id: "ro", vi: "Cá rô", en: "Climbing perch", cm: [12, 22], pts: 10, d: 0.22, move: "calm", weight: 26,
    look: FISH({ back: "#56643A", belly: "#DCD9A2", fin: "#8E7C40", eye: "#E5532F", depth: 0.25, tail: "round", dorsal: "spiny", pattern: "bars" }) },
  { id: "chep", vi: "Cá chép", en: "Carp", cm: [30, 56], pts: 15, d: 0.4, move: "calm", weight: 22,
    look: FISH({ back: "#8A5726", belly: "#F2CF7E", fin: "#D9703A", depth: 0.22, pattern: "scales", barbels: 2 }) },
  { id: "basa", vi: "Cá basa", en: "Basa catfish", cm: [36, 70], pts: 16, d: 0.45, move: "float", weight: 16,
    look: FISH({ back: "#566C7C", belly: "#EAF0F2", fin: "#8DA2AE", eye: "#DDE8EE", depth: 0.19, pattern: "line", barbels: 2 }) },
  { id: "tre", vi: "Cá trê", en: "Walking catfish", cm: [24, 46], pts: 20, d: 0.55, move: "sink", weight: 14,
    look: FISH({ back: "#3D342D", belly: "#BFAE94", fin: "#55463A", eye: "#E8C47A", depth: 0.13, tail: "round", dorsal: "long", barbels: 4 }) },
  { id: "loc", vi: "Cá lóc", en: "Snakehead", cm: [35, 65], pts: 25, d: 0.72, move: "dart", weight: 10,
    look: FISH({ back: "#36452F", belly: "#CFCBA6", fin: "#4C5A3A", eye: "#F0B44A", depth: 0.14, tail: "round", dorsal: "long", pattern: "blotch" }) },
  { id: "vang", vi: "Cá chép vàng", en: "Golden carp", cm: [30, 50], pts: 50, d: 0.86, move: "dart", weight: 4, rare: true,
    look: FISH({ back: "#E58E12", belly: "#FFF1A6", fin: "#FF6A2A", eye: "#FFFFFF", depth: 0.22, pattern: "scales", barbels: 2 }) },
  { id: "boot", vi: "Giày cũ", en: "Old boot", cm: [42, 42], pts: 2, d: 0.06, move: "lazy", weight: 5, note: "Size 42 · a bit soggy",
    look: FISH({ kind: "boot" }) },
  { id: "lixi", vi: "Bao lì xì", en: "Lucky envelope", cm: [0, 0], pts: 20, d: 0.3, move: "float", weight: 3, rare: true, note: "Somebody's lucky money!",
    look: FISH({ kind: "envelope" }) },
];

/** The fish's motion on the meter for a difficulty: spring stiffness, damping, top speed, seconds between new targets. */
export function fishMotion(d: number) {
  const k = 9 + 26 * d;
  return { k, damp: 2 * Math.sqrt(k) * 0.7, vmax: 70 + 200 * d, every: 1.8 - 1.0 * d };
}
export interface Reel { bar: number; bv: number; fy: number; fv: number; target: number; timer: number; prog: number; grace: number; inside: boolean }
export function newReel(): Reel {
  const H = TRACK.h, fy = H * 0.3;
  return { bar: Math.max(0, fy - TUNE.bar / 2), bv: 0, fy, fv: 0, target: fy, timer: 0.5, prog: TUNE.start, grace: TUNE.grace, inside: true };
}
/** Picks where the fish heads next on the meter (measured from the track's bottom). */
function pickTarget(r: Reel, sp: Species, rnd: () => number) {
  const H = TRACK.h, lo = 12, hi = H - 12, span = hi - lo;
  let u: number;
  switch (sp.move) {
    case "sink": u = rnd() < 0.2 ? rnd() : Math.pow(rnd(), 2) * 0.55; break;
    case "float": u = rnd() < 0.2 ? rnd() : 1 - Math.pow(rnd(), 2) * 0.55; break;
    case "lazy": u = (r.fy - lo) / span + (rnd() - 0.6) * 0.2; break;
    case "dart": {
      u = rnd();
      if (rnd() < 0.4 && Math.abs(u - (r.fy - lo) / span) < 0.35) u = (r.fy - lo) / span < 0.5 ? 0.6 + rnd() * 0.4 : rnd() * 0.4;
      break;
    }
    default: u = (r.fy - lo) / span + (rnd() - 0.5) * 0.9;
  }
  return lo + Math.max(0, Math.min(1, u)) * span;
}
/** One step of the reel: the catch bar (held or not), the fish, the gauge. Pure, so it can be tuned in a test. */
export function stepReel(r: Reel, sp: Species, held: boolean, dt: number, rnd: () => number = Math.random) {
  const H = TRACK.h, B = TUNE.bar;
  // the catch bar: lift while held, gravity when not, a bounce off the bottom
  r.bv += (held ? TUNE.lift : -TUNE.gravity) * dt;
  r.bv = Math.max(-TUNE.vmax, Math.min(TUNE.vmax, r.bv));
  r.bar += r.bv * dt;
  if (r.bar < 0) { r.bar = 0; r.bv = r.bv < -90 ? -r.bv * TUNE.bounce : 0; }
  if (r.bar > H - B) { r.bar = H - B; r.bv = Math.min(0, r.bv); }
  // the fish: a springy pull toward a target it picks now and then
  const m = fishMotion(sp.d);
  r.timer -= dt;
  if (r.timer <= 0) { r.timer = m.every * (0.6 + rnd() * 0.8); r.target = pickTarget(r, sp, rnd); }
  r.fv += ((r.target - r.fy) * m.k - r.fv * m.damp) * dt;
  r.fv = Math.max(-m.vmax, Math.min(m.vmax, r.fv));
  r.fy += r.fv * dt;
  if (r.fy < 10) { r.fy = 10; r.fv = 0; }
  if (r.fy > H - 10) { r.fy = H - 10; r.fv = 0; }
  // the gauge
  r.inside = r.fy >= r.bar && r.fy <= r.bar + B;
  r.grace -= dt;
  if (r.inside) r.prog += TUNE.fill * dt;
  else if (r.grace <= 0) r.prog -= (TUNE.drain + TUNE.drainHard * sp.d) * dt;
  r.prog = Math.max(0, Math.min(1, r.prog));
  return r.prog >= 1 ? "caught" : r.prog <= 0 ? "lost" : null;
}

type State = "idle" | "charge" | "cast" | "wait" | "bite" | "reel" | "jump" | "show" | "lost" | "done";
type Mood = "calm" | "focus" | "wow" | "strain" | "joy" | "sad";
interface Pose { hx: number; hy: number; a: number; lean: number; bend: number; bx: number; by: number; raise: number }
interface Drop { x: number; y: number; vx: number; vy: number; r: number; floor: number; warm: boolean }
interface Ring { x: number; y: number; r: number; max: number; t: number; life: number; s: number }
interface Pop { text: string; color: string; x: number; y: number; t: number; size: number }
interface Lotus { x: number; y: number; v: number; ph: number; c: string }
interface Pt { x: number; y: number }

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const easeOut = (k: number) => 1 - Math.pow(1 - clamp01(k), 3);
const easeInOut = (k: number) => { k = clamp01(k); return k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2; };
const easeBack = (k: number) => { k = clamp01(k); const c = 1.9; return 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2); };
const tri = (x: number) => 1 - Math.abs(((x % 2) + 2) % 2 - 1);   // 0 → 1 → 0 over 2

export function createFishing(api: FishingApi, burst: Burst) {
  let state: State = "idle", st = 0, t = 0, held = false, frozen = false;
  let casts = CASTS, power = 0, castP = 0, shake = 0, meterK = 0, mood: Mood = "calm";
  let land = { x: 250, y: 270, s: 0.85 };
  let sp = SPECIES[0], cm = 20, pts = 10, forced: Species | null = null;
  let flight: { x0: number; y0: number; dur: number; arc: number; u: number } | null = null;
  let released = false, swingFrom = -2;
  let biteAt = 2, nibbles: number[] = [], dip = 0, dipV = 0, sunk = 0;
  let reel = newReel(), fight: Pt = { x: 250, y: 270 }, splashT = 0, tickT = 0, flick = 0;
  let jump: { x0: number; y0: number; u: number; a0: number } | null = null;
  let lostFrom: Pt = { x: 0, y: 0 };
  let leap: { x: number; y: number; vx: number; vy: number; a: number; t: number; floor: number } | null = null;
  let bg: HTMLCanvasElement | null = null;
  const caught: Species[] = [];
  const drops: Drop[] = [], rings: Ring[] = [], pops: Pop[] = [];
  const lotus: Lotus[] = [
    { x: 120, y: 206, v: 6, ph: 0, c: "#F27A9A" }, { x: 260, y: 236, v: 4.5, ph: 2, c: "#FFB347" }, { x: 380, y: 192, v: 5.2, ph: 4, c: "#F25A5A" },
  ];
  const pose: Pose = { hx: CX + 18, hy: CY - 46, a: -0.8, lean: 0, bend: 0, bx: 0, by: 1, raise: 0 };
  api.left(`Casts ${casts}`);

  const fishLen = () => sp.look.kind === "boot" ? 44 : sp.look.kind === "envelope" ? 36 : Math.max(32, Math.min(62, 26 + cm * 0.55));
  const raisedHand = (): Pt => ({ x: CX + 36, y: CY - 126 });
  const pop = (text: string, color: string, x: number, y: number, size = 18) => pops.push({ text, color, x: Math.max(70, Math.min(300, x)), y, t: 0, size });
  const splash = (x: number, y: number, n: number, speed: number, s = 1) => {
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + rand(-0.9, 0.9);
      const v = speed * rand(0.45, 1) * s;
      drops.push({ x: x + rand(-4, 4) * s, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: rand(1.2, 2.6) * s, floor: y + rand(-1, 3), warm: Math.random() < 0.35 });
    }
  };
  const ring = (x: number, y: number, max: number, s = 1, life = 1) => rings.push({ x, y, r: 2, max, t: 0, life, s });
  const choose = () => {
    if (forced) return forced;
    const far = castP > 0.8;
    const w = SPECIES.map((f) => f.weight * (far && (f.rare || f.d > 0.6) ? 1.6 : 1));
    let r = Math.random() * w.reduce((a, b) => a + b, 0);
    for (let i = 0; i < SPECIES.length; i++) { r -= w[i]; if (r <= 0) return SPECIES[i]; }
    return SPECIES[0];
  };
  const rodPts = (p: Pose): RodPts => {
    const dx = Math.cos(p.a), dy = Math.sin(p.a);
    const butt = { x: p.hx - dx * 22, y: p.hy - dy * 22 };
    const ctrl = { x: p.hx + dx * ROD * 0.42, y: p.hy + dy * ROD * 0.42 };
    const tip = { x: p.hx + dx * (ROD - 22) + p.bx * p.bend, y: p.hy + dy * (ROD - 22) + p.by * p.bend };
    return { butt, hand: { x: p.hx, y: p.hy }, ctrl, tip, dx, dy };
  };
  const flightAt = (u: number): Pt => {
    const f = flight!;
    return { x: lerp(f.x0, land.x, u), y: lerp(f.y0, land.y, u) - f.arc * 4 * u * (1 - u) };
  };
  // the fish in the catch arc: from the water up high and down into the raised hand
  const jumpAt = (u: number) => {
    const j = jump!, h = raisedHand(), L = fishLen();
    const x1 = h.x, y1 = h.y + L * 0.45, peak = (j.y0 + y1) / 2 - 74;
    return { x: lerp(j.x0, x1, u), y: lerp(j.y0, y1, u) - peak * 4 * u * (1 - u), a: lerp(j.a0, -Math.PI / 2 - Math.PI * 2, easeInOut(u)) };
  };
  const mouthOf = (x: number, y: number, a: number, L: number): Pt => ({ x: x + Math.cos(a) * L * 0.48, y: y + Math.sin(a) * L * 0.48 });

  // ---------------------------------------------------------------- the steps of a cast
  const toIdle = () => {
    flight = null; jump = null;
    if (casts <= 0) { state = "done"; st = 0; api.left("No casts left"); api.end(); }
    else { state = "idle"; st = 0; }
  };
  const castOut = () => {
    castP = power;
    casts--; api.left(`Casts ${casts}`);
    state = "cast"; st = 0; released = false; swingFrom = pose.a;
    land = { x: 168 + castP * 156, y: 318 - castP * 90, s: 1 - castP * 0.3 };
    sp = choose(); forced = null;
    cm = sp.cm[0] + Math.round(Math.random() * (sp.cm[1] - sp.cm[0]));
    const k = sp.cm[1] > sp.cm[0] ? (cm - sp.cm[0]) / (sp.cm[1] - sp.cm[0]) : 0.5;
    pts = Math.max(1, Math.round(sp.pts * (0.85 + 0.3 * k)));
    sfx("whoosh");
    if (castP > 0.9) pop("Perfect cast!", "#8CF29A", CX + 46, CY - 128, 17);
  };
  const landed = () => {
    state = "wait"; st = 0; flight = null;
    splash(land.x, land.y, 12, 120, land.s); ring(land.x, land.y, 34 * land.s, land.s, 1.1); ring(land.x, land.y, 18 * land.s, land.s, 0.8);
    sfx("drum");
    biteAt = rand(1.7, 3.6) - castP * 0.4;
    nibbles = Array.from({ length: Math.floor(rand(0, 3)) }, () => rand(0.7, biteAt - 0.45)).sort((a, b) => a - b);
    dip = -4 * land.s; dipV = 0; sunk = 0;
  };
  const bite = () => {
    state = "bite"; st = 0;
    sfx("open");
    splash(land.x, land.y, 6, 70, land.s); ring(land.x, land.y, 30 * land.s, land.s, 0.9);
  };
  const hook = () => {
    state = "reel"; st = 0; shake = 0.35; mood = "strain";
    reel = newReel(); splashT = 0.2; tickT = 0; flick = 0;
    fight = { x: land.x, y: land.y };
    sfx("fix");
    splash(land.x, land.y, 14, 140, land.s); ring(land.x, land.y, 38 * land.s, land.s);
    pop("Hooked!", "#FFE08A", land.x, land.y - 40, 20);
  };
  const startJump = () => {
    state = "jump"; st = 0;
    jump = { x0: fight.x, y0: fight.y, u: 0, a0: -2.1 };
    splash(fight.x, fight.y, 26, 210, 1.1); ring(fight.x, fight.y, 44); ring(fight.x, fight.y, 26, 1, 0.8);
    sfx("drum"); sfx("whoosh");
  };
  const lose = (why: "slow" | "away") => {
    state = "lost"; st = 0; mood = "sad"; pops.length = 0;
    lostFrom = why === "away" ? { ...fight } : { x: land.x, y: land.y };
    sfx("deny");
    if (why === "away") {
      leap = { x: fight.x, y: fight.y, vx: rand(70, 110), vy: -230, a: -0.9, t: 0, floor: fight.y - 18 };
      splash(fight.x, fight.y, 12, 150);
      pop("It got away!", "#FF9A7A", fight.x - 10, fight.y - 58, 19);
    } else pop("Too slow!", "#FF9A7A", land.x, land.y - 40, 19);
  };
  const finishShow = () => { if (sp.look.kind === "fish") caught.push(sp); toIdle(); };

  const press = () => {
    if (api.ended || held) return;
    held = true;
    if (state === "idle") { state = "charge"; st = 0; power = 0; sfx("click"); }
    else if (state === "wait") {   // too early: the float twitches, the fish holds off a little longer
      dipV += 40 * land.s; biteAt = Math.max(biteAt, st + 0.9); ring(land.x, land.y, 16 * land.s, land.s, 0.6);
      pop("Not yet…", "#C8E6FF", land.x, land.y - 34, 15);
    } else if (state === "bite") hook();
    else if (state === "show" && st > 0.7) finishShow();
  };
  const release = () => {
    if (!held) return;
    held = false;
    if (state === "charge") castOut();
  };

  // ---------------------------------------------------------------- the update
  const tick = (dt: number) => {
    t += dt; st += dt;
    shake = Math.max(0, shake - dt);
    flick = Math.max(0, flick - dt);
    const target: Pose = { hx: CX + 18, hy: CY - 46, a: -0.8 + Math.sin(t * 1.3) * 0.03, lean: 0, bend: 0, bx: 0, by: 1, raise: 0 };
    let snap = 12;
    if (state !== "lost" && state !== "reel" && state !== "show" && state !== "jump") mood = "calm";
    switch (state) {
      case "charge": {
        power = tri(st / 0.85);
        target.hx = CX + 8; target.hy = CY - 58; target.a = -1.05 - 1.15 * power; target.lean = -0.13 * power;
        mood = "focus"; snap = 18;
        break;
      }
      case "cast": {
        // the swing: fast forward, then settle; the float leaves the tip early in the swing
        const k = easeOut(st / 0.16);
        target.a = st < 0.16 ? lerp(swingFrom, -0.22, k) : lerp(-0.22, -0.6, easeOut((st - 0.16) / 0.45));
        target.hx = CX + 24; target.hy = CY - 50; target.lean = st < 0.3 ? 0.14 : 0.05;
        snap = st < 0.16 ? 60 : 10;
        if (!released && st >= 0.1) {
          const tip = rodPts(pose).tip;
          released = true;
          flight = { x0: tip.x, y0: tip.y, dur: 0.5 + 0.42 * castP, arc: 46 + 70 * castP, u: 0 };
        }
        if (flight) {
          flight.u += dt / flight.dur;
          if (flight.u >= 1) landed();
        }
        break;
      }
      case "wait": case "bite": {
        target.hx = CX + 18; target.hy = CY - 46; target.a = -0.62 + Math.sin(t * 1.1) * 0.02; target.lean = 0.03;
        if (state === "wait") {
          if (nibbles.length && st >= nibbles[0]) { nibbles.shift(); dipV += 55 * land.s; ring(land.x, land.y, 20 * land.s, land.s, 0.7); sfx("cac"); }
          if (st >= biteAt) bite();
        } else {
          mood = "wow";
          target.a = -0.66 + Math.sin(st * 50) * 0.04; target.bend = 8; target.bx = 0.4; target.by = 0.9;
          if (st > HOOK_WINDOW) lose("slow");
        }
        break;
      }
      case "reel": {
        const r = reel, before = r.prog;
        const res = stepReel(r, sp, held, dt);
        const m = fishMotion(sp.d), spd = Math.min(1, Math.abs(r.fv) / m.vmax), hi = r.fy / TRACK.h;
        // where the fish fights in the river: it is drawn in as the gauge fills, and swims about with the meter
        const pull = r.prog * 0.55;
        fight.x = lerp(land.x, 200, pull) + Math.sin(t * 1.7) * 10 * (0.5 + sp.d) + (hi - 0.5) * 30;
        fight.y = lerp(land.y, 314, pull) + Math.cos(t * 1.3) * 4;
        const tip = rodPts(pose).tip, ddx = fight.x - tip.x, ddy = fight.y - tip.y, dd = Math.hypot(ddx, ddy) || 1;
        target.hx = CX + 12; target.hy = CY - 50 + (held ? -3 : 0);
        target.a = -1.0 - (held ? 0.14 : 0) + Math.sin(t * 31) * 0.025 * (0.4 + spd);
        target.lean = -0.1 - (held ? 0.06 : 0);
        target.bend = 16 + 20 * spd + (r.inside ? 0 : 8) + Math.sin(t * 23) * 2; target.bx = ddx / dd; target.by = ddy / dd;
        snap = 16;
        splashT -= dt * (0.8 + spd * 3 + (hi > 0.7 ? 2 : 0));
        if (splashT <= 0) {
          splashT = 0.4;
          const s = 1 - (1 - fight.y / 320) * 0.6;
          splash(fight.x + rand(-6, 6), fight.y, 4 + Math.round(spd * 5), 90 + spd * 70, s); ring(fight.x, fight.y, 22 * s, s, 0.7);
          if (hi > 0.6 || spd > 0.6) flick = 0.32;
        }
        if (r.inside) { tickT -= dt; if (tickT <= 0) { sfx("tick"); tickT = 0.15; } }
        if (before >= 0.25 && r.prog < 0.25) pop("Hold on!", "#FFB37A", fight.x, fight.y - 40, 15);
        if (res === "caught") startJump();
        else if (res === "lost") lose("away");
        break;
      }
      case "jump": {
        const j = jump!;
        // a little slow motion at the top of the arc
        const bell = Math.exp(-Math.pow((j.u - 0.5) / 0.17, 2));
        j.u = Math.min(1, j.u + dt / 0.95 * (1 - 0.6 * bell));
        const f = jumpAt(j.u), L = fishLen(), floor = lerp(j.y0, CY - 2, j.u);
        if (Math.random() < 0.85) drops.push({ x: f.x + rand(-L, L) * 0.3, y: f.y + rand(-4, 4), vx: rand(-30, 30), vy: rand(-30, 20), r: rand(1, 2.2), floor, warm: Math.random() < 0.5 });
        target.hx = CX + 10; target.hy = CY - 46; target.a = -0.7; target.raise = j.u > 0.35 ? 1 : 0;
        mood = "joy";
        if (j.u >= 1) {
          state = "show"; st = 0;
          const h = raisedHand();
          burst(h.x, h.y - 6, sp.rare ? ["#FFE08A", "#FFFFFF", "#FF9A3D"] : ["#FFE08A", "#FFF6D8"], sp.rare ? 30 : 14, sp.rare ? 150 : 90);
          sfx(sp.rare ? "success" : "pickup");
          api.add(pts, h.x, h.y, true);
          shake = 0.12;
        }
        break;
      }
      case "show": {
        target.hx = CX + 10; target.hy = CY - 46; target.a = -0.5; target.raise = 1; mood = "joy";
        if (st > 2.4) finishShow();
        break;
      }
      case "lost": {
        target.a = -0.75; target.lean = -0.02;
        if (st > 1.2) toIdle();
        break;
      }
    }
    // ease the pose toward its target
    const e = 1 - Math.exp(-snap * dt);
    for (const k of ["hx", "hy", "a", "lean", "bend", "bx", "by"] as const) pose[k] += (target[k] - pose[k]) * e;
    pose.raise += (target.raise - pose.raise) * (1 - Math.exp(-9 * dt));
    meterK += ((state === "reel" ? 1 : 0) - meterK) * (1 - Math.exp(-(state === "reel" ? 14 : 8) * dt));
    // the float's bobbing: a spring that nibbles kick and a bite pulls under
    if (state === "wait" || state === "bite") {
      const want = state === "bite" ? 13 * land.s : 0;
      dipV += ((want - dip) * 90 - dipV * 9) * dt;
      dip += dipV * dt;
      sunk += ((state === "bite" ? 1 : 0) - sunk) * (1 - Math.exp(-12 * dt));
    }
    if (leap) {
      leap.t += dt; leap.vy += 520 * dt; leap.x += leap.vx * dt; leap.y += leap.vy * dt; leap.a += dt * 3;
      if (leap.vy > 0 && leap.y > leap.floor + 18) { splash(leap.x, leap.floor + 18, 10, 120); ring(leap.x, leap.floor + 18, 30); sfx("drum"); leap = null; }
    }
    for (let i = drops.length - 1; i >= 0; i--) {
      const p = drops[i];
      p.vy += 520 * dt; p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.vy > 0 && p.y > p.floor) { if (p.r > 2.1 && p.x > QUAY.edge) ring(p.x, p.floor, 7, 0.6, 0.5); drops.splice(i, 1); }
    }
    for (let i = rings.length - 1; i >= 0; i--) { const r = rings[i]; r.t += dt; r.r = lerp(2, r.max, easeOut(r.t / r.life)); if (r.t > r.life) rings.splice(i, 1); }
    for (let i = pops.length - 1; i >= 0; i--) { pops[i].t += dt; if (pops[i].t > 1.1) pops.splice(i, 1); }
    for (const l of lotus) { l.x += l.v * dt; if (l.x > S + 30) l.x = 140; }
  };

  // ---------------------------------------------------------------- the drawing
  const draw = (c: CanvasRenderingContext2D) => {
    const dpr = c.getTransform().a || 1;
    if (!bg || bg.width !== Math.round(S * dpr)) bg = background(dpr);
    c.save();
    if (shake > 0) { const a = shake * 16; c.translate(Math.sin(t * 90) * a, Math.cos(t * 77) * a * 0.6); }
    c.drawImage(bg, 0, 0, S, S);
    waterLights(c, t);
    for (const l of lotus) drawLotus(c, l, t);
    lanterns(c, t);
    lampGlow(c, t);
    for (const r of rings) {
      const a = 1 - r.t / r.life;
      c.strokeStyle = `rgba(214,232,255,${0.55 * a})`; c.lineWidth = 1.4 * r.s;
      c.beginPath(); c.ellipse(r.x, r.y, r.r, r.r * 0.3, 0, 0, Math.PI * 2); c.stroke();
    }
    // the fish in the river: a shadow coming to the float before the bite, and the fight on the hook
    if (state === "wait" && st > biteAt - 1.3) fishShadow(c, land.x - 40 * land.s * (biteAt - st), land.y + 9 * land.s, 26 * land.s, 0, 0.22 * clamp01(1.3 - (biteAt - st)), t);
    if (state === "reel") {
      const s = 1 - (1 - fight.y / 320) * 0.6;
      fishShadow(c, fight.x + 6, fight.y + 8 * s, fishLen() * 0.8 * s, Math.sin(t * 5) * 0.4 + Math.PI, 0.4, t);
      foam(c, fight.x, fight.y, 14 * s, t);
      if (flick > 0) {   // its tail flicks out of the water
        const k = flick / 0.32;
        c.save(); c.translate(fight.x + 8, fight.y); c.rotate(-0.6 + Math.sin(t * 30) * 0.4); c.scale(s, s * Math.sin(k * Math.PI));
        tailOnly(c, sp, fishLen() * 0.8);
        c.restore();
      }
    }
    const rp = rodPts(pose);
    // the float and the line
    let lineTo: Pt | null = null, ctrl: Pt | null = null;
    if (state === "idle" || state === "charge" || (state === "cast" && !flight) || state === "done") {
      const sw = Math.sin(t * 2.2) * 3 + (state === "charge" ? -4 : 0);
      const b = { x: rp.tip.x + sw, y: rp.tip.y + 20 };
      lineTo = b; ctrl = { x: (rp.tip.x + b.x) / 2, y: (rp.tip.y + b.y) / 2 };
      floatHanging(c, b.x, b.y + 4, 0.8, t);
    } else if (state === "cast" && flight) {
      const b = flightAt(flight.u);
      const s = lerp(0.85, land.s, flight.u);
      lineTo = b; ctrl = flightAt(flight.u * 0.5); ctrl.y += 10;
      floatHanging(c, b.x, b.y, s, t);
    } else if (state === "wait" || state === "bite") {
      const bob = Math.sin(t * 2.4) * 1.3 * land.s;
      drawFloat(c, land.x, land.y, land.s, dip + bob, sunk, t);
      lineTo = { x: land.x, y: land.y - 12 * land.s + dip + bob };
      ctrl = { x: (rp.tip.x + lineTo.x) / 2 + 4, y: (rp.tip.y + lineTo.y) / 2 + 22 };
    } else if (state === "reel") {
      lineTo = fight;
      const v = Math.sin(t * 47) * 1.4;
      ctrl = { x: (rp.tip.x + fight.x) / 2 + v, y: (rp.tip.y + fight.y) / 2 + 2 + v };
    } else if (state === "lost") {
      const k = easeOut(st / 0.55), b = { x: lerp(lostFrom.x, rp.tip.x + 2, k), y: lerp(lostFrom.y, rp.tip.y + 20, k) - Math.sin(k * Math.PI) * 26 };
      lineTo = b; ctrl = { x: (rp.tip.x + b.x) / 2, y: (rp.tip.y + b.y) / 2 + 14 * (1 - k) };
      floatHanging(c, b.x, b.y, lerp(land.s, 0.8, k), t);
    }
    if (state === "cast" && st < 0.3) {   // the swing's swoosh, behind the rod tip
      const k = 1 - st / 0.3, r = ROD - 10, a1 = Math.min(swingFrom, pose.a - 0.1), a0 = pose.a;
      c.strokeStyle = `rgba(255,246,220,${0.35 * k})`; c.lineWidth = 7 * k + 1; c.lineCap = "round";
      c.beginPath(); c.arc(pose.hx, pose.hy, r, a1 + (a0 - a1) * 0.25, a0); c.stroke();
      c.strokeStyle = `rgba(255,246,220,${0.5 * k})`; c.lineWidth = 1.5;
      c.beginPath(); c.arc(pose.hx, pose.hy, r - 12, a1 + (a0 - a1) * 0.45, a0); c.stroke();
    }
    basket(c, caught, t);
    angler(c, pose, mood, t, held && state === "reel");
    rod(c, rp);
    // the fish on the line, in the arc or held up
    let fishAt: { x: number; y: number; a: number } | null = null;
    if (state === "jump" && jump) fishAt = jumpAt(jump.u);
    if (state === "show") { const h = handRaised(pose); fishAt = { x: h.x + Math.sin(t * 7) * 1.5, y: h.y + fishLen() * 0.45, a: -Math.PI / 2 + Math.sin(t * 5) * 0.12 }; }
    if (fishAt) {
      const L = fishLen(), m = mouthOf(fishAt.x, fishAt.y, fishAt.a, L);
      lineTo = m; ctrl = { x: (rp.tip.x + m.x) / 2, y: Math.max(rp.tip.y, m.y) + 30 };
    }
    if (lineTo && ctrl) line(c, rp.tip, lineTo, ctrl, state === "reel");
    if (leap) {
      c.save(); c.globalAlpha = 0.9; drawFish(c, sp, leap.x, leap.y, fishLen() * 0.8, leap.a, Math.sin(t * 30) * 0.5, 0); c.restore();
    }
    if (fishAt) {
      const L = fishLen();
      const wig = Math.sin(t * (state === "jump" ? 26 : 14)) * (state === "jump" ? 0.55 : 0.3);
      // the lanterns' warm light around it
      const gl = c.createRadialGradient(fishAt.x, fishAt.y, 2, fishAt.x, fishAt.y, L * 0.9);
      gl.addColorStop(0, sp.rare ? "rgba(255,214,110,.45)" : "rgba(255,200,140,.25)"); gl.addColorStop(1, "rgba(255,200,140,0)");
      c.fillStyle = gl; c.beginPath(); c.arc(fishAt.x, fishAt.y, L * 0.9, 0, Math.PI * 2); c.fill();
      drawFish(c, sp, fishAt.x, fishAt.y, L, fishAt.a, wig, 1);
      const gt = (t * 1.7) % 1;
      if (gt < 0.35) sparkle(c, fishAt.x + Math.cos(fishAt.a) * L * 0.15 - 4, fishAt.y - 6, 7 * Math.sin(gt / 0.35 * Math.PI), "#FFF6D8");
      if (state === "show") {
        const h = handRaised(pose);
        hand(c, h.x, h.y);
        for (let i = 0; i < 3; i++) {   // little sparkles round the catch
          const k = (t * 0.9 + i / 3) % 1, a = i * 2.1 + t * 0.6;
          sparkle(c, fishAt.x + Math.cos(a) * L * 0.6, fishAt.y + Math.sin(a) * L * 0.45 - k * 10, 5 * Math.sin(k * Math.PI), "#FFE08A");
        }
      }
    }
    for (const p of drops) {
      c.fillStyle = p.warm ? "rgba(255,226,170,.9)" : "rgba(206,230,255,.85)";
      c.beginPath(); c.ellipse(p.x, p.y, p.r * 0.8, p.r * (1 + Math.min(1, Math.abs(p.vy) / 300) * 0.6), 0, 0, Math.PI * 2); c.fill();
    }
    if (state === "bite") exclaim(c, land.x, land.y - 40 * land.s - 6, st, sp.rare === true);
    c.restore();

    // the UI over the scene
    if (state === "charge") powerBar(c, power, t);
    if (meterK > 0.01) meter(c, reel, sp, meterK, t, held);
    for (const p of pops) {
      const k = p.t / 1.1, s = 1 + 0.4 * Math.max(0, 1 - p.t * 7);
      label(c, p.text, p.x, p.y - easeOut(k) * 26, p.size * s, p.color, k > 0.7 ? (1 - k) / 0.3 : 1);
    }
    if (state === "show") card(c, sp, cm, pts, st, t);
    hint(c, state, t, st);
  };

  return {
    update(dt: number) { if (!frozen) tick(dt); },
    draw,
    down() { press(); },
    up() { release(); },
    hold(on: boolean) { if (on) press(); else release(); },
    get state() { return state; },
    get progress() { return reel.prog; },
    // dev-only hooks for screenshots and tests
    dev: {
      freeze(on = true) { frozen = on; },
      step(dt = 1 / 60, n = 1) { for (let i = 0; i < n; i++) tick(dt); },
      species(id: string) { forced = SPECIES.find((f) => f.id === id) ?? null; },
      charge(p = 0.7) { state = "charge"; held = true; st = Math.max(0, p * 0.85 - 0.4); for (let i = 0; i < 24; i++) tick(1 / 60); },
      cast(p = 0.8) { if (state === "idle" || state === "charge") { held = false; power = p; castOut(); } },
      bite() { if (state === "wait") biteAt = st; },
      hook() { if (state === "bite") hook(); },
      catchNow() { if (state === "reel") { reel.prog = 1; reel.fy = reel.bar + TUNE.bar / 2; reel.fv = 0; reel.target = reel.fy; } },
      escape() { if (state === "reel") { reel.prog = 0; reel.grace = 0; reel.fy = reel.bar + TUNE.bar + 40; } },
      set held(v: boolean) { held = v; },
    },
  };
}

// ------------------------------------------------------------------ the still background, drawn once into a canvas
interface Light { x: number; y: number; c: string; w: number }
const LIGHTS: Light[] = [];   // the far bank's lights, reflected on the river each frame
function background(dpr: number) {
  const cv = document.createElement("canvas");
  cv.width = cv.height = Math.round(S * dpr);
  const c = cv.getContext("2d")!;
  c.scale(dpr, dpr);
  LIGHTS.length = 0;
  const seed = mulberry(11);
  // the night sky
  const sky = c.createLinearGradient(0, 0, 0, WATER);
  sky.addColorStop(0, "#0F0C2A"); sky.addColorStop(0.6, "#271C48"); sky.addColorStop(1, "#46284E");
  c.fillStyle = sky; c.fillRect(0, 0, S, WATER);
  for (let i = 0; i < 50; i++) {
    const x = seed() * S, y = 10 + seed() * 100, r = seed() < 0.15 ? 1.4 : 0.8;
    c.fillStyle = `rgba(255,244,214,${0.3 + seed() * 0.5})`; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
  }
  // the moon
  const mg = c.createRadialGradient(286, 78, 4, 286, 78, 54);
  mg.addColorStop(0, "rgba(255,236,190,.38)"); mg.addColorStop(1, "rgba(255,236,190,0)");
  c.fillStyle = mg; c.fillRect(220, 14, 130, 130);
  c.fillStyle = "#FFF0C8"; c.beginPath(); c.arc(286, 78, 16, 0, Math.PI * 2); c.fill();
  c.fillStyle = "rgba(226,200,150,.55)"; c.beginPath(); c.arc(281, 74, 3.2, 0, Math.PI * 2); c.arc(292, 84, 2.4, 0, Math.PI * 2); c.arc(289, 71, 1.5, 0, Math.PI * 2); c.fill();
  LIGHTS.push({ x: 286, y: 0, c: "#FFF0C8", w: 22 });
  // far hills, then the village on the far bank: tiled roofs with turned-up eaves, lit windows, a communal house, palms
  c.fillStyle = "#291E47";
  c.beginPath(); c.moveTo(0, 130);
  for (let x = 0; x <= S; x += 20) c.lineTo(x, 122 + Math.sin(x * 0.019) * 9 + Math.sin(x * 0.061) * 4);
  c.lineTo(S, WATER); c.lineTo(0, WATER); c.fill();
  const base = 158;
  for (const [x, w, h] of [[-8, 54, 26], [62, 44, 22], [196, 50, 24], [252, 40, 20], [330, 52, 26], [388, 44, 22]]) house(c, x, base, w, h);
  dinh(c, 112, base, 76, 30);
  for (const [x, h] of [[52, 46], [186, 54], [300, 42], [376, 50]]) palm(c, x, base, h);
  // the embankment and a little string of lights along it
  c.fillStyle = "#1E1636"; c.fillRect(0, base, S, WATER - base);
  c.fillStyle = "rgba(255,210,150,.12)"; c.fillRect(0, base, S, 1.5);
  for (let x = 8; x < S; x += 22) {
    const col = ["#FFD36B", "#FF7A6A", "#8FD3FF", "#B8F28A"][Math.floor(x / 22) % 4];
    c.fillStyle = col; c.beginPath(); c.arc(x, base + 3 + Math.sin(x * 0.3) * 1.2, 1.3, 0, Math.PI * 2); c.fill();
  }
  // the river
  const river = c.createLinearGradient(0, WATER, 0, S);
  river.addColorStop(0, "#1D2C52"); river.addColorStop(0.35, "#15274A"); river.addColorStop(1, "#0C1A33");
  c.fillStyle = river; c.fillRect(0, WATER, S, S - WATER);
  c.fillStyle = "rgba(150,170,230,.10)"; c.fillRect(0, WATER, S, 2);
  // a sampan moored far off, with its own lantern
  sampan(c, 232, 182);
  // the quay at our feet: the pavement, its stone front wall, the wet line, the railing along the river
  quay(c, seed);
  // a soft vignette
  const vg = c.createRadialGradient(S / 2, S * 0.48, S * 0.35, S / 2, S * 0.5, S * 0.78);
  vg.addColorStop(0, "rgba(0,0,0,0)"); vg.addColorStop(1, "rgba(6,4,16,.45)");
  c.fillStyle = vg; c.fillRect(0, 0, S, S);
  return cv;
}

function house(c: CanvasRenderingContext2D, x: number, base: number, w: number, h: number) {
  c.fillStyle = "#33254F"; c.fillRect(x + 4, base - h, w - 8, h);
  c.fillStyle = "#3E2A58";
  c.beginPath(); c.moveTo(x - 6, base - h + 2); c.quadraticCurveTo(x + 2, base - h, x + 6, base - h - 12);
  c.lineTo(x + w - 6, base - h - 12); c.quadraticCurveTo(x + w - 2, base - h, x + w + 6, base - h + 2);
  c.quadraticCurveTo(x + w / 2, base - h - 4, x - 6, base - h + 2); c.fill();
  c.strokeStyle = "rgba(255,200,140,.18)"; c.lineWidth = 1; c.beginPath(); c.moveTo(x + 6, base - h - 12); c.lineTo(x + w - 6, base - h - 12); c.stroke();
  for (let k = 0; k < Math.floor((w - 12) / 15); k++) {
    const wx = x + 10 + k * 15, wy = base - h + 7, col = k % 3 === 1 ? "#FF9A5A" : "#FFC46B";
    const gl = c.createRadialGradient(wx + 3.5, wy + 4, 1, wx + 3.5, wy + 4, 12);
    gl.addColorStop(0, "rgba(255,190,100,.35)"); gl.addColorStop(1, "rgba(255,190,100,0)");
    c.fillStyle = gl; c.fillRect(wx - 9, wy - 8, 25, 25);
    c.fillStyle = col; c.fillRect(wx, wy, 7, 9);
    c.fillStyle = "#33254F"; c.fillRect(wx + 3, wy, 1, 9);
    LIGHTS.push({ x: wx + 3.5, y: 0, c: col, w: 7 });
  }
}
// the đình (communal house): a wide double roof with red lanterns along its eaves
function dinh(c: CanvasRenderingContext2D, x: number, base: number, w: number, h: number) {
  c.fillStyle = "#3A2A52"; c.fillRect(x + 6, base - h, w - 12, h);
  for (const [dy, inset, th] of [[0, 0, 12], [-14, 12, 10]]) {
    const y = base - h + dy;
    c.fillStyle = "#4A2F5C";
    c.beginPath(); c.moveTo(x - 8 + inset, y + 2); c.quadraticCurveTo(x + inset, y, x + 6 + inset, y - th);
    c.lineTo(x + w - 6 - inset, y - th); c.quadraticCurveTo(x + w - inset, y, x + w + 8 - inset, y + 2);
    c.quadraticCurveTo(x + w / 2, y - 4, x - 8 + inset, y + 2); c.fill();
    c.strokeStyle = "rgba(255,200,140,.22)"; c.lineWidth = 1; c.beginPath(); c.moveTo(x + 6 + inset, y - th); c.lineTo(x + w - 6 - inset, y - th); c.stroke();
  }
  c.fillStyle = "#FFB45A"; c.fillRect(x + w / 2 - 9, base - 16, 18, 16);
  LIGHTS.push({ x: x + w / 2, y: 0, c: "#FFB45A", w: 14 });
  for (let k = 0; k < 5; k++) {
    const lx = x + 8 + k * (w - 16) / 4, ly = base - h + 7;
    const gl = c.createRadialGradient(lx, ly, 1, lx, ly, 9);
    gl.addColorStop(0, "rgba(255,110,70,.5)"); gl.addColorStop(1, "rgba(255,110,70,0)");
    c.fillStyle = gl; c.fillRect(lx - 9, ly - 9, 18, 18);
    c.fillStyle = "#E5402F"; c.beginPath(); c.ellipse(lx, ly, 2.6, 3, 0, 0, Math.PI * 2); c.fill();
    LIGHTS.push({ x: lx, y: 0, c: "#FF6A4A", w: 4 });
  }
}
function palm(c: CanvasRenderingContext2D, x: number, base: number, h: number) {
  c.strokeStyle = "#251B40"; c.lineWidth = 3; c.lineCap = "round";
  c.beginPath(); c.moveTo(x, base); c.quadraticCurveTo(x - 4, base - h / 2, x + 2, base - h); c.stroke();
  c.fillStyle = "#251B40";
  for (let k = 0; k < 6; k++) {
    c.save(); c.translate(x + 2, base - h); c.rotate(-Math.PI / 2 + (k - 2.5) * 0.55);
    c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(10, -5, 21, 4); c.quadraticCurveTo(10, 1, 0, 0); c.fill();
    c.restore();
  }
}
function sampan(c: CanvasRenderingContext2D, x: number, y: number) {
  c.fillStyle = "#140F26";
  c.beginPath(); c.moveTo(x - 30, y - 6); c.quadraticCurveTo(x, y + 5, x + 30, y - 7); c.lineTo(x + 24, y); c.quadraticCurveTo(x, y + 6, x - 24, y); c.closePath(); c.fill();
  c.beginPath(); c.moveTo(x - 10, y - 3); c.quadraticCurveTo(x, y - 16, x + 12, y - 3); c.fill();   // the woven hood
  c.strokeStyle = "rgba(255,210,150,.25)"; c.lineWidth = 1; c.beginPath(); c.moveTo(x - 10, y - 3); c.quadraticCurveTo(x, y - 16, x + 12, y - 3); c.stroke();
  c.strokeStyle = "#140F26"; c.lineWidth = 1.2; c.beginPath(); c.moveTo(x + 22, y - 6); c.lineTo(x + 26, y - 18); c.stroke();
  const gl = c.createRadialGradient(x + 26, y - 18, 1, x + 26, y - 18, 12);
  gl.addColorStop(0, "rgba(255,170,90,.6)"); gl.addColorStop(1, "rgba(255,170,90,0)");
  c.fillStyle = gl; c.fillRect(x + 14, y - 30, 24, 24);
  c.fillStyle = "#FFB45A"; c.beginPath(); c.arc(x + 26, y - 17, 2.2, 0, Math.PI * 2); c.fill();
  LIGHTS.push({ x: x + 26, y: y - WATER + 4, c: "#FFB45A", w: 6 });
}
function quay(c: CanvasRenderingContext2D, seed: () => number) {
  const { edge, top, front } = QUAY;
  // the front wall: big stone blocks, darker and wet toward the water
  const wall = c.createLinearGradient(0, front, 0, S);
  wall.addColorStop(0, "#5D5662"); wall.addColorStop(1, "#2E2A36");
  c.fillStyle = wall; c.beginPath(); c.moveTo(0, front); c.lineTo(edge + 4, front); c.lineTo(edge + 4, S); c.lineTo(0, S); c.fill();
  c.strokeStyle = "rgba(20,14,24,.55)"; c.lineWidth = 1.2;
  for (let row = 0, y = front + 4; y < S; row++, y += 20) {
    c.beginPath(); c.moveTo(0, y); c.lineTo(edge + 4, y); c.stroke();
    for (let x = (row % 2) * 22 - 6; x < edge; x += 44) { c.beginPath(); c.moveTo(x, y); c.lineTo(x, Math.min(S, y + 20)); c.stroke(); }
  }
  for (let i = 0; i < 26; i++) {   // the stone's speckle and moss
    const x = seed() * edge, y = front + 6 + seed() * (S - front - 6);
    c.fillStyle = seed() < 0.3 ? "rgba(90,130,80,.35)" : "rgba(255,255,255,.06)";
    c.beginPath(); c.ellipse(x, y, 3 + seed() * 5, 1.5 + seed() * 2, 0, 0, Math.PI * 2); c.fill();
  }
  c.fillStyle = "rgba(255,255,255,.12)"; c.fillRect(0, front, edge + 4, 2);
  // the quay's end, facing the river, with the water lapping at it
  c.fillStyle = "#3F3946"; c.beginPath(); c.moveTo(edge + 4, front); c.lineTo(edge + 10, top + 2); c.lineTo(edge + 10, S); c.lineTo(edge + 4, S); c.fill();
  c.fillStyle = "rgba(10,20,40,.5)"; c.fillRect(edge + 4, 330, 6, S - 330);
  // the pavement
  const pv = c.createLinearGradient(0, top, 0, front);
  pv.addColorStop(0, "#6E6672"); pv.addColorStop(1, "#8A8088");
  c.fillStyle = pv; c.beginPath(); c.moveTo(0, top); c.lineTo(edge + 10, top); c.lineTo(edge + 4, front); c.lineTo(0, front); c.fill();
  c.strokeStyle = "rgba(30,22,34,.4)"; c.lineWidth = 1;
  c.beginPath(); c.moveTo(0, top + 9); c.lineTo(edge + 7, top + 9);
  for (let x = 14; x < edge; x += 26) { c.moveTo(x + 2, top); c.lineTo(x, front); }
  c.stroke();
  // the lamp's warm pool of light on the stones
  const pool = c.createRadialGradient(40, top + 10, 4, 40, top + 10, 90);
  pool.addColorStop(0, "rgba(255,196,120,.35)"); pool.addColorStop(1, "rgba(255,196,120,0)");
  c.fillStyle = pool; c.fillRect(0, top - 60, 150, S - top + 60);
  // the railing along the river: iron posts with brass caps, two rails and rings between
  const ry = top + 1;
  c.lineCap = "round";
  for (const [y, w] of [[ry - 30, 3.2], [ry - 13, 2.2]] as const) {
    c.strokeStyle = INK; c.lineWidth = w + 1.6; c.beginPath(); c.moveTo(0, y); c.lineTo(edge + 6, y); c.stroke();
    c.strokeStyle = "#2B2533"; c.lineWidth = w; c.beginPath(); c.moveTo(0, y); c.lineTo(edge + 6, y); c.stroke();
    c.strokeStyle = "rgba(255,200,130,.35)"; c.lineWidth = 1; c.beginPath(); c.moveTo(0, y - w / 2 + 0.5); c.lineTo(edge + 6, y - w / 2 + 0.5); c.stroke();
  }
  for (let x = 8; x <= edge + 6; x += 32) {
    c.fillStyle = INK; c.fillRect(x - 2.6, ry - 34, 5.2, 34);
    c.fillStyle = "#2B2533"; c.fillRect(x - 1.6, ry - 33, 3.2, 33);
    c.fillStyle = "#E0B456"; c.strokeStyle = INK; c.lineWidth = 1; c.beginPath(); c.arc(x, ry - 35, 3, 0, Math.PI * 2); c.fill(); c.stroke();
    if (x + 16 < edge) { c.strokeStyle = "#2B2533"; c.lineWidth = 1.4; c.beginPath(); c.arc(x + 16, ry - 21.5, 5, 0, Math.PI * 2); c.stroke(); }
  }
  // the lamp post at the far left
  c.fillStyle = INK; c.fillRect(8, 196, 7, top - 194);
  c.fillStyle = "#2B2533"; c.fillRect(9.5, 197, 4, top - 196);
  c.fillStyle = "#2B2533"; c.strokeStyle = INK; c.lineWidth = 1.2;
  c.beginPath(); c.roundRect(4, top - 8, 15, 8, 2); c.fill(); c.stroke();
  c.beginPath(); c.moveTo(3, 182); c.lineTo(20, 182); c.lineTo(17, 176); c.lineTo(6, 176); c.closePath(); c.fill(); c.stroke();
  c.beginPath(); c.moveTo(5, 198); c.lineTo(18, 198); c.lineTo(20, 194); c.lineTo(3, 194); c.closePath(); c.fill(); c.stroke();
  c.fillStyle = "#FFE4A0"; c.fillRect(6, 182.5, 11, 11.5);
  c.strokeStyle = "#2B2533"; c.lineWidth = 1; c.beginPath(); c.moveTo(11.5, 182.5); c.lineTo(11.5, 194); c.stroke();
  c.fillStyle = "#E0B456"; c.beginPath(); c.arc(11.5, 173.5, 2.5, 0, Math.PI * 2); c.fill();
  // a pot of yellow mai blossom by the lamp
  c.fillStyle = "#8A3A26"; c.strokeStyle = INK; c.lineWidth = 1.4;
  c.beginPath(); c.moveTo(18, top + 4); c.lineTo(40, top + 4); c.lineTo(37, top + 18); c.lineTo(21, top + 18); c.closePath(); c.fill(); c.stroke();
  c.strokeStyle = "#4A3020"; c.lineWidth = 1.5;
  c.beginPath(); c.moveTo(29, top + 4); c.lineTo(27, top - 14); c.lineTo(21, top - 22); c.moveTo(27, top - 14); c.lineTo(34, top - 24); c.moveTo(29, top - 4); c.lineTo(37, top - 10); c.stroke();
  for (const [bx, by] of [[21, -22], [34, -24], [37, -10], [27, -15], [24, -8], [32, -17], [19, -14], [36, -19]]) {
    c.fillStyle = "#FFD23F"; petal(c, bx, top + by, bx);
  }
}
function petal(c: CanvasRenderingContext2D, x: number, y: number, a: number) {
  for (let k = 0; k < 5; k++) { const b = a + (k / 5) * Math.PI * 2; c.beginPath(); c.arc(x + Math.cos(b) * 1.9, y + Math.sin(b) * 1.9, 1.5, 0, Math.PI * 2); c.fill(); }
  c.fillStyle = "#E0861A"; c.beginPath(); c.arc(x, y, 0.9, 0, Math.PI * 2); c.fill();
}

// ------------------------------------------------------------------ the moving decor
function waterLights(c: CanvasRenderingContext2D, t: number) {
  // each light on the far bank, and the moon, as a column of short shimmering streaks fading toward us
  for (let k = 0; k < LIGHTS.length; k++) {
    const L = LIGHTS[k], moon = k === 0, n = moon ? 14 : 8;
    c.fillStyle = L.c;
    for (let j = 0; j < n; j++) {
      const y = WATER + 3 + L.y + j * (moon ? 7 : 5) + j * j * (moon ? 0.35 : 0.3);
      if (y > QUAY.top - 4 && L.x < QUAY.edge + 8) break;
      const w = L.w * (moon ? 1.2 : 1.4) * (1 - j / (n + 4)) * (0.65 + 0.45 * Math.sin(t * 2.3 + j * 1.9 + k * 1.3));
      c.globalAlpha = (moon ? 0.42 : 0.45) * (1 - j / n);
      c.fillRect(L.x - w / 2 + Math.sin(t * 1.7 + j * 1.2 + k) * 2.2, y, w, moon ? 2 : 1.6);
    }
  }
  c.globalAlpha = 1;
  // slow swells across the river
  c.strokeStyle = "rgba(170,190,255,.07)"; c.lineWidth = 1.3;
  for (let k = 0; k < 6; k++) {
    const y = 196 + k * 34 + k * k * 2;
    c.beginPath();
    for (let x = k % 2 ? QUAY.edge + 10 : 0; x <= S; x += 21) c.lineTo(x, y + Math.sin(x * 0.045 + t * 1.2 + k * 1.7) * 2.2);
    c.stroke();
  }
}
function drawLotus(c: CanvasRenderingContext2D, l: Lotus, t: number) {
  // a floating flower lantern (hoa đăng): petals round a candle, its glow on the water
  const y = l.y + Math.sin(t * 1.6 + l.ph) * 1.2, x = l.x, s = 0.7 + (l.y - 180) / 200;
  const fade = clamp01((x - 150) / 40);   // they drift out from behind the quay and the angler
  if (fade <= 0) return;
  c.save(); c.globalAlpha = fade;
  const gl = c.createRadialGradient(x, y - 2, 1, x, y - 2, 24 * s);
  gl.addColorStop(0, "rgba(255,190,110,.45)"); gl.addColorStop(1, "rgba(255,190,110,0)");
  c.fillStyle = gl; c.beginPath(); c.arc(x, y - 2, 24 * s, 0, Math.PI * 2); c.fill();
  c.fillStyle = "rgba(255,190,110,.3)";
  for (let j = 0; j < 4; j++) c.fillRect(x - (6 - j) * s + Math.sin(t * 2 + j) * 1.5, y + 4 * s + j * 4, (12 - j * 2) * s, 1.3);
  c.save(); c.translate(x, y); c.scale(s, s);
  c.strokeStyle = INK; c.lineWidth = 1;
  c.fillStyle = l.c;
  for (const [px, r] of [[-7, -0.9], [7, 0.9], [-3.5, -0.4], [3.5, 0.4], [0, 0]] as const) {
    c.save(); c.translate(px, 2); c.rotate(r);
    c.beginPath(); c.moveTo(0, 1); c.quadraticCurveTo(-4.5, -4, 0, -9); c.quadraticCurveTo(4.5, -4, 0, 1); c.fill(); c.stroke();
    c.restore();
  }
  c.fillStyle = "#FFF3C4"; c.beginPath(); c.ellipse(0, -4 + Math.sin(t * 9 + l.ph) * 0.4, 1.4, 2.6, 0, 0, Math.PI * 2); c.fill();
  c.restore();
  c.restore();
}
function lanterns(c: CanvasRenderingContext2D, t: number) {
  // a string of red lanterns and bunting across the top, as at the fair
  const y0 = 16;
  c.strokeStyle = "rgba(255,214,150,.45)"; c.lineWidth = 1.5;
  c.beginPath(); c.moveTo(0, y0 - 10); c.quadraticCurveTo(S / 2, y0 + 16, S, y0 - 10); c.stroke();
  const COLORS = ["#E23B3B", "#F2C14E", "#3BA5E2", "#5DC46A", "#E25FB0"];
  for (let k = 0; k < 18; k++) {
    const u = (k + 0.5) / 18, x = u * S, y = y0 - 10 + 4 * u * (1 - u) * 13, sw = Math.sin(t * 2.2 + k * 0.9) * 1.5;
    if (k % 3 === 1) continue;
    c.fillStyle = COLORS[k % COLORS.length];
    c.beginPath(); c.moveTo(x - 6, y); c.lineTo(x + 6, y); c.lineTo(x + sw, y + 12); c.closePath(); c.fill();
  }
  for (let k = 0; k < 6; k++) {
    const u = (k * 3 + 1.5) / 18, x = u * S, sag = y0 - 10 + 4 * u * (1 - u) * 13, sw = Math.sin(t * 1.6 + k * 1.3) * 0.12;
    c.save(); c.translate(x, sag); c.rotate(sw);
    const gl = c.createRadialGradient(0, 13, 2, 0, 13, 28);
    gl.addColorStop(0, "rgba(255,120,70,.42)"); gl.addColorStop(1, "rgba(255,120,70,0)");
    c.fillStyle = gl; c.beginPath(); c.arc(0, 13, 28, 0, Math.PI * 2); c.fill();
    const body = c.createRadialGradient(-3, 10, 2, 0, 13, 12);
    body.addColorStop(0, "#FF6A45"); body.addColorStop(1, "#C0241C");
    c.fillStyle = body; c.beginPath(); c.ellipse(0, 13, 10, 10.5, 0, 0, Math.PI * 2); c.fill();
    c.strokeStyle = "rgba(120,20,10,.55)"; c.lineWidth = 1;
    for (const r of [4, 8]) { c.beginPath(); c.ellipse(0, 13, r, 10.5, 0, 0, Math.PI * 2); c.stroke(); }
    c.fillStyle = "#F2C14E"; c.beginPath(); c.roundRect(-5.5, 2, 11, 3, 1.5); c.roundRect(-5.5, 21.5, 11, 3, 1.5); c.fill();
    c.strokeStyle = "#F2C14E"; c.lineWidth = 1.1; c.beginPath();
    for (const dx of [-2, 0, 2]) { c.moveTo(dx, 24.5); c.lineTo(dx + Math.sin(t * 2 + k) * 1.5, 31); }
    c.stroke();
    c.restore();
  }
}
function lampGlow(c: CanvasRenderingContext2D, t: number) {
  const f = 0.92 + Math.sin(t * 11) * 0.03 + Math.sin(t * 4.3) * 0.04;
  const gl = c.createRadialGradient(11.5, 188, 2, 11.5, 188, 70);
  gl.addColorStop(0, `rgba(255,214,140,${0.5 * f})`); gl.addColorStop(0.3, `rgba(255,190,110,${0.18 * f})`); gl.addColorStop(1, "rgba(255,190,110,0)");
  c.fillStyle = gl; c.fillRect(0, 118, 82, 140);
}

// ------------------------------------------------------------------ the angler, the rod, the line, the float
function handRaised(p: Pose): Pt { return { x: lerp(p.hx + 8, CX + 36, p.raise), y: lerp(p.hy - 4, CY - 126, p.raise) }; }
function angler(c: CanvasRenderingContext2D, p: Pose, mood: Mood, t: number, pulling: boolean) {
  const hip = { x: CX, y: CY - 34 }, cs = Math.cos(p.lean), sn = Math.sin(p.lean);
  const at = (x: number, y: number): Pt => ({ x: hip.x + x * cs - y * sn, y: hip.y + x * sn + y * cs });
  const breath = Math.sin(t * 2.2) * 0.6;
  c.lineJoin = "round"; c.lineCap = "round";
  // shadow on the stones
  c.fillStyle = "rgba(20,12,24,.4)"; c.beginPath(); c.ellipse(CX + 2, CY + 1, 20, 4.5, 0, 0, Math.PI * 2); c.fill();
  // the legs, in dark trousers, and sandals
  const brace = pulling ? 3 : 0;
  for (const [fx, col] of [[CX - 9 - brace, "#2E2944"], [CX + 9 + brace, "#3B3552"]] as const) {
    c.strokeStyle = INK; c.lineWidth = 10; c.beginPath(); c.moveTo(hip.x + (fx - CX) * 0.3, hip.y); c.lineTo(fx, CY - 3); c.stroke();
    c.strokeStyle = col; c.lineWidth = 7; c.beginPath(); c.moveTo(hip.x + (fx - CX) * 0.3, hip.y); c.lineTo(fx, CY - 3); c.stroke();
    c.fillStyle = "#7A4A2A"; c.strokeStyle = INK; c.lineWidth = 1.4; c.beginPath(); c.ellipse(fx + 3, CY - 1, 7, 3, 0, 0, Math.PI * 2); c.fill(); c.stroke();
  }
  // the rod hands: the front hand at the grip, the back one below it on the butt (or up high, holding the catch)
  const front = p.raise > 0.01 ? handRaised(p) : { x: p.hx, y: p.hy };
  const back = p.raise > 0.01 ? { x: p.hx, y: p.hy } : { x: p.hx - Math.cos(p.a) * 15, y: p.hy - Math.sin(p.a) * 15 };
  const shB = at(-5, -26 + breath), shF = at(6, -25 + breath);
  arm(c, shB, back, "#D99A2E", -1);
  // the body: a yellow shirt, shaded, with a red scarf for Tết
  c.save(); c.translate(hip.x, hip.y); c.rotate(p.lean);
  c.fillStyle = "#F2B33D"; c.strokeStyle = INK; c.lineWidth = 1.8;
  c.beginPath(); c.roundRect(-12, -33 + breath, 24, 36, 8); c.fill(); c.stroke();
  c.fillStyle = "rgba(160,80,20,.25)"; c.beginPath(); c.roundRect(-12, -33 + breath, 9, 36, [8, 0, 0, 8]); c.fill();
  c.fillStyle = "rgba(255,255,255,.22)"; c.beginPath(); c.roundRect(2, -29 + breath, 6, 14, 3); c.fill();
  c.fillStyle = "#3B3552"; c.fillRect(-12, -2, 24, 5);
  c.fillStyle = "#D8342A"; c.strokeStyle = INK; c.lineWidth = 1.3;
  c.beginPath(); c.roundRect(-9, -36 + breath, 18, 6, 3); c.fill(); c.stroke();
  c.beginPath(); c.moveTo(-6, -32 + breath); c.lineTo(-11 - Math.sin(t * 3) * 1.5, -20 + breath); c.lineTo(-6, -21 + breath); c.closePath(); c.fill(); c.stroke();
  // the head, a little ahead of the body
  head(c, 2, -48 + breath, mood, t);
  c.restore();
  arm(c, shF, front, "#F2B33D", 1);
}
function arm(c: CanvasRenderingContext2D, sh: Pt, h: Pt, sleeve: string, side: number) {
  const mx = (sh.x + h.x) / 2, my = (sh.y + h.y) / 2, dx = h.x - sh.x, dy = h.y - sh.y, d = Math.hypot(dx, dy) || 1;
  const bend = Math.max(0, 30 - d) * 0.5 + 3;
  const el = { x: mx + (dy / d) * bend * side * 0.5, y: my + Math.abs(dx / d) * bend };
  c.strokeStyle = INK; c.lineWidth = 7.5; c.beginPath(); c.moveTo(sh.x, sh.y); c.lineTo(el.x, el.y); c.lineTo(h.x, h.y); c.stroke();
  c.strokeStyle = sleeve; c.lineWidth = 4.8; c.beginPath(); c.moveTo(sh.x, sh.y); c.lineTo(el.x, el.y); c.stroke();
  c.strokeStyle = "#F0BF94"; c.beginPath(); c.moveTo(el.x, el.y); c.lineTo(h.x, h.y); c.stroke();
  c.fillStyle = sleeve; c.beginPath(); c.arc(el.x, el.y, 2.4, 0, Math.PI * 2); c.fill();
  hand(c, h.x, h.y);
}
function hand(c: CanvasRenderingContext2D, x: number, y: number) {
  c.fillStyle = "#F0BF94"; c.strokeStyle = INK; c.lineWidth = 1.4; c.beginPath(); c.arc(x, y, 3.7, 0, Math.PI * 2); c.fill(); c.stroke();
}
function head(c: CanvasRenderingContext2D, hx: number, hy: number, mood: Mood, t: number) {
  const r = 12.5;
  c.fillStyle = "#F0BF94"; c.strokeStyle = INK; c.lineWidth = 1.8;
  c.beginPath(); c.arc(hx, hy, r, 0, Math.PI * 2); c.fill(); c.stroke();
  // short black hair round the back of the head, the ear in it
  c.fillStyle = "#2A1A12"; c.strokeStyle = INK; c.lineWidth = 1.5;
  c.beginPath(); c.arc(hx, hy, r + 0.6, Math.PI * 0.62, Math.PI * 1.62);
  c.quadraticCurveTo(hx + 2, hy - 7, hx - 1, hy - 3); c.quadraticCurveTo(hx - 4, hy + 3, hx - 6, hy + 11); c.closePath(); c.fill(); c.stroke();
  c.fillStyle = "#F0BF94"; c.lineWidth = 1.3;
  c.beginPath(); c.ellipse(hx - 4.5, hy + 2.5, 2.6, 3.4, 0.2, 0, Math.PI * 2); c.fill(); c.stroke();
  c.strokeStyle = "rgba(160,90,60,.7)"; c.lineWidth = 0.9; c.beginPath(); c.arc(hx - 4.3, hy + 2.6, 1.3, Math.PI * 0.6, Math.PI * 1.5); c.stroke();
  // warm lamplight on the back of the head
  c.fillStyle = "rgba(255,190,110,.16)"; c.beginPath(); c.arc(hx - 3, hy, r - 1, 0, Math.PI * 2); c.fill();
  // the face, looking out at the river
  c.fillStyle = "rgba(240,110,110,.45)"; c.beginPath(); c.arc(hx + 4, hy + 5, 2.6, 0, Math.PI * 2); c.fill();
  const ex = hx + 6.5, ey = hy + 0.5, blink = (t % 3.7) < 0.12;
  c.strokeStyle = "#2B1B14"; c.fillStyle = "#2B1B14"; c.lineWidth = 1.6;
  if (mood === "joy") {
    c.beginPath(); c.arc(ex, ey + 1.2, 2.4, Math.PI * 1.1, Math.PI * 1.9); c.stroke();
    c.fillStyle = "#8A2A22"; c.beginPath(); c.moveTo(hx + 4, hy + 6); c.quadraticCurveTo(hx + 8, hy + 12, hx + 12, hy + 5.5); c.closePath(); c.fill();
  } else if (mood === "sad") {
    c.beginPath(); c.moveTo(ex - 2, ey - 1); c.lineTo(ex + 2, ey + 0.5); c.stroke();
    c.beginPath(); c.arc(hx + 8, hy + 10, 3, Math.PI * 1.15, Math.PI * 1.85); c.stroke();
  } else if (mood === "wow") {
    c.beginPath(); c.ellipse(ex, ey - 0.5, 2.2, 3, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = "#fff"; c.beginPath(); c.arc(ex + 0.7, ey - 1.5, 0.8, 0, Math.PI * 2); c.fill();
    c.fillStyle = "#8A2A22"; c.beginPath(); c.ellipse(hx + 8.5, hy + 7.5, 1.8, 2.4, 0, 0, Math.PI * 2); c.fill();
    c.strokeStyle = "#2B1B14"; c.lineWidth = 1.3; c.beginPath(); c.moveTo(ex - 3, ey - 5.5); c.lineTo(ex + 2, ey - 6.5); c.stroke();
  } else if (mood === "strain") {
    c.beginPath(); c.moveTo(ex - 2.5, ey - 1.5); c.lineTo(ex + 1.5, ey + 0.5); c.lineTo(ex - 2.5, ey + 2); c.stroke();
    c.fillStyle = "#fff"; c.strokeStyle = "#2B1B14"; c.lineWidth = 1.2;
    c.beginPath(); c.roundRect(hx + 4.5, hy + 5, 7, 3.4, 1.5); c.fill(); c.stroke();
    c.beginPath(); c.moveTo(hx + 8, hy + 5); c.lineTo(hx + 8, hy + 8.4); c.stroke();
    const k = (t * 1.4) % 1;   // a drop of sweat
    c.fillStyle = `rgba(170,215,255,${1 - k})`; c.beginPath(); c.ellipse(hx - 4, hy - 9 + k * 8, 1.6, 2.3, 0, 0, Math.PI * 2); c.fill();
  } else {
    if (blink && mood === "calm") { c.beginPath(); c.moveTo(ex - 2, ey); c.lineTo(ex + 2, ey); c.stroke(); }
    else {
      c.beginPath(); c.ellipse(ex, ey, 1.9, mood === "focus" ? 1.6 : 2.6, 0, 0, Math.PI * 2); c.fill();
      c.fillStyle = "#fff"; c.beginPath(); c.arc(ex + 0.7, ey - 1, 0.75, 0, Math.PI * 2); c.fill();
    }
    c.strokeStyle = "#2B1B14"; c.lineWidth = 1.4;
    c.beginPath(); c.arc(hx + 7.5, hy + 4.5, 2.6, Math.PI * 0.2, Math.PI * 0.8); c.stroke();
    if (mood === "focus") { c.beginPath(); c.moveTo(ex - 3, ey - 4); c.lineTo(ex + 2.5, ey - 3); c.stroke(); }
  }
  // the nón lá (conical hat), tipped back, its strap under the chin
  c.save(); c.translate(hx - 1, hy - 8); c.rotate(-0.22);
  c.strokeStyle = "rgba(58,36,24,.7)"; c.lineWidth = 0.9; c.beginPath(); c.moveTo(-12, 2); c.quadraticCurveTo(0, 22, 12, 2); c.stroke();
  const g = c.createLinearGradient(-22, 0, 22, 0);
  g.addColorStop(0, "#C9A85E"); g.addColorStop(0.5, "#F2DA9A"); g.addColorStop(1, "#B8954E");
  c.fillStyle = g; c.strokeStyle = INK; c.lineWidth = 1.6;
  c.beginPath(); c.moveTo(-23, 1); c.quadraticCurveTo(-8, -10, 0, -19); c.quadraticCurveTo(8, -10, 23, 1); c.quadraticCurveTo(0, 5, -23, 1); c.closePath(); c.fill(); c.stroke();
  c.strokeStyle = "rgba(120,86,40,.5)"; c.lineWidth = 0.9;
  for (const k of [0.3, 0.55, 0.78]) { c.beginPath(); c.moveTo(-23 * k, 1 - 19 * (1 - k) + 1); c.quadraticCurveTo(0, 3 - 19 * (1 - k) + 2 * k, 23 * k, 1 - 19 * (1 - k) + 1); c.stroke(); }
  c.fillStyle = "rgba(255,220,160,.35)"; c.beginPath(); c.moveTo(-14, -2); c.quadraticCurveTo(-6, -9, 0, -17); c.quadraticCurveTo(-4, -8, -8, -1); c.fill();
  c.restore();
}
interface RodPts { butt: Pt; hand: Pt; ctrl: Pt; tip: Pt; dx: number; dy: number }
function rod(c: CanvasRenderingContext2D, r: RodPts) {
  // a tapered bamboo rod: thick at the butt, a fine tip, joints along it, a red cord wound at the grip
  const N = 10, pts: Pt[] = [];
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    pts.push({ x: (1 - u) * (1 - u) * r.hand.x + 2 * (1 - u) * u * r.ctrl.x + u * u * r.tip.x, y: (1 - u) * (1 - u) * r.hand.y + 2 * (1 - u) * u * r.ctrl.y + u * u * r.tip.y });
  }
  c.lineCap = "round";
  const seg = (w: number, color: string) => {
    c.strokeStyle = color; c.lineWidth = w + 0.01;
    c.beginPath(); c.moveTo(r.butt.x, r.butt.y); c.lineTo(r.hand.x, r.hand.y); c.stroke();
    for (let i = 0; i < N; i++) {
      c.lineWidth = Math.max(0.6, w * (1 - (i / N) * 0.68));
      c.beginPath(); c.moveTo(pts[i].x, pts[i].y); c.lineTo(pts[i + 1].x, pts[i + 1].y); c.stroke();
    }
  };
  seg(6.4, INK);
  seg(4, "#D9B262");
  c.strokeStyle = "rgba(255,240,190,.55)"; c.lineWidth = 1;
  c.beginPath(); c.moveTo(pts[0].x, pts[0].y - 1); for (let i = 1; i <= 6; i++) c.lineTo(pts[i].x, pts[i].y - 1); c.stroke();
  c.fillStyle = "#7A5522";
  for (const i of [2, 4, 6, 8]) { c.beginPath(); c.arc(pts[i].x, pts[i].y, Math.max(1, 2.4 - i * 0.18), 0, Math.PI * 2); c.fill(); }
  // the grip cord and a small wooden spool
  c.strokeStyle = "#C2261E"; c.lineWidth = 5;
  const gx = r.hand.x - r.dx * 12, gy = r.hand.y - r.dy * 12;
  c.beginPath(); c.moveTo(r.butt.x + r.dx * 2, r.butt.y + r.dy * 2); c.lineTo(gx, gy); c.stroke();
  c.fillStyle = "#8A5A2B"; c.strokeStyle = INK; c.lineWidth = 1.2;
  c.beginPath(); c.arc(gx + r.dy * 4, gy - r.dx * 4, 3.4, 0, Math.PI * 2); c.fill(); c.stroke();
  c.fillStyle = "#EDE6D6"; c.beginPath(); c.arc(gx + r.dy * 4, gy - r.dx * 4, 1.4, 0, Math.PI * 2); c.fill();
}
function line(c: CanvasRenderingContext2D, a: Pt, b: Pt, ctrl: Pt, taut: boolean) {
  c.strokeStyle = taut ? "rgba(255,246,220,.9)" : "rgba(235,238,250,.7)"; c.lineWidth = taut ? 1.3 : 1;
  c.beginPath(); c.moveTo(a.x, a.y); c.quadraticCurveTo(ctrl.x, ctrl.y, b.x, b.y); c.stroke();
}
// the night float: a red and white body with a glowing tip, hanging from the line
function floatHanging(c: CanvasRenderingContext2D, x: number, y: number, s: number, t: number) {
  floatBody(c, x, y, s, t, 1);
}
function floatBody(c: CanvasRenderingContext2D, x: number, y: number, s: number, t: number, glow: number) {
  c.save(); c.translate(x, y); c.scale(s, s);
  const gl = c.createRadialGradient(0, -13, 1, 0, -13, 13);
  gl.addColorStop(0, `rgba(190,255,120,${0.55 * glow})`); gl.addColorStop(1, "rgba(190,255,120,0)");
  c.fillStyle = gl; c.beginPath(); c.arc(0, -13, 13, 0, Math.PI * 2); c.fill();
  c.strokeStyle = INK; c.lineWidth = 1.3; c.lineCap = "round";
  c.beginPath(); c.moveTo(0, 4); c.lineTo(0, 9); c.stroke();
  c.fillStyle = "#F7F2E4"; c.beginPath(); c.ellipse(0, 0, 4.6, 6, 0, 0, Math.PI * 2); c.fill(); c.stroke();
  c.fillStyle = "#E23B3B"; c.beginPath(); c.ellipse(0, -1.5, 4.6, 4.5, 0, Math.PI, Math.PI * 2); c.lineTo(4.6, -1.5); c.fill();
  c.beginPath(); c.ellipse(0, 0, 4.6, 6, 0, 0, Math.PI * 2); c.stroke();
  c.fillStyle = "rgba(255,255,255,.5)"; c.beginPath(); c.ellipse(-1.8, -2.5, 1, 2, 0.2, 0, Math.PI * 2); c.fill();
  c.strokeStyle = INK; c.lineWidth = 2.6; c.beginPath(); c.moveTo(0, -5.5); c.lineTo(0, -14); c.stroke();
  c.strokeStyle = glow > 0.3 ? "#D8FF8A" : "#9AC870"; c.lineWidth = 1.6; c.beginPath(); c.moveTo(0, -8); c.lineTo(0, -14 + Math.sin(t * 6) * 0.2); c.stroke();
  c.restore();
}
function drawFloat(c: CanvasRenderingContext2D, x: number, y: number, s: number, dip: number, sunk: number, t: number) {
  // the float riding on the water: only what is above the surface shows, the rest is a dim shape under it
  const yy = y + dip;
  c.save();
  c.beginPath(); c.rect(x - 30, y - 60, 60, 60 + 0.5); c.clip();
  floatBody(c, x, yy, s, t, 1 - sunk * 0.6);
  c.restore();
  c.save();
  c.beginPath(); c.rect(x - 30, y + 0.5, 60, 30); c.clip();
  c.globalAlpha = 0.35; floatBody(c, x, yy, s, t, 0.3); c.globalAlpha = 1;
  c.restore();
  // the water at the float: a bright little ring, and its glow's reflection
  c.strokeStyle = "rgba(220,240,255,.6)"; c.lineWidth = 1.2;
  c.beginPath(); c.ellipse(x, y + 0.5, 6.5 * s, 1.9 * s, 0, 0, Math.PI * 2); c.stroke();
  c.fillStyle = `rgba(190,255,120,${0.28 * (1 - sunk)})`;
  for (let j = 0; j < 4; j++) c.fillRect(x - (4 - j) * s + Math.sin(t * 3 + j) * 1.2, y + 4 * s + j * 3.5 * s, (8 - j * 2) * s, 1.2);
}
function fishShadow(c: CanvasRenderingContext2D, x: number, y: number, L: number, a: number, alpha: number, t: number) {
  c.save(); c.translate(x, y); c.rotate(a); c.scale(1, 0.45);
  c.fillStyle = `rgba(4,10,24,${alpha})`;
  c.beginPath(); c.ellipse(0, 0, L * 0.45, L * 0.16, 0, 0, Math.PI * 2); c.fill();
  const w = Math.sin(t * 14) * L * 0.08;
  c.beginPath(); c.moveTo(-L * 0.38, 0); c.lineTo(-L * 0.58, -L * 0.14 + w); c.lineTo(-L * 0.58, L * 0.14 + w); c.closePath(); c.fill();
  c.restore();
}
function foam(c: CanvasRenderingContext2D, x: number, y: number, r: number, t: number) {
  c.fillStyle = "rgba(225,240,255,.5)";
  for (let i = 0; i < 7; i++) {
    const a = i / 7 * Math.PI * 2 + t * 2, rr = r * (0.7 + 0.3 * Math.sin(t * 9 + i * 2));
    c.beginPath(); c.ellipse(x + Math.cos(a) * rr, y + Math.sin(a) * rr * 0.3, 2.2, 1.1, 0, 0, Math.PI * 2); c.fill();
  }
  c.strokeStyle = "rgba(225,240,255,.35)"; c.lineWidth = 1;
  c.beginPath(); c.ellipse(x, y, r * 1.2, r * 0.36, 0, 0, Math.PI * 2); c.stroke();
}
function basket(c: CanvasRenderingContext2D, caught: Species[], t: number) {
  // a woven bamboo basket (giỏ) at the angler's feet; the tails of the fish caught stick out of it
  const x = 116, y = CY + 1;
  for (let i = 0; i < Math.min(5, caught.length); i++) {
    const f = caught[i].look, a = -1.9 + i * 0.32 + Math.sin(t * 3 + i) * 0.05;
    c.save(); c.translate(x - 8 + i * 4, y - 22); c.rotate(a);
    c.fillStyle = f.fin; c.strokeStyle = INK; c.lineWidth = 1.2;
    c.beginPath(); c.moveTo(0, -2); c.lineTo(10, -6); c.quadraticCurveTo(8, 0, 10, 6); c.lineTo(0, 2); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = f.back; c.beginPath(); c.ellipse(-3, 0, 5, 3, 0, 0, Math.PI * 2); c.fill(); c.stroke();
    c.restore();
  }
  c.fillStyle = "#3B2A1A"; c.beginPath(); c.ellipse(x, y - 22, 13, 4, 0, 0, Math.PI * 2); c.fill();
  const g = c.createLinearGradient(x - 14, 0, x + 14, 0);
  g.addColorStop(0, "#9C7A34"); g.addColorStop(0.5, "#D9B56A"); g.addColorStop(1, "#8A6A2C");
  c.fillStyle = g; c.strokeStyle = INK; c.lineWidth = 1.5;
  c.beginPath(); c.moveTo(x - 13, y - 22); c.bezierCurveTo(x - 17, y - 12, x - 12, y, x, y); c.bezierCurveTo(x + 12, y, x + 17, y - 12, x + 13, y - 22); c.closePath(); c.fill(); c.stroke();
  c.strokeStyle = "rgba(90,60,25,.55)"; c.lineWidth = 0.9;
  c.beginPath(); for (const yy of [-17, -11, -5]) { c.moveTo(x - 14, y + yy); c.quadraticCurveTo(x, y + yy + 3, x + 14, y + yy); } c.stroke();
  c.beginPath(); for (let k = -10; k <= 10; k += 5) { c.moveTo(x + k, y - 22); c.lineTo(x + k * 0.8, y - 1); } c.stroke();
  c.strokeStyle = INK; c.lineWidth = 1.5; c.beginPath(); c.ellipse(x, y - 22, 13, 4, 0, 0, Math.PI * 2); c.stroke();
}

// ------------------------------------------------------------------ the fish
export function drawFish(c: CanvasRenderingContext2D, sp: Species, x: number, y: number, L: number, ang: number, wig: number, light: number) {
  const k = sp.look;
  c.save(); c.translate(x, y); c.rotate(ang);
  c.lineJoin = "round"; c.lineCap = "round";
  if (k.kind === "boot") { boot(c, L, wig); c.restore(); return; }
  if (k.kind === "envelope") { envelope(c, L, wig); c.restore(); return; }
  const lw = Math.max(1.1, L * 0.028), hd = k.depth * L, nose = 0.5 * L, ped = -0.3 * L, pH = hd * 0.32;
  c.strokeStyle = INK; c.lineWidth = lw;
  // the tail, swinging from the narrow stem
  c.save(); c.translate(ped + 1, 0); c.rotate(wig * 0.55);
  c.fillStyle = k.fin; c.beginPath();
  if (k.tail === "fork") {
    c.moveTo(0, -pH); c.quadraticCurveTo(-0.1 * L, -hd * 0.55, -0.22 * L, -hd * 1.1); c.quadraticCurveTo(-0.13 * L, 0, -0.22 * L, hd * 1.1); c.quadraticCurveTo(-0.1 * L, hd * 0.55, 0, pH);
  } else {
    c.moveTo(0, -pH); c.bezierCurveTo(-0.1 * L, -hd * 0.95, -0.24 * L, -hd * 0.85, -0.24 * L, 0); c.bezierCurveTo(-0.24 * L, hd * 0.85, -0.1 * L, hd * 0.95, 0, pH);
  }
  c.closePath(); c.fill(); c.stroke();
  c.strokeStyle = "rgba(58,36,24,.35)"; c.lineWidth = lw * 0.6; c.beginPath();
  for (const f of [-0.6, -0.2, 0.2, 0.6]) { c.moveTo(-0.02 * L, f * pH); c.lineTo(-0.18 * L, f * hd * 0.9); }
  c.stroke();
  c.restore();
  // the fins on the back and underneath, behind the body
  c.fillStyle = k.fin; c.strokeStyle = INK; c.lineWidth = lw;
  c.beginPath();
  if (k.dorsal === "spiny") {
    c.moveTo(0.2 * L, -hd * 0.8);
    for (let i = 0; i <= 8; i++) { const xx = lerp(0.18 * L, -0.24 * L, i / 8); c.lineTo(xx + 0.02 * L, -hd * (0.95 + 0.55 * Math.sin(Math.PI * (0.3 + i / 11)))); c.lineTo(xx, -hd * 0.85); }
    c.lineTo(-0.25 * L, -pH);
  } else if (k.dorsal === "long") {
    c.moveTo(0.12 * L, -hd * 0.85);
    for (let i = 0; i <= 10; i++) { const xx = lerp(0.1 * L, ped, i / 10); c.lineTo(xx, -hd * (1.35 - i * 0.03) - Math.sin(i * 1.3 + wig * 4) * hd * 0.07 - (i === 10 ? -hd * 0.3 : 0)); }
    c.lineTo(ped, -pH);
  } else {
    c.moveTo(0.14 * L, -hd * 0.9); c.quadraticCurveTo(0.06 * L, -hd * 1.75, -0.04 * L, -hd * 1.6); c.quadraticCurveTo(-0.08 * L, -hd * 1.2, -0.14 * L, -hd * 0.7);
  }
  c.closePath(); c.fill(); c.stroke();
  c.beginPath();
  if (k.dorsal === "long") { c.moveTo(0.02 * L, hd * 0.85); for (let i = 0; i <= 8; i++) c.lineTo(lerp(0, ped, i / 8), hd * 1.3 + Math.sin(i * 1.4 - wig * 4) * hd * 0.07); c.lineTo(ped, pH); }
  else { c.moveTo(-0.08 * L, hd * 0.8); c.quadraticCurveTo(-0.16 * L, hd * 1.45, -0.24 * L, hd * 1.15); c.lineTo(-0.24 * L, pH); }
  c.closePath(); c.fill(); c.stroke();
  // the body
  const body = new Path2D();
  body.moveTo(nose, hd * 0.12);
  body.bezierCurveTo(nose, -hd * 0.85, 0.2 * L, -hd * 1.08, -0.02 * L, -hd);
  body.bezierCurveTo(-0.18 * L, -hd * 0.92, ped + 0.05 * L, -pH * 1.5, ped, -pH);
  body.lineTo(ped, pH);
  body.bezierCurveTo(ped + 0.05 * L, pH * 1.6, -0.16 * L, hd, 0.02 * L, hd);
  body.bezierCurveTo(0.24 * L, hd, nose - 0.02 * L, hd * 0.75, nose, hd * 0.12);
  body.closePath();
  const g = c.createLinearGradient(0, -hd, 0, hd);
  g.addColorStop(0, k.back); g.addColorStop(0.55, mix(k.back, k.belly, 0.6)); g.addColorStop(1, k.belly);
  c.fillStyle = g; c.fill(body);
  c.save(); c.clip(body);
  if (k.pattern === "bars") { c.fillStyle = "rgba(30,30,10,.28)"; for (const bx of [0.16, 0.02, -0.12, -0.24]) { c.beginPath(); c.ellipse(bx * L, -hd * 0.25, 0.035 * L, hd * 0.8, 0.1, 0, Math.PI * 2); c.fill(); } }
  if (k.pattern === "scales") {
    c.strokeStyle = sp.id === "vang" ? "rgba(255,250,200,.55)" : "rgba(70,36,12,.35)"; c.lineWidth = lw * 0.7;
    const sc = 0.07 * L;
    for (let row = -2; row <= 2; row++) for (let i = 0; i < 7; i++) {
      const sx = 0.2 * L - i * sc + (row % 2 ? sc / 2 : 0), sy = row * sc * 0.75;
      c.beginPath(); c.arc(sx, sy, sc * 0.55, Math.PI * 0.6, Math.PI * 1.4); c.stroke();
    }
  }
  if (k.pattern === "blotch") { c.fillStyle = "rgba(20,26,14,.4)"; for (const [bx, by, r] of [[0.14, -0.3, 0.05], [0, 0.1, 0.06], [-0.13, -0.25, 0.05], [-0.22, 0.15, 0.04], [0.07, -0.55, 0.035]]) { c.beginPath(); c.ellipse(bx * L, by * hd * 2, r * L, r * L * 0.7, 0.4, 0, Math.PI * 2); c.fill(); } }
  if (k.pattern === "line") { c.strokeStyle = "rgba(255,255,255,.45)"; c.lineWidth = lw * 0.8; c.beginPath(); c.moveTo(0.28 * L, -hd * 0.15); c.quadraticCurveTo(0, -hd * 0.05, ped, 0); c.stroke(); }
  // the shine along the back, and the lanterns' light on it
  c.fillStyle = "rgba(255,255,255,.22)"; c.beginPath(); c.ellipse(0.08 * L, -hd * 0.55, 0.26 * L, hd * 0.18, -0.05, 0, Math.PI * 2); c.fill();
  if (light > 0) {
    const lg = c.createLinearGradient(0, -hd, 0, hd * 0.2);
    lg.addColorStop(0, `rgba(255,210,140,${0.35 * light})`); lg.addColorStop(1, "rgba(255,210,140,0)");
    c.fillStyle = lg; c.fillRect(-L, -hd * 1.2, 2 * L, hd * 1.4);
  }
  c.restore();
  c.strokeStyle = INK; c.lineWidth = lw; c.stroke(body);
  // the gill, the side fin, the eye, the mouth, whiskers
  c.strokeStyle = "rgba(58,36,24,.6)"; c.lineWidth = lw * 0.8;
  c.beginPath(); c.arc(0.42 * L, 0, hd * 0.85, Math.PI * 0.72, Math.PI * 1.25); c.stroke();
  c.save(); c.translate(0.2 * L, hd * 0.35); c.rotate(0.5 + Math.sin(wig * 3) * 0.25);
  c.fillStyle = k.fin; c.strokeStyle = INK; c.lineWidth = lw * 0.9;
  c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(-0.1 * L, -hd * 0.35, -0.14 * L, hd * 0.12); c.quadraticCurveTo(-0.06 * L, hd * 0.2, 0, 0); c.fill(); c.stroke();
  c.restore();
  const er = Math.max(1.6, L * 0.05), ex = 0.36 * L, ey = -hd * 0.28;
  c.fillStyle = k.eye; c.strokeStyle = INK; c.lineWidth = lw * 0.8;
  c.beginPath(); c.arc(ex, ey, er, 0, Math.PI * 2); c.fill(); c.stroke();
  c.fillStyle = "#1A1210"; c.beginPath(); c.arc(ex + er * 0.25, ey, er * 0.58, 0, Math.PI * 2); c.fill();
  c.fillStyle = "#fff"; c.beginPath(); c.arc(ex + er * 0.45, ey - er * 0.3, er * 0.25, 0, Math.PI * 2); c.fill();
  c.strokeStyle = INK; c.lineWidth = lw * 0.8; c.beginPath(); c.moveTo(nose - 0.02 * L, hd * 0.15); c.quadraticCurveTo(nose - 0.05 * L, hd * 0.3, nose - 0.08 * L, hd * 0.22); c.stroke();
  if (k.barbels) {
    c.strokeStyle = INK; c.lineWidth = Math.max(0.8, lw * 0.6);
    const ww = Math.sin(wig * 5) * 0.04 * L;
    c.beginPath();
    c.moveTo(nose - 0.03 * L, hd * 0.22); c.quadraticCurveTo(nose + 0.06 * L, hd * 0.6, nose + 0.02 * L + ww, hd * (k.barbels === 4 ? 1.3 : 0.85));
    if (k.barbels === 4) {
      c.moveTo(nose - 0.02 * L, hd * 0.05); c.quadraticCurveTo(nose + 0.14 * L, -hd * 0.1, nose + 0.16 * L - ww, hd * 0.7);
      c.moveTo(nose - 0.04 * L, -hd * 0.1); c.quadraticCurveTo(nose + 0.1 * L, -hd * 0.6, nose + 0.18 * L + ww, -hd * 0.3);
    }
    c.stroke();
  }
  c.restore();
}
function tailOnly(c: CanvasRenderingContext2D, sp: Species, L: number) {
  const k = sp.look;
  c.fillStyle = k.kind === "fish" ? k.fin : k.kind === "boot" ? "#6B4A2E" : "#D8342A"; c.strokeStyle = INK; c.lineWidth = 1.3;
  c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(-0.08 * L, -0.12 * L, -0.2 * L, -0.2 * L); c.quadraticCurveTo(-0.12 * L, -0.02 * L, -0.2 * L, 0.12 * L); c.quadraticCurveTo(-0.08 * L, 0.06 * L, 0, 0); c.fill(); c.stroke();
}
function boot(c: CanvasRenderingContext2D, L: number, wig: number) {
  // an old rubber boot, toe forward, with a strand of river weed
  const u = L / 44;
  c.scale(u, u); c.rotate(-0.15);
  c.lineWidth = 1.6; c.strokeStyle = INK;
  const g = c.createLinearGradient(0, -18, 0, 12);
  g.addColorStop(0, "#7A5A3A"); g.addColorStop(1, "#4A3220");
  c.fillStyle = g;
  c.beginPath(); c.moveTo(-16, -20); c.lineTo(-2, -20); c.lineTo(-1, -2); c.quadraticCurveTo(14, -4, 21, 4); c.quadraticCurveTo(23, 9, 18, 10); c.lineTo(-17, 10); c.quadraticCurveTo(-19, -4, -16, -20); c.closePath(); c.fill(); c.stroke();
  c.fillStyle = "#2E241C"; c.beginPath(); c.roundRect(-18, 8, 40, 5, 2); c.fill(); c.stroke();
  c.fillStyle = "#3A2A1A"; c.beginPath(); c.ellipse(-9, -20, 7.5, 2.4, 0, 0, Math.PI * 2); c.fill(); c.stroke();
  c.fillStyle = "#A8784A"; c.beginPath(); c.roundRect(-14, -8, 8, 7, 1.5); c.fill(); c.stroke();   // a patch
  c.strokeStyle = "#E8DCC0"; c.lineWidth = 1.1; c.beginPath(); c.moveTo(2, -3); c.lineTo(7, -6); c.moveTo(6, -1); c.lineTo(10, -4); c.stroke();
  c.strokeStyle = "#5AA05A"; c.lineWidth = 1.6; c.beginPath(); c.moveTo(-4, -20); c.quadraticCurveTo(0, -10 + wig * 6, -6, -2 + wig * 8); c.stroke();
  c.fillStyle = "rgba(160,210,255,.8)"; c.beginPath(); c.ellipse(19, 12 + Math.abs(wig) * 4, 1.3, 1.9, 0, 0, Math.PI * 2); c.fill();
}
function envelope(c: CanvasRenderingContext2D, L: number, wig: number) {
  // a red lì xì envelope, a little bent from the water, gold trim and a gold seal
  const w = L * 0.62, h = L * 0.9;
  c.rotate(Math.PI / 2 + wig * 0.15);
  const g = c.createLinearGradient(-w / 2, 0, w / 2, 0);
  g.addColorStop(0, "#B81F1A"); g.addColorStop(0.5, "#E5392C"); g.addColorStop(1, "#A81A16");
  c.fillStyle = g; c.strokeStyle = INK; c.lineWidth = 1.5;
  c.beginPath(); c.roundRect(-w / 2, -h / 2, w, h, 2.5); c.fill(); c.stroke();
  c.strokeStyle = "#F2C14E"; c.lineWidth = 1.2; c.beginPath(); c.roundRect(-w / 2 + 2.5, -h / 2 + 2.5, w - 5, h - 5, 1.5); c.stroke();
  c.beginPath(); c.moveTo(-w / 2 + 2.5, -h / 2 + 3); c.lineTo(0, -h / 2 + h * 0.3); c.lineTo(w / 2 - 2.5, -h / 2 + 3); c.stroke();
  c.fillStyle = "#F2C14E"; c.strokeStyle = INK; c.lineWidth = 1;
  c.beginPath(); c.arc(0, h * 0.08, w * 0.26, 0, Math.PI * 2); c.fill(); c.stroke();
  c.fillStyle = "#B81F1A"; c.font = `800 ${Math.round(w * 0.3)}px ${FONT}`; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText("Lộc", 0, h * 0.09);
}

// ------------------------------------------------------------------ the UI: the power bar, the reel meter, the card, words
function powerBar(c: CanvasRenderingContext2D, p: number, t: number) {
  const x = CX + 66, y = CY - 98, w = 104, h = 14;
  plaque(c, x - 10, y - 9, w + 20, h + 18, 9);
  c.save(); c.beginPath(); c.roundRect(x, y, w, h, h / 2); c.clip();
  c.fillStyle = "#1E1424"; c.fillRect(x, y, w, h);
  const g = c.createLinearGradient(x, 0, x + w, 0);
  g.addColorStop(0, "#E8533B"); g.addColorStop(0.5, "#F2C14E"); g.addColorStop(0.88, "#7EE58C"); g.addColorStop(1, "#B8FFB0");
  c.fillStyle = g; c.fillRect(x, y, w * p, h);
  c.fillStyle = "rgba(255,255,255,.28)"; c.fillRect(x, y + 1, w * p, h * 0.35);
  c.fillStyle = `rgba(255,255,220,${p > 0.9 ? 0.35 + Math.sin(t * 30) * 0.2 : 0.12})`; c.fillRect(x + w * 0.9, y, w * 0.1, h);
  c.restore();
  c.strokeStyle = INK; c.lineWidth = 2; c.beginPath(); c.roundRect(x, y, w, h, h / 2); c.stroke();
  c.strokeStyle = "rgba(58,36,24,.6)"; c.lineWidth = 1; c.beginPath(); c.moveTo(x + w * 0.9, y + 2); c.lineTo(x + w * 0.9, y + h - 2); c.stroke();
  if (p > 0.9) star(c, x + w + 2, y + h / 2, 5 + Math.sin(t * 20), "#FFF6C8");
}
function meter(c: CanvasRenderingContext2D, r: Reel, sp: Species, k: number, t: number, held: boolean) {
  const e = easeBack(k), dx = (1 - e) * 90;
  c.save();
  c.globalAlpha = clamp01(k * 1.6);
  c.translate(dx, 0);
  const { x, y, w, h } = FRAME;
  plaque(c, x, y, w, h, 12);
  // the cap: an old gold coin with a square hole, on a red tassel knot
  c.fillStyle = "#C2261E"; c.strokeStyle = INK; c.lineWidth = 1.2;
  c.beginPath(); c.moveTo(x + w / 2 - 7, y + 6); c.lineTo(x + w / 2 + 7, y + 6); c.lineTo(x + w / 2, y + 13); c.closePath(); c.fill(); c.stroke();
  c.fillStyle = "#F2C14E"; c.lineWidth = 1.5;
  c.beginPath(); c.arc(x + w / 2, y + 1, 9.5, 0, Math.PI * 2); c.fill(); c.stroke();
  c.strokeStyle = "rgba(120,70,20,.6)"; c.lineWidth = 1; c.beginPath(); c.arc(x + w / 2, y + 1, 6.8, 0, Math.PI * 2); c.stroke();
  c.fillStyle = "#4A2E1A"; c.strokeStyle = INK; c.beginPath(); c.rect(x + w / 2 - 2.6, y - 1.6, 5.2, 5.2); c.fill(); c.stroke();
  // the track: under the water, weeds at the bottom, bubbles rising
  const T = TRACK;
  c.save(); c.beginPath(); c.roundRect(T.x, T.y, T.w, T.h, 6); c.clip();
  const wg = c.createLinearGradient(0, T.y, 0, T.y + T.h);
  wg.addColorStop(0, "#2B5C84"); wg.addColorStop(1, "#0E2440");
  c.fillStyle = wg; c.fillRect(T.x, T.y, T.w, T.h);
  c.fillStyle = "rgba(255,255,255,.06)"; c.fillRect(T.x + 3, T.y, 5, T.h);
  c.strokeStyle = "#3D7A4A"; c.lineWidth = 2;
  for (let i = 0; i < 4; i++) {
    const bx = T.x + 5 + i * 8; c.beginPath(); c.moveTo(bx, T.y + T.h);
    c.quadraticCurveTo(bx + Math.sin(t * 2 + i) * 4, T.y + T.h - 14, bx + Math.sin(t * 2.4 + i) * 3, T.y + T.h - 22 - (i % 2) * 8); c.stroke();
  }
  for (let i = 0; i < 6; i++) {
    const by = T.y + T.h - ((t * 26 + i * 53) % T.h), bx = T.x + 6 + ((i * 11) % (T.w - 12)) + Math.sin(t * 3 + i) * 2;
    c.strokeStyle = "rgba(200,230,255,.35)"; c.lineWidth = 1; c.beginPath(); c.arc(bx, by, 1.6 + (i % 3) * 0.6, 0, Math.PI * 2); c.stroke();
  }
  // the catch bar
  const by = T.y + T.h - r.bar - TUNE.bar;
  const bgr = c.createLinearGradient(T.x, 0, T.x + T.w, 0);
  bgr.addColorStop(0, r.inside ? "rgba(110,235,120,.75)" : "rgba(90,190,100,.5)"); bgr.addColorStop(0.5, r.inside ? "rgba(170,255,170,.8)" : "rgba(130,220,140,.55)"); bgr.addColorStop(1, r.inside ? "rgba(90,210,100,.75)" : "rgba(80,170,90,.5)");
  c.fillStyle = bgr; c.beginPath(); c.roundRect(T.x + 2, by, T.w - 4, TUNE.bar, 5); c.fill();
  c.strokeStyle = r.inside ? "#E8FFD8" : "rgba(220,255,210,.7)"; c.lineWidth = 2; c.stroke();
  c.fillStyle = "rgba(255,255,255,.35)"; c.fillRect(T.x + 6, by + 3, 3, TUNE.bar - 6);
  c.restore();
  c.strokeStyle = INK; c.lineWidth = 2; c.beginPath(); c.roundRect(T.x, T.y, T.w, T.h, 6); c.stroke();
  // the fish
  const fyy = T.y + T.h - r.fy, jit = (r.inside ? 0 : Math.sin(t * 40) * 1.2);
  if (r.inside) { c.fillStyle = "rgba(255,255,200,.25)"; c.beginPath(); c.arc(T.x + T.w / 2, fyy, 15, 0, Math.PI * 2); c.fill(); }
  drawFish(c, sp, T.x + T.w / 2 + jit, fyy, 30, r.fv > 40 ? -0.35 : r.fv < -40 ? 0.35 : 0, Math.sin(t * 18) * 0.5, 0);
  // the gauge
  const G = GAUGE;
  c.fillStyle = "#1E1424"; c.beginPath(); c.roundRect(G.x, G.y, G.w, G.h, 4); c.fill();
  const ph = G.h * r.prog, low = r.prog < 0.25;
  const col = r.prog < 0.33 ? mix("#E8533B", "#F2C14E", r.prog / 0.33) : mix("#F2C14E", "#7EE58C", (r.prog - 0.33) / 0.67);
  c.fillStyle = low && Math.sin(t * 22) > 0 ? "#FF7A5A" : col;
  c.beginPath(); c.roundRect(G.x + 1.5, G.y + G.h - ph, G.w - 3, ph, 3); c.fill();
  c.fillStyle = "rgba(255,255,255,.3)"; c.fillRect(G.x + 2.5, G.y + G.h - ph + 1, 2, Math.max(0, ph - 2));
  c.strokeStyle = INK; c.lineWidth = 1.6; c.beginPath(); c.roundRect(G.x, G.y, G.w, G.h, 4); c.stroke();
  // a hold cue under the meter
  label(c, held ? "▲" : "△", x + w / 2, y + h + 1, 13, held ? "#8CF29A" : "#FFE08A");
  c.restore();
}
function card(c: CanvasRenderingContext2D, sp: Species, cm: number, pts: number, st: number, t: number) {
  const k = clamp01((st - 0.12) / 0.3), out = clamp01((st - 2.15) / 0.25);
  if (k <= 0) return;
  const cx = 282, cy = 148, w = 236, h = 136, s = easeBack(k) * (1 - out * 0.15);
  c.save();
  c.globalAlpha = 1 - out;
  c.translate(cx, cy); c.scale(s, s);
  plaque(c, -w / 2, -h / 2, w, h, 14);
  // the ribbon across the top
  c.fillStyle = "#C2261E"; c.strokeStyle = INK; c.lineWidth = 1.6;
  c.beginPath(); c.moveTo(-w / 2 + 18, -h / 2 - 12); c.lineTo(w / 2 - 18, -h / 2 - 12); c.lineTo(w / 2 - 8, -h / 2 + 2); c.lineTo(w / 2 - 18, -h / 2 + 14); c.lineTo(-w / 2 + 18, -h / 2 + 14); c.lineTo(-w / 2 + 8, -h / 2 + 2); c.closePath(); c.fill(); c.stroke();
  c.strokeStyle = "#F2C14E"; c.lineWidth = 1; c.beginPath(); c.moveTo(-w / 2 + 20, -h / 2 - 8); c.lineTo(w / 2 - 20, -h / 2 - 8); c.moveTo(-w / 2 + 20, h * 0 - h / 2 + 10); c.lineTo(w / 2 - 20, -h / 2 + 10); c.stroke();
  label(c, sp.look.kind === "fish" ? "Bắt được! · Caught!" : "Ơ kìa… · Huh!", 0, -h / 2 + 1, 15, "#FFE08A");
  // the catch in a round window of river light, rays turning behind it
  const mx = -w / 2 + 56, my = 10, mr = 40;
  c.save(); c.beginPath(); c.arc(mx, my, mr, 0, Math.PI * 2); c.clip();
  const rg = c.createRadialGradient(mx, my, 4, mx, my, mr);
  rg.addColorStop(0, sp.rare ? "#5A4A7A" : "#2F5C84"); rg.addColorStop(1, "#13284A");
  c.fillStyle = rg; c.fillRect(mx - mr, my - mr, mr * 2, mr * 2);
  c.fillStyle = sp.rare ? "rgba(255,214,110,.28)" : "rgba(255,240,200,.12)";
  for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2 + t * 0.6; c.beginPath(); c.moveTo(mx, my); c.arc(mx, my, mr, a, a + 0.22); c.closePath(); c.fill(); }
  c.restore();
  c.strokeStyle = "#F2C14E"; c.lineWidth = 2.5; c.beginPath(); c.arc(mx, my, mr, 0, Math.PI * 2); c.stroke();
  c.strokeStyle = INK; c.lineWidth = 1.2; c.beginPath(); c.arc(mx, my, mr + 1.8, 0, Math.PI * 2); c.stroke();
  drawFish(c, sp, mx, my + 2, sp.look.kind === "fish" ? 66 : 50, sp.look.kind === "fish" ? -0.25 : 0, Math.sin(t * 9) * 0.3, 0.6);
  // the names, the size, the points
  const tx = 46;
  fitLabel(c, sp.vi, tx, -28, 21, "#FFE08A", 128);
  c.font = `600 12px Inter, system-ui, sans-serif`; c.textAlign = "center"; c.textBaseline = "middle";
  c.fillStyle = "#F3E6C8"; c.fillText(sp.en, tx, -7);
  const sub = sp.note ?? `${cm} cm`;
  c.font = `600 ${sp.note ? 10.5 : 13}px Inter, system-ui, sans-serif`;
  const sw = Math.min(128, c.measureText(sub).width + 16);
  c.fillStyle = "rgba(20,12,24,.45)"; c.beginPath(); c.roundRect(tx - sw / 2, 6, sw, 18, 9); c.fill();
  c.fillStyle = "#DDEBFF"; c.fillText(sub, tx, 15.5, 124);
  const pk = clamp01((st - 0.35) / 0.25), ps = 1 + 0.5 * (1 - easeOut(pk));
  if (pk > 0) { c.save(); c.translate(tx, 44); c.scale(ps, ps); label(c, `+${pts}`, 0, 0, 28, "#8CF29A", pk); c.restore(); }
  if (sp.rare) {   // a gold tag under the window
    c.save(); c.translate(mx, my + mr + 2); c.rotate(-0.06);
    c.fillStyle = "#F2C14E"; c.strokeStyle = INK; c.lineWidth = 1.4;
    c.beginPath(); c.roundRect(-36, -9, 72, 18, 5); c.fill(); c.stroke();
    c.font = `800 12px ${FONT}`; c.textAlign = "center"; c.textBaseline = "middle"; c.fillStyle = "#A8231B"; c.fillText("Hiếm! · Rare", 0, 1);
    c.restore();
  }
  c.restore();
}
function hint(c: CanvasRenderingContext2D, state: State, t: number, st: number) {
  const s = state === "idle" ? "Hold to charge · let go to cast"
    : state === "charge" ? "Let go to cast!"
    : state === "wait" ? "Wait for the bite…"
    : state === "bite" ? "Tap now!"
    : state === "reel" ? "Hold to lift the bar · keep the fish in it"
    : state === "show" && st > 0.7 ? "Tap to fish again"
    : "";
  if (!s) return;
  c.font = `800 14px ${FONT}`;
  const w = c.measureText(s).width + 26, x = state === "reel" ? 172 : S / 2, y = 400;
  const a = state === "bite" ? 1 : 0.92;
  c.globalAlpha = a;
  c.fillStyle = "rgba(20,12,24,.62)"; c.beginPath(); c.roundRect(x - w / 2, y - 12, w, 24, 12); c.fill();
  c.strokeStyle = "rgba(242,193,78,.55)"; c.lineWidth = 1.2; c.stroke();
  c.globalAlpha = 1;
  label(c, s, x, y + 1, 14, state === "bite" ? (Math.sin(t * 25) > 0 ? "#FFFFFF" : "#FFE08A") : "#FFE08A");
}
function exclaim(c: CanvasRenderingContext2D, x: number, y: number, st: number, rare: boolean) {
  // "!": a gold burst popping up over the float
  const k = easeBack(st / 0.18), s = k * (1 + Math.sin(st * 30) * 0.05);
  c.save(); c.translate(x, y - (1 - k) * 8); c.scale(s, s);
  c.fillStyle = rare ? "#FFF0A0" : "#FFD54A"; c.strokeStyle = INK; c.lineWidth = 2;
  c.beginPath();
  for (let i = 0; i < 20; i++) { const a = -Math.PI / 2 + i / 20 * Math.PI * 2, r = i % 2 ? 12 : 17; c.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
  c.closePath(); c.fill(); c.stroke();
  c.font = `800 26px ${FONT}`; c.textAlign = "center"; c.textBaseline = "middle"; c.fillStyle = "#C2261E"; c.fillText("!", 0, 2);
  c.restore();
}
function plaque(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  c.fillStyle = "rgba(0,0,0,.35)"; c.beginPath(); c.roundRect(x + 2, y + 4, w, h, r); c.fill();
  const wood = c.createLinearGradient(0, y, 0, y + h);
  wood.addColorStop(0, "#7A5232"); wood.addColorStop(1, "#4A2E1A");
  c.fillStyle = wood; c.beginPath(); c.roundRect(x, y, w, h, r); c.fill();
  c.strokeStyle = "rgba(30,16,8,.25)"; c.lineWidth = 1;
  c.beginPath(); for (let yy = y + 9; yy < y + h - 4; yy += 11) { c.moveTo(x + 6, yy); c.quadraticCurveTo(x + w / 2, yy + 2, x + w - 6, yy - 1); } c.stroke();
  c.strokeStyle = "#F2C14E"; c.lineWidth = 2; c.beginPath(); c.roundRect(x, y, w, h, r); c.stroke();
  c.strokeStyle = INK; c.lineWidth = 1; c.beginPath(); c.roundRect(x - 1.5, y - 1.5, w + 3, h + 3, r + 1.5); c.stroke();
  c.fillStyle = "#F2C14E"; for (const [nx, ny] of [[x + 6, y + 6], [x + w - 6, y + 6], [x + 6, y + h - 6], [x + w - 6, y + h - 6]]) { c.beginPath(); c.arc(nx, ny, 1.8, 0, Math.PI * 2); c.fill(); }
}
function star(c: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  c.fillStyle = color; c.beginPath();
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? r * 0.45 : r; c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
  c.closePath(); c.fill();
}
function sparkle(c: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  if (r <= 0.2) return;
  c.fillStyle = color; c.beginPath();
  c.moveTo(x, y - r); c.quadraticCurveTo(x, y, x + r, y); c.quadraticCurveTo(x, y, x, y + r); c.quadraticCurveTo(x, y, x - r, y); c.quadraticCurveTo(x, y, x, y - r);
  c.fill();
}
function label(c: CanvasRenderingContext2D, s: string, x: number, y: number, size: number, color: string, alpha = 1) {
  c.save();
  c.globalAlpha = Math.max(0, alpha);
  c.font = `800 ${size}px ${FONT}`; c.textAlign = "center"; c.textBaseline = "middle";
  c.lineJoin = "round"; c.strokeStyle = INK; c.lineWidth = Math.max(3, size * 0.22); c.strokeText(s, x, y);
  c.fillStyle = color; c.fillText(s, x, y);
  c.restore();
}
function fitLabel(c: CanvasRenderingContext2D, s: string, x: number, y: number, size: number, color: string, maxW: number) {
  c.font = `800 ${size}px ${FONT}`;
  const w = c.measureText(s).width;
  label(c, s, x, y, w > maxW ? size * maxW / w : size, color);
}
function mix(a: string, b: string, k: number) {
  k = clamp01(k);
  const p = (s: string, i: number) => parseInt(s.slice(1 + i * 2, 3 + i * 2), 16);
  const ch = (i: number) => Math.round(p(a, i) + (p(b, i) - p(a, i)) * k).toString(16).padStart(2, "0");
  return `#${ch(0)}${ch(1)}${ch(2)}`;
}
/** A small seeded random (mulberry32), so the still decor comes out the same every time. */
function mulberry(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let x = a; x = Math.imul(x ^ (x >>> 15), x | 1); x ^= x + Math.imul(x ^ (x >>> 7), x | 61); return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
}
