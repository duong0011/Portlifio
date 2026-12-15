// A portrait turned into a firework drawing (A13's picture shell, festival/skyshow.ts): not the photo, its lines. On the
// CPU, once: the subject is found (the dark hair and the skin, the largest blobs near the middle, grown a little; the
// pale wall and background around them are left out), its lines are drawn out of the luminance (Sobel edges and a
// difference of Gaussians for the dark strokes: eyes, brows, the smile), and sparks are spread along them a set distance
// apart, with a sparse fill over the dark hair. The features (eyes, brows, the mouth) are drawn on their own, denser,
// with the face's sparks kept off them so dark space frames them. Each spark gets a kind the shader colours as a
// firework: warm gold for the face, pink-red for the lips, white for the eyes and brows, blue-violet for the hair,
// silver for the shoulders and dress.

/** What a spark draws (the shader's palette): */
export const SPARK = { face: 0, lips: 1, hair: 2, hairFill: 3, body: 4, eyes: 5 } as const;

export interface SparkArt {
  /** Sparks. */
  n: number;
  /** x, y per spark on the picture, -0.5..0.5, y up. */
  xy: Float32Array;
  /** SPARK kind per spark. */
  kind: Uint8Array;
  /** How strong its line is, 0.5..1.5 (brightness). */
  w: Float32Array;
}

/** Tuning: the subject (darkness of hair, colour of skin), the lines kept (percentiles of edge strength inside the
 *  subject and below it), how many sparks, never closer than minGap (of the picture). */
export const SPARK_ART = { hairDark: 0.55, skinSat: 0.12, grow: 0.035, target: 1950, fill: 2.6, minGap: 0.008,
  /** Each part's share of the sparks and the share of its strongest line pixels drawn from: the skin (face, neck,
   *  arms: its features are fainter, so more of them), the hair, the shoulders and dress; the rest fills the hair. */
  parts: { skin: [0.42, 0.85], hair: [0.32, 0.55], body: [0.14, 0.3] } as Record<"skin" | "hair" | "body", [number, number]>,
  /** Lips: this much redder than green, this saturated, not dark. */
  lips: { red: 1.45, sat: 0.26, light: 0.3 },
  /** The features (eyes, brows, the mouth): dark strokes this strong (DoG) inside the face, at least this far (of the
   *  picture) inside its outline; sparks along them this far apart (of the picture); and the face's own sparks kept
   *  this far (of the picture) off them, so dark space frames them. Strokes this near the lips draw the mouth; the
 *  eyes and brows are this far (of the picture) over the lips at least. */
  features: { dark: 0.1, inset: 0.02, spacing: 0.008, clear: 0.03, mouth: 0.07, above: 0.04, min: 6 },
  /** subjectWindow: this many times the head's width (its hair), from this far (of the picture) over its top, at
   *  least this much of the picture. */
  window: { wide: 1.6, above: 0.03, min: 0.5 } };

function blur(src: Float32Array, M: number, sigma: number) {
  const r = Math.max(1, Math.ceil(sigma * 2.5)), k: number[] = [];
  let sum = 0;
  for (let i = -r; i <= r; i++) { const v = Math.exp(-(i * i) / (2 * sigma * sigma)); k.push(v); sum += v; }
  for (let i = 0; i < k.length; i++) k[i] /= sum;
  const tmp = new Float32Array(src.length), out = new Float32Array(src.length);
  for (let y = 0; y < M; y++) for (let x = 0; x < M; x++) {
    let a = 0;
    for (let i = -r; i <= r; i++) a += src[y * M + Math.min(M - 1, Math.max(0, x + i))] * k[i + r];
    tmp[y * M + x] = a;
  }
  for (let y = 0; y < M; y++) for (let x = 0; x < M; x++) {
    let a = 0;
    for (let i = -r; i <= r; i++) a += tmp[Math.min(M - 1, Math.max(0, y + i)) * M + x] * k[i + r];
    out[y * M + x] = a;
  }
  return out;
}

/** A binary mask grown by r pixels (a square max filter, by running counts). */
function grow(m: Uint8Array, M: number, r: number) {
  const h = new Uint8Array(m.length), out = new Uint8Array(m.length);
  for (let y = 0; y < M; y++) {
    let c = 0;
    for (let x = -r; x < M; x++) {
      if (x + r < M && m[y * M + x + r]) c++;
      if (x - r - 1 >= 0 && m[y * M + x - r - 1]) c--;
      if (x >= 0) h[y * M + x] = c > 0 ? 1 : 0;
    }
  }
  for (let x = 0; x < M; x++) {
    let c = 0;
    for (let y = -r; y < M; y++) {
      if (y + r < M && h[(y + r) * M + x]) c++;
      if (y - r - 1 >= 0 && h[(y - r - 1) * M + x]) c--;
      if (y >= 0) out[y * M + x] = c > 0 ? 1 : 0;
    }
  }
  return out;
}

function percentile(vals: number[], p: number) {
  if (!vals.length) return Infinity;
  const s = vals.slice().sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(p * s.length))];
}

/** A small seeded random (mulberry32). */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** The subject of a square RGBA image M×M: the dark hair and the skin, the largest blobs near the middle (or, found
 *  nothing, a centred oval), and its box (pixels). */
function findSubject(rgba: ArrayLike<number>, M: number, o: typeof SPARK_ART) {
  const N = M * M;
  const L = new Float32Array(N), S = new Float32Array(N), red = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const r = rgba[i * 4] / 255, g = rgba[i * 4 + 1] / 255, b = rgba[i * 4 + 2] / 255;
    L[i] = 0.299 * r + 0.587 * g + 0.114 * b;
    S[i] = Math.max(r, g, b) - Math.min(r, g, b);
    red[i] = r / Math.max(0.05, g);
  }
  const L1 = blur(L, M, M / 256), L2 = blur(L, M, (M * 2.5) / 256);
  // ------------------------------------------------ the subject: hair and skin, the big blobs near the middle
  const hair = new Uint8Array(N), skin = new Uint8Array(N), seed = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    hair[i] = 1 - L1[i] > o.hairDark ? 1 : 0;
    const r = rgba[i * 4], g = rgba[i * 4 + 1], b = rgba[i * 4 + 2];
    skin[i] = S[i] > o.skinSat && r > g && g >= b * 0.9 && L1[i] > 0.3 ? 1 : 0;
    seed[i] = hair[i] || skin[i] ? 1 : 0;
  }
  const label = new Int32Array(N).fill(-1), core = new Uint8Array(N), queue = new Int32Array(N);
  for (let s = 0; s < N; s++) {
    if (!seed[s] || label[s] >= 0) continue;
    let head = 0, tail = 0, cx = 0, cy = 0;
    queue[tail++] = s; label[s] = s;
    while (head < tail) {
      const i = queue[head++], x = i % M, y = (i / M) | 0;
      cx += x; cy += y;
      for (const j of [x > 0 ? i - 1 : -1, x < M - 1 ? i + 1 : -1, y > 0 ? i - M : -1, y < M - 1 ? i + M : -1]) {
        if (j >= 0 && seed[j] && label[j] < 0) { label[j] = s; queue[tail++] = j; }
      }
    }
    cx /= tail * M; cy /= tail * M;
    if (tail >= N * 0.004 && cx > 0.15 && cx < 0.85 && cy > 0.1 && cy < 0.85) for (let k = 0; k < tail; k++) core[queue[k]] = 1;
  }
  let x0 = M, x1 = 0, y0 = M, y1 = 0, area = 0, mx = 0;
  for (let i = 0; i < N; i++) if (core[i]) { const x = i % M, y = (i / M) | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); area++; mx += x; }
  if (!area) {   // nothing found: a centred oval
    for (let i = 0; i < N; i++) { const x = (i % M) / M - 0.5, y = ((i / M) | 0) / M - 0.45; if (x * x / 0.09 + y * y / 0.16 < 1) core[i] = 1; }
    x0 = M * 0.2; x1 = M * 0.8; y0 = M * 0.05; y1 = M * 0.85; mx = M / 2; area = 1;
  } else mx /= area;
  return { L, L1, L2, S, red, hair, skin, core, x0, x1, y0, y1, mx };
}

/** Where to look in a portrait (fractions of its side, a square): the subject, head to shoulders and the top of the
 *  dress, filling the picture, so its face comes out as large as it can. */
export function subjectWindow(rgba: ArrayLike<number>, M: number): { x: number; y: number; size: number } {
  const { x0, x1, y0, mx } = findSubject(rgba, M, SPARK_ART), f = SPARK_ART.window;
  const size = Math.min(1, Math.max(f.min, ((x1 - x0) / M) * f.wide)), y = Math.max(0, Math.min(1 - size, y0 / M - f.above));
  return { x: Math.max(0, Math.min(1 - size, mx / M - size / 2)), y, size };
}

/** The spark drawing of a square RGBA image M×M (about 256 is plenty). */
export function sparkArt(rgba: ArrayLike<number>, M: number, opts: Partial<typeof SPARK_ART> = {}): SparkArt {
  const o = { ...SPARK_ART, ...opts }, N = M * M, rand = rng(1254);
  const { L1, L2, S, red, hair, skin, core, x0, x1, y0, y1, mx } = findSubject(rgba, M, o);
  const face = grow(core, M, Math.round(o.grow * M));
  // below the head: the shoulders and the dress, a trapezoid widening to the bottom
  const body = new Uint8Array(N), cyB = y0 + (y1 - y0) * 0.6, hw0 = (x1 - x0) * 0.45, hw1 = (x1 - x0) * 0.8;
  for (let y = Math.floor(cyB); y < M; y++) {
    const hw = hw0 + (hw1 - hw0) * ((y - cyB) / Math.max(1, M - cyB));
    for (let x = Math.max(0, Math.floor(mx - hw)); x <= Math.min(M - 1, Math.ceil(mx + hw)); x++) if (!face[y * M + x]) body[y * M + x] = 1;
  }
  // ------------------------------------------------ the lines: edges, and dark strokes
  const e = new Float32Array(N);
  for (let y = 1; y < M - 1; y++) for (let x = 1; x < M - 1; x++) {
    const i = y * M + x, a = (dx: number, dy: number) => L1[i + dy * M + dx];
    const gx = a(1, -1) + 2 * a(1, 0) + a(1, 1) - a(-1, -1) - 2 * a(-1, 0) - a(-1, 1);
    const gy = a(-1, 1) + 2 * a(0, 1) + a(1, 1) - a(-1, -1) - 2 * a(0, -1) - a(1, -1);
    e[i] = Math.max(Math.hypot(gx, gy) * 0.5, (L2[i] - L1[i]) * 4);
  }
  // the parts: skin (in the subject), the hair round it, the shoulders and dress below
  const skinCore = new Uint8Array(N);
  for (let i = 0; i < N; i++) skinCore[i] = skin[i] && core[i] ? 1 : 0;
  const skinR = grow(skinCore, M, 2);
  const part = new Uint8Array(N);   // 0 none, 1 skin, 2 hair, 3 body
  for (let i = 0; i < N; i++) part[i] = face[i] ? (skinR[i] ? 1 : 2) : body[i] ? 3 : 0;
  // lips: clearly redder than the skin round them (a 3×3 average), and not dark
  const lipAt = (i: number) => {
    let rr = 0, ss = 0, n = 0;
    const x = i % M, y = (i / M) | 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const j = Math.min(M - 1, Math.max(0, y + dy)) * M + Math.min(M - 1, Math.max(0, x + dx)); rr += red[j]; ss += S[j]; n++; }
    return rr / n > o.lips.red && ss / n > o.lips.sat && L1[i] > o.lips.light;
  };
  // the features: the dark strokes inside the face (its skin with the holes closed, kept off its outline), down to the
  // mouth; those near the lips draw the mouth, the rest the eyes and brows
  const erode = (m: Uint8Array, r: number) => {
    const inv = new Uint8Array(N);
    for (let i = 0; i < N; i++) inv[i] = m[i] ? 0 : 1;
    const g = grow(inv, M, r);
    for (let i = 0; i < N; i++) inv[i] = g[i] ? 0 : 1;
    return inv;
  };
  const F = o.features, closeR = Math.round(M * 0.025);
  const inner = erode(erode(grow(skinCore, M, closeR), closeR), Math.round(M * F.inset));
  let lx = 0, ly = 0, ln = 0, lyMax = -1;
  for (let i = 0; i < N; i++) if (inner[i] && lipAt(i)) { const y = (i / M) | 0; lx += i % M; ly += y; ln++; lyMax = Math.max(lyMax, y); }
  if (ln) { lx /= ln; ly /= ln; }
  const feat = new Uint8Array(N);   // 0 none, 1 eyes and brows, 2 the mouth
  const seen = new Uint8Array(N), comp: number[] = [];
  const strong = (i: number) => inner[i] && (L2[i] - L1[i]) * 4 > F.dark && (!ln || ((i / M) | 0) <= lyMax + M * 0.01);
  for (let s = 0; s < N; s++) {
    if (seen[s] || !strong(s)) continue;
    comp.length = 0; comp.push(s); seen[s] = 1;
    let cx = 0, cy = 0;
    for (let h = 0; h < comp.length; h++) {
      const i = comp[h], x = i % M, y = (i / M) | 0;
      cx += x; cy += y;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const X = x + dx, Y = y + dy, j = Y * M + X;
        if (X >= 0 && Y >= 0 && X < M && Y < M && !seen[j] && strong(j)) { seen[j] = 1; comp.push(j); }
      }
    }
    if (comp.length < F.min) continue;
    cx /= comp.length; cy /= comp.length;
    const mouth = ln > 0 && Math.hypot(cx - lx, cy - ly) < M * F.mouth;
    if (!mouth && ln && cy > ly - M * F.above) continue;   // under the eyes and not the mouth: a jaw or a shadow
    for (const i of comp) feat[i] = mouth ? 2 : 1;
  }
  for (let i = 0; i < N; i++) if (inner[i] && !feat[i] && ln && lipAt(i)) feat[i] = 2;
  const featM = new Uint8Array(N);
  for (let i = 0; i < N; i++) featM[i] = feat[i] ? 1 : 0;
  const clear = grow(featM, M, Math.max(1, Math.round(M * F.clear)));
  // sparks along each part's lines, a distance apart (found for its share), the strong lines first
  const place = (cand: number[], r: number, out?: number[]) => {
    const cell = Math.max(1, r), G = Math.ceil(M / cell), grid = new Map<number, number[]>();
    let n = 0;
    for (const i of cand) {
      const x = i % M, y = (i / M) | 0, gx = Math.floor(x / cell), gy = Math.floor(y / cell);
      let ok = true;
      for (let dy = -1; dy <= 1 && ok; dy++) for (let dx = -1; dx <= 1 && ok; dx++) {
        for (const j of grid.get((gy + dy) * G + gx + dx) ?? []) { const jx = j % M, jy = (j / M) | 0; if ((jx - x) ** 2 + (jy - y) ** 2 < r * r) { ok = false; break; } }
      }
      if (!ok) continue;
      const key = gy * G + gx; (grid.get(key) ?? grid.set(key, []).get(key)!).push(i);
      n++; out?.push(i);
    }
    return n;
  };
  const picked: number[] = [], thr = [0, 0, 0, 0];
  let spacing = 0, nFeat = 0;
  const features: number[] = [];
  (["skin", "hair", "body"] as const).forEach((name, k) => {
    const id = k + 1, [share, keep] = o.parts[name], vals: number[] = [];
    for (let i = 0; i < N; i++) if (part[i] === id) vals.push(e[i]);
    const t = Math.max(0.015, percentile(vals, 1 - keep));
    thr[id] = t;
    const cand: number[] = [];
    for (let i = 0; i < N; i++) if (part[i] === id && e[i] > t) cand.push(i);
    cand.sort((a, b) => e[b] - e[a]);
    /** The spacing that puts about `want` sparks on `c` (never closer than o.minGap of the picture). */
    const spaced = (c: number[], want: number) => {
      let lo = M * o.minGap, hi = M * 0.05;
      for (let it = 0; it < 14; it++) { const r = (lo + hi) / 2; if (place(c, r) > want) lo = r; else hi = r; }
      return hi;
    };
    let hi = spaced(cand, o.target * share);
    if (id === 1) {
      // the features first, their sparks closer together than the face's, the darkest strokes first; then the face's
      // own sparks, kept off them
      const fc: number[] = [];
      for (let i = 0; i < N; i++) if (feat[i]) fc.push(i);
      fc.sort((a, b) => (L2[b] - L1[b]) - (L2[a] - L1[a]));
      nFeat = place(fc, M * F.spacing, features);
      const off = cand.filter((i) => !clear[i]);
      cand.length = 0; cand.push(...off);
      hi = spaced(cand, o.target * share - nFeat);
    }
    place(cand, hi, picked);
    if (name === "hair") spacing = hi;
  });
  spacing ||= M * 0.012;
  // a sparse fill over the dark hair
  const fill: number[] = [], step = spacing * o.fill;
  for (let y = 0; y < M; y += step) for (let x = 0; x < M; x += step) {
    const px = Math.min(M - 1, Math.round(x + (rand() - 0.5) * step)), py = Math.min(M - 1, Math.round(y + (rand() - 0.5) * step));
    const i = py * M + px;
    if (hair[i] && part[i] === 2 && rand() < 0.7) fill.push(i);
  }
  // ------------------------------------------------ out
  const n = features.length + picked.length + fill.length, xy = new Float32Array(n * 2), kind = new Uint8Array(n), w = new Float32Array(n);
  const put = (k: number, i: number, kd: number, wt: number, jit = 0.5) => {
    const j = (rand() - 0.5) * spacing * jit;
    xy[k * 2] = ((i % M) + 0.5 + j) / M - 0.5;
    xy[k * 2 + 1] = 0.5 - (((i / M) | 0) + 0.5 + (rand() - 0.5) * spacing * jit) / M;
    kind[k] = kd; w[k] = wt;
  };
  picked.forEach((i, k) => {
    const kd = part[i] === 3 ? SPARK.body : part[i] === 1 ? (lipAt(i) ? SPARK.lips : SPARK.face) : SPARK.hair;
    put(k, i, kd, Math.max(0.5, Math.min(1.5, (e[i] / thr[part[i]]) * 0.6)));
  });
  fill.forEach((i, k) => put(picked.length + k, i, SPARK.hairFill, 0.6));
  features.forEach((i, k) => put(picked.length + fill.length + k, i, feat[i] === 2 ? SPARK.lips : SPARK.eyes, 1.5, 0.15));
  return { n, xy, kind, w };
}
