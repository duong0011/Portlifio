// IK on a rigged Actor's bones, after its clips have posed them (rig.ts): two-bone chains (a leg, an arm) brought to a
// target, and the feet kept planted on the ground while the body moves, turns or blends between clips. A planted foot
// stays where it touched down until its clip lifts it (the correction it carries then fades out over the swing) or until
// it is left too far behind (standing and turning, starting, stopping): then it takes a short step to where the pose has
// it, one foot at a time, the other one holding.
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";

const UP = new Vector3(0, 1, 0);
const _s = new Vector3(), _t = new Vector3(), _q = new Quaternion();

/** A node's world matrix with its whole chain brought up to date (the pose was just set). */
export function refresh(n: TransformNode) {
  const chain: TransformNode[] = [];
  for (let x: TransformNode | null = n; x; x = x.parent as TransformNode | null) chain.unshift(x);
  for (const x of chain) x.computeWorldMatrix(true);
  return n.getWorldMatrix();
}
export const posOf = (n: TransformNode, out = new Vector3()) => refresh(n).getTranslationToRef(out);
/** The rotation of a world matrix, scale taken out. */
function rotOf(M: Matrix, out: Matrix) { M.decompose(_s, _q, _t); Matrix.FromQuaternionToRef(_q, out); return out; }
const _W = new Matrix(), _P = new Matrix(), _D = new Matrix(), _L = new Matrix(), _qd = new Quaternion();
/** Sets a node's local rotation so that its world rotation becomes W (rows as Babylon's: world = local × parent). */
export function setWorldRot(n: TransformNode, W: Matrix) {
  const p = n.parent as TransformNode | null;
  if (p) { rotOf(refresh(p), _P).invertToRef(_P); W.multiplyToRef(_P, _L); } else _L.copyFrom(W);
  n.rotationQuaternion ??= new Quaternion();
  Quaternion.FromRotationMatrixToRef(_L, n.rotationQuaternion);
}
export const worldRot = (n: TransformNode, out = new Matrix()) => rotOf(refresh(n), out);
/** The world rotation taking direction u to direction v. */
export function fromTo(u: Vector3, v: Vector3, out = new Matrix()) {
  Quaternion.FromUnitVectorsToRef(u.normalizeToNew(), v.normalizeToNew(), _qd);
  return Matrix.FromQuaternionToRef(_qd, out);
}
/** Turns a node in world space by D (after what it already has). */
export function rotateWorld(n: TransformNode, D: Matrix) {
  worldRot(n, _W).multiplyToRef(D, _D);
  setWorldRot(n, _D.clone());
}

/**
 * Two-bone IK: a (upper) and b (lower) turned so that c's origin (the end: ankle, wrist) reaches the target, keeping
 * the bend in the plane it already has (or toward `hint`, a world direction, when the limb is nearly straight).
 */
export function twoBone(a: TransformNode, b: TransformNode, c: TransformNode, target: Vector3, hint: Vector3, maxReach = 0.9995) {
  const A = posOf(a), B = posOf(b), C = posOf(c);
  const l1 = Vector3.Distance(A, B), l2 = Vector3.Distance(B, C);
  const toT = target.subtract(A);
  const d = Math.min((l1 + l2) * maxReach, Math.max(Math.abs(l1 - l2) + 1e-3, toT.length()));
  const dn = toT.normalize();
  const ab = B.subtract(A);
  let pp = ab.subtract(dn.scale(Vector3.Dot(ab, dn)));
  const hp = hint.subtract(dn.scale(Vector3.Dot(hint, dn)));
  if (pp.length() < 0.02 * l1) pp = hp; else pp.normalize().addInPlace(hp.normalizeToNew().scaleInPlace(0.05));
  pp.normalize();
  const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  const knee = A.add(dn.scale(x)).addInPlace(pp.scale(h));
  rotateWorld(a, fromTo(ab, knee.subtract(A)));
  const B2 = posOf(b), C2 = posOf(c);
  rotateWorld(b, fromTo(C2.subtract(B2), A.add(dn.scale(d)).subtractInPlace(B2)));
}

/** Rotates v about the world vertical by angle a (the same sense as a yaw of atan2(x, z)). */
const turnY = (v: Vector3, a: number) => { const c = Math.cos(a), s = Math.sin(a); return new Vector3(v.x * c + v.z * s, v.y, -v.x * s + v.z * c); };
const yawOf = (v: Vector3) => Math.atan2(v.x, v.z);
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const DROP = 0.035;   // how far the hips may be let down to reach a planted foot
const smooth = (u: number) => { u = Math.min(1, Math.max(0, u)); return u * u * (3 - 2 * u); };

type Side = {
  thigh: TransformNode; shin: TransformNode; foot: TransformNode; toe: TransformNode;
  ball0: number; ankle0: number;                                  // at rest, over the ground
  lock: { x: number; z: number; yaw: number } | null;             // where the ball of the foot is planted, the foot's yaw
  step: { u: number; dur: number; dx: number; dz: number; dyaw: number; lift: number; lx: number; lz: number } | null;  // a correction fading out (to a lead ahead of the pose, lx/lz)
  dx: number; dz: number; dyaw: number; lift: number;             // this frame's correction to the clip's foot
  up: boolean;                                                    // off the ground this frame (the clip's swing or a step)
  over: boolean;                                                  // planted where the leg could not reach last frame
};

/**
 * Keeps an Actor's feet on the ground. Call update() each frame after the clips have posed the skeleton and the
 * Actor's root is placed; `floor(x, z)` is the ground's height.
 */
export class Feet {
  readonly sides: Side[];
  private hips: TransformNode;
  /** the body's lean into a turn (a world up direction for the hips), set by the caller */
  readonly lean = new Vector3(0, 1, 0);
  private dropS = 0;   // how far the hips are let down, eased (never more than DROP)
  constructor(bones: Map<string, TransformNode>, private forward: () => Vector3) {
    const get = (n: string) => { const b = bones.get(n); if (!b) throw new Error(`ik: no bone ${n}`); return b; };
    this.hips = get("hips");
    this.sides = ["L", "R"].map((s) => {
      const foot = get(`foot.${s}`), toe = get(`toe.${s}`);
      return { thigh: get(`thigh.${s}`), shin: get(`shin.${s}`), foot, toe, ball0: 0, ankle0: 0, lock: null, step: null, dx: 0, dz: 0, dyaw: 0, lift: 0, up: false, over: false };
    });
  }
  /** The feet's heights over the ground in the rest pose (call once, the skeleton at rest, its root on the ground at y). */
  calibrate(groundY: number) {
    for (const s of this.sides) { s.ball0 = posOf(s.toe).y - groundY; s.ankle0 = posOf(s.foot).y - groundY; }
  }
  /** Lets go of both feet (a teleport): they take the pose's place at once. */
  reset() { for (const s of this.sides) { s.lock = null; s.step = null; s.over = false; } this.dropS = 0; }

  /**
   * `moving`: the body travels (a foot may be left further behind); `turning`: it is coming round a sharp turn;
   * `settle`: it is held still (walked into something): the planted feet stay where they are and a foot in the air is
   * set down where it lands, with no steps to the pose's stance until it moves again.
   */
  update(dt: number, floor: (x: number, z: number) => number, moving: boolean, weight = 1, turning = false, settle = false) {
    if (weight <= 0) { this.reset(); return; }
    // the lean into a turn, before the legs are solved (they then keep the feet where they are)
    if (Math.abs(this.lean.x) + Math.abs(this.lean.z) > 1e-4) rotateWorld(this.hips, fromTo(UP, this.lean));
    const fk = this.sides.map((s) => {
      const A = posOf(s.foot), B = posOf(s.toe);
      return { A, B, R: worldRot(s.foot), yaw: yawOf(B.subtract(A)) };
    });
    const stepping = () => this.sides.some((s) => s.step && s.step.lift > 0);
    // each leg's hip and length, for how far a planted foot can be held
    const legs = this.sides.map((s) => {
      const H = posOf(s.thigh), K = posOf(s.shin), A = posOf(s.foot);
      return { H, L: Vector3.Distance(H, K) + Vector3.Distance(K, A) };
    });
    this.sides.forEach((s, i) => {
      const { A, B, yaw } = fk[i];
      const g = floor(B.x, B.z);
      const contact = B.y - g < s.ball0 + 0.025 && A.y - g < s.ankle0 + 0.05;
      s.up = !contact;
      const other = this.sides[1 - i];
      if (s.lock) {
        s.dx = s.lock.x - B.x; s.dz = s.lock.z - B.z; s.dyaw = wrap(s.lock.yaw - yaw);
        const off = Math.hypot(s.dx, s.dz);
        const far = off > (moving ? (turning ? 0.16 : 0.3) : 0.1) || Math.abs(s.dyaw) > (moving ? 0.7 : 0.38);
        // held out of reach: the leg near straight (the hips let down as far as they go) with the foot well off the pose,
        // on the ground (setting off, a sharp turn)
        const at = A.add(new Vector3(s.dx, 0, s.dz));
        at.y = Math.max(at.y, floor(at.x, at.z) + s.ankle0 - 0.01);
        const hip = legs[i].H.subtract(new Vector3(0, DROP, 0));
        const reach = off > 0.04 && Vector3.Distance(hip, at) > 0.95 * legs[i].L;
        if (s.over) { s.over = false; this.release(s, moving ? 0.16 : 0.24, 0.035 + Math.min(0.03, off * 0.15)); }   // never left hanging
        else if (settle) { /* held still: the foot stays put */ }
        else if (!contact) this.release(s, moving ? 0.12 : 0.24, off > 0.04 ? Math.min(0.06, 0.02 + off * 0.25) : 0);
        else if (reach && other.lock) this.release(s, 0.2, 0.04 + Math.min(0.03, off * 0.15));
        else if (far && other.lock && !stepping()) {
          // left behind: a step, unless the other foot is the one further off and can go first
          const oo = Math.hypot(other.lock.x - fk[1 - i].B.x, other.lock.z - fk[1 - i].B.z);
          if (oo <= off) this.release(s, 0.24, 0.05 + Math.min(0.03, off * 0.2));
        }
      }
      if (!s.lock) {
        if (s.step) {
          s.step.u = Math.min(1, s.step.u + dt / s.step.dur);
          const k = 1 - smooth(s.step.u);
          s.dx = s.step.dx * k + s.step.lx * (1 - k); s.dz = s.step.dz * k + s.step.lz * (1 - k); s.dyaw = s.step.dyaw * k;
          s.lift = Math.sin(Math.PI * s.step.u) * s.step.lift;
          if (s.step.u >= 1) {
            // landed: planted there (ahead of the pose, if it was stepping ahead of the body)
            if (s.step.lx || s.step.lz) s.lock = { x: B.x + s.step.lx, z: B.z + s.step.lz, yaw };
            s.step = null;
          }
          // a correction sliding along the ground (no lift) while the pose has the foot down again: plant it where it is
          else if (contact && s.step.lift < 1e-4) { s.step = null; s.lock = { x: B.x + s.dx, z: B.z + s.dz, yaw: yaw + s.dyaw }; }
        } else { s.dx = s.dz = s.dyaw = s.lift = 0; }
        if (!s.step && !s.lock && contact) s.lock = { x: B.x, z: B.z, yaw };
      } else s.lift = 0;
      if (s.lift > 0.005) s.up = true;
    });

    // the targets: the clip's foot turned about its ball and moved by the correction, never into the ground
    const targets = this.sides.map((s, i) => {
      const { A, B, R } = fk[i];
      const w = weight;
      const T = B.add(turnY(A.subtract(B), s.dyaw * w)).addInPlaceFromFloats(s.dx * w, s.lift * w, s.dz * w);
      const ball = B.add(new Vector3(s.dx * w, s.lift * w, s.dz * w));
      // planted: the ball of the foot on the ground, however high the clip has it (the heel still rolls up off it)
      if (s.lock) {
        // (eased off as the clip lifts it toward its release at 2.5 cm, so the foot comes up from the ground smoothly)
        const o = ball.y - floor(ball.x, ball.z) - s.ball0;
        const pin = o > 0 ? o * (1 - smooth((o - 0.01) / 0.015)) * w : 0;
        ball.y -= pin; T.y -= pin;
      }
      const sink = Math.max(floor(ball.x, ball.z) + s.ball0 - 0.002 - ball.y, floor(T.x, T.z) + s.ankle0 - 0.01 - T.y, 0);
      T.y += sink;
      const D = fromTo(new Vector3(0, 0, 1), turnY(new Vector3(0, 0, 1), s.dyaw * w));
      const Rw = R.multiply(D);
      return { T, Rw };
    });
    // the hips come down if a foot cannot be reached (a planted foot left behind, a blend of two strides)
    let drop = 0;
    this.sides.forEach((s, i) => {
      const H = posOf(s.thigh), K = posOf(s.shin), A = posOf(s.foot);
      const L = (Vector3.Distance(H, K) + Vector3.Distance(K, A)) * 0.995, T = targets[i].T;
      const hz = Math.hypot(T.x - H.x, T.z - H.z);
      if (Vector3.Distance(H, T) > L) {
        const need = hz >= L ? Infinity : (H.y - T.y) - Math.sqrt(L * L - hz * hz);
        // a planted foot further than the hips can come down for: it steps next frame rather than hang off the ground
        if (s.lock && need > DROP + 0.004) s.over = true;
        drop = Math.max(drop, Math.min(need, DROP));
      }
    });
    // let down a little at most, and eased both ways (no sag of a hand's width, no pop back up in one frame)
    const want = Math.min(drop, DROP);
    this.dropS += Math.max(-0.6 * dt, Math.min(1.5 * dt, want - this.dropS));   // down quickly, back up gently
    if (this.dropS > 1e-4) {
      const p = this.hips.parent as TransformNode | null, W = posOf(this.hips);
      W.y -= this.dropS;
      this.hips.position.copyFrom(p ? Vector3.TransformCoordinates(W, refresh(p).clone().invert()) : W);
    }
    const fwd = this.forward();
    this.sides.forEach((s, i) => {
      // a planted foot is reached for in full; a swinging one keeps its knee a little bent (no snap to straight)
      twoBone(s.thigh, s.shin, s.foot, targets[i].T, fwd, s.up ? 0.99 : 0.9995);
      setWorldRot(s.foot, targets[i].Rw);
    });
  }
  /**
   * A step of foot i (0 left, 1 right) started now and taken over dur seconds, lift at its highest, carried along by the
   * pose (a step out from the bench: the body moves under it), landing (lx, lz) ahead of the pose's foot; i = -1 picks
   * the foot furthest behind along (dx, dz).
   */
  stepNow(i: number, dur: number, lift: number, dx = 0, dz = 0, lx = 0, lz = 0) {
    if (i < 0) {
      const back = this.sides.map((s) => s.lock ? s.lock.x * dx + s.lock.z * dz : Infinity);
      i = back[0] <= back[1] ? 0 : 1;
    }
    const s = this.sides[i];
    if (s.lock) { this.release(s, dur, lift); s.step!.lx = lx; s.step!.lz = lz; }
    else if (s.step) { s.step.lx = lx; s.step.lz = lz; s.step.dur = Math.max(s.step.dur, dur); }
    return i;
  }
  private release(s: Side, dur: number, lift: number) {
    s.lock = null;
    s.step = { u: 0, dur, dx: s.dx, dz: s.dz, dyaw: s.dyaw, lift, lx: 0, lz: 0 };
  }
}

/** An arm's wrist brought toward a world point by weight w (0: as the clip has it), the elbow kept down and out. */
export function reach(upper: TransformNode, lower: TransformNode, hand: TransformNode, to: Vector3, w: number, hint: Vector3) {
  if (w <= 1e-3) return;
  const from = posOf(hand);
  twoBone(upper, lower, hand, Vector3.Lerp(from, to, w), hint);
}

/** Turns a bone about the world vertical by angle a (the sense of a yaw of atan2(x, z)). */
export function yawBone(n: TransformNode, a: number) {
  if (Math.abs(a) < 1e-5) return;
  const f = new Vector3(0, 0, 1);
  rotateWorld(n, fromTo(f, turnY(f, a)));
}
