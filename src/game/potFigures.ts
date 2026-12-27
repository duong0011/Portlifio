// Đập niêu's figures (src/game/minigames.js, the pot game): the blindfolded player with the stick, the clay pot on its
// cord whole and broken, the villagers in the front row seen from behind. Painted with inkwork.ts like the angler of the
// fishing game; the rules, the hit and its timing are in minigames.js.
import { DUSK, plate } from "./dusk.ts";
import { type C2, type P, bough, dab, dry, limb, oval, paint, pen, rough, smooth, stamp, trace, turned } from "./inkwork.ts";

const SKIN = "#c48d66", HAIR = "#2b211e", SHIRT = "#4a5b7a";
const SHADOW = "rgba(40,28,54,.42)", FLAT = { w: 0, shade: 0, rim: 0 } as const;

const checks = (q: C2, x0: number, y0: number, x1: number, y1: number) => {
  q.strokeStyle = "rgba(60,44,52,.6)"; q.lineWidth = 0.8; q.beginPath();
  for (let x = x0; x < x1; x += 3) { q.moveTo(x, y0); q.lineTo(x - 1, y1); }
  for (let y = y0; y < y1; y += 3) { q.moveTo(x0, y); q.lineTo(x1, y + 1.5); }
  q.stroke();
};

/** The bar the pot hangs from, only while the painted plate (which has its own) is not there. */
export function potBeam(g: C2) {
  if (plate("pot")) return;
  stamp(g, "potBeam", 0, 58, 420, 24, (q) => {
    paint(q, rough(-6, 65, 432, 9, 4, 1), "#a08049", { raw: true, w: 1.2, shade: 3, rim: 1.1, inside: (z) => dry(z, 0, 65, 420, 9, 3, 6, "rgba(255,226,170,.5)", 0) });
    for (let x = 26; x < 420; x += 62) { pen(q, [[x, 64], [x + 1.4, 69], [x, 74.6]], 1.8, DUSK.woodDk, x); pen(q, [[x + 3, 64.4], [x + 4, 69], [x + 3, 74.4]], 0.8, "rgba(255,226,170,.6)", x); }
  });
}
function potCord(q: C2) {
  pen(q, [[0, -72], [0.8, -60], [0, -50]], 1.9, DUSK.paperDk, 1); pen(q, [[0.8, -72], [1.6, -60], [0.8, -50]], 0.7, "rgba(43,29,26,.7)", 1);
  for (const x of [-14, 0.6, 14]) pen(q, [[0, -51], [x * 0.7, -40], [x, -29]], 1.5, DUSK.paperDk, x);
  paint(q, oval(0.2, -50.5, 2.6, 2.2, 7), DUSK.woodHi, { w: 0.8, shade: 0.8, rim: 0.4 });
}
const pottery = (z: C2) => {
  z.fillStyle = "rgba(108,62,44,.45)"; z.fill(trace(smooth([[-34, 8], [-14, 13], [6, 9], [34, 14], [34, 34], [-34, 34]])));   // smoke black from the hearth
  dry(z, -28, -20, 40, 34, 5, 9, "rgba(255,206,150,.42)", 0.22);
  for (const v of [-10, -6.6]) pen(z, [[-32, v + 2], [0, v + 5], [32, v + 1]], 1, "rgba(70,34,28,.6)", v);
};
/** The clay pot (niêu) hanging whole, its middle at (x, y). */
export function pot(g: C2, x: number, y: number, t: number) {
  g.save(); g.translate(x, y - 68); g.rotate(Math.sin(t * 1.7) * 0.03); g.translate(0, 68);
  stamp(g, "niêu", -36, -74, 72, 106, (q) => {
    potCord(q);
    paint(q, [[-15, -24], [-24, -16], [-30, -2], [-27, 13], [-16, 23], [0, 26], [16, 23], [27, 13], [30, -2], [24, -16], [15, -24], [0, -26]], "#a35f3d", { w: 1.4, shade: 8, rim: 1.7, inside: pottery });
    paint(q, [[-15.4, -31], [-15.4, -31], [0, -33.4], [15.4, -31], [15.4, -31], [12, -25], [15, -21.6], [0, -19.4], [-15, -21.6], [-12, -25]], "#8a4c33", { w: 1.2, shade: 3, rim: 1.2 });
    paint(q, oval(0, -31, 13.4, 2.5, 10), "#40241f", { w: 0.8, shade: 0, rim: 0 });
    for (const a of [-1, 1]) pen(q, [[a * 14, -29], [a * 22, -14], [a * 12, 12], [0, 25]], 1.3, "rgba(207,181,131,.85)", a);   // the cord net round its belly
    pen(q, [[-29, 0], [0, 4], [29, -1]], 1.2, "rgba(207,181,131,.8)", 4);
  });
  g.restore();
}
const SHARDS: { p: P[]; x: number; vx: number; vy: number; va: number; end: number }[] = [
  { p: [[-11, -6], [-2, -9], [9, -5], [6, 4], [-3, 8], [-9, 3]], x: -14, vx: -62, vy: -70, va: 5, end: 352 },
  { p: [[-9, -7], [4, -8], [10, 1], [1, 7], [-7, 4]], x: 12, vx: 74, vy: -96, va: -6, end: 356 },
  { p: [[-7, -4], [3, -7], [7, 2], [-2, 6]], x: 2, vx: 18, vy: -130, va: 8, end: 349 },
  { p: [[-6, -5], [6, -4], [4, 5], [-5, 4]], x: -4, vx: -28, vy: -20, va: -4, end: 358 },
  { p: [[-8, -3], [0, -7], [8, -2], [3, 5], [-5, 5]], x: 18, vx: 40, vy: -10, va: 3, end: 350 },
];
/** The pot `s` seconds after the hit: its neck still on the cord, the shards and the lucky coins falling to the ground. */
export function potBroken(g: C2, x: number, y: number, s: number) {
  g.save(); g.translate(x, y - 68); g.rotate(Math.sin(s * 9) * 0.34 * Math.exp(-s * 1.5)); g.translate(0, 68);
  stamp(g, "niêuNeck", -36, -74, 72, 80, (q) => {
    potCord(q);
    paint(q, [[-15, -22], [-20, -18], [-22, -10], [-15, -13], [-11, -4], [-5, -14], [2, -7], [7, -15], [14, -9], [19, -17], [15, -22], [0, -24]], "#a35f3d", { raw: true, w: 1.2, shade: 3, rim: 1, inside: pottery });
    paint(q, [[-15.4, -31], [-15.4, -31], [0, -33.4], [15.4, -31], [15.4, -31], [12, -25], [15, -21.6], [0, -19.4], [-15, -21.6], [-12, -25]], "#8a4c33", { w: 1.2, shade: 3, rim: 1.2 });
  });
  g.restore();
  if (s < 0.24) {   // the crack of it: short dry strokes flung out
    const k = s / 0.24;
    for (let i = 0; i < 11; i++) { const a = i / 11 * Math.PI * 2 + 0.2, d = 26 + k * 26 + (i % 3) * 5, L = 13 * (1 - k * 0.6), cs = Math.cos(a), sn = Math.sin(a); pen(g, [[x + cs * d, y + sn * d], [x + cs * (d + L / 2), y + sn * (d + L / 2) + 0.6], [x + cs * (d + L), y + sn * (d + L)]], 3.2 * (1 - k * 0.5), `rgba(246,234,208,${0.85 * (1 - k)})`, i); }
  }
  const fall = (x0: number, vx: number, vy: number, end: number, va: number): [number, number, number] => {
    const drop = end - y, T = (-vy + Math.sqrt(vy * vy + 2 * 620 * drop)) / 620, u = Math.min(s, T);
    return [x + x0 + vx * u, y + vy * u + 310 * u * u, va * u];
  };
  SHARDS.forEach((h, i) => {
    const [px, py, a] = fall(h.x, h.vx, h.vy, h.end, h.va);
    g.save(); g.translate(px, py); g.rotate(a);
    stamp(g, `shard${i}`, -14, -12, 28, 24, (q) => paint(q, h.p, i % 2 ? "#8a4c33" : "#a35f3d", { raw: true, w: 1.1, shade: 2.4, rim: 1.1, seed: i }));
    g.restore();
  });
  for (let i = 0; i < 7; i++) { const [px, py, a] = fall((i - 3) * 5, (i - 3) * 27 + 9, -60 - (i * 37) % 70, 346 + (i * 5) % 14, 7); dab(g, px, py, 3.2, 1.3 + Math.abs(Math.cos(a)) * 1.6, "#6f4826"); dab(g, px - 0.4, py - 0.5, 2.7, 1 + Math.abs(Math.cos(a)) * 1.4, DUSK.gold); }
}
/** Where a swing went by: two dry strokes in the air. */
export function whiff(g: C2, x: number) {
  g.save(); g.translate(x, 0);
  stamp(g, "whiff", -26, 84, 52, 56, (q) => { pen(q, [[-20, 128], [-10, 104], [8, 94], [22, 100]], 2.8, "rgba(246,234,208,.42)", 2); pen(q, [[-12, 132], [-3, 113], [10, 106], [19, 110]], 1.6, "rgba(246,234,208,.36)", 5); });
  g.restore();
}

export interface Blind { x: number; dir: number; walking: boolean; stick: number; swing: number; t: number; mood: "listen" | "joy" | "sad" }
/** The player: indigo áo bà ba, rolled trousers, bare feet, a red cloth over the eyes; feet on the ground at y = 350.
 *  `stick` is its angle from upright (+ is forward), swung in both hands. */
export function blindfolded(g: C2, p: Blind) {
  g.save(); g.translate(p.x, 350);
  // the long evening shadow always falls to the right
  stamp(g, "blindShadow", -22, -7, 74, 14, (q) => paint(q, [[-16, 0], [0, -4], [26, -4], [48, -1.4], [28, 3], [2, 4.4]], SHADOW, FLAT));
  g.scale(p.dir, 1);
  turned(p.dir < 0, () => figure(g, p));
  g.restore();
}
function figure(g: C2, p: Blind) {
  const step = p.walking ? p.x * 0.13 : 0, sw = p.walking ? 1 : 0, bob = p.walking ? -Math.abs(Math.sin(step)) * 1.6 : Math.sin(p.t * 2.2) * 0.5;
  for (const s of [-1, 1]) {   // the legs: trousers rolled to the calf, the far one darker
    const f = s * 8 + Math.sin(step + (s > 0 ? 0 : Math.PI)) * 9 * sw - (sw ? s * 6 : 0), up = sw ? Math.max(0, Math.cos(step + (s > 0 ? 0 : Math.PI))) * 5 : 0, hip: P = [s * 2.6, -48 + bob], knee: P = [(hip[0] + f) / 2 + 2.4 + up * 0.7, -27 - up * 0.3], ank: P = [f, -4 - up];
    limb(g, [(knee[0] + ank[0]) / 2, (knee[1] + ank[1]) / 2], [(knee[0] + ank[0] * 3) / 4, (knee[1] + ank[1] * 3) / 4], ank, [2.6, 2.4, 1.9], SKIN, { w: 0.8 });
    g.save(); g.translate(f, -up);
    stamp(g, "bareFoot", -6, -8, 18, 11, (q) => paint(q, [[-3.4, -4], [1.4, -5.4], [5.6, -2.6], [9, -1.2], [8.6, 0.5], [-3.6, 0.6]], SKIN, { w: 0.9, shade: 1.3, rim: 0.5 }));
    g.restore();
    limb(g, hip, knee, [(knee[0] + ank[0] * 1.1) / 2.1, (knee[1] + ank[1] * 1.1) / 2.1], [6.2, 5.6, 5.2], s < 0 ? "#3a2c28" : "#5a4032", { w: 1.05, shade: 2.4 });
  }
  // both hands on the stick: over the shoulder while listening, round and down with the swing
  const lean = 0.05 + (p.stick + 0.83) * 0.09, cs = Math.cos(lean), sn = Math.sin(lean), at = (x: number, y: number): P => [x * cs - y * sn, -48 + bob + x * sn + y * cs];
  const reach = p.stick * 0.6 + 0.95, sh = at(3, -34), hand: P = [sh[0] + Math.sin(reach) * 19, sh[1] - Math.cos(reach) * 19 + 3], sx = Math.sin(p.stick), sy = -Math.cos(p.stick), low: P = [hand[0] - sx * 9, hand[1] - sy * 9];
  arm(g, at(-3, -34), low, "#3a4862");
  g.save(); g.translate(0, -48 + bob); g.rotate(lean);
  stamp(g, "blindBody", -16, -46, 32, 58, (q) => {
    paint(q, [[-2.4, -44], [3.4, -44], [4, -36], [-3.4, -36]], SKIN, { w: 0.8, shade: 1.6, rim: 0 });
    paint(q, [[-3, -39], [3, -39.4], [7.6, -35.5], [8.8, -24], [8.6, -10], [10.6, 7], [10.6, 7], [1, 9], [-9.6, 7.4], [-9.6, 7.4], [-8.8, -8], [-9.2, -24], [-7.4, -36]], SHIRT, { shade: 4.4, rim: 1.2, inside: (z) => {
      dry(z, -9, -36, 18, 44, 7, 8, "rgba(206,190,180,.36)", 0.9);
      for (const f of [[[-5, -12], [-3.5, -2], [-5, 8]], [[1, -16], [2.5, -4], [1.4, 8]], [[-7, -30], [-3, -26], [2, -27]]] as P[][]) pen(z, f, 0.9, "rgba(24,20,34,.55)", f[0][0]);
    } });
    pen(q, [[5, -36], [6.6, -22], [6.4, -8], [7.6, 6]], 0.8); for (const v of [-28, -20, -12, -4]) dab(q, 5.4, v, 0.8, 0.8, DUSK.cream);
    paint(q, [[-9, -3], [0, -0.6], [9, -3.4], [9.2, 0.6], [0, 3], [-9.2, 0.8]], "#d2c19c", { w: 0.8, shade: 1.4, rim: 0.6, inside: (z) => checks(z, -12, -6, 12, 6) });   // the khăn rằn tied at the waist
    paint(q, [[-3, -40.6], [1, -39], [4.6, -40.6], [4.4, -37.4], [0.6, -36], [-3.6, -37.6]], "#3a4862", { w: 0.7, shade: 0, rim: 0.6 });
  });
  g.save(); g.translate(2, -50); g.rotate(p.mood === "listen" ? Math.sin(p.t * 1.1) * 0.1 : p.mood === "sad" ? 0.2 : -0.12);
  // the cloth's two ends at the back of the head
  const fl = Math.sin(p.t * 4) * 1.6 - (p.walking ? 2 : 0);
  bough(g, [[-6, -1], [-11, 1 + fl * 0.4], [-16, 6 + fl]], [1.5, 1.8, 2.1], DUSK.son, { w: 0.8, shade: 0.8, rim: 0.5 }); bough(g, [[-6, 0], [-9, 5], [-11, 11 - fl * 0.6]], [1.4, 1.7, 1.9], "#8c2f24", { w: 0.8, shade: 0.8, rim: 0.4 });
  stamp(g, `blindHead-${p.mood}`, -14, -16, 28, 28, (q) => {
    paint(q, [[-6.4, -4], [-2, -8], [3, -7.4], [5.8, -4], [5.9, -1.4], [7.9, 1.5], [7.9, 1.5], [6.1, 2.4], [6.3, 4.2], [5.2, 7], [1.8, 8], [-1.6, 6.2], [-5, 3]], SKIN, { w: 0.9, shade: 2.6, rim: 0.7, seed: 1 });
    paint(q, [[-6.4, 3.4], [-7.6, -2], [-7, -7], [-3, -10.4], [2.4, -10.6], [6, -7.8], [6.4, -4.4], [6.4, -4.4], [2, -5.4], [-1, -3], [-2.2, 2.6], [-4.4, 5]], HAIR, { w: 0.6, shade: 0, rim: 1 });
    for (const u of [-4, -1, 2]) pen(q, [[u, -9.6], [u - 1.2, -6.6], [u - 2.2, -3.4]], 0.55, "rgba(176,128,96,.55)", u);
    paint(q, oval(-1.8, 2.2, 1.4, 1.9, 6), SKIN, { w: 0.6, shade: 0.5, rim: 0 });
    paint(q, [[-7.2, -2.6], [0, -3.6], [6, -3.4], [6.6, -0.6], [6.6, 0.6], [0, 0.6], [-7, 1]], DUSK.son, { w: 0.8, shade: 1, rim: 0.6 }); pen(q, [[-6, -0.8], [0, -1.6], [6, -1.4]], 0.6, "rgba(90,24,26,.6)");
    if (p.mood === "joy") paint(q, [[3, 3.8], [6.2, 3.4], [5.4, 6], [3.8, 5.8]], "#5e2b26", { w: 0.4, shade: 0, rim: 0 }); else if (p.mood === "sad") pen(q, [[3.6, 5.6], [5, 4.6], [6.2, 5.2]], 0.8, "#5e2b26"); else dab(q, 5.3, 4.6, 0.8, 0.9, "#5e2b26");
  });
  g.restore(); g.restore();
  if (p.swing > 0.08 && p.swing < 0.75) {   // the stick's sweep
    const k = 1 - Math.abs(p.swing - 0.4) / 0.36, a = p.stick - Math.PI / 2;
    if (k > 0) { g.lineCap = "round"; g.setLineDash([30, 5, 14, 8]); for (const [r, w] of [[104, 3], [94, 1.6], [82, 1]]) { g.strokeStyle = `rgba(246,234,208,${0.42 * k})`; g.lineWidth = w; g.beginPath(); g.arc(hand[0], hand[1], r, a - 1.1, a - 0.06); g.stroke(); } g.setLineDash([]); }
  }
  g.save(); g.translate(hand[0], hand[1]); g.rotate(p.stick);
  stamp(g, "potStick", -5, -122, 10, 148, (q) => {
    paint(q, [[-1.8, 16], [1.9, 16], [2.3, -40], [2.7, -108], [0, -109.4], [-2.6, -108], [-2.2, -40]], "#b0854f", { w: 1.1, shade: 1.7, rim: 0.9 });
    for (const v of [-92, -66, -40, -14]) pen(q, [[-2.7, v], [0, v + 1], [2.7, v]], 1.1, DUSK.woodDk, v);
    for (let v = -4; v < 13; v += 2.4) pen(q, [[-2.4, v], [0, v + 0.9], [2.4, v - 0.2]], 1.5, DUSK.son, v);
  });
  g.restore();
  arm(g, sh, hand, SHIRT);
}
function arm(g: C2, a: P, h: P, sleeve: string) {
  const dx = h[0] - a[0], dy = h[1] - a[1], d = Math.hypot(dx, dy) || 1, bone = Math.max(15, d * 0.505), out = Math.sqrt(bone * bone - d * d / 4), el: P = [a[0] + dx / 2 - dy / d * out, a[1] + dy / 2 + dx / d * out], cuff: P = [el[0] + (h[0] - el[0]) * 0.7, el[1] + (h[1] - el[1]) * 0.7];
  limb(g, cuff, [(cuff[0] + h[0]) / 2, (cuff[1] + h[1]) / 2], h, [1.9, 1.8, 1.6], SKIN, { w: 0.8 });
  limb(g, a, el, cuff, [4.7, 4.1, 3.6], sleeve);
  g.save(); g.translate(h[0], h[1]);
  stamp(g, "fist", -6, -6, 12, 12, (q) => { paint(q, [[-2.8, -2.4], [0.6, -3.2], [3.2, -1.4], [3, 1.8], [0.2, 3.2], [-3, 1.8]], SKIN, { w: 0.85, shade: 1.3, rim: 0.6 }); for (const k of [-0.9, 0.7]) pen(q, [[0.2, k - 0.4], [3, k]], 0.5); });
  g.restore();
}

const COATS = ["#3d4a68", "#6b4a35", "#7a3a34", "#52603c", "#5c4458"];
/** The front row, their backs to us against the evening: nón lá, hair in a bun, a khăn rằn round the shoulders. */
export function onlookers(g: C2, t: number, cheer: number) {
  for (let k = 0; k < 9; k++) {
    const x = 20 + k * 48, y = 398 + Math.sin(t * 3 + k * 1.3) * 2.2 - Math.abs(Math.sin(t * 8 + k)) * 6 * cheer, s = [1.02, 0.94, 1.06, 0.82, 1, 0.92, 1.05, 0.86, 1][k];
    g.save(); g.translate(x, y + (1 - s) * 22); g.scale(s, s);
    if (cheer > 0 && k % 2 === 0) {   // arms go up when the pot breaks
      const w = Math.sin(t * 7 + k) * 3, d = k % 4 ? 1 : -1;
      limb(g, [d * 17, 16], [d * 23, -4], [d * 19 + w, -24], [5, 4.4, 3.2], COATS[k % 5], { w: 1 }); dab(g, d * 19 + w, -26, 3, 3.6, SKIN);
    }
    stamp(g, `back${k}`, -34, -32, 68, 82, (q) => onlooker(q, k));
    g.restore();
  }
}
function onlooker(q: C2, k: number) {
  const kind = k % 3, coat = COATS[k % 5], seed = k * 3 + 1;
  paint(q, [[-4, -2], [4, -2], [5, 10], [-5, 10]], SKIN, { w: 0.9, shade: 2.6, rim: 0.8, seed });
  paint(q, [[-5, 6.4], [0, 8], [5, 6.4], [14, 10], [21, 17], [24, 30], [25, 48], [25, 48], [-25, 48], [-25, 48], [-24, 30], [-21, 17], [-14, 10]], coat, { w: 1.3, shade: 7, rim: 1.8, seed, inside: (z) => {
    dry(z, -23, 9, 40, 38, seed, 9, "rgba(255,206,150,.3)", 0.7);
    pen(z, [[0, 10], [0.8, 26], [0, 48]], 0.9, "rgba(24,16,22,.5)"); for (const a of [-1, 1]) pen(z, [[a * 17, 18], [a * 14, 30], [a * 15.6, 48]], 1.1, "rgba(24,16,22,.55)", a);
  } });
  if (kind === 2) paint(q, [[-9, 5], [0, 7.4], [9, 5], [17, 12], [12, 16], [8, 27], [8, 27], [1.6, 25.4], [0, 16], [-12, 15], [-17, 11]], "#cdbb94", { w: 1, shade: 2.6, rim: 1.1, seed, inside: (z) => checks(z, -20, 2, 20, 30) });
  // the back of the head: ears, hair to the nape
  for (const a of [-1, 1]) paint(q, oval(a * 8.4, -7.6, 1.8, 2.9, 7), SKIN, { w: 0.8, shade: a > 0 ? 1.4 : 0.4, rim: a < 0 ? 0.8 : 0 });
  paint(q, [[-5, 2], [-8, -4], [-8.8, -11], [-6, -17.6], [0, -20], [6, -17.6], [8.8, -11], [8, -4], [5, 2], [0, 3.2]], k === 4 ? "#6b5c54" : HAIR, { w: 0.9, shade: 0, rim: 1.4, seed, inside: (z) => { for (const u of [-6, -3, 0, 3, 6]) pen(z, [[u * 0.5, -19], [u * 1.2, -9], [u * 0.7, 2]], 0.8, "rgba(170,124,98,.4)", u); } });
  if (kind === 0) { paint(q, [[-4.6, -5], [-1, -9], [4, -7.6], [5, -3], [1.4, 0], [-3.4, -0.6]], k === 6 ? HAIR : "#382a26", { w: 1, shade: 1.6, rim: 1 }); pen(q, [[-7, -3.4], [0, -4.6], [7.4, -5.4]], 1.4, DUSK.woodHi); }   // a bun with a wooden pin
  if (kind === 1) paint(q, [[-24, -5], [-24, -5], [-12, -14], [0, -26], [0, -26], [12, -14], [24, -5], [24, -5], [12, -2.2], [-12, -2.2]], "#c2a369", { w: 1.3, shade: 8, rim: 1.7, seed, inside: (z) => {
    for (const u of [0.28, 0.5, 0.72, 0.9]) pen(z, [[-24 * u, -4 - 21 * (1 - u)], [0, -1 - 22 * (1 - u)], [24 * u, -4 - 21 * (1 - u)]], 0.9, "rgba(92,60,34,.6)", u * 9);
    for (const u of [-18, -11, -4, 4, 11, 18]) pen(z, [[0, -25], [u * 0.5, -14], [u, -2]], 0.6, "rgba(92,60,34,.42)", u);
  } });
}
