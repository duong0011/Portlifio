// Câu cá (fishing), the fair's mini game on a 420 × 420 canvas: a side view of the river at dusk from the stone quay.
// Hold to charge the cast (the power swings up and down), let go to cast: the angler swings the bamboo rod, the line
// arcs out and the float lands farther with more power. Wait through the nibbles; when the float
// is pulled under and "!" pops, tap fast to hook. Then the reel: a small fish darts up and down a wooden meter, and
// holding lifts the green catch bar (letting go lets it fall). Keep the fish inside the bar to fill the gauge beside
// it; full lands the fish, empty loses it. A landed fish bursts out of the water and flies in an arc into the angler's
// raised hand, and a card shows what it is. Five casts.
// Drawn like the sack race (src/game/sackRace.ts): ink, flat earth colours and dry brush (dusk.ts, inkwork.ts) over a painted
// plate; still forms are sprites, painted once. Used by src/game/minigames.js (the dialog, score bar, shared particles).
import { sfx } from "./sound.js";
import { BODY, DISPLAY, DUSK, backdrop, blossom, note, words } from "./dusk.ts";
import { type C2, type P, board, cord, dab, dry, lantern, limb, nib, oval, paint, pen, pennant, rough, smooth, stamp, trace } from "./inkwork.ts";

const S = 420;
const INK = DUSK.ink;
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
const FISH = (o: Partial<Look>): Look => ({ kind: "fish", back: "#555", belly: "#ddd", fin: "#888", eye: "#d3ab57", depth: 0.2, tail: "fork", dorsal: "peak", pattern: "none", barbels: 0, ...o });
export const SPECIES: Species[] = [
  { id: "ro", vi: "Cá rô", en: "Climbing perch", cm: [12, 22], pts: 10, d: 0.22, move: "calm", weight: 26,
    look: FISH({ back: "#55583d", belly: "#cbc395", fin: "#7d6e48", eye: "#c45b40", depth: 0.25, tail: "round", dorsal: "spiny", pattern: "bars" }) },
  { id: "chep", vi: "Cá chép", en: "Carp", cm: [30, 56], pts: 15, d: 0.4, move: "calm", weight: 22,
    look: FISH({ back: "#765435", belly: "#daba7a", fin: "#bb6f47", depth: 0.22, pattern: "scales", barbels: 2 }) },
  { id: "basa", vi: "Cá basa", en: "Basa catfish", cm: [36, 70], pts: 16, d: 0.45, move: "float", weight: 16,
    look: FISH({ back: "#5d656b", belly: "#dbdbd7", fin: "#8b9599", eye: "#ced4d4", depth: 0.19, pattern: "line", barbels: 2 }) },
  { id: "tre", vi: "Cá trê", en: "Walking catfish", cm: [24, 46], pts: 20, d: 0.55, move: "sink", weight: 14,
    look: FISH({ back: "#3e352e", belly: "#b19f89", fin: "#52453b", eye: "#d1b177", depth: 0.13, tail: "round", dorsal: "long", barbels: 4 }) },
  { id: "loc", vi: "Cá lóc", en: "Snakehead", cm: [35, 65], pts: 25, d: 0.72, move: "dart", weight: 10,
    look: FISH({ back: "#3c4031", belly: "#c0b797", fin: "#4d513c", eye: "#d1a154", depth: 0.14, tail: "round", dorsal: "long", pattern: "blotch" }) },
  { id: "vang", vi: "Cá chép vàng", en: "Golden carp", cm: [30, 50], pts: 50, d: 0.86, move: "dart", weight: 4, rare: true,
    look: FISH({ back: "#b77e34", belly: "#ecda97", fin: "#d96c3e", eye: "#eee8e2", depth: 0.22, pattern: "scales", barbels: 2 }) },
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
  const caught: Species[] = [];
  const drops: Drop[] = [], rings: Ring[] = [], pops: Pop[] = [];
  const lotus: Lotus[] = [
    { x: 120, y: 206, v: 6, ph: 0, c: "#d97b8e" }, { x: 260, y: 236, v: 4.5, ph: 2, c: "#dda253" }, { x: 380, y: 192, v: 5.2, ph: 4, c: "#d56360" },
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
    if (castP > 0.9) pop("Perfect cast!", "#c3cf86", CX + 46, CY - 128, 17);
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
    pop("Hooked!", "#e7c983", land.x, land.y - 40, 20);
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
      pop("It got away!", "#e59377", fight.x - 10, fight.y - 58, 19);
    } else pop("Too slow!", "#e59377", land.x, land.y - 40, 19);
  };
  const finishShow = () => { if (sp.look.kind === "fish") caught.push(sp); toIdle(); };

  const press = () => {
    if (api.ended || held) return;
    held = true;
    if (state === "idle") { state = "charge"; st = 0; power = 0; sfx("click"); }
    else if (state === "wait") {   // too early: the float twitches, the fish holds off a little longer
      dipV += 40 * land.s; biteAt = Math.max(biteAt, st + 0.9); ring(land.x, land.y, 16 * land.s, land.s, 0.6);
      pop("Not yet…", "#ded6c6", land.x, land.y - 34, 15);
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
        if (before >= 0.25 && r.prog < 0.25) pop("Hold on!", "#e5a677", fight.x, fight.y - 40, 15);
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
          burst(h.x, h.y - 6, sp.rare ? ["#e3ae4b", "#f6ead0", "#cf6f35"] : ["#e7c983", "#f3e3bb"], sp.rare ? 30 : 14, sp.rare ? 150 : 90);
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
    c.save();
    c.lineCap = c.lineJoin = "round";
    if (shake > 0) { const a = shake * 16; c.translate(Math.sin(t * 90) * a, Math.cos(t * 77) * a * 0.6); }
    backdrop(c, "fishing", S, S, DUSK.water);
    waterLights(c, t);
    for (const l of lotus) drawLotus(c, l, t);
    lanterns(c, t);
    for (const r of rings) {   // a ripple: two loose brush arcs, never a closed ring
      const a = 1 - r.t / r.life;
      c.strokeStyle = `rgba(240,222,190,${0.6 * a})`; c.lineWidth = 1.2 * r.s;
      c.beginPath(); c.ellipse(r.x, r.y, r.r, r.r * 0.3, 0, 0.25, 2.7); c.stroke();
      c.lineWidth = 0.7 * r.s; c.beginPath(); c.ellipse(r.x, r.y, r.r, r.r * 0.3, 0, 3.5, 5.7); c.stroke();
    }
    // the fish in the river: a shadow coming to the float before the bite, and the fight on the hook
    if (state === "wait" && st > biteAt - 1.3) fishShadow(c, land.x - 40 * land.s * (biteAt - st), land.y + 9 * land.s, 26 * land.s, 0, 0.3 * clamp01(1.3 - (biteAt - st)), t);
    if (state === "reel") {
      const s = 1 - (1 - fight.y / 320) * 0.6;
      fishShadow(c, fight.x + 6, fight.y + 8 * s, fishLen() * 0.8 * s, Math.sin(t * 5) * 0.4 + Math.PI, 0.45, t);
      foam(c, fight.x, fight.y, 14 * s, t);
      if (flick > 0) {   // its tail flicks out of the water
        const k = flick / 0.32;
        c.save(); c.translate(fight.x + 8, fight.y); c.rotate(-0.6 + Math.sin(t * 30) * 0.4); c.scale(s, s * Math.sin(k * Math.PI));
        tail(c, sp, fishLen() * 0.8);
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
      floatBody(c, b.x, b.y + 4, 0.8);
    } else if (state === "cast" && flight) {
      const b = flightAt(flight.u);
      const s = lerp(0.85, land.s, flight.u);
      lineTo = b; ctrl = flightAt(flight.u * 0.5); ctrl.y += 10;
      floatBody(c, b.x, b.y, s);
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
      floatBody(c, b.x, b.y, lerp(land.s, 0.8, k));
    }
    if (state === "cast" && st < 0.3) {   // the swing: dry strokes left behind the rod tip
      const k = 1 - st / 0.3, r = ROD - 10, a1 = Math.min(swingFrom, pose.a - 0.1), a0 = pose.a;
      c.setLineDash([26, 4, 12, 7]);
      for (const [d, from, w] of [[0, 0.25, 2.6], [-6, 0.4, 1.4], [-14, 0.5, 0.9]] as const) {
        c.strokeStyle = `rgba(246,234,208,${(w > 2 ? 0.34 : 0.45) * k})`; c.lineWidth = w;
        c.beginPath(); c.arc(pose.hx, pose.hy, r + d, a1 + (a0 - a1) * from, a0); c.stroke();
      }
      c.setLineDash([]);
    }
    basket(c, caught, t);
    angler(c, pose, mood, t, held && state === "reel");
    rod(c, rp);
    fingers(c, pose.hx, pose.hy);
    // the fish on the line, in the arc or held up
    let fishAt: { x: number; y: number; a: number } | null = null;
    if (state === "jump" && jump) fishAt = jumpAt(jump.u);
    if (state === "show") { const h = handRaised(pose); fishAt = { x: h.x + Math.sin(t * 7) * 1.5, y: h.y + fishLen() * 0.45, a: -Math.PI / 2 + Math.sin(t * 5) * 0.12 }; }
    if (fishAt) {
      const L = fishLen(), m = mouthOf(fishAt.x, fishAt.y, fishAt.a, L);
      lineTo = m; ctrl = { x: (rp.tip.x + m.x) / 2, y: Math.max(rp.tip.y, m.y) + 30 };
    }
    if (lineTo && ctrl) line(c, rp.tip, lineTo, ctrl, state === "reel");
    if (leap) drawFish(c, sp, leap.x, leap.y, fishLen() * 0.8, leap.a, Math.sin(t * 30) * 0.5);
    if (fishAt) {
      const L = fishLen();
      drawFish(c, sp, fishAt.x, fishAt.y, L, fishAt.a, Math.sin(t * (state === "jump" ? 26 : 14)) * (state === "jump" ? 0.55 : 0.3));
      if (state === "show") {
        const h = handRaised(pose);
        fingers(c, h.x, h.y);
        for (let i = 0; i < (sp.rare ? 5 : 3); i++) {   // flecks of gold paper drifting up round the catch
          const k = (t * 0.9 + i / 3) % 1, a = i * 2.1 + t * 0.6;
          fleck(c, fishAt.x + Math.cos(a) * L * 0.6, fishAt.y + Math.sin(a) * L * 0.45 - k * 10, 3 * Math.sin(k * Math.PI), a * 2);
        }
      }
    }
    for (const p of drops) dab(c, p.x, p.y, p.r * 0.7, p.r * (0.9 + Math.min(1, Math.abs(p.vy) / 300) * 0.8), p.warm ? "rgba(255,218,160,.9)" : "rgba(206,214,214,.85)", p.vx * -0.004);
    if (state === "bite") exclaim(c, land.x, land.y - 40 * land.s - 6, st, sp.rare === true);
    c.restore();

    // the UI over the scene
    if (state === "charge") powerBar(c, power, t);
    if (meterK > 0.01) meter(c, reel, sp, meterK, t, held);
    for (const p of pops) {
      const k = p.t / 1.1, s = 1 + 0.4 * Math.max(0, 1 - p.t * 7);
      words(c, p.text, p.x, p.y - easeOut(k) * 26, p.size * s, p.color, "center", k > 0.7 ? Math.max(0, (1 - k) / 0.3) : 1);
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

// ------------------------------------------------------------------ the river
/** Where the painted plate's far bank shines on the river: x, width. The first is the longest. */
const LIGHTS = [[214, 14], [168, 7], [192, 6], [246, 8], [274, 6], [306, 8], [330, 6]] as const;

function waterLights(c: CanvasRenderingContext2D, t: number) {
  // each light as a column of short brush strokes, thin at both ends, fading toward us
  LIGHTS.forEach(([lx, lw], k) => {
    const long = k === 0, n = long ? 14 : 8;
    c.fillStyle = "#e8bd88";
    for (let j = 0; j < n; j++) {
      const y = WATER + 3 + j * (long ? 7 : 5) + j * j * (long ? 0.35 : 0.3);
      if (y > QUAY.top - 4 && lx < QUAY.edge + 8) break;
      const w = lw * (long ? 1.3 : 1.5) * (1 - j / (n + 4)) * (0.65 + 0.45 * Math.sin(t * 2.3 + j * 1.9 + k * 1.3)) / 2;
      const x = lx + Math.sin(t * 1.7 + j * 1.2 + k) * 2.2, h = long ? 1.1 : 0.85;
      c.globalAlpha = 0.42 * (1 - j / n);
      c.beginPath(); c.moveTo(x - w, y + 0.3); c.quadraticCurveTo(x - w * 0.2, y - h, x + w, y); c.quadraticCurveTo(x + w * 0.2, y + h, x - w, y + 0.3); c.fill();
    }
  });
  c.globalAlpha = 1;
  // slow swells across the river, a dry brush dragged along them
  c.strokeStyle = "rgba(214,196,206,.13)"; c.lineWidth = 1.1; c.setLineDash([34, 9, 13, 22]);
  for (let k = 0; k < 6; k++) {
    const y = 196 + k * 34 + k * k * 2;
    c.beginPath();
    for (let x = k % 2 ? QUAY.edge + 10 : 0; x <= S; x += 21) c.lineTo(x, y + Math.sin(x * 0.045 + t * 1.2 + k * 1.7) * 2.2);
    c.stroke();
  }
  c.setLineDash([]);
}
function drawLotus(c: CanvasRenderingContext2D, l: Lotus, t: number) {
  // a floating flower lantern (hoa đăng): paper petals round a candle, its light on the water
  const y = l.y + Math.sin(t * 1.6 + l.ph) * 1.2, x = l.x, s = 0.7 + (l.y - 180) / 200;
  const fade = clamp01((x - 150) / 40);   // they drift out from behind the quay and the angler
  if (fade <= 0) return;
  c.save(); c.globalAlpha = fade; c.translate(x, y); c.scale(s, s);
  for (let j = 0; j < 4; j++) dab(c, Math.sin(t * 2 + j) * 1.5, 5 + j * 4, 6 - j, 0.7, "rgba(255,196,120,.38)");
  stamp(c, `lotus${l.c}`, -21, -23, 42, 42, (q) => {
    const gl = q.createRadialGradient(0, -3, 2, 0, -3, 20);
    gl.addColorStop(0, "rgba(255,190,110,.42)"); gl.addColorStop(1, "rgba(255,190,110,0)");
    q.fillStyle = gl; q.fillRect(-21, -23, 42, 42);
    paint(q, [[-10, 1], [-5, 3.4], [5, 3.4], [10, 1], [5, 0], [-5, 0]], DUSK.leafDk, { w: 0.7, shade: 1, rim: 0.4 });
    for (const [px, r, h] of [[-5.5, -1, 9], [5.5, 1, 9], [-3, -0.5, 10.5], [3, 0.5, 10.5], [0, 0, 11]] as const) {
      q.save(); q.translate(px * 0.7, 2); q.rotate(r);
      paint(q, [[0, 0.5], [0, 0.5], [-3.2, -h * 0.45], [0, -h], [0, -h], [3.2, -h * 0.45]], l.c, { w: 0.75, shade: 1.3, rim: 0.6, sun: -2.55 - r });
      q.restore();
    }
    dab(q, 0, -2, 2.6, 3.4, "rgba(255,226,160,.75)");
  });
  dab(c, 0, -5 + Math.sin(t * 9 + l.ph) * 0.4, 1.1, 2.4, "#fbe9b8");
  c.restore();
}
function lanterns(c: CanvasRenderingContext2D, t: number) {
  // a cord of paper lanterns and cloth pennants across the top, as at the fair
  const y0 = 6;
  cord(c, y0, 26, S);
  for (let k = 0; k < 18; k++) {
    if (k % 3 === 1) continue;
    const u = (k + 0.5) / 18;
    pennant(c, u * S, y0 + 4 * u * (1 - u) * 13, 5.5, 12, Math.sin(t * 2.2 + k * 0.9) * 1.5, k);
  }
  for (let k = 0; k < 6; k++) { const u = (k * 3 + 1.5) / 18; lantern(c, u * S, y0 + 4 * u * (1 - u) * 13, t, k); }
}

// ------------------------------------------------------------------ the angler, the rod, the line, the float
const SHIRT = "#8f6240", SKIN = "#c48d66", CLOTH = "#3c3442";
function handRaised(p: Pose): Pt { return { x: lerp(p.hx + 8, CX + 36, p.raise), y: lerp(p.hy - 4, CY - 126, p.raise) }; }
/** The angler, seen from the side: brown áo bà ba, a khăn rằn round the neck, a nón lá, bare feet on the stones. */
function angler(c: CanvasRenderingContext2D, p: Pose, mood: Mood, t: number, pulling: boolean) {
  const hip = { x: CX, y: CY - 48 }, cs = Math.cos(p.lean), sn = Math.sin(p.lean), breath = Math.sin(t * 2.2) * 0.6;
  const at = (x: number, y: number): P => [hip.x + x * cs - y * sn, hip.y + x * sn + y * cs];
  c.save(); c.translate(CX, CY); legs(c, pulling ? 3 : 0); c.restore();
  // the front hand is at the grip, the back one below it on the butt (or the front one is up high, holding the catch)
  const front: P = p.raise > 0.01 ? [handRaised(p).x, handRaised(p).y] : [p.hx, p.hy];
  const back: P = p.raise > 0.01 ? [p.hx, p.hy] : [p.hx - Math.cos(p.a) * 15, p.hy - Math.sin(p.a) * 15];
  arm(c, at(-3, -34 + breath), back, "#7a5238");
  c.save(); c.translate(hip.x, hip.y); c.rotate(p.lean); c.translate(0, breath);
  stamp(c, "anglerBody", -16, -46, 32, 58, (q) => {
    paint(q, [[-2.4, -44], [3.4, -44], [4, -36], [-3.4, -36]], SKIN, { w: 0.8, shade: 1.6, rim: 0 });
    paint(q, [[-3, -39], [3, -39.4], [7.6, -35.5], [8.6, -24], [8.4, -10], [10.4, 7], [10.4, 7], [1, 9], [-9.4, 7.4], [-9.4, 7.4], [-8.6, -8], [-9, -24], [-7.4, -36]], SHIRT, { shade: 4, rim: 1.2, inside: (r) => {
      dry(r, -9, -36, 18, 44, 5, 8, "rgba(222,176,120,.38)", 0.9);
      for (const f of [[[-5, -12], [-3.5, -2], [-5, 8]], [[1, -16], [2.5, -4], [1.4, 8]], [[-7, -30], [-3, -26], [2, -27]]] as P[][]) pen(r, f, 0.9, "rgba(43,29,26,.45)", f[0][0]);
    } });
    pen(q, [[5, -36], [6.4, -22], [6.2, -8], [7.4, 6]], 0.8);   // the front opening and its buttons
    for (const yy of [-28, -20, -12, -4]) dab(q, 5.2, yy, 0.8, 0.8, DUSK.cream);
    pen(q, [[-6.6, -4], [-7.4, 6]], 0.8);                       // the slit at the side
  });
  // the scarf: a turn round the neck and an end that stirs in the wind
  c.save(); c.translate(-3.6, -37); c.rotate(Math.sin(t * 3) * 0.1);
  stamp(c, "scarfEnd", -10, -4, 16, 24, (q) => scarf(q, [[-2.4, -1], [2.4, -1], [1.4, 8], [0.6, 17], [0.6, 17], [-5.6, 15.6], [-5.6, 15.6], [-3.6, 7]]));
  c.restore();
  stamp(c, "scarf", -9, -45, 20, 14, (q) => scarf(q, [[-5, -40.6], [0, -39.4], [5, -41.4], [6.6, -38], [3, -35], [-3, -34.6], [-6, -37]]));
  c.save(); c.translate(2, -50); head(c, mood, t); c.restore();
  c.restore();
  arm(c, at(4 + p.raise * 3, -35 + breath - p.raise * 3), front, SHIRT);
}
function scarf(q: C2, pts: P[]) {
  paint(q, pts, "#d8c8a4", { w: 0.8, shade: 1.6, rim: 0.7, inside: (r) => {
    r.strokeStyle = "rgba(60,44,52,.62)"; r.lineWidth = 0.7; r.beginPath();
    for (let k = -50; k < 30; k += 2.6) { r.moveTo(-14, k); r.lineTo(14, k + 3); }
    for (let k = -12; k < 14; k += 2.6) { r.moveTo(k, -50); r.lineTo(k - 1, 30); }
    r.stroke();
  } });
}
function legs(c: CanvasRenderingContext2D, brace: number) {
  stamp(c, `legs${brace}`, -24, -57, 70, 63, (q) => {
    // the long evening shadow, thrown to the right over the stones
    paint(q, [[-13, 0], [2, -2.4], [24, -3], [42, -0.6], [26, 2.6], [2, 3]], "rgba(48,36,66,.4)", { w: 0, shade: 0, rim: 0 });
    for (const [s, fx, col] of [[-1, -7 - brace, "#332c3a"], [1, 8 + brace, CLOTH]] as const) {
      const hx = s * 4;
      paint(q, [[fx - 2, -13], [fx + 2.4, -13], [fx + 2.2, -4], [fx - 2.2, -4]], SKIN, { w: 0.7, shade: 1.6, rim: 0.6 });
      paint(q, [[fx - 3.4, -4], [fx + 1.6, -5.2], [fx + 6, -2.4], [fx + 9, -1.2], [fx + 8.6, 0.4], [fx - 3.6, 0.6]], SKIN, { w: 0.8, shade: 1.3, rim: 0.5 });
      paint(q, [[hx - 5.6, -50], [hx + 5.2, -50], [(hx + fx) / 2 + 5.8, -30], [fx + 5.4, -9], [fx + 5.4, -9], [fx - 4.8, -8.4], [fx - 4.8, -8.4], [(hx + fx) / 2 - 5, -30]], col, { shade: 3, rim: 0.9, inside: (r) => {
        dry(r, fx - 7, -48, 14, 40, 9 + s, 5, "rgba(190,150,140,.3)", 1.4);
        pen(r, [[hx, -44], [(hx + fx) / 2 + 1, -28], [fx + 1, -10]], 0.8, "rgba(20,14,18,.5)");
      } });
    }
  });
}
function arm(c: CanvasRenderingContext2D, sh: P, h: P, sleeve: string) {
  // two equal bones; the elbow hangs under the line from shoulder to hand
  const dx = h[0] - sh[0], dy = h[1] - sh[1], d = Math.hypot(dx, dy) || 1, bone = Math.max(23, d * 0.505), out = Math.sqrt(bone * bone - d * d / 4);
  const el: P = [sh[0] + dx / 2 - dy / d * out, sh[1] + dy / 2 + dx / d * out], cuff: P = [lerp(el[0], h[0], 0.78), lerp(el[1], h[1], 0.78)];
  limb(c, cuff, [(cuff[0] + h[0]) / 2, (cuff[1] + h[1]) / 2], h, [1.9, 1.8, 1.5], SKIN, { w: 0.8 });
  limb(c, sh, el, cuff, [4.6, 4, 3.5], sleeve);
  fingers(c, h[0], h[1]);
}
function fingers(c: CanvasRenderingContext2D, x: number, y: number) {
  c.save(); c.translate(x, y);
  stamp(c, "fingers", -5, -5, 10, 10, (q) => {
    paint(q, [[-2.4, -2], [0.6, -2.8], [2.8, -1.2], [2.6, 1.6], [0.2, 2.8], [-2.6, 1.6]], SKIN, { w: 0.8, shade: 1.3, rim: 0.6 });
    for (const k of [-0.7, 0.9]) pen(q, [[0.4, k - 0.4], [2.6, k]], 0.5);
  });
  c.restore();
}
/** The face looks out at the river: a profile, a few short lines for the mood. */
function head(c: CanvasRenderingContext2D, mood: Mood, t: number) {
  const look = mood === "calm" && t % 3.7 < 0.12 ? "blink" : mood;
  stamp(c, `head-${look}`, -21, -21, 42, 32, (q) => {
    paint(q, [[-6.4, -4], [-2, -8], [3, -7.4], [5.8, -4], [5.9, -1.4], [7.9, 1.5], [7.9, 1.5], [6.1, 2.4], [6.3, 4.2], [5.2, 7], [1.8, 8], [-1.6, 6.2], [-5, 3]], SKIN, { w: 0.9, shade: 2.6, rim: 0.7, seed: 1 });
    // hair under the hat's brim, the ear
    paint(q, [[-7.2, -5], [-1, -7.4], [0.2, -3.4], [-1.6, -1.8], [-2.2, 2.4], [-4.4, 5], [-6.8, 2]], "#2b211e", { w: 0.5, shade: 0, rim: 0.6 });
    paint(q, oval(-1.6, 0.8, 1.4, 2, 6), SKIN, { w: 0.6, shade: 0.6, rim: 0 });
    const eye = (a: P[], w = 0.9) => pen(q, a, w), mouth = (a: P[], w = 0.8) => pen(q, a, w, "#5e2b26");
    if (look === "joy") { eye([[2.6, -0.6], [3.8, -1.6], [5, -0.7]]); paint(q, [[3.2, 3.6], [6.2, 3.4], [5.4, 5.6], [4, 5.4]], "#5e2b26", { w: 0.4, shade: 0, rim: 0 }); eye([[2.6, -3.4], [4.8, -3.8]], 0.7); }
    else if (look === "sad") { eye([[2.8, -0.5], [4.9, 0.2]]); eye([[2.4, -2.4], [4.8, -3.6]], 0.7); mouth([[3.8, 5.4], [5, 4.6], [6.1, 5]]); }
    else if (look === "wow") { dab(q, 4.1, -0.7, 0.9, 1.3, DUSK.ink); eye([[2.4, -3.8], [4, -4.8], [5.4, -4.2]], 0.8); dab(q, 5.1, 4.8, 0.9, 1.4, "#5e2b26"); }
    else if (look === "strain") { eye([[2.6, -1.2], [4.8, -0.2], [2.8, 0.5]], 0.8); eye([[2.6, -3.6], [5.4, -2.4]], 0.9); mouth([[3.4, 4.6], [5, 4.2], [6.2, 4.6]], 1.2); }
    else if (look === "focus") { eye([[2.8, -0.6], [5, -0.4]], 1.1); eye([[2.4, -3.2], [5.4, -2.5]], 0.8); mouth([[4, 4.6], [6, 4.4]]); }
    else { if (look === "blink") eye([[2.8, -0.2], [4.8, -0.1]], 0.7); else dab(q, 4, -0.6, 0.95, 0.9, DUSK.ink); eye([[2.6, -3], [5.2, -3.1]], 0.6); mouth([[3.8, 4.2], [5, 4.8], [6, 4.2]]); }
    // the nón lá, tipped a little back; its ribs, and the strap under the chin
    pen(q, [[-4, -5], [-1.4, 4], [1.8, 8.4]], 0.6, "rgba(116,40,32,.85)");
    q.translate(-0.6, -6.6); q.rotate(-0.14);
    paint(q, [[-17.5, 1], [-17.5, 1], [-8, -6], [0, -13.4], [0, -13.4], [8, -6], [17.5, 1], [17.5, 1], [8, 2.8], [-8, 2.8]], "#c9ac74", { w: 1.1, shade: 5, rim: 1.2, inside: (r) => {
      for (const k of [0.32, 0.58, 0.82]) pen(r, [[-17 * k, 1 - 14 * (1 - k)], [0, 3.4 - 14 * (1 - k)], [17 * k, 1 - 14 * (1 - k)]], 0.7, "rgba(92,60,34,.6)", k * 9);
      for (const k of [-11, -5, 1, 7, 12]) pen(r, [[0, -13], [k * 0.5, -6], [k, 3]], 0.5, "rgba(92,60,34,.4)", k);
    } });
  });
  if (mood === "strain") { const k = (t * 1.4) % 1; dab(c, -7, -2 + k * 8, 0.9, 1.5, `rgba(214,226,226,${1 - k})`); }   // a drop of sweat
}
interface RodPts { butt: Pt; hand: Pt; ctrl: Pt; tip: Pt; dx: number; dy: number }
function rod(c: CanvasRenderingContext2D, r: RodPts) {
  // a cut bamboo: thick at the butt, a fine tip, its joints, a red cord wound at the grip; one side in shadow
  const N = 10, up: P[] = [], low: P[] = [], mid: P[] = [];
  const put = (x: number, y: number, tx: number, ty: number, w: number) => {
    const L = Math.hypot(tx, ty) || 1, nx = -ty / L * w, ny = tx / L * w;
    up.push([x - nx, y - ny]); low.push([x + nx, y + ny]); mid.push([x, y]);
  };
  put(r.butt.x, r.butt.y, r.dx, r.dy, 2.3);
  for (let i = 0; i <= N; i++) {
    const u = i / N, v = 1 - u;
    put(v * v * r.hand.x + 2 * v * u * r.ctrl.x + u * u * r.tip.x, v * v * r.hand.y + 2 * v * u * r.ctrl.y + u * u * r.tip.y,
      2 * v * (r.ctrl.x - r.hand.x) + 2 * u * (r.tip.x - r.ctrl.x), 2 * v * (r.ctrl.y - r.hand.y) + 2 * u * (r.tip.y - r.ctrl.y), 2.1 * (1 - u * 0.78));
  }
  const side = (a: readonly P[], b: readonly P[], color: string) => { c.fillStyle = color; c.fill(trace([...a, ...[...b].reverse()])); };
  side(up, low, "#b48f55"); side(mid, low, "rgba(58,44,88,.4)");
  nib(c, low, 1.15, INK, 1); nib(c, up, 0.65, INK, 4);
  c.strokeStyle = "rgba(70,44,28,.9)"; c.lineWidth = 0.9; c.beginPath();
  for (const i of [2, 4, 5, 7, 8, 10]) { c.moveTo(...up[i]); c.lineTo(...low[i]); }
  c.stroke();
  // the grip cord and a small wooden spool
  const gx = r.hand.x - r.dx * 12, gy = r.hand.y - r.dy * 12;
  c.lineCap = "butt";
  for (const [col, w, d] of [[DUSK.sonDk, 4.8, []], [DUSK.son, 4, [1.5, 0.7]]] as const) { c.strokeStyle = col; c.lineWidth = w; c.setLineDash([...d]); c.beginPath(); c.moveTo(r.butt.x + r.dx * 2, r.butt.y + r.dy * 2); c.lineTo(gx, gy); c.stroke(); }
  c.setLineDash([]); c.lineCap = "round";
  c.save(); c.translate(gx + r.dy * 4, gy - r.dx * 4);
  stamp(c, "spool", -5, -5, 10, 10, (q) => { paint(q, oval(0, 0, 3.2, 3.2, 8), DUSK.wood, { w: 0.8, shade: 1.3, rim: 0.6 }); dab(q, 0, 0, 1.1, 1.1, DUSK.paperDk); });
  c.restore();
}
function line(c: CanvasRenderingContext2D, a: Pt, b: Pt, ctrl: Pt, taut: boolean) {
  c.strokeStyle = taut ? "rgba(246,234,208,.92)" : "rgba(236,226,206,.72)"; c.lineWidth = taut ? 1.1 : 0.8;
  c.beginPath(); c.moveTo(a.x, a.y); c.quadraticCurveTo(ctrl.x, ctrl.y, b.x, b.y); c.stroke();
}
/** The float: a turned bit of wood, red above and pale below, a straw-coloured tip to watch. */
function floatBody(c: CanvasRenderingContext2D, x: number, y: number, s: number) {
  c.save(); c.translate(x, y); c.scale(s, s);
  stamp(c, "float", -7, -17, 14, 28, (q) => {
    pen(q, [[0, 4], [0.2, 9.5]], 1.1);
    pen(q, [[0, -5], [0.2, -15]], 2.6); pen(q, [[0, -7], [0.2, -14.6]], 1.5, "#ecd98a");
    paint(q, [[0, -6.4], [3.4, -3.6], [4.3, 0], [2.6, 4], [0, 6], [-2.6, 4], [-4.3, 0], [-3.4, -3.6]], "#e2d2b0", { w: 1, shade: 1.8, rim: 0.8, inside: (r) => { r.fillStyle = DUSK.son; r.fill(trace([[-6, -8], [6, -8], [6, -0.8], [1, -0.2], [-6, -1]])); } });
  });
  c.restore();
}
function drawFloat(c: CanvasRenderingContext2D, x: number, y: number, s: number, dip: number, sunk: number, t: number) {
  // the float riding on the water: only what is above the surface shows, the rest is a dim shape under it
  const yy = y + dip;
  c.save(); c.beginPath(); c.rect(x - 30, y - 60, 60, 60.5); c.clip(); floatBody(c, x, yy, s); c.restore();
  c.save(); c.beginPath(); c.rect(x - 30, y + 0.5, 60, 30); c.clip(); c.globalAlpha = 0.35; floatBody(c, x, yy, s); c.restore();
  // the water at the float: a bright little lip on each side, and its broken reflection
  c.strokeStyle = "rgba(246,230,200,.7)"; c.lineWidth = 0.9;
  c.beginPath(); c.ellipse(x, y + 0.5, 6.5 * s, 1.9 * s, 0, 0.3, 2.6); c.stroke();
  c.beginPath(); c.ellipse(x, y + 0.5, 6.5 * s, 1.9 * s, 0, 3.4, 4.4); c.stroke();
  for (let j = 0; j < 4; j++) dab(c, x + Math.sin(t * 3 + j) * 1.2, y + 4.5 * s + j * 3.5 * s, (4 - j) * s, 0.6, `rgba(214,110,80,${0.42 * (1 - sunk)})`);
}
function fishShadow(c: CanvasRenderingContext2D, x: number, y: number, L: number, a: number, alpha: number, t: number) {
  c.save(); c.translate(x, y); c.rotate(a); c.scale(1, 0.45);
  const w = Math.sin(t * 14) * L * 0.08;
  c.fillStyle = `rgba(28,24,48,${alpha})`; c.beginPath(); c.moveTo(L * 0.46, 0);
  c.quadraticCurveTo(L * 0.1, -L * 0.24, -L * 0.36, -L * 0.03); c.lineTo(-L * 0.58, -L * 0.14 + w); c.quadraticCurveTo(-L * 0.48, w, -L * 0.58, L * 0.14 + w); c.lineTo(-L * 0.36, L * 0.03);
  c.quadraticCurveTo(L * 0.1, L * 0.24, L * 0.46, 0); c.fill();
  c.restore();
}
function foam(c: CanvasRenderingContext2D, x: number, y: number, r: number, t: number) {
  for (let i = 0; i < 7; i++) {
    const a = i / 7 * Math.PI * 2 + t * 2, rr = r * (0.7 + 0.3 * Math.sin(t * 9 + i * 2));
    dab(c, x + Math.cos(a) * rr, y + Math.sin(a) * rr * 0.3, 2.4, 0.8, "rgba(246,234,212,.6)");
  }
  c.strokeStyle = "rgba(246,234,212,.4)"; c.lineWidth = 0.9;
  c.beginPath(); c.ellipse(x, y, r * 1.2, r * 0.36, 0, 0.2, 2.8); c.stroke();
}
function basket(c: CanvasRenderingContext2D, caught: Species[], t: number) {
  // a woven bamboo creel (giỏ) at the angler's feet; the tails of the fish caught stick out of it
  c.save(); c.translate(116, CY + 1);
  for (let i = 0; i < Math.min(5, caught.length); i++) {
    c.save(); c.translate(-8 + i * 4, -20); c.rotate(-1.9 + i * 0.32 + Math.sin(t * 3 + i) * 0.05 + Math.PI);
    tail(c, caught[i], 46);
    c.restore();
  }
  stamp(c, "basket", -18, -28, 48, 34, (q) => {
    paint(q, [[-10, 0], [6, -2], [26, -1], [8, 2.6]], "rgba(48,36,66,.4)", { w: 0, shade: 0, rim: 0 });
    paint(q, [[-9, -22], [-9, -22], [9, -22], [9, -22], [10, -15], [14, -6], [11, 0], [0, 1.4], [-11, 0], [-14, -6], [-10, -15]], "#a9854f", { shade: 5, rim: 1.2, inside: (r) => {
      for (let k = 0; k < 7; k++) pen(r, [[-15, -20 + k * 3.2], [0, -18.6 + k * 3.2], [15, -20 + k * 3.2]], 0.8, "rgba(74,46,28,.6)", k);
      for (let k = -4; k <= 4; k++) pen(r, [[k * 2.2, -22], [k * 2.5, -14], [k * 3.2, 1]], 0.6, "rgba(74,46,28,.5)", k);
      dry(r, -13, -20, 16, 19, 4, 5, "rgba(255,222,160,.55)", 0.1);
    } });
    paint(q, [[-10, -22], [0, -24.6], [10, -22], [0, -19.8]], "#4a3324", { w: 1.1, shade: 0, rim: 0.7 });
  });
  c.restore();
}

// ------------------------------------------------------------------ the fish
/** The size a fish is painted at before it is scaled to L: small ones get a heavier line, so they stay readable. */
const refOf = (L: number) => (L < 40 ? 30 : 64);
/** A fish's tail, its root at the origin, reaching back along −x. */
function tail(c: CanvasRenderingContext2D, sp: Species, L: number) {
  const k = sp.look, R = refOf(L), kind = k.kind === "fish" ? k.tail : "round", hd = (k.kind === "fish" ? k.depth : 0.18) * R, pH = hd * 0.34;
  c.save(); c.scale(L / R, L / R);
  stamp(c, `tail-${sp.id}-${R}`, -0.36 * R, -0.36 * R, 0.42 * R, 0.72 * R, (q) => {
    const pts: P[] = kind === "fork"
      ? [[0, -pH], [-0.09 * R, -hd * 0.5], [-0.24 * R, -hd * 1.12], [-0.24 * R, -hd * 1.12], [-0.17 * R, -hd * 0.35], [-0.14 * R, 0], [-0.17 * R, hd * 0.35], [-0.25 * R, hd * 1.05], [-0.25 * R, hd * 1.05], [-0.09 * R, hd * 0.5], [0, pH]]
      : [[0, -pH], [-0.1 * R, -hd * 0.72], [-0.2 * R, -hd * 0.7], [-0.25 * R, 0], [-0.2 * R, hd * 0.7], [-0.1 * R, hd * 0.72], [0, pH]];
    paint(q, pts, k.kind === "fish" ? k.fin : k.kind === "boot" ? "#604936" : DUSK.son, { w: lineOf(R), shade: 0.035 * R, rim: 0.012 * R, sun: -1.9, inside: (r) => {
      for (const f of [-0.75, -0.4, 0, 0.4, 0.75]) pen(r, [[-0.01 * R, f * pH], [-0.12 * R, f * hd * 0.6], [-0.23 * R, f * hd]], lineOf(R) * 0.55, "rgba(43,29,26,.45)", f);
    } });
  });
  c.restore();
}
const lineOf = (R: number) => (R < 40 ? 0.95 : 1.2);
export function drawFish(c: CanvasRenderingContext2D, sp: Species, x: number, y: number, L: number, ang: number, wig: number) {
  const k = sp.look, R = refOf(L);
  c.save(); c.translate(x, y); c.rotate(ang);
  if (k.kind === "boot") { boot(c, L, wig); c.restore(); return; }
  if (k.kind === "envelope") { envelope(c, L, wig); c.restore(); return; }
  c.scale(L / R, L / R);
  const w = lineOf(R), hd = k.depth * R, nose = 0.5 * R, ped = -0.3 * R, long = k.dorsal === "long";
  c.save(); c.translate(ped + 1, 0); c.rotate(wig * 0.55); tail(c, sp, R); c.restore();
  if (long) {   // the long fins ripple as it swims
    const top: P[] = [[0.12 * R, -hd * 0.8]], low: P[] = [[0.02 * R, hd * 0.8]];
    for (let i = 0; i <= 8; i++) {
      top.push([lerp(0.1 * R, ped, i / 8), -hd * (1.42 - i * 0.05) - Math.sin(i * 1.3 + wig * 4) * hd * 0.08]);
      low.push([lerp(0, ped, i / 8), hd * (1.34 - i * 0.03) + Math.sin(i * 1.4 - wig * 4) * hd * 0.08]);
    }
    for (const f of [top, low]) { f.push([ped, 0]); c.fillStyle = k.fin; c.fill(trace(f)); nib(c, f, w * 0.85, INK, 2); }
  }
  stamp(c, `fish-${sp.id}-${R}`, -0.36 * R, -0.5 * R, 0.92 * R, R, (q) => fishBody(q, sp, R));
  // the side fin paddles
  c.save(); c.translate(0.19 * R, hd * 0.36); c.rotate(0.5 + Math.sin(wig * 3) * 0.25);
  stamp(c, `side-${sp.id}-${R}`, -0.2 * R, -0.12 * R, 0.24 * R, 0.24 * R, (q) => paint(q, [[0, 0], [0, 0], [-0.08 * R, -hd * 0.24], [-0.15 * R, hd * 0.06], [-0.09 * R, hd * 0.24]], k.fin, { w: w * 0.75, shade: 0.02 * R, rim: 0.01 * R }));
  c.restore();
  if (k.barbels) {
    const ww = Math.sin(wig * 5) * 0.04 * R, four = k.barbels === 4;
    pen(c, [[nose - 0.03 * R, hd * 0.26], [nose + 0.03 * R, hd * 0.6], [nose + 0.02 * R + ww, hd * (four ? 1.35 : 0.95)]], w * 0.7);
    if (four) {
      pen(c, [[nose - 0.02 * R, hd * 0.1], [nose + 0.1 * R, hd * 0.1], [nose + 0.16 * R - ww, hd * 0.75]], w * 0.7);
      pen(c, [[nose - 0.05 * R, -hd * 0.2], [nose + 0.08 * R, -hd * 0.55], [nose + 0.18 * R + ww, -hd * 0.35]], w * 0.7);
    }
  }
  c.restore();
}
/** A fish's body and still fins, nose to +x; the sun is on its back (and so on its left when it is held up). */
function fishBody(q: C2, sp: Species, R: number) {
  const k = sp.look, w = lineOf(R), hd = k.depth * R, nose = 0.5 * R, ped = -0.3 * R, pH = hd * 0.34, flat = k.dorsal === "long";
  const fin = (pts: P[]) => paint(q, pts, k.fin, { w: w * 0.85, shade: 0, rim: 0.012 * R, sun: -1.7 });
  if (k.dorsal === "spiny") {   // the perch's comb of spines
    const comb: P[] = [[0.2 * R, -hd * 0.78]];
    for (let i = 0; i <= 8; i++) { const xx = lerp(0.18 * R, -0.24 * R, i / 8); comb.push([xx + 0.012 * R, -hd * (0.98 + 0.5 * Math.sin(Math.PI * (0.3 + i / 11)))], [xx - 0.015 * R, -hd * (0.86 + 0.22 * Math.sin(Math.PI * (0.3 + i / 11)))]); }
    comb.push([-0.25 * R, -pH], [0, -hd * 0.5]);
    paint(q, comb, k.fin, { raw: true, w: w * 0.8, shade: 0, rim: 0.01 * R, sun: -1.7 });
  } else if (k.dorsal === "peak") {
    if (k.pattern === "scales") fin([[0.14 * R, -hd * 0.8], [0.14 * R, -hd * 0.8], [0.09 * R, -hd * 1.62], [0.09 * R, -hd * 1.62], [-0.04 * R, -hd * 1.34], [-0.17 * R, -hd * 1.16], [-0.17 * R, -hd * 1.16], [-0.16 * R, -hd * 0.6]]);   // the carp's long sail
    else { fin([[0.14 * R, -hd * 0.8], [0.14 * R, -hd * 0.8], [0.07 * R, -hd * 1.7], [0.07 * R, -hd * 1.7], [0.02 * R, -hd * 0.8]]); fin([[-0.16 * R, -hd * 0.6], [-0.22 * R, -hd * 1.02], [-0.2 * R, -hd * 0.4]]); }   // the catfish's small one, and the little fatty fin behind it
  }
  if (!flat) { fin([[-0.06 * R, hd * 0.7], [-0.06 * R, hd * 0.7], [-0.16 * R, hd * 1.4], [-0.23 * R, hd * 1.15], [-0.2 * R, hd * 0.3]]); fin([[0.12 * R, hd * 0.8], [0.02 * R, hd * 1.4], [0, hd * 0.8]]); }
  const head: P[] = flat ? [[0.43 * R, -hd * 0.5], [0.3 * R, -hd * 0.82], [0.12 * R, -hd * 0.95]] : [[0.43 * R, -hd * 0.42], [0.31 * R, -hd * 0.8], [0.13 * R, -hd * 1.04]];
  const body: P[] = [[nose, hd * 0.12], ...head, [-0.03 * R, -hd], [-0.17 * R, -hd * 0.74], [ped, -pH], [ped, -pH], [ped, pH], [ped, pH], [-0.17 * R, hd * 0.78], [0, hd * 0.98], [0.2 * R, hd * 0.98], [0.37 * R, hd * 0.68], [0.47 * R, hd * 0.36]];
  paint(q, body, k.back, { w, shade: 0.045 * R, rim: 0.022 * R, sun: -1.8, inside: (r) => {
    r.fillStyle = k.belly; r.fill(trace(smooth([[nose + 1, hd * 0.1], [0.3 * R, hd * 0.05], [0.1 * R, hd * 0.24], [-0.12 * R, hd * 0.12], [ped - 1, hd * 0.02], [ped - 1, hd * 2], [nose + 1, hd * 2]])));
    r.fillStyle = mix(k.back, k.belly, 0.45); r.fill(trace(smooth([[0.34 * R, -hd * 0.12], [0.1 * R, -hd * 0.02], [-0.14 * R, -hd * 0.06], [ped, -hd * 0.06], [ped, hd * 0.12], [-0.12 * R, hd * 0.2], [0.1 * R, hd * 0.34], [0.32 * R, hd * 0.16]])));
    if (k.pattern === "bars") for (const bx of [0.17, 0.08, -0.01, -0.1, -0.19]) pen(r, [[(bx + 0.015) * R, -hd * 1.1], [bx * R, -hd * 0.3], [(bx + 0.012) * R, hd * 0.55]], 0.04 * R, "rgba(34,30,22,.36)", bx * 9);
    if (k.pattern === "scales") {
      r.strokeStyle = sp.id === "vang" ? "rgba(255,236,176,.75)" : "rgba(58,32,20,.5)"; r.lineWidth = w * 0.55;
      const sc = 0.068 * R;
      for (let row = -3; row <= 3; row++) for (let i = 0; i < 8; i++) { r.beginPath(); r.arc(0.22 * R - i * sc + (row % 2 ? sc / 2 : 0), row * sc * 0.78, sc * 0.56, Math.PI * 0.62, Math.PI * 1.38); r.stroke(); }
    }
    if (k.pattern === "blotch") {
      r.fillStyle = "rgba(20,18,16,.5)";
      for (const [bx, by, s] of [[0.16, -0.5, 0.045], [0.06, -0.15, 0.055], [-0.04, -0.55, 0.045], [-0.12, -0.1, 0.05], [-0.22, -0.2, 0.04]]) r.fill(trace(smooth([[(bx - s) * R, by * hd], [bx * R, (by - 0.42) * hd], [(bx + s) * R, (by + 0.1) * hd], [(bx - 0.01) * R, (by + 0.55) * hd]])));
    }
    if (k.pattern === "line") pen(r, [[0.28 * R, -hd * 0.2], [0, -hd * 0.08], [ped, 0]], w * 0.8, "rgba(246,240,226,.7)");
    dry(r, -0.26 * R, -hd * 0.8, 0.6 * R, hd * 0.8, k.depth * 90, 4, "rgba(255,226,170,.5)", 0.02);
  } });
  // the gill, the eye, the mouth
  pen(q, [[0.3 * R, -hd * 0.62], [0.24 * R, -hd * 0.05], [0.29 * R, hd * 0.6]], w * 0.9);
  const ex = 0.38 * R, ey = -hd * 0.22, er = Math.max(1.05, R * 0.026);
  dab(q, ex, ey, er * 1.5, er * 1.4, k.eye); dab(q, ex + er * 0.2, ey, er * 0.85, er * 0.85, DUSK.ink);
  pen(q, [[ex - er * 1.6, ey - er], [ex, ey - er * 1.7], [ex + er * 1.6, ey - er * 0.8]], w * 0.55);
  pen(q, [[nose - 0.005 * R, hd * 0.18], [nose - 0.05 * R, hd * 0.3], [nose - (flat ? 0.12 : 0.08) * R, hd * 0.24]], w * 0.8);
}
function boot(c: CanvasRenderingContext2D, L: number, wig: number) {
  // an old boot, toe forward, patched, with a strand of river weed
  const u = L / 44;
  c.scale(u, u); c.rotate(-0.15);
  stamp(c, "boot", -22, -26, 48, 42, (q) => {
    paint(q, [[-16, -20], [-16, -20], [-2.4, -20.6], [-2.4, -20.6], [-1.6, -10], [0, -3], [10, -2.4], [19, 2], [21, 8], [18, 10], [-16.6, 10], [-17.6, -4]], "#5f4a38", { w: 1.2, shade: 4, rim: 1.2, inside: (r) => {
      dry(r, -16, -18, 30, 26, 6, 7, "rgba(206,168,124,.42)", 0.3);
      pen(r, [[-6, -8], [-1, -3], [-2, 4]], 0.9, "rgba(24,16,16,.6)"); pen(r, [[8, -2], [7, 4], [10, 9]], 0.8, "rgba(24,16,16,.5)");
    } });
    paint(q, [[-17.6, 9], [2, 9.6], [21, 8.4], [21.6, 11.6], [2, 12.8], [-18, 12.4]], "#33272a", { w: 1, shade: 0, rim: 0.7 });
    paint(q, [[-16, -20], [-9, -22], [-2.4, -20.4], [-9, -18.6]], "#2c2226", { w: 0.9, shade: 0, rim: 0.4 });
    paint(q, rough(-14, -8, 7.4, 6.6, 3, 0.7), "#97734f", { raw: true, w: 0.8, shade: 1.2, rim: 0.5 });
    for (const [x, y] of [[2, -2.6], [6, -1.8]]) pen(q, [[x, y], [x + 2.4, y - 2.6], [x + 4.6, y - 2.8]], 0.8, DUSK.paperDk);
  });
  pen(c, [[-4, -20], [-1, -10 + wig * 6], [-6, -2 + wig * 8]], 1.6, "#5d7348");
  dab(c, 19, 13 + Math.abs(wig) * 4, 0.9, 1.6, "rgba(206,214,214,.8)");
}
function envelope(c: CanvasRenderingContext2D, L: number, wig: number) {
  // a red lì xì envelope, a little bent from the water, a gold line and a gold seal
  c.rotate(Math.PI / 2 + wig * 0.15); c.scale(L / 50, L / 50);
  stamp(c, "envelope", -19, -26, 38, 52, (q) => {
    paint(q, rough(-15.5, -22.5, 31, 45, 6, 0.9), "#ab3d2e", { raw: true, w: 1.1, shade: 4, rim: 1, inside: (r) => dry(r, -15, -22, 30, 44, 8, 8, "rgba(240,150,100,.3)", 0.4) });
    pen(q, [[-15, -21], [-6, -14], [0, -9], [0, -9], [7, -14.5], [15, -21]], 0.9, "#e0b05a");
    paint(q, oval(0, 4, 8, 8, 9), DUSK.gold, { w: 0.8, shade: 2, rim: 0.7 });
    q.fillStyle = DUSK.sonDk; q.font = `800 9px ${DISPLAY}`; q.textAlign = "center"; q.textBaseline = "middle"; q.fillText("Lộc", 0, 4.4);
  });
}

// ------------------------------------------------------------------ the UI: the power gauge, the reel meter, the card, words
function powerBar(c: CanvasRenderingContext2D, p: number, t: number) {
  const x = CX + 66, y = CY - 98, w = 104, h = 14;
  stamp(c, "powerBoard", x - 14, y - 12, w + 28, h + 24, (q) => { board(q, x - 11, y - 8, w + 22, h + 16, 5); paint(q, rough(x, y, w, h, 2, 0.7), "#2a2028", { raw: true, w: 1.1, shade: 0, rim: 0 }); });
  // the whole stripe of paint, shown as far as the power has come
  c.save(); c.beginPath(); c.rect(x, y, w * p, h); c.clip();
  stamp(c, "powerPaint", x, y, w, h, (q) => {
    const bands: [number, number, string][] = [[0, 0.36, "#a94a34"], [0.33, 0.68, "#c98a3a"], [0.65, 0.92, "#a59a48"], [0.9, 1, "#7f9447"]];
    for (const [a, b, col] of bands) { q.fillStyle = col; q.fill(trace(rough(x + 1.5 + a * (w - 3), y + 1.8, (b - a) * (w - 3), h - 3.6, a * 9, 1.3))); }
    dry(q, x, y + 1, w, h - 2, 3, 6, "rgba(255,232,186,.45)", 0);
  });
  c.restore();
  pen(c, [[x + w * 0.9, y - 1], [x + w * 0.9 + 0.4, y + h + 1]], 1.2, DUSK.cream);
  if (p > 0.9) { const s = 1 + Math.sin(t * 20) * 0.16; c.save(); c.translate(x + w + 2, y + h / 2); c.scale(s, s); stamp(c, "mai", -8, -8, 16, 16, (q) => blossom(q, 0, 0, 6.5, DUSK.gold)); c.restore(); }
}
function meter(c: CanvasRenderingContext2D, r: Reel, sp: Species, k: number, t: number, held: boolean) {
  const e = easeBack(k), dx = (1 - e) * 90, { x, y, w, h } = FRAME, T = TRACK, G = GAUGE;
  c.save();
  c.globalAlpha = clamp01(k * 1.6);
  c.translate(dx, 0);
  stamp(c, "reelFrame", x - 4, y - 12, w + 8, h + 18, (q) => {
    board(q, x, y, w, h, 7);
    // an old coin on a red cord at the top
    pen(q, [[x + w / 2 - 3, y + 7], [x + w / 2 - 6, y + 12]], 1.6, DUSK.son); pen(q, [[x + w / 2 + 3, y + 7], [x + w / 2 + 5, y + 12.6]], 1.6, DUSK.son);
    paint(q, oval(x + w / 2, y + 1, 8.4, 8.4, 10), "#b98a42", { w: 1, shade: 2.4, rim: 0.9 });
    paint(q, rough(x + w / 2 - 2.4, y - 1.4, 4.8, 4.8, 1, 0.3), "#3a2a22", { raw: true, w: 0.6, shade: 0, rim: 0 });
    // the river in a cut window, deeper toward the bottom
    paint(q, rough(T.x, T.y, T.w, T.h, 11, 0.8), "#3f5a6b", { raw: true, w: 1.2, shade: 0, rim: 0, inside: (z) => {
      z.fillStyle = "rgba(42,39,66,.42)"; for (const u of [0.34, 0.68]) z.fill(trace(smooth([[T.x - 6, T.y + T.h * u], [T.x + T.w * 0.4, T.y + T.h * u + 6], [T.x + T.w + 6, T.y + T.h * u - 4], [T.x + T.w + 6, T.y + T.h + 20], [T.x - 6, T.y + T.h + 20]])));
      dry(z, T.x, T.y, T.w, T.h, 5, 26, "rgba(214,206,206,.3)", 0.04);
    } });
    paint(q, rough(G.x, G.y, G.w, G.h, 13, 0.6), "#2a2028", { raw: true, w: 1, shade: 0, rim: 0 });
  });
  c.save(); c.beginPath(); c.rect(T.x + 1, T.y + 1, T.w - 2, T.h - 2); c.clip();
  c.strokeStyle = "#5d7348";
  for (let i = 0; i < 4; i++) {   // weeds at the bottom
    const bx = T.x + 5 + i * 8; c.lineWidth = 1 + (i % 2) * 0.8; c.beginPath(); c.moveTo(bx, T.y + T.h);
    c.quadraticCurveTo(bx + Math.sin(t * 2 + i) * 4, T.y + T.h - 14, bx + Math.sin(t * 2.4 + i) * 3, T.y + T.h - 22 - (i % 2) * 8); c.stroke();
  }
  c.strokeStyle = "rgba(226,220,210,.45)"; c.lineWidth = 0.8;
  for (let i = 0; i < 6; i++) {   // bubbles rising
    const by = T.y + T.h - ((t * 26 + i * 53) % T.h), bx = T.x + 6 + ((i * 11) % (T.w - 12)) + Math.sin(t * 3 + i) * 2;
    c.beginPath(); c.arc(bx, by, 1.4 + (i % 3) * 0.5, 0.4, 4.6); c.stroke();
  }
  // the catch bar: a wash of leaf green, fuller with the fish in it
  c.translate(T.x + 2, T.y + T.h - r.bar - TUNE.bar);
  const B = TUNE.bar, bw = T.w - 4;
  stamp(c, r.inside ? "barIn" : "barOut", -1, -1, bw + 2, B + 2, (q) => {
    paint(q, rough(0.6, 0.6, bw - 1.2, B - 1.2, 4, 0.8), r.inside ? "rgba(146,168,82,.86)" : "rgba(110,130,72,.66)", { raw: true, w: 1, shade: 2, rim: 1, inside: (z) => dry(z, 0, 2, bw, B - 4, 7, 12, r.inside ? "rgba(246,234,190,.6)" : "rgba(226,220,180,.35)", 0.05) });
    for (const yy of [1.6, B - 1.6]) pen(q, [[1, yy], [bw / 2, yy + 0.4], [bw - 1, yy]], 1.6, r.inside ? DUSK.cream : DUSK.paperDk, yy);
  });
  c.restore();
  // the fish
  const jit = r.inside ? 0 : Math.sin(t * 40) * 1.2;
  drawFish(c, sp, T.x + T.w / 2 + jit, T.y + T.h - r.fy, 30, r.fv > 40 ? -0.35 : r.fv < -40 ? 0.35 : 0, Math.sin(t * 18) * 0.5);
  // the catch gauge beside it
  const ph = (G.h - 2) * r.prog, low = r.prog < 0.25, top = G.y + G.h - 1 - ph;
  const col = r.prog < 0.33 ? mix("#b04a34", "#d09a42", r.prog / 0.33) : mix("#d09a42", "#8fa24e", (r.prog - 0.33) / 0.67);
  if (ph > 0) {
    c.fillStyle = low && Math.sin(t * 22) > 0 ? "#dd7a58" : col;
    c.beginPath(); c.moveTo(G.x + 1.4, top + 1); c.lineTo(G.x + G.w * 0.55, top); c.lineTo(G.x + G.w - 1.4, top + 0.8); c.lineTo(G.x + G.w - 1.6, G.y + G.h - 1.4); c.lineTo(G.x + 1.6, G.y + G.h - 1); c.closePath(); c.fill();
    c.fillStyle = "rgba(58,44,88,.28)"; c.fillRect(G.x + G.w * 0.62, top + 1, G.w * 0.38 - 1.6, Math.max(0, ph - 1));
  }
  // a hold cue under the meter
  words(c, held ? "▲" : "△", x + w / 2, y + h + 1, 13, held ? "#c3cf86" : "#e7c983");
  c.restore();
}
function card(c: CanvasRenderingContext2D, sp: Species, cm: number, pts: number, st: number, t: number) {
  // a sheet of dó paper under a red cloth band: the catch in a little painted river, its names, its size, the points
  const k = clamp01((st - 0.12) / 0.3), out = clamp01((st - 2.15) / 0.25);
  if (k <= 0) return;
  const w = 236, h = 136, s = easeBack(k) * (1 - out * 0.15), mx = -w / 2 + 56, my = 10, mr = 40, tx = 46, rare = sp.rare === true, fish = sp.look.kind === "fish";
  c.save();
  c.globalAlpha = 1 - out;
  c.translate(282, 148); c.scale(s, s);
  stamp(c, `card-${rare}-${fish}`, -w / 2 - 6, -h / 2 - 18, w + 12, h + 28, (q) => {
    paint(q, rough(-w / 2, -h / 2, w, h, 9, 2), DUSK.paper, { raw: true, w: 1.2, shade: 4, rim: 0, inside: (r) => {
      dry(r, -w / 2, -h / 2, w, h, 3, 16, "rgba(168,126,76,.34)", 0.03); dry(r, -w / 2, -h / 2, w, h, 21, 12, "rgba(255,250,232,.6)", -0.04);
    } });
    paint(q, [[-w / 2 + 12, -h / 2 - 12], [0, -h / 2 - 13.4], [w / 2 - 12, -h / 2 - 12], [w / 2 - 12, -h / 2 - 12], [w / 2 - 19, -h / 2 + 1], [w / 2 - 19, -h / 2 + 1], [w / 2 - 11, -h / 2 + 14], [w / 2 - 11, -h / 2 + 14], [0, -h / 2 + 12.6], [-w / 2 + 11, -h / 2 + 14], [-w / 2 + 11, -h / 2 + 14], [-w / 2 + 19, -h / 2 + 1], [-w / 2 + 19, -h / 2 + 1], [-w / 2 + 12, -h / 2 - 12]], DUSK.son,
      { w: 1.1, shade: 3, rim: 1, inside: (r) => dry(r, -w / 2, -h / 2 - 12, w, 26, 6, 7, "rgba(240,150,100,.32)", 0.01) });
    words(q, fish ? "Bắt được! · Caught!" : "Ơ kìa… · Huh!", 0, -h / 2 + 1, 15, DUSK.cream);
    paint(q, oval(mx, my, mr, mr * 0.97, 14), rare ? "#6b4f63" : "#48636f", { w: 1.4, shade: 5, rim: 0, inside: (r) => {
      r.fillStyle = rare ? "rgba(227,174,75,.5)" : "rgba(222,176,126,.42)"; r.fill(trace(smooth([[mx - mr, my - 12], [mx - 8, my - 18], [mx + mr, my - 14], [mx + mr, my - mr - 9], [mx - mr, my - mr - 9]])));
      dry(r, mx - mr, my - mr * 0.6, mr * 2, mr * 1.5, 12, 14, "rgba(246,226,190,.45)", 0.02);
    } });
    pen(q, [[tx - 46, 26], [tx, 27], [tx + 46, 25.6]], 0.9, "rgba(116,40,32,.7)");
    if (rare) {   // a gold cloth tag under the window
      q.save(); q.translate(mx, my + mr + 1); q.rotate(-0.06);
      paint(q, rough(-37, -9, 74, 18, 5, 1), DUSK.gold, { raw: true, w: 1, shade: 1.6, rim: 0.7 });
      q.font = `800 12px ${DISPLAY}`; q.textAlign = "center"; q.textBaseline = "middle"; q.fillStyle = "#5a1d18"; q.fillText("Hiếm! · Rare", 0, 1);
      q.restore();
    }
  });
  drawFish(c, sp, mx, my + 2, fish ? 66 : 50, fish ? -0.25 : 0, Math.sin(t * 9) * 0.3);
  c.textAlign = "center"; c.textBaseline = "middle";
  c.font = `800 21px ${DISPLAY}`; c.fillStyle = DUSK.sonDk; c.fillText(sp.vi, tx, -28, 128);
  c.font = `600 12px ${BODY}`; c.fillStyle = "#553823"; c.fillText(sp.en, tx, -8, 128);
  c.font = `600 ${sp.note ? 10.5 : 13}px ${BODY}`; c.fillStyle = INK; c.fillText(sp.note ?? `${cm} cm`, tx, 14, 128);
  const pk = clamp01((st - 0.35) / 0.25), ps = 1 + 0.5 * (1 - easeOut(pk));
  if (pk > 0) { c.save(); c.translate(tx, 46); c.scale(ps, ps); c.globalAlpha *= pk; c.font = `800 28px ${DISPLAY}`; c.fillStyle = "#3d4d27"; c.fillText(`+${pts}`, 0, 0); c.restore(); }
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
  if (s) note(c, s, state === "reel" ? 172 : S / 2, 400, 14, state === "bite" && Math.sin(t * 25) <= 0 ? "#f0c877" : DUSK.cream);
}
function exclaim(c: CanvasRenderingContext2D, x: number, y: number, st: number, rare: boolean) {
  // "!": a loaded brush set down hard over the float
  const k = easeBack(st / 0.18), s = k * (1 + Math.sin(st * 30) * 0.05);
  c.save(); c.translate(x, y - (1 - k) * 8); c.scale(s, s);
  stamp(c, `bang${rare}`, -22, -22, 44, 44, (q) => {
    paint(q, [[-15, -4], [-10, -13], [1, -16.4], [12, -12], [16.4, -2], [13, 9], [5, 13], [7, 18], [7, 18], [0, 14.6], [-9, 12.6], [-15, 6]], rare ? DUSK.gold : DUSK.son, { w: 1.1, shade: 3.4, rim: 1, inside: (r) => dry(r, -15, -15, 30, 28, 4, 6, "rgba(255,226,170,.42)", 0.2) });
    q.font = `800 26px ${DISPLAY}`; q.textAlign = "center"; q.textBaseline = "middle"; q.fillStyle = rare ? "#5a1d18" : DUSK.cream; q.fillText("!", 0, 0);
  });
  c.restore();
}
/** A torn scrap of gold paper turning in the air. */
function fleck(c: CanvasRenderingContext2D, x: number, y: number, r: number, turn: number) {
  if (r <= 0.2) return;
  const ax = Math.cos(turn) * r, ay = Math.sin(turn) * r;
  c.fillStyle = DUSK.gold; c.beginPath(); c.moveTo(x - ax, y - ay); c.lineTo(x + ay * 0.5, y - ax * 0.5); c.lineTo(x + ax, y + ay); c.lineTo(x - ay * 0.4, y + ax * 0.4); c.closePath(); c.fill();
}
function mix(a: string, b: string, k: number) {
  k = clamp01(k);
  const p = (s: string, i: number) => parseInt(s.slice(1 + i * 2, 3 + i * 2), 16);
  const ch = (i: number) => Math.round(p(a, i) + (p(b, i) - p(a, i)) * k).toString(16).padStart(2, "0");
  return `#${ch(0)}${ch(1)}${ch(2)}`;
}
