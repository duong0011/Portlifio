// The mountain village round the field: timber houses with white plaster, dark beams, paper windows lit from inside and
// curved tiled roofs, standing on stone plinths, with their barrels, jars, crates and post lanterns. Built from boxes and
// swept tile rows into the riverside's merged meshes. A vertex colour's alpha says what the thing is made of
// (MATTER, painted by fieldLight.ts's fieldSurface); 0 is a light.
import { Matrix, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Geo } from "./riverside";
import { MATTER } from "./fieldLight";
import { endThing, startThing } from "./things.ts";

type RGBA = [number, number, number, number];
const of = (hex: string, a: number): RGBA => { const v = parseInt(hex.slice(1), 16); return [(v >> 16) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255, a]; };
const T = Matrix.Translation;

const TIMBER = of("#4a2f25", MATTER.wood), TIMBER2 = of("#6d4430", MATTER.wood), PLANK = of("#8a5438", MATTER.wood), DARK = of("#2c2024", MATTER.wood);
const PLASTER = [of("#e9dfd6", MATTER.plaster), of("#e2d2be", MATTER.plaster), of("#d8d5de", MATTER.plaster)];
const STONE = of("#a89a86", MATTER.stone), ROOFS = [of("#3f5f70", MATTER.tile), of("#4a5468", MATTER.tile), of("#3c6a68", MATTER.tile), of("#5a4a56", MATTER.tile)];
const CLAY = of("#b0603c", 1), RED = of("#c23a26", 1), CREAM = of("#f0dfc0", 1), TEAL = of("#2f7a70", 1), GOLD = of("#e8a838", 1);
const LIT: RGBA = [1.4, 0.56, 0.08, 0], LANTERN: RGBA = [1.3, 0.42, 0.105, 0];

export interface HouseSpec { x: number; z: number; yaw: number; y?: number; w?: number; d?: number; floors?: number; look?: number }

/** Row of half-round tiles between an eave line (a → b) and a ridge line (c → d), sagging like a hung cloth and lifting
 *  at the eave's ends. */
function slope(g: Geo, m: Matrix, a: number[], b: number[], c: number[], d: number[], col: RGBA, lift: number, sag = 0.12) {
  const width = Math.hypot(b[0] - a[0], b[2] - a[2]), cols = Math.max(3, Math.round(width / 0.32)), rows = 5, arc = 4;
  const n0 = cols * arc, grid: Vector3[][] = [];
  const h = c[1] - a[1];
  for (let r = 0; r <= rows; r++) {
    const t = r / rows, line: Vector3[] = [];
    for (let i = 0; i <= n0; i++) {
      const u = i / n0, k = (i % arc) / arc, e = Math.abs(u * 2 - 1);
      const bump = 0.075 * Math.sin(Math.PI * k);
      line.push(new Vector3(
        (a[0] + (b[0] - a[0]) * u) * (1 - t) + (c[0] + (d[0] - c[0]) * u) * t,
        a[1] + h * (t - sag * Math.sin(Math.PI * t) * 1.0) + bump + lift * e ** 4 * (1 - t) ** 1.5,
        (a[2] + (b[2] - a[2]) * u) * (1 - t) + (c[2] + (d[2] - c[2]) * u) * t));
    }
    grid.push(line);
  }
  const base = g.p.length / 3, tmp = new Vector3(), nn = new Vector3();
  for (let r = 0; r <= rows; r++) for (let i = 0; i <= n0; i++) {
    const p = grid[r][i], du = grid[r][Math.min(n0, i + 1)].subtract(grid[r][Math.max(0, i - 1)]), dv = grid[Math.min(rows, r + 1)][i].subtract(grid[Math.max(0, r - 1)][i]);
    const n = Vector3.Cross(du, dv).normalize(); if (n.y < 0) n.scaleInPlace(-1);
    Vector3.TransformCoordinatesToRef(p, m, tmp); Vector3.TransformNormalToRef(n, m, nn);
    g.p.push(tmp.x, tmp.y, tmp.z); g.n.push(nn.x, nn.y, nn.z);
    const k = 0.62 + 0.38 * Math.sin(Math.PI * ((i % arc) / arc)); g.c.push(col[0] * k, col[1] * k, col[2] * k, col[3]);
  }
  for (let r = 0; r < rows; r++) for (let i = 0; i < n0; i++) { const o = base + r * (n0 + 1) + i; g.i.push(o, o + 1, o + n0 + 2, o, o + n0 + 2, o + n0 + 1); }
  // the eave's edge: a dark fascia under the tiles, and the boarding seen from below
  const under = g.p.length / 3;
  for (const [r, dy] of [[0, 0.02], ...grid.map((_, j) => [j, -0.14])]) for (let i = 0; i <= n0; i += arc) {
    Vector3.TransformCoordinatesToRef(grid[r][i].add(new Vector3(0, dy, 0)), m, tmp);
    const out = new Vector3(a[0] + b[0] - c[0] - d[0], dy < 0 && r === 0 ? -2 : -1, a[2] + b[2] - c[2] - d[2]).normalize(); Vector3.TransformNormalToRef(r === 0 && dy > 0 ? out : new Vector3(0, -1, 0), m, nn);
    g.p.push(tmp.x, tmp.y, tmp.z); g.n.push(nn.x, nn.y, nn.z); g.c.push(...TIMBER2);
  }
  const w1 = cols + 1;
  for (let s = 0; s <= rows; s++) for (let i = 0; i < cols; i++) { const o = under + s * w1 + i; g.i.push(o, o + 1, o + w1 + 1, o, o + w1 + 1, o + w1); }
}

/** A ridge or hip beam of tiles from p to q, its ends rising. */
function ridge(g: Geo, m: Matrix, p: number[], q: number[], t: number, lift: number, col: RGBA) {
  const N = 8, dark: RGBA = [col[0] * 0.75, col[1] * 0.75, col[2] * 0.8, col[3]];
  const at = (u: number) => new Vector3(p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u + lift * Math.abs(u * 2 - 1) ** 3, p[2] + (q[2] - p[2]) * u);
  for (let k = 0; k < N; k++) {
    const a = at(k / N), b = at((k + 1) / N), d = b.subtract(a), len = d.length(), mid = a.add(b).scale(0.5);
    const f = Matrix.RotationYawPitchRoll(Math.atan2(d.x, d.z), -Math.asin(d.y / len), 0).multiply(T(mid.x, mid.y, mid.z)).multiply(m);
    g.box(t, t * 1.1, len + 0.04, f, dark); g.box(t * 1.35, t * 0.35, len + 0.04, T(0, t * 0.62, 0).multiply(f), col);
  }
}

/** One timber house: its front faces +z, its foot at y 0. */
export function house(body: Geo, lights: Geo, at: Matrix, spec: HouseSpec, rnd: () => number) {
  body.stamp(); lights.stamp(); startThing();   // the whole house (seeThrough.ts)
  const W = spec.w ?? 8, D = spec.d ?? 6, floors = spec.floors ?? 2, look = spec.look ?? Math.floor(rnd() * 100);
  const wall = PLASTER[look % PLASTER.length], tile = ROOFS[look % ROOFS.length], base = 0.45, H = 2.7;
  const box = (x: number, y: number, z: number, w: number, h: number, d: number, c: RGBA, g = body) => g.box(w, h, d, T(x, y, z).multiply(at), c);
  // plinth of stone with a step
  box(0, base / 2 - 0.3, 0, W + 0.5, base + 0.6, D + 0.5, STONE);
  box(0, base / 4 - 0.1, D / 2 + 0.55, 2.2, base / 2 + 0.2, 0.7, STONE);
  let y0 = base;
  for (let f = 0; f < floors; f++) {
    const w = W - f * 0.9, d = D - f * 0.9, hw = w / 2, hd = d / 2, bays = Math.max(3, Math.round(w / 1.7)), bw = w / bays;
    box(0, y0 + H / 2, 0, w - 0.16, H, d - 0.16, wall);
    // each side: posts, rails, and what fills each bay
    for (const side of [0, 1, 2, 3]) {
      const along = side % 2 === 0 ? w : d, off = side % 2 === 0 ? hd : hw, n = side % 2 === 0 ? bays : Math.max(2, Math.round(d / 1.8)), s = along / n;
      const F = Matrix.RotationY((side * Math.PI) / 2).multiply(at);
      const put = (x: number, y: number, z: number, bx: number, by: number, bz: number, c: RGBA, g = body, r?: Matrix) => g.box(bx, by, bz, (r ? r.multiply(T(x, y, z)) : T(x, y, z)).multiply(F), c);
      for (let k = 0; k <= n; k++) put(-along / 2 + k * s, y0 + H / 2, off, 0.2, H, 0.2, TIMBER);
      for (const [yy, t] of [[0.1, 0.2], [H * 0.36, 0.13], [H * 0.8, 0.15], [H - 0.1, 0.24]] as const) put(0, y0 + yy, off, along + 0.1, t, 0.17, yy > H * 0.9 ? TIMBER2 : TIMBER);
      for (let k = 0; k < n; k++) {
        const cx = -along / 2 + (k + 0.5) * s, iw = s - 0.24, door = side === 0 && f === 0 && k === Math.floor(n / 2);
        const roll = rnd();
        if (door) {
          // a sliding paper door half open to the warm room
          put(cx, y0 + 1.05, off - 0.03, iw, 2.05, 0.06, LIT, lights);
          for (let j = 1; j < 4; j++) put(cx - iw / 2 + (iw * j) / 4, y0 + 1.05, off + 0.02, 0.05, 2.05, 0.05, TIMBER);
          for (let j = 1; j < 5; j++) put(cx, y0 + j * 0.42, off + 0.02, iw, 0.04, 0.05, TIMBER);
          for (const q of [-1, 1]) put(cx + q * (iw / 2 + 0.18), y0 + 1.35, off + 0.13, 0.2, 1.5, 0.03, RED);
        } else {
          // boards below, a window or plaster above
          const nb = Math.max(4, Math.round(iw / 0.22));
          for (let j = 0; j < nb; j++) { const v = 0.82 + rnd() * 0.3; put(cx - iw / 2 + ((j + 0.5) * iw) / nb, y0 + H * 0.18 + 0.05, off + 0.01, iw / nb - 0.02, H * 0.32, 0.07, [PLANK[0] * v, PLANK[1] * v, PLANK[2] * v, PLANK[3]]); }
          if (side === 2 ? roll < 0.25 : roll < 0.62) {
            const lit = rnd() < 0.72, wy = y0 + H * 0.58, wh = H * 0.4;
            if (lit) put(cx, wy, off - 0.02, iw, wh, 0.06, ((v) => [LIT[0] * v, LIT[1] * v * (0.55 + v * 0.45), LIT[2] * v, 0] as RGBA)(0.72 + rnd() * 0.34), lights);
            else put(cx, wy, off - 0.02, iw, wh, 0.06, of("#4a5a80", 1));
            const gx = Math.round(iw / 0.27);
            for (let j = 1; j < gx; j++) put(cx - iw / 2 + (iw * j) / gx, wy, off + 0.03, 0.035, wh, 0.04, TIMBER);
            for (let j = 1; j < 4; j++) put(cx, wy - wh / 2 + (wh * j) / 4, off + 0.03, iw, 0.035, 0.04, TIMBER);
          } else if (roll > 0.82) put(cx, y0 + H * 0.58, off + 0.03, 0.1, H * 0.52, 0.06, TIMBER, body, Matrix.RotationZ(0.75));   // a brace
        }
      }
      // upper floor: a balcony rail in front
      if (f > 0 && side === 0) {
        put(0, y0 + 0.02, off + 0.45, along + 0.3, 0.12, 0.95, TIMBER2); put(0, y0 + 0.92, off + 0.88, along + 0.3, 0.09, 0.09, TIMBER); put(0, y0 + 0.5, off + 0.88, along + 0.3, 0.05, 0.05, TIMBER);
        for (let k = 0; k <= n * 4; k++) put(-along / 2 + (k * along) / (n * 4), y0 + 0.48, off + 0.88, k % 4 ? 0.04 : 0.1, 0.9, k % 4 ? 0.04 : 0.1, TIMBER);
      }
    }
    y0 += H;
    if (f < floors - 1) {
      // the skirt roof between the floors, all the way round
      const o = 1.15, i = -0.25, up = 0.75, X = hw + o, Z = hd + o, x = hw + i, z = hd + i;
      const c4 = [[X, Z], [-X, Z], [-X, -Z], [X, -Z]], t4 = [[x, z], [-x, z], [-x, -z], [x, -z]];
      for (let k = 0; k < 4; k++) {
        const [a, b, c, e] = [c4[(k + 1) % 4], c4[k], t4[(k + 1) % 4], t4[k]];
        slope(body, at, [a[0], y0 - 0.32, a[1]], [b[0], y0 - 0.32, b[1]], [c[0], y0 + up, c[1]], [e[0], y0 + up, e[1]], tile, 0.22);
        ridge(body, at, [c4[k][0], y0 - 0.1, c4[k][1]], [t4[k][0], y0 + up + 0.08, t4[k][1]], 0.16, 0.06, tile);
      }
      y0 += 0.35;
    } else {
      // the great roof: two long slopes, gables of plaster and beams, a heavy ridge with rising ends
      const o = 1.2, X = hw + 1.0, Z = hd + o, rise = 1.0 + d * 0.36, y = y0 - 0.25;
      slope(body, at, [-X, y, Z], [X, y, Z], [-X, y + rise, 0], [X, y + rise, 0], tile, 0.35);
      slope(body, at, [X, y, -Z], [-X, y, -Z], [X, y + rise, 0], [-X, y + rise, 0], tile, 0.35);
      ridge(body, at, [-X - 0.1, y + rise + 0.12, 0], [X + 0.1, y + rise + 0.12, 0], 0.3, 0.32, tile);
      for (const s of [-1, 1]) {
        const steps = 6;
        for (let k = 0; k < steps; k++) { const t = (k + 0.5) / steps; box(s * (hw - 0.05), y + 0.15 + (rise - 0.35) * t, 0, 0.12, (rise - 0.35) / steps + 0.01, 2 * hd * (1 - t), wall); }
        box(s * (hw + 0.03), y + rise * 0.45, 0, 0.12, rise * 0.85, 0.16, TIMBER); box(s * (hw + 0.03), y + rise * 0.35, 0, 0.12, 0.14, d * 0.62, TIMBER);
        for (const q of [-1, 1]) ridge(body, at, [s * X, y + 0.2, q * Z], [s * X, y + rise + 0.05, 0], 0.17, 0.12, tile);
      }
      // rafters' ends under the front eave
      for (let k = 0; k <= Math.round(w / 0.55); k++) for (const q of [-1, 1]) box(-hw + (k * w) / Math.round(w / 0.55), y0 - 0.12, q * (hd + 0.45), 0.09, 0.12, 0.9, TIMBER2);
    }
  }
  // the front: a cloth awning, a lantern each side of the door, what stands by the wall
  const fz = D / 2;
  const cloth = [RED, TEAL, GOLD][look % 3];
  if (look % 2 === 0) {
    const ax = (look % 4 ? 1 : -1) * W * 0.29, n = 7, aw = W * 0.34;
    for (let k = 0; k < n; k++) {
      const x = ax - aw / 2 + ((k + 0.5) * aw) / n;
      body.box(aw / n, 0.04, 1.35, Matrix.RotationX(0.42).multiply(T(x, base + 2.05, fz + 0.72)).multiply(at), k % 2 ? CREAM : cloth);
      box(x, base + 1.65, fz + 1.35, aw / n, 0.26, 0.03, k % 2 ? CREAM : cloth);
    }
    for (const s of [-1, 1]) box(ax + s * aw / 2, base + 0.75, fz + 1.3, 0.07, 1.9, 0.07, TIMBER2);
  }
  for (const s of [-1, 1]) lantern(body, lights, T(s * 1.25, base + 1.72, fz + 0.62).multiply(at), 0.8, body);
  props(body, T(-W / 2 + 0.9, base > 0 ? 0 : 0, fz + 0.75).multiply(at), rnd); props(body, T(W / 2 - 0.9, 0, fz + 0.8).multiply(at), rnd);
  body.stamp(); lights.stamp(); endThing();
}

/** A ribbed paper lantern hung from its top (its middle at the frame's origin). */
function lantern(body: Geo, lights: Geo, m: Matrix, s: number, _b: Geo) {
  // seven ribs, brighter through the middle where the flame is, a dark line of bamboo between them
  const rings = 7, r = (u: number) => (0.15 + 0.1 * Math.sin(Math.PI * u)) * s;
  for (let k = 0; k < rings; k++) {
    const a = k / rings, b = (k + 1) / rings, v = 0.5 + 0.55 * Math.sin((Math.PI * (k + 0.5)) / rings), y = (u: number) => (u - 0.5) * 0.52 * s;
    lathe(lights, m, [[r(a), y(a)], [r((a + b) / 2) * 1.07, y((a + b) / 2)], [r(b), y(b) - 0.012 * s]], [LANTERN[0] * v, LANTERN[1] * v * v, LANTERN[2] * v, 0], 12);
    lathe(body, m, [[r(b) * 0.99, y(b) - 0.014 * s], [r(b) * 1.02, y(b)]], TIMBER2, 12);
  }
  for (const y of [-0.28, 0.28]) body.box(0.2 * s, 0.05 * s, 0.2 * s, T(0, y * s, 0).multiply(m), DARK);
  body.box(0.02, 0.4 * s, 0.02, T(0, 0.45 * s, 0).multiply(m), DARK);
}

/** A lathe of n sides: a jar, a barrel, a sack. */
function lathe(g: Geo, m: Matrix, prof: [number, number][], col: RGBA, n = 12) {
  const base = g.p.length / 3, v = new Vector3(), nn = new Vector3();
  prof.forEach(([r, y], j) => {
    const a = prof[Math.max(0, j - 1)], b = prof[Math.min(prof.length - 1, j + 1)], dy = b[1] - a[1], dr = b[0] - a[0], l = Math.hypot(dy, dr) || 1;
    for (let k = 0; k <= n; k++) {
      const t = (k / n) * Math.PI * 2, cx = Math.cos(t), cz = Math.sin(t);
      Vector3.TransformCoordinatesFromFloatsToRef(cx * r, y, cz * r, m, v); Vector3.TransformNormalFromFloatsToRef((cx * dy) / l, -dr / l, (cz * dy) / l, m, nn);
      g.p.push(v.x, v.y, v.z); g.n.push(nn.x, nn.y, nn.z); g.c.push(...col);
    }
  });
  for (let j = 0; j + 1 < prof.length; j++) for (let k = 0; k < n; k++) { const o = base + j * (n + 1) + k; g.i.push(o, o + 1, o + n + 2, o, o + n + 2, o + n + 1); }
}
function props(g: Geo, m: Matrix, rnd: () => number) {
  const k = Math.floor(rnd() * 4);
  const jar = (x: number, z: number, s: number) => lathe(g, Matrix.Scaling(s, s, s).multiply(T(x, 0, z)).multiply(m), [[0.02, 0], [0.2, 0], [0.31, 0.35], [0.28, 0.62], [0.17, 0.76], [0.21, 0.84], [0.17, 0.84], [0.15, 0.7]], CLAY);
  const crate = (x: number, z: number, s: number, y = 0) => { for (let j = 0; j < 4; j++) g.box(0.7 * s, 0.13 * s, 0.6 * s, T(x, y + (0.08 + j * 0.155) * s, z).multiply(m), j % 2 ? PLANK : TIMBER2); };
  const barrel = (x: number, z: number) => { lathe(g, T(x, 0, z).multiply(m), [[0.02, 0], [0.27, 0], [0.34, 0.4], [0.27, 0.8], [0.25, 0.8], [0.02, 0.76]], PLANK, 14); for (const y of [0.16, 0.62]) lathe(g, T(x, 0, z).multiply(m), [[0.325, y], [0.33, y + 0.07]], DARK, 14); };
  if (k === 0) { jar(-0.3, 0, 1); jar(0.3, 0.12, 0.72); } else if (k === 1) { crate(0, 0, 1); crate(0.1, -0.05, 0.75, 0.64); jar(0.65, 0.1, 0.7); }
  else if (k === 2) { barrel(-0.25, 0); barrel(0.45, 0.05); } else { crate(-0.2, 0, 0.9); lathe(g, T(0.5, 0, 0.1).multiply(m), [[0.02, 0], [0.3, 0.02], [0.34, 0.25], [0.22, 0.5], [0.08, 0.6], [0.13, 0.68], [0.02, 0.68]], of("#c9a878", 1), 10); }
}

/** A roofed wooden post with a big paper lantern under it. */
export function postLantern(body: Geo, lights: Geo, m: Matrix) {
  const b = (x: number, y: number, z: number, w: number, h: number, d: number, c: RGBA, r?: Matrix) => body.box(w, h, d, (r ? r.multiply(T(x, y, z)) : T(x, y, z)).multiply(m), c);
  b(0, 0.15, 0, 0.42, 0.5, 0.42, STONE); b(0, 1.5, 0, 0.18, 2.6, 0.18, TIMBER2); b(0.35, 2.45, 0, 1.3, 0.12, 0.12, TIMBER2); b(0.35, 2.0, 0, 0.8, 0.08, 0.08, TIMBER, Matrix.RotationZ(0.5));
  slope(body, m, [-0.45, 2.62, 0.55], [1.25, 2.62, 0.55], [-0.45, 3.0, 0], [1.25, 3.0, 0], ROOFS[2], 0.05, 0.02); slope(body, m, [1.25, 2.62, -0.55], [-0.45, 2.62, -0.55], [1.25, 3.0, 0], [-0.45, 3.0, 0], ROOFS[2], 0.05, 0.02);
  b(0.4, 3.04, 0, 1.85, 0.1, 0.12, TIMBER2);
  lantern(body, lights, T(0.7, 1.95, 0).multiply(m), 1.25, body);
}
/** An iron street lamp with three glass heads. */
export function tripleLamp(body: Geo, lights: Geo, m: Matrix) {
  const IRON = of("#23212a", 1), b = (x: number, y: number, z: number, w: number, h: number, d: number, c: RGBA, g = body) => g.box(w, h, d, T(x, y, z).multiply(m), c);
  b(0, 0.12, 0, 0.34, 0.24, 0.34, IRON); lathe(body, m, [[0.1, 0.2], [0.06, 0.6], [0.045, 3.4]], IRON, 8); b(0, 3.2, 0, 1.1, 0.05, 0.05, IRON);
  for (const [x, y] of [[-0.52, 3.3], [0, 3.62], [0.52, 3.3]]) {
    lathe(lights, T(x, y, 0).multiply(m), [[0.02, 0], [0.09, 0], [0.15, 0.36], [0.02, 0.36]], [1.7, 0.95, 0.32, 0], 6);
    lathe(body, T(x, y, 0).multiply(m), [[0.21, 0.35], [0.14, 0.45], [0.03, 0.56], [0.0, 0.64]], IRON, 6); b(x, y - 0.02, 0, 0.2, 0.05, 0.2, IRON);
    for (let k = 0; k < 6; k++) { const a = (k * Math.PI) / 3; b(x + Math.cos(a) * 0.13, y + 0.18, Math.sin(a) * 0.13, 0.02, 0.36, 0.02, IRON); }
  }
}
/** A stone garden lantern. */
export function stoneLantern(body: Geo, lights: Geo, m: Matrix) {
  lathe(body, m, [[0.02, 0], [0.32, 0], [0.32, 0.14], [0.15, 0.22], [0.13, 0.75], [0.3, 0.86], [0.3, 0.96], [0.02, 0.96]], STONE, 8);
  lights.box(0.24, 0.26, 0.24, T(0, 1.09, 0).multiply(m), LANTERN);
  for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) body.box(0.07, 0.28, 0.07, T(x * 0.15, 1.09, z * 0.15).multiply(m), STONE);
  lathe(body, m, [[0.02, 1.22], [0.44, 1.22], [0.4, 1.3], [0.16, 1.48], [0.09, 1.52], [0.1, 1.62], [0.0, 1.74]], STONE, 8);
}
/** A rough boulder of about radius s: a round form with flattened faces, its base in the ground. */
export function boulder(g: Geo, m: Matrix, s: number, rnd: () => number, col: RGBA = STONE) {
  const N = 14, M = 7, base = g.p.length / 3, v = new Vector3(), nn = new Vector3();
  const cuts = Array.from({ length: 7 }, () => { const a = rnd() * 6.283, y = rnd() * 1.1 - 0.15, q = Math.sqrt(Math.max(0, 1 - y * y)); return [Math.cos(a) * q, y, Math.sin(a) * q, 0.68 + rnd() * 0.22]; });
  const at = (i: number, j: number) => { const a = (i / N) * 6.2832, e = -0.35 + (j / M) * 1.92, d = new Vector3(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e));
    let r = 1; for (const c of cuts) { const k = d.x * c[0] + d.y * c[1] + d.z * c[2]; if (k > 0.05) r = Math.min(r, c[3] / k); } return new Vector3(d.x * r * s * 1.12, d.y * r * s * 0.82, d.z * r * s); };
  for (let j = 0; j <= M; j++) for (let i = 0; i <= N; i++) {
    const p = at(i, j), n = Vector3.Cross(at(i, Math.min(M, j + 0.5)).subtract(at(i, j - 0.5)), at(i + 0.5, Math.min(M - 0.2, j)).subtract(at(i - 0.5, Math.min(M - 0.2, j)))); if (Vector3.Dot(n, p) < 0) n.scaleInPlace(-1);
    n.normalize().addInPlace(p.scale(0.35 / Math.max(0.01, p.length())));
    Vector3.TransformCoordinatesToRef(p, m, v); Vector3.TransformNormalToRef(n, m, nn); nn.normalize(); g.p.push(v.x, v.y, v.z); g.n.push(nn.x, nn.y, nn.z); g.c.push(...col);
  }
  for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) { const o = base + j * (N + 1) + i; g.i.push(o, o + 1, o + N + 2, o, o + N + 2, o + N + 1); }
}
