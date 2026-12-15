// A portrait turned into a firework drawing (A13's picture shell, festival/skyshow.ts). The lines come from a clean
// line-art of the portrait (white strokes on black, drawn over the photo and aligned to it), not from the photo itself:
// on the CPU, once, the strokes are thresholded, thinned to a one-pixel skeleton (Zhang-Suen), and the skeleton walked
// stroke by stroke with a spark every couple of pixels (a tiny jitter only, so the lines stay crisp). The photo only
// says what each spark draws, from its colour round the point: dark is hair, skin tone the face, red the lips, the dark
// strokes inside the face the eyes and brows, near white below the face the dress. The shader colours them as a
// firework: warm gold-white for the face, pink-red for the lips, white-hot for the eyes and brows, blue-violet and
// silver for the hair, soft white for the dress.

/** What a spark draws (the shader's palette): */
export const SPARK = { face: 0, lips: 1, hair: 2, hairLight: 3, dress: 4, eyes: 5 } as const;

export interface SparkArt {
  /** Sparks. */
  n: number;
  /** x, y per spark on the picture, -0.5..0.5, y up. */
  xy: Float32Array;
  /** SPARK kind per spark. */
  kind: Uint8Array;
  /** How bright, 0..1.5. */
  w: Float32Array;
  /** The sparks' spacing along the strokes (of the picture's side). */
  step: number;
  /** The drawing's bounds on the picture (-0.5..0.5, y up). */
  box: { x0: number; x1: number; y0: number; y1: number };
}

/** Tuning: a stroke is brighter than `stroke` (0..1); about `target` sparks, `step` px apart (at least, at most; at
 *  the line-art's own size, 1024), jittered at most `jitter` px. The photo's colour round each point (a square `look`
 *  of the photo's side across): hair darker than `dark`; skin this saturated and lit; lips this much redder than
 *  green; dress this pale. The face is the skin with its holes closed (`close`), kept `inset` inside its outline; the
 *  eyes and brows are its dark strokes `eyesOver` to `eyesBand` (of the side) over the lips (over the nose, under the
 *  hairline); the features'
 *  sparks no nearer than `featureGap` px. */
export const SPARK_ART = { stroke: 0.5, target: 8500, step: [1.8, 3] as [number, number], jitter: 0.5,
  look: 0.007, dark: 0.3, skin: { sat: 0.12, light: 0.3 }, lips: { red: 1.45, sat: 0.26, light: 0.3 }, pale: 0.72,
  close: 0.025, inset: 0.012, eyesOver: 0.045, eyesBand: 0.15, featureGap: 3,
  /** Brightness: the lines, the features (eyes, brows, lips). */
  w: { line: 0.85, feature: 0.95 } };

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
const shrink = (m: Uint8Array, M: number, r: number) => {
  const inv = new Uint8Array(m.length);
  for (let i = 0; i < m.length; i++) inv[i] = m[i] ? 0 : 1;
  const g = grow(inv, M, r);
  for (let i = 0; i < m.length; i++) inv[i] = g[i] ? 0 : 1;
  return inv;
};

/** A small seeded random (mulberry32). */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** The strokes of a white-on-black line-art (RGBA, M×M): 1 where brighter than `level` (the border left clear). */
export function strokes(rgba: ArrayLike<number>, M: number, level = SPARK_ART.stroke) {
  const m = new Uint8Array(M * M), t = level * 255 * 3;
  for (let y = 1; y < M - 1; y++) for (let x = 1; x < M - 1; x++) {
    const i = y * M + x;
    if (rgba[i * 4] + rgba[i * 4 + 1] + rgba[i * 4 + 2] > t) m[i] = 1;
  }
  return m;
}

/** A mask thinned to its one-pixel skeleton (Zhang-Suen). */
export function thin(mask: Uint8Array, M: number) {
  const a = mask.slice();
  let cand: number[] = [];
  for (let i = 0; i < a.length; i++) if (a[i]) cand.push(i);
  const del: number[] = [];
  for (let changed = true; changed;) {
    changed = false;
    for (let pass = 0; pass < 2; pass++) {
      del.length = 0;
      for (const i of cand) {
        if (!a[i]) continue;
        const p2 = a[i - M], p3 = a[i - M + 1], p4 = a[i + 1], p5 = a[i + M + 1], p6 = a[i + M], p7 = a[i + M - 1], p8 = a[i - 1], p9 = a[i - M - 1];
        const b = p2 + p3 + p4 + p5 + p6 + p7 + p8 + p9;
        if (b < 2 || b > 6) continue;
        const t = (+(!p2 && p3)) + (+(!p3 && p4)) + (+(!p4 && p5)) + (+(!p5 && p6)) + (+(!p6 && p7)) + (+(!p7 && p8)) + (+(!p8 && p9)) + (+(!p9 && p2));
        if (t !== 1) continue;
        if (pass === 0 ? p2 * p4 * p6 || p4 * p6 * p8 : p2 * p4 * p8 || p2 * p6 * p8) continue;
        del.push(i);
      }
      for (const i of del) a[i] = 0;
      if (del.length) changed = true;
    }
    cand = cand.filter((i) => a[i]);
  }
  return a;
}

/** Points along a skeleton (M×M), stroke by stroke from their ends, `step` px apart and never nearer than most of it
 *  to one another (where strokes meet). Pixel centres, x right, y down. */
export function alongSkeleton(skel: Uint8Array, M: number, step: number) {
  const N = M * M, seen = new Uint8Array(N), out: number[] = [];
  const near = [-M, 1, M, -1, -M + 1, M + 1, M - 1, -M - 1];   // straight neighbours first
  const deg = (i: number) => { let d = 0; for (const o of near) d += skel[i + o]; return d; };
  // a grid of the points so far, for the spacing where strokes meet
  const cell = Math.max(1, Math.ceil(step)), G = Math.ceil(M / cell), grid = new Map<number, number[]>(), min2 = (step * 0.75) ** 2;
  const free = (x: number, y: number) => {
    const gx = Math.floor(x / cell), gy = Math.floor(y / cell);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) for (const k of grid.get((gy + dy) * G + gx + dx) ?? []) {
      if ((out[k] - x) ** 2 + (out[k + 1] - y) ** 2 < min2) return false;
    }
    return true;
  };
  const put = (x: number, y: number) => {
    const key = Math.floor(y / cell) * G + Math.floor(x / cell);
    (grid.get(key) ?? grid.set(key, []).get(key)!).push(out.length);
    out.push(x, y);
  };
  const starts: number[] = [];
  for (let i = 0; i < N; i++) if (skel[i] && deg(i) === 1) starts.push(i);
  for (let i = 0; i < N; i++) if (skel[i]) starts.push(i);   // then whatever is left: loops
  const stack: number[] = [];
  for (const s of starts) {
    if (seen[s]) continue;
    stack.length = 0; stack.push(s);
    let prev = -1, acc = step;
    while (stack.length) {
      const i = stack.pop()!;
      if (seen[i]) continue;
      seen[i] = 1;
      const x = i % M, y = (i / M) | 0;
      // along the stroke: count the way walked; a jump back to a branch starts the count again
      if (prev >= 0) {
        const dx = Math.abs(x - (prev % M)), dy = Math.abs(y - ((prev / M) | 0));
        acc += dx <= 1 && dy <= 1 ? Math.hypot(dx, dy) : step;
      }
      prev = i;
      if (acc >= step && free(x + 0.5, y + 0.5)) { put(x + 0.5, y + 0.5); acc = 0; }
      for (let k = near.length - 1; k >= 0; k--) { const j = i + near[k]; if (skel[j] && !seen[j]) stack.push(j); }
    }
  }
  return out;
}

/** The face as the line-art draws it (M×M strokes): the region round (sx, sy) (0..1) that its contour closes (and,
 *  where the drawing leaves it open, the hair round it: `hair`, M×M, from the photo), found by flooding from there with
 *  the strokes thickened (1, 2, ... px) till the flood stays inside; `interior` is that with
 *  the islands in it (eyes, brows, nose, lips) and the notches round them (`notch` of the side across) filled, `all`
 *  that grown over the contour itself, `bottom` its chin
 *  (0..1). Null if no closed face is found. */
export function faceArea(mask: Uint8Array, M: number, sx: number, sy: number, hair?: Uint8Array, notch = 0.03) {
  const N = M * M, queue = new Int32Array(N);
  const flood = (free: (i: number) => boolean, seeds: number[]) => {
    const out = new Uint8Array(N);
    let tail = 0;
    for (const s of seeds) if (free(s) && !out[s]) { out[s] = 1; queue[tail++] = s; }
    for (let head = 0; head < tail; head++) {
      const i = queue[head], x = i % M, y = (i / M) | 0;
      for (const j of [x > 0 ? i - 1 : -1, x < M - 1 ? i + 1 : -1, y > 0 ? i - M : -1, y < M - 1 ? i + M : -1]) if (j >= 0 && !out[j] && free(j)) { out[j] = 1; queue[tail++] = j; }
    }
    return { out, area: tail };
  };
  for (let r = 1; r <= 8; r++) {
    const blocked = grow(mask, M, r);
    if (hair) for (let i = 0; i < N; i++) blocked[i] |= hair[i];
    // the seed: the free pixel nearest (sx, sy)
    let seed = -1, best = Infinity;
    const X = Math.round(sx * M), Y = Math.round(sy * M), S = Math.round(M * 0.03);
    for (let dy = -S; dy <= S; dy++) for (let dx = -S; dx <= S; dx++) {
      const x = X + dx, y = Y + dy, i = y * M + x;
      if (x > 0 && y > 0 && x < M - 1 && y < M - 1 && !blocked[i] && dx * dx + dy * dy < best) { best = dx * dx + dy * dy; seed = i; }
    }
    if (seed < 0) continue;
    const { out: region, area } = flood((i) => !blocked[i], [seed]);
    if (area > N * 0.12 || area < N * 0.004) continue;   // leaked out of the face (or caught in a small island)
    // its holes (what the outside can't reach): the islands drawn inside the face
    const border: number[] = [];
    for (let k = 0; k < M; k++) border.push(k, N - 1 - k, k * M, k * M + M - 1);
    const { out: outside } = flood((i) => !region[i], border);
    // and the notches the outline leaves round an eye or the mouth near it (closed over by a disc of `notch`)
    const cr = Math.round(M * notch), closed = shrink(grow(region, M, cr), M, cr);
    const interior = new Uint8Array(N);
    let bottom = 0;
    for (let i = 0; i < N; i++) { interior[i] = outside[i] && !closed[i] ? 0 : 1; if (region[i]) bottom = Math.max(bottom, (i / M) | 0); }
    return { interior, all: grow(interior, M, r + 3), bottom: bottom / M, r };
  }
  return null;
}

/** What the photo shows round each point: the parts of the portrait, as SPARK kinds. The photo is RGBA P×P, the points
 *  x, y in 0..1 of it (y down). With the line-art's strokes (M×M), the face is the one its contour closes (faceArea):
 *  strokes outside it over the chin are hair whatever the photo's colour there. */
export function classify(photo: ArrayLike<number>, P: number, pts: ArrayLike<number>, o = SPARK_ART, rand = rng(7), lines?: { mask: Uint8Array; M: number }) {
  const N = P * P, L = new Float32Array(N), skin = new Uint8Array(N), lip = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    const r = photo[i * 4] / 255, g = photo[i * 4 + 1] / 255, b = photo[i * 4 + 2] / 255;
    L[i] = 0.299 * r + 0.587 * g + 0.114 * b;
    const s = Math.max(r, g, b) - Math.min(r, g, b);
    skin[i] = s > o.skin.sat && r > g && g >= b * 0.9 && L[i] > o.skin.light ? 1 : 0;
    lip[i] = r / Math.max(0.05, g) > o.lips.red && s > o.lips.sat && L[i] > o.lips.light ? 1 : 0;
  }
  // the skin's big blobs (face, neck, arms), holes closed (eyes, brows, the mouth inside), kept off the outline
  const label = new Int32Array(N).fill(-1), queue = new Int32Array(N), big = new Uint8Array(N);
  for (let s = 0; s < N; s++) {
    if (!skin[s] || label[s] >= 0) continue;
    let head = 0, tail = 0;
    queue[tail++] = s; label[s] = s;
    while (head < tail) {
      const i = queue[head++], x = i % P, y = (i / P) | 0;
      for (const j of [x > 0 ? i - 1 : -1, x < P - 1 ? i + 1 : -1, y > 0 ? i - P : -1, y < P - 1 ? i + P : -1]) {
        if (j >= 0 && skin[j] && label[j] < 0) { label[j] = s; queue[tail++] = j; }
      }
    }
    if (tail >= N * 0.003) for (let k = 0; k < tail; k++) big[queue[k]] = 1;
  }
  const cr = Math.max(1, Math.round(P * o.close));
  const inner = shrink(shrink(grow(big, P, cr), P, cr), P, Math.max(1, Math.round(P * o.inset)));
  // the lips (inside the face): where the mouth is, so the eyes and brows are the dark strokes over it
  let lx = 0, ly = 0, ln = 0, top = P;
  for (let i = 0; i < N; i++) if (inner[i]) { top = Math.min(top, (i / P) | 0); if (lip[i]) { lx += i % P; ly += (i / P) | 0; ln++; } }
  if (ln) { lx /= ln; ly /= ln; }
  // the face's bottom (its chin): the inner face's lowest row near the mouth's column, else a guess
  let chin = ln ? ly + P * 0.06 : top + P * 0.25;
  if (ln) for (let y = Math.round(ly); y < P; y++) { const i = y * P + Math.round(lx); if (inner[i]) chin = y; else if (y > ly + P * 0.02) break; }
  // the face the line-art closes, flooded from over the mouth (the nose)
  let face: ReturnType<typeof faceArea> = null;
  if (lines && ln) {
    // the hair: the photo's large dark blobs (not the eyes or brows)
    const dark = new Uint8Array(N), bigDark = new Uint8Array(N), lab = new Int32Array(N).fill(-1);
    for (let i = 0; i < N; i++) dark[i] = L[i] < o.dark ? 1 : 0;
    for (let s0 = 0; s0 < N; s0++) {
      if (!dark[s0] || lab[s0] >= 0) continue;
      let head = 0, tail = 0;
      queue[tail++] = s0; lab[s0] = s0;
      while (head < tail) {
        const i = queue[head++], x = i % P, y = (i / P) | 0;
        for (const j of [x > 0 ? i - 1 : -1, x < P - 1 ? i + 1 : -1, y > 0 ? i - P : -1, y < P - 1 ? i + P : -1]) if (j >= 0 && dark[j] && lab[j] < 0) { lab[j] = s0; queue[tail++] = j; }
      }
      if (tail >= N * 0.01) for (let k = 0; k < tail; k++) bigDark[queue[k]] = 1;
    }
    const LM = lines.M, hair = new Uint8Array(LM * LM);
    for (let y = 0; y < LM; y++) for (let x = 0; x < LM; x++) hair[y * LM + x] = bigDark[Math.floor((y * P) / LM) * P + Math.floor((x * P) / LM)];
    face = faceArea(lines.mask, LM, lx / P, (ly - P * o.eyesOver) / P, hair);
  }
  if (face) chin = face.bottom * P;
  const at = (m: Uint8Array, k: number) => m[Math.min(lines!.M - 1, Math.floor(pts[k * 2 + 1] * lines!.M)) * lines!.M + Math.min(lines!.M - 1, Math.floor(pts[k * 2] * lines!.M))] === 1;
  const R = Math.max(1, Math.round((P * o.look) / 2)), kinds = new Uint8Array(pts.length / 2);
  for (let k = 0; k < kinds.length; k++) {
    const px = Math.min(P - 1, Math.max(0, Math.floor(pts[k * 2] * P))), py = Math.min(P - 1, Math.max(0, Math.floor(pts[k * 2 + 1] * P)));
    let n = 0, dark = 0, sk = 0, red = 0, pale = 0, minL = 1;
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
      const x = px + dx, y = py + dy;
      if (x < 0 || y < 0 || x >= P || y >= P) continue;
      const i = y * P + x;
      n++; minL = Math.min(minL, L[i]);
      if (L[i] < o.dark) dark++;
      if (skin[i]) sk++;
      if (lip[i]) red++;
      if (L[i] > o.pale && !skin[i]) pale++;
    }
    dark /= n; sk /= n; red /= n; pale /= n;
    const inside = face ? at(face.interior, k) : inner[py * P + px] === 1, inFace = face ? at(face.all, k) : inside;
    let kd: number;
    if (inside && red > 0.2 && ln && Math.abs(py - ly) < P * 0.05) kd = SPARK.lips;
    else if (inside && (!ln || (py < ly - P * o.eyesOver && py > ly - P * o.eyesBand)) && (dark > 0.15 || minL < o.dark + 0.08)) kd = SPARK.eyes;
    else if (inFace) kd = SPARK.face;
    else if (face && py < chin) kd = SPARK.hair;   // outside the face's contour, over its chin: hair
    else if (dark >= 0.45) kd = SPARK.hair;
    else if (sk >= 0.3) kd = SPARK.face;
    else if (py > chin && pale >= 0.3) kd = SPARK.dress;
    else if (dark >= 0.2) kd = SPARK.hair;
    else kd = py > chin ? SPARK.dress : SPARK.hair;   // over the chin and not skin: the hair's outline
    if (kd === SPARK.hair && rand() < 0.3) kd = SPARK.hairLight;
    kinds[k] = kd;
  }
  return kinds;
}

/** The spark drawing: the line-art (RGBA M×M, white strokes on black; 1024 or so) walked into sparks, each coloured
 *  by the photo (RGBA P×P, the same framing; 512 or so). */
export function sparkArt(lines: ArrayLike<number>, M: number, photo: ArrayLike<number>, P: number, opts: Partial<typeof SPARK_ART> = {}): SparkArt {
  const o = { ...SPARK_ART, ...opts }, rand = rng(1254), s = M / 1024;
  const mask = strokes(lines, M, o.stroke), skel = thin(mask, M);
  let len = 0;
  for (let i = 0; i < skel.length; i++) len += skel[i];
  const step = Math.min(o.step[1] * s, Math.max(o.step[0] * s, len / o.target));
  const pts = alongSkeleton(skel, M, step), n = pts.length / 2;
  const xy = new Float32Array(n * 2), at = new Float32Array(n * 2);
  let x0 = 1, x1 = -1, y0 = 1, y1 = -1;
  for (let k = 0; k < n; k++) {
    const x = pts[k * 2] + (rand() - 0.5) * o.jitter * 1.4 * s, y = pts[k * 2 + 1] + (rand() - 0.5) * o.jitter * 1.4 * s;
    at[k * 2] = x / M; at[k * 2 + 1] = y / M;
    xy[k * 2] = x / M - 0.5; xy[k * 2 + 1] = 0.5 - y / M;
    x0 = Math.min(x0, xy[k * 2]); x1 = Math.max(x1, xy[k * 2]); y0 = Math.min(y0, xy[k * 2 + 1]); y1 = Math.max(y1, xy[k * 2 + 1]);
  }
  const kind = classify(photo, P, at, o, rng(7), { mask, M });
  // the features' strokes lie close together (an eye's lids, lashes and pupil): their sparks no nearer than
  // featureGap, so they don't pile up into a white blot
  const keep = new Uint8Array(n).fill(1), fg = o.featureGap * s, cell = Math.ceil(fg), grid = new Map<number, number[]>(), G = Math.ceil(M / cell) + 1;
  for (let k = 0; k < n; k++) {
    if (kind[k] !== SPARK.eyes && kind[k] !== SPARK.lips) continue;
    const x = pts[k * 2], y = pts[k * 2 + 1], gx = Math.floor(x / cell), gy = Math.floor(y / cell);
    let ok = true;
    for (let dy = -1; dy <= 1 && ok; dy++) for (let dx = -1; dx <= 1 && ok; dx++) for (const j of grid.get((gy + dy) * G + gx + dx) ?? []) if ((pts[j * 2] - x) ** 2 + (pts[j * 2 + 1] - y) ** 2 < fg * fg) { ok = false; break; }
    if (ok) (grid.get(gy * G + gx) ?? grid.set(gy * G + gx, []).get(gy * G + gx)!).push(k); else keep[k] = 0;
  }
  const m = keep.reduce((a, v) => a + v, 0), xy2 = new Float32Array(m * 2), kind2 = new Uint8Array(m), w2 = new Float32Array(m);
  for (let k = 0, j = 0; k < n; k++) if (keep[k]) {
    xy2[j * 2] = xy[k * 2]; xy2[j * 2 + 1] = xy[k * 2 + 1]; kind2[j] = kind[k];
    w2[j] = kind[k] === SPARK.eyes || kind[k] === SPARK.lips ? o.w.feature : o.w.line;
    j++;
  }
  return { n: m, xy: xy2, kind: kind2, w: w2, step: step / M, box: n ? { x0, x1, y0, y1 } : { x0: -0.5, x1: 0.5, y0: -0.5, y1: 0.5 } };
}
