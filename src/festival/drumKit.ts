// The lion drum of the games yard (kit_v2 env_lion_drum, A11), taken apart: the kit model is one merged mesh with its
// two sticks lying crossed on the skin. Here the sticks' triangles are found (the separate islands of the mesh standing
// above the skin: each stick's shaft and the knob, bands and end on it) and split from the drum's body, each stick in a
// frame of its own (origin on its axis at the plain end, the grip; +y along it to the knob), with the placing that puts
// it back exactly where the model has it. stage.ts leaves the drum out of the yard's merged mesh; festival.ts builds the
// body and the two sticks from this, so the player can pick the sticks up off the skin and put them back.
import { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Model, Part } from "../world/kit";

export interface DrumStick {
  /** The stick's triangles in its own frame: origin at the grip end on its axis, +y toward the knob. */
  part: Part;
  /** Where it lies (in the drum's frame): its grip end, its axis (unit, grip → knob), its turn (local → drum). */
  grip: Vector3; axis: Vector3; rot: Quaternion;
  /** Grip end to the knob's far end (m); where along it the middle is (m from the grip: where a hand takes it up). */
  len: number; mid: number;
}
export interface DrumParts { body: Part; sticks: DrumStick[]; skinY: number }

const cache = new WeakMap<Model, DrumParts | null>();

/** The drum's body and its two sticks; null when the model does not have two sticks lying on top. */
export function splitDrum(model: Model): DrumParts | null {
  if (cache.has(model)) return cache.get(model)!;
  const out = split(model);
  cache.set(model, out);
  return out;
}

function split(model: Model): DrumParts | null {
  if (model.parts.length !== 1) return null;
  const src = model.parts[0], P = src.p, I = src.i, n = P.length / 3;
  // islands of the mesh (vertices joined by triangles)
  const par = Array.from({ length: n }, (_, k) => k);
  const find = (a: number): number => { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
  for (let t = 0; t < I.length; t += 3) { const a = find(I[t]); par[find(I[t + 1])] = a; par[find(I[t + 2])] = a; }
  const isles = new Map<number, number[]>();
  for (let v = 0; v < n; v++) { const r = find(v); let l = isles.get(r); if (!l) isles.set(r, l = []); l.push(v); }
  const box = (vs: number[]) => {
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const v of vs) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], P[v * 3 + k]); hi[k] = Math.max(hi[k], P[v * 3 + k]); }
    return { lo, hi, wide: Math.max(hi[0] - lo[0], hi[2] - lo[2]) };
  };
  const all = [...isles.values()].map((vs) => ({ vs, ...box(vs) }));
  // the skin: the top of the wide islands (the skin, its painted ring); the sticks: the narrow ones standing over it
  const skinY = Math.max(...all.filter((s) => s.wide > 0.5).map((s) => s.hi[1]));
  const over = all.filter((s) => s.wide < 0.5 && s.hi[1] > skinY + 0.004);
  if (over.length < 2) return null;
  // the two shafts: the longest islands; each other island goes with the shaft whose axis it is nearest
  const pt = (v: number) => new Vector3(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]);
  const ends = (vs: number[]) => {
    let a = vs[0], b = vs[0], d = -1;
    for (const u of vs) { const du = Vector3.DistanceSquared(pt(vs[0]), pt(u)); if (du > d) { d = du; a = u; } }
    d = -1; for (const u of vs) { const du = Vector3.DistanceSquared(pt(a), pt(u)); if (du > d) { d = du; b = u; } }
    // each end's centre: the mean of the vertices within 1.5 cm of that end along the axis
    const A = pt(a), B = pt(b), ax = B.subtract(A).normalize(), L = Vector3.Distance(A, B), e0 = new Vector3(), e1 = new Vector3();
    let n0 = 0, n1 = 0;
    for (const u of vs) { const s = Vector3.Dot(pt(u).subtract(A), ax); if (s < 0.015) { e0.addInPlace(pt(u)); n0++; } else if (s > L - 0.015) { e1.addInPlace(pt(u)); n1++; } }
    return [e0.scale(1 / n0), e1.scale(1 / n1)] as const;
  };
  over.sort((a, b) => b.wide - a.wide);
  const shafts = over.slice(0, 2).map((s) => ({ isle: s, ends: ends(s.vs), members: [s] }));
  const segDist = (p: Vector3, a: Vector3, b: Vector3) => { const ab = b.subtract(a), u = Math.max(0, Math.min(1, Vector3.Dot(p.subtract(a), ab) / ab.lengthSquared())); return Vector3.Distance(p, a.add(ab.scale(u))); };
  for (const s of over.slice(2)) {
    const c = s.vs.reduce((acc, v) => acc.addInPlace(pt(v)), new Vector3()).scaleInPlace(1 / s.vs.length);
    const best = shafts.reduce((b, h) => (segDist(c, ...h.ends) < segDist(c, ...b.ends) ? h : b));
    best.members.push(s);
  }
  const taken = new Set<number>();
  const sticks = shafts.map((h) => {
    const vs = h.members.flatMap((m) => m.vs);
    for (const v of vs) taken.add(v);
    // the knob's end: the shaft's end nearer the biggest island riding on it (the knob)
    const knob = h.members.slice(1).sort((a, b) => b.vs.length - a.vs.length)[0];
    const kc = knob ? knob.vs.reduce((acc, v) => acc.addInPlace(pt(v)), new Vector3()).scaleInPlace(1 / knob.vs.length) : h.ends[1];
    const [g, k] = Vector3.Distance(h.ends[0], kc) > Vector3.Distance(h.ends[1], kc) ? [h.ends[0], h.ends[1]] : [h.ends[1], h.ends[0]];
    const axis = k.subtract(g).normalize();
    // the stick's frame: +y along the axis, x level across it
    const x = Vector3.Cross(axis, Vector3.Up()).normalize(), z = Vector3.Cross(x, axis).normalize();
    const R = Matrix.FromValues(x.x, x.y, x.z, 0, axis.x, axis.y, axis.z, 0, z.x, z.y, z.z, 0, 0, 0, 0, 1);   // rows: local x, y, z in the drum's frame
    const rot = Quaternion.FromRotationMatrix(R);
    let len = 0;
    const map = new Map<number, number>(), p: number[] = [], nn: number[] = [], c: number[] = [], idx: number[] = [];
    for (const v of vs) {
      map.set(v, p.length / 3);
      const d = pt(v).subtract(g), ny = new Vector3(src.n[v * 3], src.n[v * 3 + 1], src.n[v * 3 + 2]);
      p.push(Vector3.Dot(d, x), Vector3.Dot(d, axis), Vector3.Dot(d, z));
      nn.push(Vector3.Dot(ny, x), Vector3.Dot(ny, axis), Vector3.Dot(ny, z));
      for (let k = 0; k < 4; k++) c.push(src.c[v * 4 + k]);
      len = Math.max(len, Vector3.Dot(d, axis));
    }
    for (let t = 0; t < I.length; t += 3) if (map.has(I[t])) idx.push(map.get(I[t])!, map.get(I[t + 1])!, map.get(I[t + 2])!);
    const part: Part = { role: "", glow: false, pivot: Vector3.Zero(), p, n: nn, c, i: idx, tris: idx.length / 3 };
    return { part, grip: g, axis, rot, len, mid: Vector3.Distance(g, k) * 0.5 };
  });
  // the body: every other triangle
  const map = new Map<number, number>(), p: number[] = [], nn: number[] = [], c: number[] = [], idx: number[] = [];
  for (let v = 0; v < n; v++) if (!taken.has(v)) { map.set(v, p.length / 3); for (let k = 0; k < 3; k++) { p.push(P[v * 3 + k]); nn.push(src.n[v * 3 + k]); } for (let k = 0; k < 4; k++) c.push(src.c[v * 4 + k]); }
  for (let t = 0; t < I.length; t += 3) if (map.has(I[t])) idx.push(map.get(I[t])!, map.get(I[t + 1])!, map.get(I[t + 2])!);
  return { body: { ...src, p, n: nn, c, i: idx, tris: idx.length / 3 }, sticks, skinY };
}

/** A stick's placing at rest in world space, for a drum at (x, y, z) unturned: its grip end and its turn. */
export const stickRest = (s: DrumStick, at: Vector3) => ({ pos: at.add(s.grip), rot: s.rot.clone() });
