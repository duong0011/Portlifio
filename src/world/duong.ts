// Duong says hello: click him and his office chair swivels round to the camera, he stands up, waves with his right
// hand, then puts both hands on his hips; when the close-up ends he drops his arms, sits down and turns back to his desk.
// studio.glb has no rig: his body is one mesh per material. Arms and thighs are cut out of those meshes at load time by
// their mesh islands (spheres at the joints, cylinders between them) and hung on pivots: shoulders, elbows, hips. The
// lower legs stay where they are: standing up, the hips come forward and up over the feet and the thighs swing down.

import type { Scene } from "@babylonjs/core/scene";
import { Vector3, Quaternion, Matrix } from "@babylonjs/core/Maths/math.vector";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";

const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const V = (x: number, y: number, z: number) => new Vector3(x, y, z);

// Joints in hs_duong's space, measured from the mesh islands of studio.glb (Dec 13 desk layout).
// "hand" is a point past the hand, so the hand islands sit on the forearm segment.
const ARM_R = { shoulder: V(0.06, 0.275, 0.25), elbow: V(0.29, 0.06, 0.165), hand: V(0.66, 0.16, -0.21) };
const ARM_L = { shoulder: V(-0.18, 0.275, -0.125), elbow: V(-0.015, 0.06, -0.3), hand: V(0.47, 0.155, -0.47) };
const KNEES = [V(0.235, -0.285, -0.31), V(0.405, -0.285, -0.06)];
const THIGH_MIDS = [V(0.075, -0.24, -0.205), V(0.245, -0.24, 0.045)];
const HIPS = THIGH_MIDS.map((m, i) => m.scale(2).subtract(KNEES[i]));   // the thigh cylinders run hip → knee
const FEET = [V(0.34, -0.855, -0.38), V(0.51, -0.855, -0.13)];
/** Chair gas spring: the swivel axis. */
const SWIVEL = V(-0.08, 0, 0.075);
/** His materials; everything else under hs_duong is the chair. */
const BODY = /^Geo_hs_duong_(Hoodie|Pants|Skin_soft|White_soft)$/;
const NEAR = 0.075;

type Arm = typeof ARM_R;
export type DuongRig = ReturnType<typeof rigDuong>;

/**
 * @param body    the hs_duong node
 * @param meshes  its meshes (the cut-out pieces are added so they stay clickable and outlined)
 * @param faceDir horizontal direction (world) he turns to face: where the zoom-in camera comes from
 */
export function rigDuong(scene: Scene, body: TransformNode, meshes: AbstractMesh[], faceDir: Vector3) {
  const node = (name: string, parent: TransformNode, at: Vector3) => {
    const n = new TransformNode(name, scene);
    n.parent = parent; n.position.copyFrom(at); n.rotationQuaternion = Quaternion.Identity();
    return n;
  };
  // hs_duong → swivel (chair axis) → chair meshes, lower legs, torso (pelvis) → head, thighs, arms
  const swivel = node("duong_swivel", body, SWIVEL);
  const pelvis = Vector3.Center(HIPS[0], HIPS[1]);
  const torso = node("duong_torso", swivel, pelvis.subtract(SWIVEL));
  const hips = HIPS.map((h, i) => node("duong_hip" + i, torso, h.subtract(pelvis)));
  const rig = (a: Arm, side: string) => {
    const shoulder = node("duong_shoulder_" + side, torso, a.shoulder.subtract(pelvis));
    const elbow = node("duong_elbow_" + side, shoulder, a.elbow.subtract(a.shoulder));
    return { shoulder, elbow };
  };
  const armR = rig(ARM_R, "r"), armL = rig(ARM_L, "l");

  // move hs_duong's children: his meshes and head under the torso, the chair under the swivel
  const head = scene.getTransformNodeByName("duong_head");
  for (const child of body.getChildren().slice()) {
    if (child === swivel || !(child instanceof TransformNode)) continue;
    const mine = child === head || BODY.test(child.name);
    child.parent = mine ? torso : swivel;
    child.position.subtractInPlace(mine ? pelvis : SWIVEL);
  }

  // cut the limbs out of his meshes
  type Key = "rUp" | "rFore" | "lUp" | "lFore" | "thigh0" | "thigh1" | "shin0" | "shin1";
  const on = (c: Vector3, a: Vector3, b: Vector3) => distToSegment(c, a, b) < NEAR;
  const classify = (c: Vector3): Key | null => {
    for (let i = 0; i < 2; i++) if (on(c, KNEES[i], FEET[i])) return `shin${i}` as Key;   // knees go with the shins
    if (on(c, ARM_R.elbow, ARM_R.hand)) return "rFore";
    if (on(c, ARM_R.shoulder, ARM_R.elbow)) return "rUp";
    if (on(c, ARM_L.elbow, ARM_L.hand)) return "lFore";
    if (on(c, ARM_L.shoulder, ARM_L.elbow)) return "lUp";
    for (let i = 0; i < 2; i++) if (on(c, HIPS[i], KNEES[i])) return `thigh${i}` as Key;
    return null;
  };
  const home: Record<Key, { parent: TransformNode; origin: Vector3 }> = {
    rUp: { parent: armR.shoulder, origin: ARM_R.shoulder }, rFore: { parent: armR.elbow, origin: ARM_R.elbow },
    lUp: { parent: armL.shoulder, origin: ARM_L.shoulder }, lFore: { parent: armL.elbow, origin: ARM_L.elbow },
    thigh0: { parent: hips[0], origin: HIPS[0] }, thigh1: { parent: hips[1], origin: HIPS[1] },
    shin0: { parent: swivel, origin: SWIVEL }, shin1: { parent: swivel, origin: SWIVEL },
  };
  const found = new Map<Key, number>();
  const shadows = scene.lights.map((l) => l.getShadowGenerator()).filter((g): g is ShadowGenerator => g instanceof ShadowGenerator);
  for (const m of meshes.slice()) {
    if (!(m instanceof Mesh) || !BODY.test(m.name)) continue;
    for (const [key, piece] of cutIslands(m, classify)) {
      found.set(key, (found.get(key) ?? 0) + piece.metadata.islands);
      piece.parent = home[key].parent;
      piece.position.copyFrom(home[key].origin.scale(-1));
      piece.metadata = m.metadata;   // { hs: "duong" }: clickable, outlined
      piece.receiveShadows = m.receiveShadows;
      for (const g of shadows) g.addShadowCaster(piece, false);
      meshes.push(piece);
    }
  }
  const missing = (Object.keys(home) as Key[]).filter((k) => !found.get(k));
  if (missing.length) console.error(`rigDuong: no mesh islands for ${missing.join(", ")} (studio.glb changed?); those parts stay put`);

  // his frame: right = shoulder line (left → right), fwd = where he faces
  const up = Vector3.Up();
  const right = ARM_R.shoulder.subtract(ARM_L.shoulder); right.y = 0; right.normalize();
  const fwd = Vector3.Cross(up, right).normalize();
  const yaw = (v: Vector3) => Math.atan2(v.x, v.z);
  let turn = yaw(faceDir) - yaw(fwd);
  turn = Math.atan2(Math.sin(turn), Math.cos(turn));

  // standing: thighs swing down to vertical, the pelvis moves so the knees stay where they are
  const thighTurn = HIPS.map((h, i) => fromTo(KNEES[i].subtract(h), up.scale(-1)));
  const thighLen = Vector3.Distance(HIPS[0], KNEES[0]);
  const rise = KNEES[0].subtract(HIPS[0]).add(up.scale(thighLen));

  // arm poses in body space: turns of the upper arm (u) and forearm (l) from the typing pose
  const rest = (a: Arm) => ({ u0: a.elbow.subtract(a.shoulder).normalize(), l0: a.hand.subtract(a.elbow).normalize() });
  const restR = rest(ARM_R), restL = rest(ARM_L);
  // hands on hips: two-bone IK to a point at the side of the pelvis, elbows out and a little back
  const akimbo = (a: Arm, r: ReturnType<typeof rest>, side: number) => {
    const target = pelvis.add(right.scale(0.2 * side)).add(up.scale(0.07)).add(fwd.scale(0.03));
    const e = ik(a.shoulder, Vector3.Distance(a.shoulder, a.elbow), Vector3.Distance(a.elbow, a.hand), target, right.scale(side).subtract(fwd.scale(0.45)));
    return { u: fromTo(r.u0, e.elbow.subtract(a.shoulder)), l: fromTo(r.l0, e.hand.subtract(e.elbow)) };
  };
  const akiR = akimbo(ARM_R, restR, 1), akiL = akimbo(ARM_L, restL, -1);
  const waveUpper = fromTo(restR.u0, right.scale(0.72).add(fwd.scale(0.42)).add(up.scale(0.12)));
  const waveFore = up.add(right.scale(0.18)).add(fwd.scale(0.12)).normalize();

  const headBase = head?.rotationQuaternion?.clone() ?? Quaternion.Identity();

  let start: number | null = null;   // when the hello began; null = going back to the desk
  const w = { spin: 0, stand: 0, wave: 0, akiR: 0, akiL: 0, swing: 0 };
  const RATE = { spin: 4.5, stand: 3.6, wave: 6, akiR: 5, akiL: 5, swing: 6 };
  const qa = new Quaternion(), qb = new Quaternion(), ql = new Quaternion(), tmp = new Vector3(), mat = new Matrix();
  const I = Quaternion.Identity();

  /** Body-space turns of the upper arm and forearm → the shoulder and elbow pivots (they hang under the leaning torso). */
  const setArm = (a: { shoulder: TransformNode; elbow: TransformNode }, upper: Quaternion, fore: Quaternion, lean: Quaternion) => {
    a.shoulder.rotationQuaternion!.copyFrom(lean.conjugate().multiply(upper));
    a.elbow.rotationQuaternion!.copyFrom(upper.conjugate().multiply(fore));
  };

  scene.onBeforeRenderObservable.add(() => {
    const dt = Math.min(0.05, scene.getEngine().getDeltaTime() / 1000);
    const e = start === null ? -1 : (performance.now() - start) / 1000;
    const armsOut = w.wave + w.akiR + w.akiL;
    // in: swivel 0–0.8 s, stand up from 0.7 s, left hand to the hip at 1.1 s, right hand waves 1.2–3.9 s then to the hip
    // out: arms down, then sit down, then swivel back
    const g = start !== null
      ? { spin: 1, stand: e > 0.7 ? 1 : 0, wave: e > 1.2 && e < 3.9 ? 1 : 0, akiR: e >= 3.9 ? 1 : 0, akiL: e > 1.1 ? 1 : 0, swing: e > 1.6 && e < 3.7 ? 1 : 0 }
      : { spin: w.stand < 0.06 ? 0 : 1, stand: armsOut < 0.12 ? 0 : 1, wave: 0, akiR: 0, akiL: 0, swing: 0 };
    for (const k of Object.keys(w) as (keyof typeof w)[]) {
      w[k] = reduced ? g[k] : w[k] + (g[k] - w[k]) * Math.min(1, dt * RATE[k]);
      if (Math.abs(w[k] - g[k]) < 1e-4) w[k] = g[k];
    }

    Quaternion.RotationAxisToRef(up, turn * w.spin, swivel.rotationQuaternion!);
    // rising: the pelvis comes forward and up over the feet; the upper body leans forward on the way
    torso.position.copyFrom(pelvis.subtract(SWIVEL)).addInPlace(rise.scale(smooth(w.stand)));
    const lean = Quaternion.RotationAxis(right, -0.35 * Math.sin(Math.PI * w.stand));
    torso.rotationQuaternion!.copyFrom(lean);
    hips.forEach((h, i) => {
      Quaternion.SlerpToRef(I, thighTurn[i], w.stand, qa);
      h.rotationQuaternion!.copyFrom(lean.conjugate().multiply(qa));
    });

    // right arm: typing → wave → hands on hips; left arm: typing → hands on hips
    Quaternion.SlerpToRef(I, waveUpper, w.wave, qa);
    const swing = reduced ? 0 : Math.sin(Math.max(0, e - 1.6) * Math.PI * 2 * 1.6) * 0.42 * w.swing;
    Quaternion.RotationAxis(fwd, swing).toRotationMatrix(mat);
    Vector3.TransformNormalToRef(waveFore, mat, tmp);
    Quaternion.FromUnitVectorsToRef(restR.l0, tmp.normalize(), ql);
    Quaternion.SlerpToRef(I, ql, w.wave, qb);
    setArm(armR, Quaternion.Slerp(qa, akiR.u, w.akiR), Quaternion.Slerp(qb, akiR.l, w.akiR), lean);
    setArm(armL, Quaternion.Slerp(I, akiL.u, w.akiL), Quaternion.Slerp(I, akiL.l, w.akiL), lean);

    if (head) head.rotationQuaternion = Quaternion.RotationAxis(fwd, -0.16 * w.wave).multiply(Quaternion.RotationAxis(right, -0.08 * w.spin)).multiply(headBase);
  });

  return {
    /** Turn round, stand up and say hello (true), or sit back down at the desk (false). */
    hello(on: boolean) {
      if (on && start === null) start = performance.now();
      if (!on) start = null;
    },
  };
}

const smooth = (t: number) => t * t * (3 - 2 * t);
function fromTo(a: Vector3, b: Vector3) {
  const q = new Quaternion();
  Quaternion.FromUnitVectorsToRef(a.normalizeToNew(), b.normalizeToNew(), q);
  return q;
}
/** Two-bone IK: where the elbow and hand go for a hand target, bending toward `hint`. */
function ik(shoulder: Vector3, a: number, b: number, target: Vector3, hint: Vector3) {
  const st = target.subtract(shoulder);
  const d = Math.min(a + b - 1e-3, Math.max(Math.abs(a - b) + 1e-3, st.length()));
  const dir = st.normalize();
  const x = (a * a - b * b + d * d) / (2 * d), h = Math.sqrt(Math.max(0, a * a - x * x));
  const perp = hint.subtract(dir.scale(Vector3.Dot(hint, dir))).normalize();
  const elbow = shoulder.add(dir.scale(x)).add(perp.scale(h));
  return { elbow, hand: shoulder.add(dir.scale(d)) };
}
function distToSegment(p: Vector3, a: Vector3, b: Vector3) {
  const ab = b.subtract(a);
  const t = Math.max(0, Math.min(1, Vector3.Dot(p.subtract(a), ab) / ab.lengthSquared()));
  return Vector3.Distance(p, a.add(ab.scale(t)));
}

/**
 * Splits mesh islands (connected triangles, vertices welded by position) off a mesh. `pick` gets each island's
 * bounding-box centre and names the piece it goes to, or null to leave it. Returns one new mesh per name; the
 * original keeps only the triangles not taken.
 */
function cutIslands<K extends string>(mesh: Mesh, pick: (center: Vector3) => K | null) {
  const out = new Map<K, Mesh>();
  const pos = mesh.getVerticesData("position");
  const idx = mesh.getIndices();
  if (!pos || !idx) return out;
  const n = pos.length / 3;
  const parent = new Int32Array(n).map((_, i) => i);
  const find = (i: number): number => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
  const join = (a: number, b: number) => { a = find(a); b = find(b); if (a !== b) parent[a] = b; };
  const weld = new Map<string, number>();
  for (let i = 0; i < n; i++) {
    const k = `${pos[i * 3].toFixed(4)},${pos[i * 3 + 1].toFixed(4)},${pos[i * 3 + 2].toFixed(4)}`;
    const w = weld.get(k);
    if (w === undefined) weld.set(k, i); else join(i, w);
  }
  for (let t = 0; t < idx.length; t += 3) { join(idx[t], idx[t + 1]); join(idx[t], idx[t + 2]); }

  const box = new Map<number, { min: Vector3; max: Vector3 }>();
  for (let i = 0; i < n; i++) {
    const r = find(i), v = new Vector3(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
    const b = box.get(r);
    if (!b) box.set(r, { min: v.clone(), max: v.clone() }); else { b.min.minimizeInPlace(v); b.max.maximizeInPlace(v); }
  }
  const owner = new Map<number, K>();
  const count = new Map<K, number>();
  for (const [r, b] of box) {
    const key = pick(Vector3.Center(b.min, b.max));
    if (key) { owner.set(r, key); count.set(key, (count.get(key) ?? 0) + 1); }
  }
  if (!owner.size) return out;

  const kinds = mesh.getVerticesDataKinds();
  const keep: number[] = [];
  const tris = new Map<K, number[]>();
  for (let t = 0; t < idx.length; t += 3) {
    const key = owner.get(find(idx[t]));
    if (!key) { keep.push(idx[t], idx[t + 1], idx[t + 2]); continue; }
    if (!tris.has(key)) tris.set(key, []);
    tris.get(key)!.push(idx[t], idx[t + 1], idx[t + 2]);
  }
  for (const [key, list] of tris) {
    const remap = new Map<number, number>();
    for (const i of list) if (!remap.has(i)) remap.set(i, remap.size);
    const vd = new VertexData();
    for (const kind of kinds) {
      const src = mesh.getVerticesData(kind);
      const size = mesh.getVertexBuffer(kind)?.getSize();
      if (!src || !size) continue;
      const dst = new Float32Array(remap.size * size);
      for (const [from, to] of remap) for (let c = 0; c < size; c++) dst[to * size + c] = src[from * size + c];
      vd.set(dst, kind);
    }
    vd.indices = list.map((i) => remap.get(i)!);
    const piece = new Mesh(`${mesh.name}_${key}`, mesh.getScene());
    vd.applyToMesh(piece);
    piece.material = mesh.material;
    piece.metadata = { islands: count.get(key) };
    out.set(key, piece);
  }
  mesh.setIndices(keep);
  return out;
}
