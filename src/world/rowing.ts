// Rowing a sampan standing up, as on the rivers of the south: the rower at the stern faces the bow and pushes on two long
// oars, each held to a post on the hull's side. The oar turns about its post, so one stroke decides everything: where the
// blade is, where the handle is, and from the handles the rower's whole pose (the hands brought to them with IK, the back
// and hips leaning into the push, one foot ahead of the other). The pose is made once per rig as a looping clip, "Row",
// which the crowd bakes like the clips from Blender. The boat's frame: bow at +z, its waterline at y 0.
import { Animation } from "@babylonjs/core/Animations/animation";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { posOf, refresh, rotateWorld, setWorldRot, twoBone, worldRot } from "./ik";
import { accumulate, Pose, type Clip, type RigAsset } from "./rig";

/** Where the rower stands, and the deck under them. */
export const ROWER = { z: -2.13, y: 0.3 };
/** The top of each oar's post (x: to either side), and the oar's length inboard to the grip and outboard to the blade's middle. */
export const POST = { x: 0.62, y: 1.0, z: -1.92 };
export const OAR = { grip: 0.52, blade: 1.5 };
/** Seconds a stroke. */
export const STROKE = 2.8;
const FPS = 15, SWEEP = 0.42;

/** Which way the oar on side s (−1, 1) points from its post at `phase` of the stroke: at 0 the blade goes in, ahead of the
 *  post; until π it is drawn aft through the water; then it is lifted and carried forward again. */
export function oarDir(phase: number, s: number, out: Vector3) {
  const dip = Math.tanh(2.2 * Math.sin(phase));
  return out.set(s * 0.88, 0.15 - 0.31 * dip - POST.y, SWEEP * Math.cos(phase)).normalize();
}
/** How deep in the water the blade is (0 out, 1 in). */
export const inWater = (phase: number) => Math.max(0, Math.tanh(2.2 * Math.sin(phase)));

const spin = (t: TransformNode, a: number) => rotateWorld(t, Matrix.RotationX(a));

/** The rig with a "Row" clip added, made from how it stands idle. */
export function withRowing(asset: RigAsset): RigAsset {
  const idle = asset.clips.get("Idle");
  if (!idle) throw new Error(`rowing: rig ${asset.id} has no Idle clip`);
  const bones = new Map<string, TransformNode>();
  for (const n of asset.node.getDescendants(false)) if (n instanceof TransformNode && !(n instanceof Mesh)) bones.set(n.name, n);
  const bone = (name: string) => { const n = bones.get(name); if (!n) throw new Error(`rowing: rig ${asset.id} has no bone ${name}`); return n; };
  const hips = bone("hips"), spine = bone("spine"), chest = bone("chest"), neck = bone("neck");
  const sides = [["L", 1], ["R", -1]].map(([k]) => ({
    up: bone(`upper_arm.${k}`), fore: bone(`forearm.${k}`), hand: bone(`hand.${k}`), thigh: bone(`thigh.${k}`), shin: bone(`shin.${k}`), foot: bone(`foot.${k}`),
  }));

  const rest = new Map<TransformNode, { q: Quaternion; p: Vector3 }>();
  for (const n of bones.values()) { n.rotationQuaternion ??= Quaternion.FromEulerVector(n.rotation); rest.set(n, { q: n.rotationQuaternion.clone(), p: n.position.clone() }); }
  const pose = new Pose();
  accumulate(pose, idle, 0, 1);
  const stand = () => { for (const [name, n] of bones) { const r = rest.get(n)!; n.rotationQuaternion!.copyFrom(pose.q.get(name) ?? r.q); n.position.copyFrom(pose.p.get(name) ?? r.p); } };

  stand();
  const origin = posOf(asset.node).clone();
  const ankles = sides.map((s) => ({ at: posOf(s.foot).clone(), rot: worldRot(s.foot).clone() })), hips0 = posOf(hips).clone();
  const count = Math.round(STROKE * FPS), keys = new Map<string, { q: { frame: number; value: Quaternion }[]; p: { frame: number; value: Vector3 }[] }>();
  for (const name of bones.keys()) keys.set(name, { q: [], p: [] });
  const dir = new Vector3(), ahead = new Vector3(0, 0, 1);
  for (let f = 0; f <= count; f++) {
    const phase = (f / count) * 2 * Math.PI, push = -Math.cos(phase);   // −1 leaning back at the catch, 1 at the push's end
    stand();
    // the hips go with the push over bent knees, one foot ahead
    hips.position.copyFrom(Vector3.TransformCoordinates(hips0.add(new Vector3(0, -0.045, 0.02 + 0.05 * push)), refresh(hips.parent as TransformNode).clone().invert()));
    const lean = 0.1 + 0.12 * push;
    spin(spine, lean * 0.6); spin(chest, lean * 0.4); spin(neck, -lean * 0.8);
    sides.forEach((s, i) => {
      const side = Math.sign(ankles[i].at.x - hips0.x);
      twoBone(s.thigh, s.shin, s.foot, ankles[i].at.add(new Vector3(side * 0.03, 0, side > 0 ? 0.17 : -0.15)), ahead);
      setWorldRot(s.foot, ankles[i].rot);
      // the palm on the handle: the wrist short of it along the forearm
      oarDir(phase, side, dir);
      const grip = new Vector3(side * POST.x, POST.y - ROWER.y, POST.z - ROWER.z).subtractInPlace(dir.scale(OAR.grip)).addInPlace(origin);
      const target = grip.clone(), out = new Vector3(side * 0.8, -0.6, -0.4);
      for (let k = 0; k < 3; k++) {
        twoBone(s.up, s.fore, s.hand, target, out);
        const along = posOf(s.hand).subtract(posOf(s.fore)).normalize();
        target.copyFrom(grip).subtractInPlace(along.scaleInPlace(0.075));
      }
    });
    for (const [name, n] of bones) {
      const k = keys.get(name)!, last = k.q[k.q.length - 1]?.value, q = n.rotationQuaternion!.clone();
      if (last && Quaternion.Dot(last, q) < 0) q.scaleInPlace(-1);
      k.q.push({ frame: f, value: q }); k.p.push({ frame: f, value: n.position.clone() });
    }
  }
  for (const [n, r] of rest) { n.rotationQuaternion!.copyFrom(r.q); n.position.copyFrom(r.p); }
  refresh(asset.node);

  const meta = { frames: count, fps: FPS, loop: true };
  const track = (name: string, prop: string, type: number, k: { frame: number; value: unknown }[]) => {
    const a = new Animation(`Row_${name}_${prop}`, prop, FPS, type, Animation.ANIMATIONLOOPMODE_CYCLE);
    a.setKeys(k as Parameters<Animation["setKeys"]>[0]);
    return a;
  };
  const row: Clip = {
    name: "Row", meta, duration: count / FPS,
    tracks: [...keys].map(([name, k]) => ({ bone: name, rot: track(name, "rotationQuaternion", Animation.ANIMATIONTYPE_QUATERNION, k.q), pos: track(name, "position", Animation.ANIMATIONTYPE_VECTOR3, k.p) })),
  };
  return { ...asset, clips: new Map([...asset.clips, ["Row", row]]), meta: { ...asset.meta, clips: { ...asset.meta.clips, Row: meta } } };
}
