// Ink and brush for the figures and things of every canvas game (fishing, sack race, pot, rings, darts, the festival's
// crafts); dusk.ts builds its bottles, hoops and blossoms on it (so nothing here may read DUSK while the module loads): a
// smooth form in one flat colour with one violet shadow shape on the side away from the low sun, one warm rim toward it
// and a nib line whose width swells and thins; sprites, so a still form is painted once and only stamped each frame; and
// the few things several games hang up (lanterns, cloth flags, timber boards, rough paper).
import { DUSK } from "./dusk.ts";

export type C2 = CanvasRenderingContext2D;
export type P = readonly [number, number];
const TAU = Math.PI * 2;
const SHADE = "rgba(58,44,88,.34)", RIM = "rgba(255,206,140,.72)", SUN = -2.55;   // the sun's direction: left, a little up
const noise = (n: number) => { const s = Math.sin(n * 91.7 + 4.3) * 28411.31; return s - Math.floor(s) - 0.5; };

let flipped = false;
/** Draws `f` for a figure turned round with scale(-1, 1): its light still comes from the left of the picture. */
export function turned(on: boolean, f: () => void) { const was = flipped; flipped = on; f(); flipped = was; }

// ------------------------------------------------------------------ sprites
const sprites = new Map<string, HTMLCanvasElement>();
let typed = false, asked = false;
const FACES = ["800 16px Alegreya", "italic 800 16px Alegreya", "italic 600 16px Alegreya"];
/** Whether the display type has loaded, its Vietnamese letters too; what was painted with the stand-in type before that
 *  is painted again. The first call asks for it. */
export function typeReady() {
  if (!asked) { asked = true; Promise.all(FACES.map((f) => document.fonts.load(f, "AĐẾ"))).then(() => { typed = true; sprites.clear(); }, () => { /* offline: the stand-in type stays */ }); }
  return typed;
}
/** Draws the still picture `key`, painted once by `draw` in the box x, y, w, h (the caller's own coordinates). */
export function stamp(g: C2, key: string, x: number, y: number, w: number, h: number, draw: (q: C2) => void) {
  typeReady();
  if (flipped) key += "~";
  let cv = sprites.get(key);
  if (!cv) {
    cv = document.createElement("canvas"); cv.width = Math.ceil(w * 2); cv.height = Math.ceil(h * 2);
    const q = cv.getContext("2d")!;
    q.scale(2, 2); q.translate(-x, -y); q.lineJoin = q.lineCap = "round";
    draw(q);
    sprites.set(key, cv);
  }
  g.drawImage(cv, x, y, cv.width / 2, cv.height / 2);
}

// ------------------------------------------------------------------ line and form
/** A smooth line through the points; a point written twice is a corner. */
export function smooth(pts: readonly P[], closed = true, n = 4): P[] {
  const m = pts.length, out: P[] = [], at = (i: number) => closed ? pts[(i + m) % m] : pts[Math.max(0, Math.min(m - 1, i))];
  for (let i = 0; i < (closed ? m : m - 1); i++) {
    const a = at(i - 1), b = at(i), c = at(i + 1), d = at(i + 2);
    if (b[0] === c[0] && b[1] === c[1]) continue;
    for (let j = 0; j < n; j++) {
      const u = j / n, u2 = u * u, u3 = u2 * u;
      const f = (k: 0 | 1) => 0.5 * (2 * b[k] + (c[k] - a[k]) * u + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * u2 + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * u3);
      out.push([f(0), f(1)]);
    }
  }
  if (!closed) out.push(pts[m - 1]);
  return out;
}
export function trace(line: readonly P[], closed = true) {
  const p = new Path2D();
  line.forEach(([x, y], i) => i ? p.lineTo(x, y) : p.moveTo(x, y));
  if (closed) p.closePath();
  return p;
}
/** A pen line along the points: it swells and thins, tapers at open ends, and is heavier on a form's shaded side. */
export function nib(g: C2, line: readonly P[], w = 1, color: string = DUSK.ink, seed = 0, closed = false) {
  const n = line.length, m = closed ? n : n - 1;
  if (n < 2) return;
  let turn = 0, s = 0;
  if (closed) { for (let i = 0; i < n; i++) { const a = line[i], b = line[(i + 1) % n]; turn += a[0] * b[1] - b[0] * a[1]; } turn = Math.sign(turn); }
  const back: P[] = [];
  g.beginPath();
  for (let i = 0; i <= m; i++) {
    const p = line[i % n], a = closed ? line[(i - 1 + n) % n] : line[Math.max(0, i - 1)], b = closed ? line[(i + 1) % n] : line[Math.min(m, i + 1)];
    const tx = b[0] - a[0], ty = b[1] - a[1], L = Math.hypot(tx, ty) || 1, nx = -ty / L, ny = tx / L;
    if (i) { const q = line[(i - 1) % n]; s += Math.hypot(p[0] - q[0], p[1] - q[1]); }
    let k = 0.66 + 0.26 * Math.sin(s * 0.13 + seed * 1.7) + 0.14 * Math.sin(s * 0.41 + seed);
    if (closed) k += 0.55 * Math.max(0, -turn * (nx * (flipped ? -0.6 : 0.6) + ny * 0.8));
    else { const e = Math.min(i, m - i); k *= e === 0 ? 0.35 : e === 1 ? 0.75 : 1; }
    const h = w * Math.max(0.38, k) / 2;
    if (i) g.lineTo(p[0] + nx * h, p[1] + ny * h); else g.moveTo(p[0] + nx * h, p[1] + ny * h);
    back.push([p[0] - nx * h, p[1] - ny * h]);
  }
  for (let i = back.length - 1; i >= 0; i--) g.lineTo(back[i][0], back[i][1]);
  g.closePath(); g.fillStyle = color; g.fill();
}
/** A pen line through a few points, smoothed. */
export const pen = (g: C2, pts: readonly P[], w = 1, color: string = DUSK.ink, seed = 0) => nib(g, smooth(pts, false), w, color, seed);
/** Dry brush: thin broken strokes over a box, `a` their slope. */
export function dry(g: C2, x: number, y: number, w: number, h: number, seed: number, n = 5, color: string = DUSK.sun, a = 0.12) {
  g.save(); g.strokeStyle = color; g.lineCap = "butt"; g.globalAlpha *= 0.6;
  for (let i = 0; i < n; i++) {
    const u = noise(seed + i * 2.3) + 0.5, v = noise(seed * 2 + i * 5.1) + 0.5, L = w * (0.25 + 0.35 * v), px = x + (w - L) * u, py = y + h * (i + 0.5 + noise(i + seed)) / n;
    g.lineWidth = 0.5 + 0.9 * v; g.setLineDash([4 + 7 * u, 1.5, 2 + 3 * v, 2.5]);
    g.beginPath(); g.moveTo(px, py); g.quadraticCurveTo(px + L / 2, py + L * a * 0.5 + noise(i * 3 + seed), px + L, py + L * a); g.stroke();
  }
  g.restore();
}
export interface Brush {
  w?: number;                  // the ink line's width; 0 draws none
  shade?: number;              // how deep the violet shadow shape reaches in from the side away from the sun
  rim?: number;                // the warm edge toward the sun
  sun?: number;                // the sun's direction in the form's own turn
  raw?: boolean;               // the points are the outline as they stand, not smoothed
  seed?: number;
  inside?: (g: C2) => void;    // pattern, painted within the form under the light and shade
}
/** A painted form: flat colour, its pattern, the violet shadow shape, the warm rim, the ink line. */
export function paint(g: C2, pts: readonly P[], fill: string, o: Brush = {}) {
  const line = o.raw ? pts : smooth(pts), path = trace(line), { w = 1.1, shade = 3, rim = 1, sun = flipped ? Math.PI - SUN : SUN } = o, dx = Math.cos(sun), dy = Math.sin(sun);
  g.fillStyle = fill; g.fill(path);
  const beyond = (x: number, y: number, color: string) => {   // what the form moved by x, y no longer covers
    const q = new Path2D(); q.rect(-900, -900, 2700, 2700); q.addPath(path, new DOMMatrix([1, 0, 0, 1, x, y]));
    g.fillStyle = color; g.fill(q, "evenodd");
  };
  g.save(); g.clip(path);
  o.inside?.(g);
  if (shade) beyond(dx * shade, dy * shade, SHADE);
  if (rim) beyond(-dx * rim, -dy * rim, RIM);
  g.restore();
  if (w) nib(g, line, w, DUSK.ink, o.seed ?? pts[0][0] + pts[0][1], true);
}
export const oval = (x: number, y: number, rx: number, ry = rx, n = 10): P[] => Array.from({ length: n }, (_, i) => [x + Math.cos(i / n * TAU) * rx, y + Math.sin(i / n * TAU) * ry] as P);
/** A flat dab of the brush. */
export function dab(g: C2, x: number, y: number, rx: number, ry: number, color: string, turn = 0) {
  g.fillStyle = color; g.beginPath(); g.ellipse(x, y, rx, ry, turn, 0, TAU); g.fill();
}
/** A sleeve or a limb through three joints, a half width at each. */
export function limb(g: C2, a: P, b: P, c: P, [wa, wb, wc]: readonly [number, number, number], fill: string, o: Brush = {}) {
  const across = (p: P, q: P): P => { const L = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return [-(q[1] - p[1]) / L, (q[0] - p[0]) / L]; };
  const n = across(a, b), m = across(b, c), k = across(a, c), off = (p: P, d: P, r: number): P => [p[0] + d[0] * r, p[1] + d[1] * r];
  const a1 = off(a, n, wa), c1 = off(c, m, wc), c2 = off(c, m, -wc), a2 = off(a, n, -wa);
  paint(g, [a1, off(b, k, wb), c1, c1, c2, c2, off(b, k, -wb), a2], fill, { w: 0.95, shade: 1.5, rim: 0.7, seed: 2, ...o });
}
/** A tapering limb of wood, a leaf strip, a brush stroke: a form along the points, `w` its half width at each. */
export function bough(g: C2, pts: readonly P[], w: readonly number[], fill: string, o: Brush = {}) {
  const line = smooth(pts, false), up: P[] = [], low: P[] = [], n = line.length - 1;
  line.forEach((p, i) => {
    const a = line[Math.max(0, i - 1)], b = line[Math.min(n, i + 1)], tx = b[0] - a[0], ty = b[1] - a[1], L = Math.hypot(tx, ty) || 1;
    const f = (i / n) * (w.length - 1), j = Math.min(w.length - 2, Math.floor(f)), h = w[j] + (w[j + 1] - w[j]) * (f - j);
    up.push([p[0] + ty / L * h, p[1] - tx / L * h]); low.push([p[0] - ty / L * h, p[1] + tx / L * h]);
  });
  paint(g, [...up, ...low.reverse()], fill, { raw: true, ...o });
}
/** Long dry strokes, each fat in the middle and gone at both ends: a sky, a table, a worn wall. */
export function sweep(g: C2, x: number, y: number, w: number, h: number, seed: number, n: number, colors: readonly string[], thick = 5, slope = 0.03) {
  for (let i = 0; i < n; i++) {
    const u = noise(seed + i * 1.7) + 0.5, v = noise(seed * 2 + i * 3.9) + 0.5, k = noise(seed + i * 7.3) + 0.5, L = w * (0.18 + 0.5 * k), px = x - L * 0.3 + (w - L * 0.4) * u, py = y + h * v, t = thick * (0.25 + 0.75 * k) / 2, by = noise(i + seed) * 5;
    g.fillStyle = colors[i % colors.length]; g.beginPath(); g.moveTo(px, py);
    g.quadraticCurveTo(px + L * 0.4, py + by - t, px + L, py + L * slope); g.quadraticCurveTo(px + L * 0.6, py + by + t, px, py); g.fill();
  }
}
/** Sparks and chips flung out: a small torn scrap, turning. */
export function scrap(g: C2, x: number, y: number, r: number, turn: number, color: string) {
  const ax = Math.cos(turn) * r, ay = Math.sin(turn) * r;
  g.fillStyle = color; g.beginPath(); g.moveTo(x - ax, y - ay); g.lineTo(x + ay * 0.55, y - ax * 0.55); g.lineTo(x + ax, y + ay * 0.8); g.lineTo(x - ay * 0.4, y + ax * 0.45); g.closePath(); g.fill();
}
/** The outline of a rough-edged sheet or board. */
export function rough(x: number, y: number, w: number, h: number, seed = 1, j = 1.1): P[] {
  const out: P[] = [], side = (x0: number, y0: number, x1: number, y1: number, s: number) => {
    const n = Math.max(2, Math.round(Math.hypot(x1 - x0, y1 - y0) / 13));
    for (let i = 0; i < n; i++) out.push([x0 + (x1 - x0) * i / n + noise(s + i * 1.9) * j, y0 + (y1 - y0) * i / n + noise(s + i * 3.3) * j]);
  };
  side(x, y, x + w, y, seed); side(x + w, y, x + w, y + h, seed + 40); side(x + w, y + h, x, y + h, seed + 80); side(x, y + h, x, y, seed + 120);
  return out;
}

// ------------------------------------------------------------------ things both games have
/** A raw timber board: grain, a worn light edge, a peg at each end. Paint it into a sprite. */
export function board(g: C2, x: number, y: number, w: number, h: number, seed = 3) {
  paint(g, rough(x, y, w, h, seed), "#6f4c34", { raw: true, w: 1.3, shade: 3, rim: 1.1, inside: (q) => {
    const up = h > w, n = Math.round((up ? w : h) / 6);
    for (let i = 0; i < n; i++) {
      const u = (i + 0.6) / n, k = noise(seed + i * 4.1) * 5;
      const p: P[] = up ? [[x + w * u, y], [x + w * u + k, y + h * 0.35], [x + w * u - k * 0.6, y + h * 0.7], [x + w * u + k * 0.4, y + h]]
        : [[x, y + h * u], [x + w * 0.3, y + h * u + k * 0.5], [x + w * 0.7, y + h * u - k * 0.4], [x + w, y + h * u + k * 0.3]];
      pen(q, p, 0.9, i % 2 ? "rgba(43,29,26,.42)" : "rgba(185,138,90,.5)", i);
    }
    dry(q, x, y, w, h, seed, Math.round(h / 14) + 3, "rgba(226,180,120,.42)", up ? 0.5 : 0.04);
  } });
  for (const [px, py] of h > w ? [[x + 7, y + h - 7], [x + w - 7, y + h - 7]] : [[x + 6, y + h / 2], [x + w - 6, y + h / 2]]) { dab(g, px, py, 1.9, 1.7, DUSK.woodHi); nib(g, smooth(oval(px, py, 1.9, 1.7, 6)), 0.7, DUSK.ink, px, true); }
}
/** A red paper lantern hanging from (x, y), lit from inside. */
export function lantern(g: C2, x: number, y: number, t: number, k: number) {
  g.save(); g.translate(x, y); g.rotate(Math.sin(t * 1.6 + k * 1.3) * 0.12);
  stamp(g, "lantern", -26, -14, 52, 54, (q) => {
    const gl = q.createRadialGradient(0, 13, 3, 0, 13, 25);
    gl.addColorStop(0, "rgba(255,166,92,.38)"); gl.addColorStop(1, "rgba(255,150,80,0)");
    q.fillStyle = gl; q.fillRect(-26, -14, 52, 54);
    pen(q, [[0, 0], [0.3, 3]], 1);
    paint(q, [[-4, 3.4], [4, 3.2], [8.4, 7], [9.8, 13], [8, 19], [4, 22.6], [-4, 22.4], [-8.4, 18.6], [-9.7, 12.6], [-8, 7]], "#ad402d", { w: 1, shade: 2.6, rim: 0.9, inside: (r) => {
      dab(r, -0.5, 13.5, 6, 7.4, "rgba(226,132,66,.6)"); dab(r, -0.5, 14.5, 3, 4.6, "rgba(250,206,130,.72)");
      for (const u of [-6, -2.2, 2.2, 6]) pen(r, [[u * 0.55, 3], [u, 13], [u * 0.55, 23]], 0.7, "rgba(92,28,24,.6)", u);
    } });
    for (const yy of [1.8, 22]) paint(q, [[-4.6, yy], [4.6, yy - 0.2], [4.4, yy + 2.2], [-4.5, yy + 2.4]], DUSK.wood, { raw: true, w: 0.8, shade: 0.8, rim: 0.5 });
  });
  g.strokeStyle = DUSK.gold; g.lineWidth = 0.8; g.beginPath();
  for (const dx of [-1.6, 0, 1.6]) { g.moveTo(dx * 0.6, 24.5); g.lineTo(dx + Math.sin(t * 2 + k) * 1.5, 31.5 - Math.abs(dx)); }
  g.stroke();
  g.restore();
}
/** Dyed cloth, sun faded: the bunting's colours. */
const CLOTH = ["#a93a2c", "#c69a4e", "#526a86", "#71804a", "#935166"];
/** A cloth pennant hanging from a cord at (x, y), its tip moved by `sw`. */
export function pennant(g: C2, x: number, y: number, w: number, h: number, sw: number, k: number) {
  g.fillStyle = CLOTH[k % CLOTH.length]; g.beginPath(); g.moveTo(x - w, y); g.lineTo(x + w, y + 0.4); g.quadraticCurveTo(x + w * 0.45, y + h * 0.5, x + sw, y + h); g.quadraticCurveTo(x - w * 0.6, y + h * 0.45, x - w, y); g.fill();
  g.fillStyle = SHADE; g.beginPath(); g.moveTo(x + w * 0.1, y); g.lineTo(x + w, y + 0.4); g.quadraticCurveTo(x + w * 0.45, y + h * 0.5, x + sw, y + h); g.fill();
  g.strokeStyle = DUSK.inkSoft; g.lineWidth = 0.7; g.beginPath(); g.moveTo(x + w, y); g.quadraticCurveTo(x + w * 0.45, y + h * 0.5, x + sw, y + h); g.stroke();
}
/** The cord they hang on. */
export function cord(g: C2, y: number, dip: number, w: number) {
  g.strokeStyle = "rgba(43,29,26,.78)"; g.lineWidth = 0.9; g.beginPath(); g.moveTo(0, y); g.quadraticCurveTo(w / 2, y + dip, w, y); g.stroke();
}
/** A small seeded random (mulberry32), so still decor comes out the same every time. */
export function mulberry(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let x = a; x = Math.imul(x ^ (x >>> 15), x | 1); x ^= x + Math.imul(x ^ (x >>> 7), x | 61); return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
}
