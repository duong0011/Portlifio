// Which things (things.ts) stand where in the field, coarsely: half-metre cells, each with the things that have enough
// surface in it. A wire, a rope or a thin rail does not count. The grid finds what may cover the player (seeThrough.ts);
// that thing's own triangles then say how much of them it hides, so that a stall they walk past does not fade. No engine
// in here, so it is tested by itself.
/** Positions, indices, world matrix (Babylon's order), and each vertex's thing. */
export interface Triangles { p: ArrayLike<number>; i: ArrayLike<number>; m: ArrayLike<number>; o: ArrayLike<number> }
export interface SolidGrid {
  cells: Map<number, number[]>;
  /** Each thing's triangles: the meshes they are in, from which index to which. */
  runs: Map<number, { of: Triangles; from: number; to: number }[]>;
  /** The triangles in the world of the things asked for last: a corner and two edges each. */
  shapes: Map<number, Float32Array>;
}
type P3 = { x: number; y: number; z: number };

const CELL = 0.5, X0 = -128, Z0 = -80, NX = 512, NZ = 192, NY = 26;
/** Square metres of a thing's surface that make a cell solid: a wall through it has 0.25. */
const ENOUGH = 0.1;
/** What is nearer than this to the player is beside them (m). */
const NEAR = 1.3;
/** Leaves nearer than this to the eye are in its way (m). */
const LENS = 0.6;
/** Below this a thing is a floor, a kerb or grass (m). */
const LOW = 0.3;

const cellOf = (x: number, y: number, z: number) => {
  const i = Math.floor((x - X0) / CELL), j = Math.floor(y / CELL), k = Math.floor((z - Z0) / CELL);
  return i < 0 || j < 0 || k < 0 || i >= NX || j >= NY || k >= NZ ? -1 : (j * NZ + k) * NX + i;
};

export function solidGrid(meshes: Triangles[]): SolidGrid {
  const grid = new Map<number, number[]>(), runs: SolidGrid["runs"] = new Map(), area = new Float32Array(NX * NY * NZ);
  let thing = 0, touched: number[] = [];
  // a thing's triangles lie together in a mesh: they are summed up until the next thing's begin
  const flush = () => {
    for (const c of touched) {
      if (area[c] >= ENOUGH) { const e = grid.get(c); if (!e) grid.set(c, [thing]); else if (!e.includes(thing)) e.push(thing); }
      area[c] = 0;
    }
    touched = [];
  };
  for (const mesh of meshes) {
    const { p, i, m, o } = mesh;
    let run: { of: Triangles; from: number; to: number } | null = null, whose = 0;
    const w = new Float32Array(p.length);
    for (let k = 0; k < p.length; k += 3) for (let r = 0; r < 3; r++) w[k + r] = p[k] * m[r] + p[k + 1] * m[4 + r] + p[k + 2] * m[8 + r] + m[12 + r];
    for (let t = 0; t + 2 < i.length; t += 3) {
      if (o[i[t]] !== whose) {
        run = null;
        if ((whose = o[i[t]])) { run = { of: mesh, from: t, to: t }; const e = runs.get(whose); if (e) e.push(run); else runs.set(whose, [run]); }
      }
      if (!run) continue;
      run.to = t + 3;
      if (o[i[t]] !== thing) { flush(); thing = o[i[t]]; }
      const a = i[t] * 3, b = i[t + 1] * 3, c = i[t + 2] * 3;
      if (Math.max(w[a + 1], w[b + 1], w[c + 1]) < LOW) continue;
      const ux = w[b] - w[a], uy = w[b + 1] - w[a + 1], uz = w[b + 2] - w[a + 2], vx = w[c] - w[a], vy = w[c + 1] - w[a + 1], vz = w[c + 2] - w[a + 2];
      const size = 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
      if (!(size > 0)) continue;
      const long = Math.max(Math.hypot(ux, uy, uz), Math.hypot(vx, vy, vz), Math.hypot(ux - vx, uy - vy, uz - vz));
      // spread over the triangle, at least one sample a cell: the middles of its n x n small triangles
      const n = Math.min(120, Math.max(1, Math.ceil(long / (CELL * 0.6)))), each = size / (n * n);
      for (let r = 0; r < n; r++) for (let q = 0; q < n - r; q++) for (let up = 0; up < (q < n - r - 1 ? 2 : 1); up++) {
        const e = (q + (up ? 2 / 3 : 1 / 3)) / n, f = (r + (up ? 2 / 3 : 1 / 3)) / n;
        const y = w[a + 1] + uy * e + vy * f;
        if (y < LOW) continue;
        const cell = cellOf(w[a] + ux * e + vx * f, y, w[a + 2] + uz * e + vz * f);
        if (cell < 0) continue;
        if (!area[cell]) touched.push(cell);
        area[cell] += each;
      }
    }
  }
  flush();
  return { cells: grid, runs, shapes: new Map() };
}

/** So many things' shapes are kept: those round the player. */
const KEPT = 8;
function shapeOf(g: SolidGrid, thing: number) {
  let s = g.shapes.get(thing);
  if (!s) {
    const runs = g.runs.get(thing) ?? [];
    s = new Float32Array(runs.reduce((n, r) => n + (r.to - r.from) * 3, 0));
    let at = 0;
    for (const { of: { p, i, m }, from, to } of runs) for (let t = from; t < to; t++, at += 3) {
      const k = i[t] * 3;
      for (let r = 0; r < 3; r++) s[at + r] = p[k] * m[r] + p[k + 1] * m[4 + r] + p[k + 2] * m[8 + r] + m[12 + r];
      if (t % 3 !== from % 3) { const a = at - ((t - from) % 3) * 3; for (let r = 0; r < 3; r++) s[at + r] -= s[a + r]; }
    }
  } else g.shapes.delete(thing);
  g.shapes.set(thing, s);   // the one used last, last
  if (g.shapes.size > KEPT) g.shapes.delete(g.shapes.keys().next().value!);
  return s;
}
/** Is one of these triangles between a and b, at least `from` metres from a? (Moller and Trumbore's test.) */
function hit(s: Float32Array, a: P3, b: P3, from: number) {
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, least = from / Math.hypot(dx, dy, dz);
  for (let k = 0; k < s.length; k += 9) {
    const ux = s[k + 3], uy = s[k + 4], uz = s[k + 5], vx = s[k + 6], vy = s[k + 7], vz = s[k + 8];
    const px = dy * vz - dz * vy, py = dz * vx - dx * vz, pz = dx * vy - dy * vx, det = ux * px + uy * py + uz * pz;
    if (Math.abs(det) < 1e-9) continue;
    const ox = a.x - s[k], oy = a.y - s[k + 1], oz = a.z - s[k + 2], e = (ox * px + oy * py + oz * pz) / det;
    if (e < 0 || e > 1) continue;
    const qx = oy * uz - oz * uy, qy = oz * ux - ox * uz, qz = ox * uy - oy * ux, f = (dx * qx + dy * qy + dz * qz) / det;
    if (f < 0 || e + f > 1) continue;
    const t = (vx * qx + vy * qy + vz * qz) / det;
    if (t > least && t < 1) return true;
  }
  return false;
}

/** The things between a and b, added to found. Nothing nearer to a than `from` counts. */
export function between(g: SolidGrid, a: P3, b: P3, from: number, found: Set<number>) {
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, len = Math.hypot(dx, dy, dz);
  let any = false;
  for (let s = from; s < len; s += CELL * 0.4) {
    const u = s / len, e = g.cells.get(cellOf(a.x + dx * u, a.y + dy * u, a.z + dz * u));
    if (e) for (const t of e) { found.add(t); any = true; }
  }
  return any;
}

/** Points of someone standing: how far to the side, how high (head, chest, knees, feet, both shoulders, both legs). */
const BODY = [[0, 1.5], [0, 1.0], [0, 0.5], [0, 0.2], [1, 1.25], [-1, 1.25], [1, 0.5], [-1, 0.5]];
/** Those points in the world, their sides across the view from the eye. */
const body = (eye: P3, feet: P3) => {
  const dx = eye.x - feet.x, dz = eye.z - feet.z, l = Math.hypot(dx, dz) || 1;
  return BODY.map(([side, up]) => ({ x: feet.x - (dz / l) * 0.28 * side, y: feet.y + up, z: feet.z + (dx / l) * 0.28 * side }));
};

/** The round heaps of leaves a plant is made of: the middle of each, its radius across and its half height. */
export type Crown = { x: number; y: number; z: number; r: number; h: number }[];
/** Does a plant hide at least so many of those points, or is the eye so near its leaves that they fill the picture? */
export function crownCovers(crown: Crown, eye: P3, feet: P3, least = 2) {
  let n = 0;
  for (const p of body(eye, feet)) {
    for (const c of crown) {
      // the line from the point to the eye against the heap, as a unit ball
      const ox = (p.x - c.x) / c.r, oy = (p.y - c.y) / c.h, oz = (p.z - c.z) / c.r, dx = (eye.x - p.x) / c.r, dy = (eye.y - p.y) / c.h, dz = (eye.z - p.z) / c.r;
      const t = Math.min(1, Math.max(0, -(ox * dx + oy * dy + oz * dz) / (dx * dx + dy * dy + dz * dz)));
      const x = ox + dx * t, y = oy + dy * t, z = oz + dz * t;
      if (x * x + y * y + z * z < 1) { n++; break; }
    }
  }
  return n >= least || crown.some((c) => Math.hypot((eye.x - c.x) / (c.r + LENS), (eye.y - c.y) / (c.h + LENS), (eye.z - c.z) / (c.r + LENS)) < 1);
}

/** What hides someone standing at feet from the eye: the things before them when half of the points of BODY are hidden (a
 *  post or a string of lanterns across them is not enough). One that did so already (`held`) still does while it hides
 *  two, so that nothing flickers at the edge. What stands beside them (within 1.3 m: the seat, the counter they lean on)
 *  does not count. (A plant's leaves are not in the grid, only its trunk and the dark inside them: crownCovers.) */
export function covering(g: SolidGrid, eye: P3, feet: P3, held: (thing: number) => boolean = () => false): Set<number> {
  const hides = new Map<number, number>();   // each thing: how many of the points
  let n = 0;
  for (const p of body(eye, feet)) {
    const found = new Set<number>();
    let hidden = false;
    if (between(g, p, eye, NEAR, found)) for (const t of found) if (hit(shapeOf(g, t), p, eye, NEAR)) {
      hidden = true;
      hides.set(t, (hides.get(t) ?? 0) + 1);
    }
    if (hidden) n++;
  }
  return new Set([...hides].filter(([t, k]) => n >= BODY.length / 2 || (k >= 2 && held(t))).map(([t]) => t));
}
