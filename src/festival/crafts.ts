// What the festival's craft dialogs show (games.ts): the bánh chưng from the lá dong to the tied cake, the scholar's
// brush and ink, the flower market's branch, vase and basket, the lanterns of the postcard. Painted with
// ../game/inkwork.ts over the plates of ../game/dusk.ts; every rule, hit area and word is in games.ts and rules.ts.
import { DISPLAY, DUSK, blossom, words } from "../game/dusk.ts";
import { type C2, type P, bough, dab, dry, mulberry, nib, oval, paint, pen, rough, smooth, stamp, trace } from "../game/inkwork.ts";
import type { P2 } from "./kits.ts";
import { partName } from "./rules.ts";
import type { LanternState } from "./save.ts";

const SHADOW = "rgba(40,28,54,.4)", FLAT = { w: 0, shade: 0, rim: 0 } as const;

// ============================================================ strokes the player draws
/** The player's strokes as a brush leaves them: `width` px, thick and thin. */
export function strokes(g: C2, ink: P2[][], W: number, H: number, color: string, width: number) {
  for (const s of ink) {
    const line: P[] = [];
    for (const [x, y] of s) { const p: P = [x * W, y * H], q = line[line.length - 1]; if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) > 3) line.push(p); }
    if (line.length > 1) nib(g, line, width, color, 3);
  }
}
/** The guide to trace: short chalk dabs along the way. */
export function chalkGuide(g: C2, pts: P2[], W: number, H: number, color: string, width: number) {
  let left = 0;
  g.fillStyle = color;
  for (let i = 1; i < pts.length; i++) {
    const ax = pts[i - 1][0] * W, ay = pts[i - 1][1] * H, dx = pts[i][0] * W - ax, dy = pts[i][1] * H - ay, L = Math.hypot(dx, dy), a = Math.atan2(dy, dx);
    let d = left;
    for (; d < L; d += 13) { g.beginPath(); g.ellipse(ax + dx * d / L, ay + dy * d / L, 4, width * 0.42, a, 0, Math.PI * 2); g.fill(); }
    left = d - L;
  }
}

// ============================================================ bánh chưng (a 360 × 360 canvas)
const LEAF = "#587044", LEAF_DK = "#41573a", UNDER = "#8a9660", LAT = "#cdb67c";
/** One lá dong lying along x, its middle at the origin: a long blade, a pale midrib, side veins, a torn, curled edge. */
function dongLeaf(q: C2, L: number, wide: number, color: string, seed: number, turn: number) {
  const sun = -2.55 - turn;
  const r = mulberry(seed), top: P[] = [], low: P[] = [], half = L / 2, n = 11;
  for (let i = 0; i <= n; i++) {
    const u = i / n, x = -half + L * u, w = wide * Math.pow(Math.sin(Math.PI * Math.min(0.985, 0.045 + u * 0.95)), 0.55);
    top.push([x, -w + (r() - 0.5) * 5]); low.push([x, w + (r() - 0.5) * 5]);
  }
  const tear = 3 + Math.floor(r() * 5), tx = top[tear][0], ty = top[tear][1];   // a split along a vein
  const edge: P[] = [...top.slice(0, tear), [tx - 3, ty], [tx - 3, ty], [tx + 5, ty + wide * 0.34], [tx + 5, ty + wide * 0.34], [tx + 7, ty + 1], [tx + 7, ty + 1], ...top.slice(tear + 1), [half + 7, 0], [half + 7, 0], ...low.reverse()];
  dab(q, 5 * Math.cos(turn) + 8 * Math.sin(turn), 8 * Math.cos(turn) - 5 * Math.sin(turn), half, wide, "rgba(36,26,48,.26)");
  bough(q, [[-half + 6, 0], [-half - 9, 2], [-half - 22, 6]], [2.4, 2, 1.8], "#76824e", { w: 1, shade: 1.2, rim: 0.6, sun });
  paint(q, edge, color, { w: 1.35, shade: 6, rim: 1.5, sun, seed, inside: (z) => {
    z.fillStyle = "rgba(34,40,34,.2)"; z.fillRect(-half - 10, 0, L + 30, wide + 12);   // the blade falls away below its rib
    for (let i = 0; i < 26; i++) {   // the veins bend away toward the tip
      const x = -half + L * (i + 0.5) / 26, lean = 16 + 10 * r();
      for (const s of [-1, 1]) pen(z, [[x - 6, 0], [x + lean * 0.5, s * wide * 0.5], [x + lean, s * wide * 1.05]], i % 3 ? 0.65 : 1.1, i % 2 ? "rgba(190,200,136,.42)" : "rgba(30,42,32,.42)", i);
    }
    dry(z, -half, -wide, L, wide * 1.7, seed, 16, "rgba(226,222,150,.36)", 0.1);
    for (let i = 0; i < 5; i++) dab(z, -half + L * r(), (r() - 0.5) * wide * 1.5, 1.6 + r() * 2.6, 1 + r() * 1.4, "rgba(120,92,48,.5)", r() * 3);
    pen(z, [[-half, 0], [-half * 0.3, 1.5], [half * 0.4, -1], [half + 6, 0]], 4.6, "#a9b277", 2); pen(z, [[-half, 1.6], [0, 2.8], [half + 6, 1]], 1.2, "rgba(40,44,30,.65)", 4);
  } });
  const cx = half * 0.42, cy = wide * 0.88;   // a corner curled over, its pale underside up
  paint(q, [[cx - 26, cy + 3], [cx - 26, cy + 3], [cx - 8, cy - 9], [cx + 16, cy - 8], [cx + 34, cy], [cx + 34, cy], [cx + 10, cy + 3]], UNDER, { w: 1.1, shade: 2.4, rim: 1.2, sun, seed: seed + 1, inside: (z) => { for (const u of [-14, -2, 10, 20]) pen(z, [[cx + u, cy - 10], [cx + u - 4, cy - 2], [cx + u - 6, cy + 5]], 0.7, "rgba(60,70,44,.55)", u); } });
}
/** A split bamboo tie (lạt) from a to b. */
function lat(q: C2, a: P, b: P, seed: number, w = 3.1) {
  const mx = (a[0] + b[0]) / 2 + Math.sin(seed * 2.3) * 2, my = (a[1] + b[1]) / 2 + Math.cos(seed * 1.7) * 2;
  bough(q, [a, [mx, my], b], [w * 0.92, w, w * 0.9], LAT, { w: 1, shade: 1.5, rim: 0.8, seed, inside: (z) => { for (const d of [-0.9, 0.9]) pen(z, [[a[0] + d, a[1] + d], [mx + d, my + d], [b[0] + d, b[1] + d]], 0.55, "rgba(96,70,38,.55)", d); } });
}
/** The mat ready for wrapping: the ties laid crosswise under everything. */
export function wrapMat(g: C2) {
  stamp(g, "wrapMat", 0, 0, 360, 360, (q) => {
    for (const [a, b, s] of [[[130, 22], [134, 342], 1], [[226, 18], [228, 338], 2], [[20, 132], [344, 128], 3], [[16, 230], [340, 226], 4]] as [P, P, number][]) {
      pen(q, [[a[0] + 4, a[1] + 5], [(a[0] + b[0]) / 2 + 4, (a[1] + b[1]) / 2 + 5], [b[0] + 4, b[1] + 5]], 7, "rgba(36,26,48,.3)", s); lat(q, a, b, s);
    }
  });
}
const patch = (k: number, seed: number, j = 7): P[] => {   // a heaped, roughly square bed of food, k from the canvas's edge
  const a = 360 * k, w = 360 - 2 * a, r = mulberry(seed), out: P[] = [];
  for (let i = 0; i < 24; i++) { const u = (i % 6) / 6, s = Math.floor(i / 6), c = Math.min(u, 1 - u) < 0.1 ? 7 : 0, d = (r() - 0.5) * j + c; out.push(s === 0 ? [a + w * u + c, a + d] : s === 1 ? [a + w - d, a + w * u + c] : s === 2 ? [a + w - w * u - c, a + w - d] : [a + d, a + w - w * u - c]); }
  return out;
};
/** The layer `i` of the cake (WRAP_ORDER): two pairs of leaves crosswise, then rice, beans, pork, beans, rice. */
export function wrapLayer(g: C2, item: "la" | "gao" | "dau" | "thit", i: number) {
  stamp(g, `wrap${i}`, 0, 0, 360, 360, (q) => {
    const k = 0.16 + i * 0.035, a = 360 * k, w = 360 - 2 * a, r = mulberry(i * 7 + 5);
    if (item === "la") {
      for (const s of [-1, 1]) { q.save(); q.translate(180, 180); const turn = (i ? Math.PI / 2 : 0) + (s > 0 ? Math.PI : 0) + s * 0.025; q.rotate(turn); q.translate(0, s > 0 ? -47 : -45); dongLeaf(q, 292, 58, i ? LEAF : LEAF_DK, i * 4 + s + 3, turn); q.restore(); }
      return;
    }
    const bed = patch(k, i + 2);
    paint(q, bed.map(([x, y]) => [x + 4, y + 6] as P), "rgba(36,26,48,.36)", FLAT);
    if (item === "thit") {   // slices of belly pork: skin, fat, lean, pepper
      const at: [number, number, number][] = [[-30, -34, 0.16], [32, -30, -0.2], [-34, 30, -0.12], [30, 34, 0.22], [0, 1, 0.5]];
      at.forEach(([x, y, turn], n) => {
        q.save(); q.translate(180 + x, 180 + y); q.rotate(turn);
        paint(q, rough(-31, -17, 62, 34, n + 4, 4), "#e6cba8", { w: 1.2, shade: 4, rim: 1.3, seed: n, inside: (z) => {
          for (const [v, h, c] of [[-15, 5.5, "#b9694e"], [-5.5, 6, "#c27a5c"], [6, 7, "#ae5a45"]] as const) z.fill((z.fillStyle = c, trace(smooth([[-34, v - h * 0.3], [-12, v - h * 0.7], [10, v - h * 0.2], [34, v - h * 0.6], [34, v + h * 0.5], [12, v + h * 0.8], [-10, v + h * 0.3], [-34, v + h * 0.7]]))));
          z.fillStyle = "#9b6a40"; z.fillRect(-34, 13.6, 68, 6);
          dry(z, -30, -16, 58, 30, n + 2, 8, "rgba(255,236,206,.5)", 0.06);
          for (let m = 0; m < 16; m++) dab(z, -28 + r() * 56, -14 + r() * 26, 0.7 + r() * 0.5, 0.7, "rgba(36,24,24,.8)");
        } });
        q.restore();
      });
      return;
    }
    const rice = item === "gao";
    paint(q, bed, rice ? "#dccfae" : "#c4933c", { w: 1.1, shade: 8, rim: 1.6, seed: i, inside: (z) => {
      const N = Math.round(w * w / (rice ? 26 : 34)), tone = rice ? ["#f3e8cb", "#fbf4de", "#e6d9b8", "#cbbd9d"] : ["#deb052", "#eac36a", "#cf9c40", "#a97428"];
      for (let n = 0; n < N; n++) {   // grain over grain, each with its own small shadow
        const x = a - 6 + r() * (w + 12), y = a - 6 + r() * (w + 12), turn = r() * 3.14, L = rice ? 3.4 + r() * 1 : 2 + r() * 1.3, W = rice ? 1.15 : 1.5 + r() * 0.5, lit = 1 - (x + y - 2 * a) / (2 * w);
        dab(z, x + 0.7, y + 1, L, W, rice ? "rgba(96,78,88,.34)" : "rgba(98,58,34,.36)", turn);
        dab(z, x, y, L, W, tone[Math.min(3, Math.floor(r() * 2.2 + (1 - lit) * 1.7))], turn);
      }
      dry(z, a, a, w, w, i + 9, 9, "rgba(255,248,220,.3)", 0.2);
    } });
    for (let n = 0; n < 12; n++) { const s = Math.floor(r() * 4), u = a + r() * w, o = a - 5 - r() * 6, x = s === 0 ? o : s === 1 ? 360 - o : u, y = s === 2 ? o : s === 3 ? 360 - o : u; dab(q, x + 0.6, y + 0.9, rice ? 3.4 : 1.9, 1.3, "rgba(40,30,40,.4)", n); dab(q, x, y, rice ? 3.4 : 1.9, rice ? 1.2 : 1.6, rice ? "#f3e8cb" : "#deb052", n); }   // a few strays
  });
}
/** The four sides' leaves folded to the middle one after another, `done` 0..1. */
export function wrapFolds(g: C2, done: number) {
  for (let i = 0; i < 4; i++) {
    const k = Math.max(0, Math.min(1, done * 4 - i));
    if (k <= 0.02) continue;
    g.save(); g.translate(180, 180); g.rotate(i * Math.PI / 2); g.translate(0, -112); g.scale(1, k);
    stamp(g, `fold${i}`, -118, -8, 236, 136, (q) => fold(q, i));
    g.restore();
  }
}
function fold(q: C2, i: number) {
  const turn = -2.55 - i * Math.PI / 2, tip = i % 2 ? 58 : 118, flap: P[] = [[-112, 0], [-112, 0], [0, -2], [112, 0], [112, 0], [tip * 0.72, 64], [tip * 0.38, 113], [tip * 0.38, 113], [0, 117], [-tip * 0.38, 113], [-tip * 0.38, 113], [-tip * 0.72, 64]];
  paint(q, flap.map(([x, y]) => [x, y + 5] as P), "rgba(30,24,40,.3)", FLAT);
  paint(q, flap, i % 2 ? "#647c4a" : LEAF, { w: 1.4, shade: 5, rim: 1.6, sun: turn, seed: i, inside: (z) => {
    for (let n = 0; n < 24; n++) { const x = -112 + n * 9.6; pen(z, [[x, -4], [x * 0.94 + 2, 54], [x * 0.86 + 3, 122]], n % 3 ? 0.7 : 1.3, n % 2 ? "rgba(196,204,140,.4)" : "rgba(30,42,32,.42)", n); }
    pen(z, [[-114, 38], [0, 34], [114, 40]], 4, "rgba(169,178,119,.85)", i); pen(z, [[-114, 40.4], [0, 36.4], [114, 42]], 0.9, "rgba(40,44,30,.6)", i);
    dry(z, -108, 2, 210, 108, i + 3, 12, "rgba(226,222,150,.34)", 0.04);
  } });
}
/** The parcel, folded square; `ties` pairs of lạt round it (0 none, 1 the upright pair, 2 all four, knotted). */
export function wrapParcel(g: C2, ties: number) {
  stamp(g, "parcelShadow", 40, 40, 300, 300, (q) => paint(q, rough(76, 80, 230, 230, 3, 3), "rgba(36,26,48,.46)", FLAT));
  wrapFolds(g, 1);
  if (ties < 1) return;
  stamp(g, `parcel${ties}`, 40, 40, 280, 280, (q) => {
    const X = [137, 223];
    const cast = (a: P, b: P) => pen(q, [[a[0] + 2.4, a[1] + 3], [(a[0] + b[0]) / 2 + 2.4, (a[1] + b[1]) / 2 + 3], [b[0] + 2.4, b[1] + 3]], 7, "rgba(28,24,38,.4)", 2);
    X.forEach((x, i) => { cast([x, 66], [x, 294]); lat(q, [x, 65], [x + 1, 295], i + 1, 3.4); });
    if (ties < 2) return;
    X.forEach((y, i) => { cast([66, y], [294, y]); lat(q, [65, y], [295, y + 1], i + 5, 3.4); });
    paint(q, rough(158, 160, 44, 40, 4, 1.6), DUSK.son, { raw: true, w: 1.1, shade: 3.4, rim: 1.2, inside: (z) => dry(z, 158, 160, 44, 40, 6, 7, "rgba(240,150,100,.36)", 0.1) });   // the red paper of a Tết gift
    blossom(q, 180, 180, 11, "#e2b13f", 1);
    for (const x of X) for (const y of X) {   // each crossing twisted and tucked, its ends left long
      bough(q, [[x, y], [x + 9, y - 7], [x + 13, y - 16]], [2.2, 1.9, 1.5], LAT, { w: 0.9, shade: 0.9, rim: 0.6 }); bough(q, [[x, y], [x + 11, y + 1], [x + 19, y - 3]], [2.2, 1.8, 1.4], "#bda468", { w: 0.9, shade: 0.9, rim: 0.6 });
      paint(q, oval(x + 1, y, 5.4, 4.6, 8), LAT, { w: 1.1, shade: 1.8, rim: 0.9, seed: x + y }); pen(q, [[x - 3, y - 1.6], [x + 1, y + 0.6], [x + 4.6, y - 1]], 0.8, "rgba(80,56,32,.8)");
    }
  });
}

// ============================================================ the scholar's word (a 420 × 320 sheet)
const SUMI = "#1c1413";
/** The word in the scholar's hand: full ink, the hairs of the brush showing where it ran dry. */
export function writtenWord(g: C2, text: string, x: number, y: number) {
  g.save(); g.translate(x, y);
  stamp(g, `word-${text}`, -190, -76, 380, 152, (q) => {
    q.font = `italic 800 96px ${DISPLAY}`; q.textAlign = "center"; q.textBaseline = "middle"; q.lineJoin = "round";
    q.strokeStyle = SUMI; q.lineWidth = 1.6; q.strokeText(text, 0, 0); q.fillStyle = SUMI; q.fillText(text, 0, 0);
    q.globalCompositeOperation = "destination-out";
    dry(q, -180, -60, 360, 118, text.length + 4, 26, "rgba(0,0,0,.5)", -0.08);
    q.globalCompositeOperation = "source-over";
    const w = q.measureText(text).width / 2;   // a few specks thrown off the last stroke
    for (const [dx, dy, r] of [[9, 26, 2], [15, 18, 1.2], [13, 33, 0.9], [22, 27, 0.8]]) dab(q, w + dx, dy, r, r * 0.8, SUMI, dx);
  });
  g.restore();
}
/** The inkstone and the resting place of the brush, in the sheet's lower right corner. */
export function inkstone(g: C2, x: number, y: number) {
  g.save(); g.translate(x, y);
  stamp(g, "inkstone", -40, -24, 84, 52, (q) => {
    paint(q, [[-28, 6], [0, 3], [36, 6], [38, 16], [8, 20], [-24, 17]], SHADOW, FLAT);
    paint(q, [[-31, -4], [-22, -14], [2, -17], [24, -13], [32, -2], [27, 11], [4, 16], [-22, 12]], "#4a4148", { w: 1.4, shade: 4, rim: 1.6, inside: (z) => dry(z, -30, -15, 56, 28, 5, 8, "rgba(214,196,190,.3)", 0.1) });
    paint(q, [[-22, -3], [-14, -10], [4, -12], [20, -8], [24, 0], [18, 7], [2, 10], [-16, 7]], "#171113", { w: 1, shade: 0, rim: 0 });
    pen(q, [[-15, -5], [-2, -8.4], [12, -6.4]], 1.3, "rgba(196,170,170,.5)");
  });
  g.restore();
}
/** The brush held over the paper, its tip at (x, y). */
export function writingBrush(g: C2, x: number, y: number, tilt: number) {
  g.save(); g.translate(x, y); g.rotate(0.9 + tilt);
  stamp(g, "butLong", -12, -128, 24, 132, (q) => {
    paint(q, [[-3, -36], [3, -36], [3.4, -78], [2.7, -122], [0, -124], [-2.7, -122], [-3.4, -78]], "#b08a50", { w: 1.2, shade: 2.2, rim: 1 });
    for (const v of [-104, -74, -48]) pen(q, [[-3.4, v], [0, v + 1.2], [3.4, v]], 1.2, DUSK.woodDk, v);
    pen(q, [[-2, -120], [2, -120]], 2.4, DUSK.son);
    paint(q, [[-4.2, -38], [4.2, -38], [4.6, -28], [-4.6, -28]], DUSK.sonDk, { w: 1, shade: 1.6, rim: 0.7 });
    paint(q, [[-4.4, -28], [4.4, -28], [6, -18], [3.6, -8], [0, 1], [0, 1], [-3.6, -8], [-6, -18]], "#d8c6a2", { w: 1, shade: 2, rim: 0.8, inside: (z) => { z.fillStyle = SUMI; z.fill(trace(smooth([[-8, -16], [-3, -13], [1, -17], [8, -14], [8, 6], [-8, 6]]))); for (const u of [-3, 0, 3]) pen(z, [[u, -27], [u * 1.3, -18], [u * 0.4, -4]], 0.6, "rgba(60,40,32,.6)", u); } });
  });
  g.restore();
}

// ============================================================ the flower market (a 420 × 340 canvas)
/** The bare branch standing in the vase: old bark, knots, twigs; its six places are BRANCH_SPOTS (rules.ts). */
export function branch(g: C2) {
  stamp(g, "flowerBranch", 50, 40, 320, 240, (q) => {
    const bark = "#5c4032", twig = (pts: P[], w: number[], seed: number) => bough(q, pts, w, bark, { w: 1.1, shade: Math.min(3, w[0] * 0.7), rim: 0.9, seed });
    twig([[151, 150], [148, 124], [156, 100], [153, 82]], [2.6, 1.9, 1.3, 0.7], 2); twig([[197, 123], [212, 144], [235, 163], [250, 184]], [2.9, 2.3, 1.8, 0.7], 3);
    twig([[238, 111], [250, 88], [252, 66]], [2.4, 1.6, 0.7], 4); twig([[279, 102], [298, 120], [315, 136], [332, 154]], [2.6, 2.1, 1.6, 0.7], 5); twig([[109, 192], [92, 172], [86, 150]], [2.6, 1.7, 0.7], 6);
    bough(q, [[86, 272], [92, 232], [109, 191], [128, 168], [152, 150], [174, 132], [197, 122], [238, 111], [278, 102], [318, 108], [350, 98]], [6.8, 6.4, 6, 5.2, 4.8, 4.4, 4, 3.4, 2.8, 1.9, 0.8], bark, { w: 1.4, shade: 4, rim: 1.5, inside: (z) => {
      const r = mulberry(5);
      for (let i = 0; i < 60; i++) { const u = r(), x = 84 + u * 230, y = 268 - Math.pow(u, 0.42) * 168 + (r() - 0.5) * 16; pen(z, [[x, y], [x + 5, y - 3 + r() * 2], [x + 11, y - 5]], 0.9, i % 2 ? "rgba(26,16,18,.6)" : "rgba(196,150,110,.5)", i); }
      for (const [x, y] of [[97, 222], [133, 164], [186, 126], [256, 107]]) { dab(z, x, y, 3, 2.2, "rgba(26,16,18,.65)", -0.7); pen(z, [[x - 4, y + 2], [x, y - 3.4], [x + 5, y - 1]], 0.8, "rgba(214,168,124,.7)", x); }
    } });
    // small shut buds and new leaves at the twigs' ends
    for (const [x, y, a] of [[153, 80, -1.6], [156, 101, -0.4], [252, 64, -1.5], [251, 84, -0.2], [86, 148, -1.8], [91, 170, 2.8], [351, 97, -0.3], [251, 185, 0.9], [333, 155, 0.8], [174, 131, -2]]) {
      q.save(); q.translate(x, y); q.rotate(a);
      if ((x + y) % 2) paint(q, [[0, 0], [0, 0], [5, -2.6], [12, -0.6], [12, -0.6], [5, 2.2]], "#8c7a42", { w: 0.7, shade: 0.8, rim: 0.5 }); else paint(q, [[-1, 0], [2, -2.4], [6, 0], [6, 0], [2, 2.4]], "#9a6250", { w: 0.7, shade: 0.8, rim: 0.5 });
      q.restore();
    }
  });
}
/** A swelling bud where a blossom goes. */
export function bud(g: C2, x: number, y: number) {
  g.save(); g.translate(x, y);
  stamp(g, "bud", -10, -12, 20, 24, (q) => {
    paint(q, [[0, -9], [0, -9], [4.6, -3.6], [5, 2.4], [0, 6.4], [-5, 2.4], [-4.6, -3.6]], "#b9b866", { w: 1.15, shade: 2.2, rim: 1, inside: (z) => { pen(z, [[0, -9], [-1.4, -2], [0, 6]], 0.8, "rgba(74,74,40,.7)"); pen(z, [[1.6, -7], [2.8, -1], [1.8, 5]], 0.7, "rgba(74,74,40,.5)"); } });
    paint(q, [[-5, 2.6], [-2, 1.6], [0, 4], [2, 1.6], [5, 2.6], [2.6, 7], [0, 8], [-2.6, 7]], "#6d5a38", { w: 0.8, shade: 1, rim: 0.5 });
  });
  g.restore();
}
/** The vase of the river kilns: blue slip over stoneware, a painted band, a bare foot. */
export function vase(g: C2) {
  stamp(g, "vase", 36, 228, 150, 112, (q) => {
    paint(q, [[56, 327], [84, 321], [150, 321], [178, 325], [142, 332], [84, 334]], SHADOW, FLAT);
    paint(q, [[69, 238], [69, 238], [72, 250], [56, 264], [47, 283], [49, 304], [62, 328], [62, 328], [84, 331], [106, 328], [106, 328], [119, 304], [121, 283], [112, 264], [96, 250], [99, 238], [99, 238], [84, 240.4]], "#415a7c", { w: 1.5, shade: 11, rim: 2, seed: 4, inside: (z) => {
      z.fillStyle = "#a27a54"; z.fill(trace(smooth([[40, 318], [58, 315], [70, 319], [84, 314], [98, 319], [110, 315], [128, 319], [128, 340], [40, 340]])));
      pen(z, [[44, 318], [58, 315], [70, 319], [84, 314], [98, 319], [110, 315], [124, 318]], 1, "rgba(30,24,34,.65)");
      z.fillStyle = "rgba(226,214,186,.86)"; z.fill(trace(smooth([[40, 276], [84, 281], [128, 276], [128, 300], [84, 306], [40, 300]])));
      for (const [y, d] of [[278.6, 4.6], [299, 5]]) pen(z, [[42, y], [84, y + d], [126, y]], 1.2, "#2f4468", y);
      for (const x of [59, 84, 109]) { const y = 293 - Math.abs(x - 84) * 0.09; for (const a of [-1.1, -0.55, 0, 0.55, 1.1]) pen(z, [[x, y + 5], [x + Math.sin(a) * 6, y - Math.cos(a) * 3 + 1], [x + Math.sin(a) * 9, y - Math.cos(a) * 8]], 1.8, "#2f4468", a); pen(z, [[x + 8, y + 5], [x + 13, y + 1], [x + 17, y + 4]], 1, "#2f4468", x); }   // lotus, drawn with a loaded brush
      dry(z, 48, 252, 56, 64, 8, 12, "rgba(222,214,206,.42)", 0.2); pen(z, [[58, 268], [52, 284], [55, 303]], 2.4, "rgba(240,228,206,.55)");
    } });
    paint(q, [[68, 237], [84, 233.6], [100, 237], [84, 241.4]], "#1f2434", { w: 1.3, shade: 0, rim: 1 });
  });
}
/** The basket of cut blossoms by the vase; (x, y) is where a drag starts. `kinds` are the colours heaped in it. */
export function flowerBasket(g: C2, x: number, y: number, kinds: readonly string[]) {
  g.save(); g.translate(x, y);
  stamp(g, "basketBack", -64, -30, 136, 68, (q) => {
    paint(q, [[-46, 27], [0, 23], [58, 24], [68, 28], [40, 33], [-10, 34]], SHADOW, FLAT);
    paint(q, oval(0, -5, 53, 15, 18), "#a78350", { w: 1.3, shade: 2, rim: 1.4 }); paint(q, oval(0, -4, 47, 11.4, 18), "#3e2b26", { w: 0.9, shade: 0, rim: 0 });
  });
  // the heap: a back row, then a front one
  [[-34, -9], [-17, -14], [1, -16], [19, -14], [35, -9], [-26, -2], [-8, -5], [10, -5], [27, -2]].forEach(([dx, dy], i) => blossom(g, dx, dy, 13.4, kinds[i % kinds.length], i % 4));
  stamp(g, "basketFront", -60, -10, 120, 46, (q) => {
    paint(q, [[-53, -4], [-53, -4], [-34, 5], [0, 9], [34, 5], [53, -4], [53, -4], [46, 16], [37, 28], [37, 28], [0, 31], [-37, 28], [-37, 28], [-46, 16]], "#98743f", { w: 1.4, shade: 7, rim: 1.6, inside: (z) => {
      for (let j = 0; j < 7; j++) for (let k = -9; k <= 9; k++) { const cx = k * 6.4 + (j % 2 ? 3.2 : 0), cy = -2 + j * 5 + 11 - Math.pow(cx / 53, 2) * 11; pen(z, [[cx - 3, cy], [cx, cy - 1.2], [cx + 3, cy]], 2.6, (j + k) % 2 ? "rgba(214,176,112,.75)" : "rgba(74,46,30,.55)", k + j); }
      for (let k = -8; k <= 8; k++) pen(z, [[k * 6.6, -4], [k * 6, 14], [k * 5, 32]], 0.7, "rgba(50,30,24,.6)", k);
    } });
    for (const [w, c] of [[4.6, "#4e3426"], [2.8, "#b99258"]] as const) pen(q, [[-52, -4], [-34, 5], [0, 9], [34, 5], [52, -4]], w, c, 2);
    for (let k = -7; k <= 7; k++) { const u = k * 7, v = 9 - Math.pow(u / 53, 2) * 13; pen(q, [[u - 1.4, v - 2.4], [u + 1.4, v + 2.4]], 1, "#4e3426", k); }
  });
  g.restore();
}

// ============================================================ the lanterns
const LIGHT_COLOR: Record<string, string> = { "light.candle": "#ffc860", "light.firefly": "#c6e88a", "light.star": "#d6e2f0" };
/** Draws a lantern (2D) from its parts, centred at (x, y), about 2r wide: paper over bamboo ribs, lit from inside. */
export function drawLantern2D(g: CanvasRenderingContext2D, l: LanternState, x: number, y: number, r: number, gold: string[] = []) {
  const flame = LIGHT_COLOR[l.light] ?? "#ffc860", trim = gold.includes(l.frame) ? DUSK.gold : "#7d2a22", f = l.frame, u = r / 60;
  const S = (pts: (readonly [number, number])[]): P[] => pts.map(([a, b]) => [a * 60, b * 60] as const);
  g.save(); g.translate(x, y); g.scale(u, u); g.lineCap = g.lineJoin = "round";
  const glow = g.createRadialGradient(0, -8, 4, 0, -8, 100);
  glow.addColorStop(0, flame); glow.addColorStop(1, "rgba(0,0,0,0)");
  g.save(); g.globalAlpha *= 0.42; g.fillStyle = glow; g.fillRect(-100, -108, 200, 200); g.restore();
  // its light lying broken on the water
  for (let i = 0; i < 7; i++) { g.save(); g.globalAlpha *= 0.5 - i * 0.06; const w = 46 - i * 5, yy = 50 + i * 7, sx = Math.sin(i * 2.2) * 6; pen(g, [[sx - w, yy], [sx, yy + 1], [sx + w, yy - 0.4]], 3.4 - i * 0.3, flame, i); g.restore(); }
  const lit = (z: C2, cx: number, cy: number, rr: number, k = 0.85) => { const q = z.createRadialGradient(cx, cy, 2, cx, cy, rr); q.addColorStop(0, flame); q.addColorStop(1, "rgba(255,170,90,0)"); z.save(); z.globalAlpha *= k; z.fillStyle = q; z.fillRect(cx - rr, cy - rr, rr * 2, rr * 2); z.restore(); };
  const paper = (pts: P[], color: string, seed: number, cx = 0, cy = -4, rr = 52, inside?: (z: C2) => void) => paint(g, pts, color, { w: 1.4, shade: 5, rim: 1.6, seed, inside: (z) => {
    lit(z, cx, cy, rr); dry(z, -84, -60, 168, 110, seed + 3, 16, "rgba(255,240,206,.28)", 0.3); inside?.(z);
  } });
  const rib = (pts: P[], w = 1.9) => { pen(g, pts, w + 1.3, "rgba(43,29,26,.75)", 2); pen(g, pts, w, "#c39a5c", 3); };
  const tassel = (tx: number, ty: number, L = 24) => {
    pen(g, [[tx, ty], [tx + 0.6, ty + 5], [tx, ty + 8]], 1.4, "#7d2a22"); paint(g, oval(tx, ty + 9.6, 2.8, 2.6, 7), DUSK.gold, { w: 0.9, shade: 1, rim: 0.6 });
    for (const d of [-3.4, -1.7, 0, 1.7, 3.4]) pen(g, [[tx + d * 0.3, ty + 12], [tx + d * 0.8, ty + 12 + L * 0.5], [tx + d, ty + 12 + L - Math.abs(d)]], 1.7, d % 3.4 ? "#a93a2c" : "#c9583e", d);
  };
  if (f === "frame.star") {   // the ông sao: five points of paper on crossed laths, in a paper-fringed hoop
    nib(g, smooth(oval(0, 0, 57, 53, 26)), 4.4, "rgba(43,29,26,.8)", 1, true); nib(g, smooth(oval(0, 0, 57, 53, 26)), 2.8, "#c39a5c", 2, true);
    for (let k = 0; k < 40; k++) { const a = k / 40 * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); pen(g, [[c * 57, s * 53], [c * 61, s * 57 + 0.6], [c * 64.5, s * 60.5]], 3, k % 2 ? trim : DUSK.gold, k); }
    const star = S(Array.from({ length: 10 }, (_, k) => { const a = -Math.PI / 2 + k * Math.PI / 5, d = k % 2 ? 0.41 : 0.94; return [Math.cos(a) * d, Math.sin(a) * d * 0.94] as const; }));
    paint(g, star, "#b8432f", { raw: true, w: 1.6, shade: 4, rim: 1.6, inside: (z) => {
      for (let k = 0; k < 5; k++) { const [p, q] = [star[k * 2], star[k * 2 + 1]]; z.fillStyle = "rgba(112,30,30,.42)"; z.fill(trace([[0, 0], p, q])); }   // each point folded along its lath
      lit(z, 0, 0, 44, 0.95); dry(z, -56, -54, 112, 104, 5, 15, "rgba(255,226,170,.32)", 0.5);
    } });
    for (let k = 0; k < 5; k++) { const p = star[k * 2]; rib([[0, 0], [p[0] * 0.5 + 0.5, p[1] * 0.5], [p[0] * 0.97, p[1] * 0.97]]); }
    paint(g, oval(0, 0, 8, 8, 10), DUSK.gold, { w: 1.1, shade: 2, rim: 1 });
    tassel(-34, 44, 18); tassel(34, 44, 18);
  } else if (f === "frame.carp") {
    paper(S([[0.7, -0.05], [0.95, -0.2], [1.38, -0.5], [1.38, -0.5], [1.22, -0.14], [1.16, 0.02], [1.24, 0.18], [1.36, 0.46], [1.36, 0.46], [0.94, 0.2]]), "#a93a2c", 2, 40, 0, 40, (z) => { for (const v of [-0.34, -0.12, 0.12, 0.32]) pen(z, S([[0.75, v * 0.2], [1, v * 0.8], [1.34, v * 1.25]]), 1, "rgba(70,24,26,.6)", v); });
    paper(S([[-0.1, -0.44], [0.06, -0.86], [0.06, -0.86], [0.34, -0.72], [0.52, -0.52], [0.52, -0.52], [0.44, -0.3]]), "#a93a2c", 4, 8, -30, 30);
    paper(S([[-1, 0.04], [-0.86, -0.2], [-0.52, -0.42], [-0.06, -0.52], [0.42, -0.4], [0.84, -0.12], [0.88, 0.1], [0.5, 0.34], [0, 0.5], [-0.5, 0.42], [-0.86, 0.22]]), "#cc6a36", 5, 4, -2, 58, (z) => {
      z.strokeStyle = "rgba(110,40,28,.6)"; z.lineWidth = 1.1;
      for (let c = 0; c < 8; c++) for (let v = -4; v <= 4; v++) { z.beginPath(); z.arc(-14 + c * 9 + (v % 2 ? 4.5 : 0), v * 7, 5.6, 1.9, 4.4); z.stroke(); }
    });
    for (const a of [-0.28, 0.06, 0.4]) rib(S([[a, -0.5 + Math.abs(a) * 0.24], [a + 0.1, 0], [a, 0.48 - Math.abs(a) * 0.3]]), 1.5);
    pen(g, S([[-0.44, -0.42], [-0.32, 0], [-0.44, 0.4]]), 3, trim, 2);
    paint(g, S([[-0.12, 0.2], [-0.12, 0.2], [0.14, 0.34], [0.12, 0.6], [0.12, 0.6], [-0.14, 0.48]]), "#a93a2c", { w: 1.2, shade: 2, rim: 1 });
    paint(g, oval(-41, -6, 5.4, 5.4, 9), DUSK.cream, { w: 1.2, shade: 1, rim: 0 }); dab(g, -42, -6, 2.5, 2.7, DUSK.ink);
    pen(g, S([[-0.99, 0.06], [-0.88, 0.12], [-0.76, 0.08]]), 1.6); pen(g, S([[-0.92, 0.14], [-1.04, 0.28], [-1.02, 0.42]]), 1.4, trim);
    tassel(0, 31, 16);
  } else if (f === "frame.boat") {
    rib(S([[0, 0.1], [0.01, -0.5], [0, -1.04]]), 2.6);
    paper(S([[0.05, -0.96], [0.05, -0.96], [0.42, -0.66], [0.72, -0.12], [0.72, -0.12], [0.4, -0.06], [0.05, -0.08], [0.05, -0.08]]), "#dcc08a", 2, 14, -20, 46);
    paper(S([[-0.05, -0.86], [-0.05, -0.86], [-0.05, -0.1], [-0.05, -0.1], [-0.52, -0.12], [-0.52, -0.12], [-0.3, -0.5]]), "#c98a4a", 3, -10, -16, 40);
    for (const v of [-0.66, -0.42, -0.2]) rib(S([[0.05, v - 0.04], [0.3 + (v + 0.66) * 0.5, v], [0.46 + (v + 0.66) * 0.56, v + 0.04]]), 1.2);
    paper(S([[-1.18, -0.2], [-1.18, -0.2], [-0.7, 0.02], [0, 0.07], [0.7, 0.02], [1.18, -0.22], [1.18, -0.22], [0.96, 0.24], [0.6, 0.5], [0, 0.56], [-0.6, 0.5], [-0.96, 0.24]]), "#9a4a34", 5, 0, 14, 62, (z) => { for (const v of [0.18, 0.32, 0.45]) pen(z, S([[-1.1, v - 0.18], [0, v + 0.06], [1.1, v - 0.18]]), 1.3, "rgba(60,26,24,.6)", v); });
    pen(g, S([[-1.16, -0.18], [-0.7, 0.03], [0, 0.08], [0.7, 0.03], [1.16, -0.2]]), 4, trim, 2);
    for (const a of [-0.6, -0.2, 0.2, 0.6]) rib(S([[a, 0.06], [a * 0.96, 0.3], [a * 0.86, 0.52]]), 1.3);
    paint(g, oval(-56, 0, 4.2, 4.2, 9), DUSK.cream, { w: 1.1, shade: 1, rim: 0 }); dab(g, -57, 0, 1.9, 2, DUSK.ink);   // the eye painted on a boat's bow
    paint(g, S([[0.02, -1.04], [0.24, -0.98], [0.42, -1.04], [0.3, -0.93], [0.4, -0.84], [0.2, -0.88], [0.02, -0.86]]), "#a93a2c", { w: 1, shade: 1.4, rim: 0.7 });
  } else if (f === "frame.lion") {   // the lân's head: brow, horn, round eyes, a beard of cut paper
    for (let k = -6; k <= 6; k++) pen(g, [[k * 6.4, 22], [k * 7.2, 38], [k * 7.8 + 1, 50 - Math.abs(k) * 1.6]], 6, k % 2 ? DUSK.cream : "#d9a24a", k);
    for (const s of [-1, 1]) paper(S([[s * 0.7, -0.4], [s * 0.94, -0.84], [s * 0.94, -0.84], [s * 1.16, -0.44], [s * 0.98, -0.12]]), "#cf7a3a", 3 + s, s * 50, -26, 26);
    paper(S([[-0.98, -0.02], [-0.88, -0.44], [-0.5, -0.74], [0, -0.82], [0.5, -0.74], [0.88, -0.44], [0.98, -0.02], [0.8, 0.36], [0.4, 0.52], [0, 0.54], [-0.4, 0.52], [-0.8, 0.36]]), "#b03c2c", 6, 0, -4, 60);
    paint(g, S([[-0.12, -0.74], [-0.1, -0.94], [0.02, -1.14], [0.02, -1.14], [0.12, -0.92], [0.12, -0.74]]), DUSK.gold, { w: 1.2, shade: 2, rim: 1 });
    for (const a of [-0.66, 0, 0.66]) rib(S([[a * 0.7, -0.74], [a, -0.56], [a * 1.12, -0.36]]), 1.4);
    for (const s of [-1, 1]) {
      paint(g, S([[s * 0.1, -0.24], [s * 0.36, -0.5], [s * 0.76, -0.44], [s * 0.76, -0.44], [s * 0.52, -0.28], [s * 0.3, -0.24]]), DUSK.gold, { w: 1.2, shade: 1.6, rim: 1 });
      paint(g, oval(s * 24, -5, 11.6, 10.6, 11), DUSK.cream, { w: 1.4, shade: 2, rim: 0 }); dab(g, s * 23, -4, 5.2, 5.4, DUSK.ink); nib(g, smooth(oval(s * 24, -5, 14.6, 13.4, 12)), 1.7, trim, s, true);
      pen(g, S([[s * 0.72, 0.1], [s * 0.84, 0.02], [s * 0.8, 0.18]]), 2.4, DUSK.gold);
    }
    paint(g, S([[-0.14, 0.04], [0, -0.04], [0.14, 0.04], [0.18, 0.16], [0, 0.22], [-0.18, 0.16]]), DUSK.gold, { w: 1.2, shade: 1.6, rim: 1 });
    paint(g, S([[-0.54, 0.24], [0, 0.32], [0.54, 0.24], [0.36, 0.46], [0, 0.5], [-0.36, 0.46]]), "#3d1c1e", { w: 1.3, shade: 0, rim: 0 });
    for (let k = -3; k <= 3; k++) paint(g, [[k * 7.4 - 3, 18.4 - Math.abs(k) * 0.9], [k * 7.4 + 3, 18.4 - Math.abs(k) * 0.9], [k * 7.4 + 2.4, 23.6 - Math.abs(k)], [k * 7.4 - 2.4, 23.6 - Math.abs(k)]], DUSK.cream, { raw: true, w: 0.7, shade: 0.8, rim: 0 });
  } else {   // the lotus: a leaf under it, back petals, then front ones
    paint(g, S([[-1.1, 0.42], [-0.5, 0.26], [0.4, 0.26], [1.1, 0.4], [0.72, 0.6], [0, 0.66], [-0.76, 0.6]]), "#5d7044", { w: 1.3, shade: 4, rim: 1.4, inside: (z) => { for (let k = -5; k <= 5; k++) pen(z, [[0, 22], [k * 8, 28], [k * 14, 40]], 0.8, "rgba(190,200,136,.5)", k); } });
    const petal = (a: number, L: number, w: number, color: string, seed: number, by: number) => { g.save(); g.translate(Math.sin(a) * 9, by); g.rotate(a); paint(g, [[0, 2], [-w * 0.8, -L * 0.3], [-w, -L * 0.58], [-w * 0.4, -L * 0.88], [0, -L], [0, -L], [w * 0.4, -L * 0.88], [w, -L * 0.58], [w * 0.8, -L * 0.3]], color, { w: 1.3, shade: 2.6, rim: 1.4, sun: -2.55 - a, seed, inside: (z) => {
      lit(z, 0, -L * 0.12, L * 0.82, 0.8); for (const v of [-0.55, 0, 0.55]) pen(z, [[v * w * 0.4, 0], [v * w * 1.1, -L * 0.5], [v * w * 0.2, -L * 0.94]], 0.8, "rgba(140,54,70,.5)", v);
    } }); g.restore(); };
    for (const a of [-1.28, 1.28, -0.86, 0.86, -0.43, 0.43, 0]) petal(a, 62 - Math.abs(a) * 4, 15, "#c9808a", a * 9, 26);
    for (const a of [-1.42, 1.42, -0.72, 0.72, 0]) petal(a, 44 - Math.abs(a) * 3, 14, "#dba29c", a * 7 + 3, 30);
    if (trim === DUSK.gold) pen(g, S([[-0.7, 0.42], [0, 0.56], [0.7, 0.42]]), 3.2, trim);
  }
  // the light itself, seen through the paper
  if (f !== "frame.star") { const fy = f === "frame.lotus" ? 4 : f === "frame.boat" ? -4 : f === "frame.lion" ? -36 : -8, fx = f === "frame.boat" ? 26 : f === "frame.lion" ? 0 : 6; dab(g, fx, fy, 7, 11, "rgba(255,236,190,.34)"); paint(g, [[fx, fy - 11], [fx, fy - 11], [fx + 3.6, fy - 2], [fx + 2.4, fy + 4], [fx - 2.4, fy + 4], [fx - 3.4, fy - 2]], flame, { w: 0, shade: 0, rim: 0 }); dab(g, fx, fy + 0.6, 1.4, 2.6, "#fff6dc"); }
  g.restore();
  if (l.word) words(g, partName(l.word) ?? "", x, y + r * 0.95, Math.round(r * 0.36), DUSK.cream);
  if (l.offering) words(g, partName(l.offering) ?? "", x, y + r * 1.28, Math.round(r * 0.22), DUSK.cream);
}
/** The letter: a slip of dó paper pinned under a red cord, a mai blossom stamped at its foot. */
export function letterSlip(g: C2, x: number, y: number, w: number, h: number) {
  g.save(); g.translate(x, y);
  stamp(g, "letterSlip", -10, -20, w + 24, h + 36, (q) => {
    paint(q, rough(5, 7, w, h, 4, 2), "rgba(24,18,38,.42)", { raw: true, ...FLAT });
    paint(q, rough(0, 0, w, h, 4, 2.6), DUSK.paper, { raw: true, w: 1.3, shade: 5, rim: 0, inside: (z) => {
      dry(z, 0, 0, w, h, 3, 26, "rgba(168,126,76,.32)", 0.03); dry(z, 0, 0, w, h, 17, 18, "rgba(255,250,232,.65)", -0.05);
      const r = mulberry(9); for (let i = 0; i < 34; i++) { const a = r() * w, b = r() * h; pen(z, [[a, b], [a + 4, b + (r() - 0.5) * 5], [a + 9, b + (r() - 0.5) * 7]], 0.7, "rgba(132,92,54,.42)", i); }   // the bark's fibres
    } });
    nib(q, rough(7, 7, w - 14, h - 14, 6, 0.8), 1, "rgba(140,47,36,.62)", 2, true);
    pen(q, [[w / 2 - 36, 67], [w / 2, 68], [w / 2 + 36, 66.6]], 1.4, "rgba(140,47,36,.75)");
    pen(q, [[w / 2 - 20, -14], [w / 2 - 3, -1], [w / 2, 4]], 1.8, DUSK.son); pen(q, [[w / 2 + 20, -14], [w / 2 + 3, -1], [w / 2, 4]], 1.8, DUSK.sonDk); paint(q, oval(w / 2, 3, 4.4, 4.2, 9), DUSK.gold, { w: 1, shade: 1.6, rim: 0.8 });
    paint(q, rough(w / 2 - 13, h - 41, 26, 26, 5, 1.2), "#a93a2c", { raw: true, w: 0.9, shade: 0, rim: 0 }); blossom(q, w / 2, h - 28, 9, "#f6ead0", 2);
  });
  g.restore();
}
