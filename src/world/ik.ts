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
  step: { u: number; dur: number; dx: number; dz: number; dyaw: number; lift: number; lx: number; lz: number; y0?: number; planned?: boolean; land?: { x: number; z: number; yaw: number } } | null;  // a correction fading out (to a lead ahead of the pose, lx/lz); planned: asked for (stepNow)
  dx: number; dz: number; dyaw: number; lift: number;             // this frame's correction to the clip's foot
  up: boolean;                                                    // off the ground this frame (the clip's swing or a step)
  over: boolean;                                                  // planted where the leg could not reach last frame
  wait: boolean;                                                  // kept down this frame while the other foot lands
  hold: { x: number; z: number; yaw: number; y: number; t: number; x0: number; z0: number; dur: number; bump: number; quick?: boolean } | null;   // held still in the air: set down there (from where it is, x0/z0)
  heel: Vector3; ball: Vector3; tip: Vector3;                     // the sole's back, the ankle to the ball (the foot's frame), the toe's tip (the toe's)
  prev: Vector3 | null;                                           // the pose's ball last frame, from the hips in the body's frame
  shown: Vector3 | null;                                          // where its ball was put last frame (world)
  low: number;                                                    // how long it has been down, not yet planted
};
const SET_DOWN = 0.1;
// a foot coming down is planted once the clip has it (nearly) still on the ground, not as soon as it is low: the clip's
// foot still goes on forward with the body for a frame or two over the ground, and planted early it is left that far
// behind for the whole of its stance (the leg out of reach at the end of it: the hips pulled down, the foot let go early)
const PLANT_SPEED = 0.6;   // how long a foot in the air takes to be set down where it is (held still)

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
      return {
        thigh: get(`thigh.${s}`), shin: get(`shin.${s}`), foot, toe, ball0: 0, ankle0: 0, lock: null, step: null,
        dx: 0, dz: 0, dyaw: 0, lift: 0, up: false, over: false, wait: false, hold: null, heel: Vector3.Zero(), ball: Vector3.Zero(), tip: Vector3.Zero(), prev: null, shown: null, low: 0,
      };
    });
  }
  /** The feet's heights over the ground in the rest pose (call once, the skeleton at rest, its root on the ground at y). */
  calibrate(groundY: number) {
    for (const s of this.sides) {
      const A = posOf(s.foot), B = posOf(s.toe);
      s.ball0 = B.y - groundY; s.ankle0 = A.y - groundY;
      // the sole's ends on the ground: the heel behind the ankle, the tip ahead of the ball (as a shoe has them)
      const f = new Vector3(B.x - A.x, 0, B.z - A.z), len = f.length();
      f.scaleInPlace(1 / Math.max(1e-4, len));
      const heel = new Vector3(A.x - f.x * 0.7 * len, groundY, A.z - f.z * 0.7 * len);
      const tip = new Vector3(B.x + f.x * 0.4 * len, groundY, B.z + f.z * 0.4 * len);
      const iF = worldRot(s.foot).invert(), iT = worldRot(s.toe).invert();
      s.heel = Vector3.TransformNormal(heel.subtract(A), iF);
      s.ball = Vector3.TransformNormal(B.subtract(A), iF);
      s.tip = Vector3.TransformNormal(tip.subtract(B), iT);
    }
  }
  /** Lets go of both feet (a teleport): they take the pose's place at once. */
  reset() { for (const s of this.sides) { s.lock = null; s.step = null; s.over = false; s.hold = null; s.prev = null; s.shown = null; s.low = 0; } this.prevH = null; this.dropS = 0; this.relaxed = null; this.settled = false; this.planned = false; }
  private settled = false;                  // held still last frame
  private prevH: Vector3 | null = null;     // the hips last frame (with each foot's prev: how fast the clip carries it)
  private planned = false;                  // steps were asked for while held still (the step off the bench): no closing step after
  private relaxed: number | null = null;    // standing as the feet were left after being held still (the body's yaw then)

  /**
   * `moving`: the body travels (a foot may be left further behind); `turning`: it is coming round a sharp turn;
   * `settle`: it is held still (walked into something): the planted feet stay where they are and a foot in the air is
   * set down where it lands, with no steps to the pose's stance until it moves again. `walk`: how much of the pose is
   * the walk (or run) cycle, the rest the standing pose it is blended from.
   */
  update(dt: number, floor: (x: number, z: number) => number, moving: boolean, weight = 1, turning = false, settle = false, walk = 1) {
    if (weight <= 0) { this.reset(); return; }
    // the lean into a turn, before the legs are solved (they then keep the feet where they are)
    if (Math.abs(this.lean.x) + Math.abs(this.lean.z) > 1e-4) rotateWorld(this.hips, fromTo(UP, this.lean));
    const fk = this.sides.map((s) => {
      const A = posOf(s.foot), B = posOf(s.toe);
      return { A, B, R: worldRot(s.foot), Rt: worldRot(s.toe), yaw: yawOf(B.subtract(A)) };
    });
    const stepping = () => this.sides.some((s) => s.step && s.step.lift > 0);
    // let go after being held still (walked into something): one step closes the stance (the foot further off), and the
    // other stays where it is unless it is well off, until the body moves or turns
    const bodyYaw = yawOf(this.forward());
    // how fast the clip carries each foot over the ground, the body's turn left out (a foot turned with the body on the
    // spot is still; one carried forward with it at the end of its swing is not)
    const H0 = posOf(this.hips), pH = this.prevH;
    this.prevH = H0;
    const carried = fk.map(({ B }, i) => {
      const s = this.sides[i], local = turnY(new Vector3(B.x - H0.x, 0, B.z - H0.z), -bodyYaw), p = s.prev;
      s.prev = local;
      if (!p || !pH || dt <= 0) return 0;
      const d = turnY(local.subtract(p), bodyYaw);
      return Math.hypot(d.x + H0.x - pH.x, d.z + H0.z - pH.z) / dt;
    });
    if (this.settled && !settle && !moving && !this.planned) {
      const offs = this.sides.map((s, i) => s.lock ? Math.hypot(s.lock.x - fk[i].B.x, s.lock.z - fk[i].B.z) : 0);
      const i = offs[0] >= offs[1] ? 0 : 1, s = this.sides[i];
      if (s.lock && offs[i] > 0.04) this.release(s, 0.3, this.shuffle(offs[i]));
      this.relaxed = bodyYaw;
    }
    if (moving || settle || (this.relaxed !== null && Math.abs(wrap(bodyYaw - this.relaxed)) > 0.25)) this.relaxed = null;
    this.settled = settle;
    if (!settle) this.planned = false;
    // each leg's hip and length, for how far a planted foot can be held
    const legs = this.sides.map((s) => {
      const H = posOf(s.thigh), K = posOf(s.shin), A = posOf(s.foot);
      return { H, L: Vector3.Distance(H, K) + Vector3.Distance(K, A) };
    });
    // stopped dead (run into something) with both feet off the ground, the run's stride still in the air: the lower one
    // is set down at once, straight down where it is; the other comes down in its own time (held: set down as below)
    const free = (s: Side) => !s.lock && !(s.step && s.step.lift > 0) && !s.hold;
    const gap = fk.map(({ B }, i) => B.y - floor(B.x, B.z) - this.sides[i].ball0 + this.sides[i].lift);
    const dead = settle && free(this.sides[0]) && free(this.sides[1]) && Math.max(...gap) > 0.02 ? (gap[0] <= gap[1] ? 0 : 1) : -1;
    this.sides.forEach((s, i) => {
      const { A, B, yaw } = fk[i];
      const g = floor(B.x, B.z);
      const contact = B.y - g < s.ball0 + 0.025 && A.y - g < s.ankle0 + 0.05;
      // (only while the walk carries it: stopping, the pose's feet drift back to the stance with nothing to wait for;
      // and never for long)
      s.low = contact && !s.lock && !s.step ? s.low + dt : 0;
      const still = !moving || carried[i] < PLANT_SPEED || s.low > 0.07;
      s.up = !contact;
      const other = this.sides[1 - i];
      s.wait = false;
      if (s.lock) {
        s.dx = s.lock.x - B.x; s.dz = s.lock.z - B.z; s.dyaw = wrap(s.lock.yaw - yaw);
        const off = Math.hypot(s.dx, s.dz);
        const far = off > (moving ? (turning ? 0.16 : 0.3) : this.relaxed !== null ? 0.24 : 0.1) || Math.abs(s.dyaw) > (moving ? 0.7 : 0.38);
        // held out of reach: the leg near straight (the hips let down as far as they go) with the foot well off the pose,
        // on the ground (setting off, a sharp turn)
        const at = A.add(new Vector3(s.dx, 0, s.dz));
        at.y = Math.max(at.y, floor(at.x, at.z) + s.ankle0 - 0.01);
        const hip = legs[i].H.subtract(new Vector3(0, DROP, 0));
        const reach = off > 0.04 && Vector3.Distance(hip, at) > 0.95 * legs[i].L;
        // never left hanging (but one foot at a time: with the other in the air it holds on, the leg at full stretch)
        if (s.over && other.lock) { s.over = false; this.release(s, moving ? 0.16 : 0.24, this.relaxed !== null ? this.shuffle(off) : 0.035 + Math.min(0.03, off * 0.15)); }
        else if (settle) { /* held still: the foot stays put */ }
        else if (!contact) {
          // the clip lifts it (setting off) while the other foot is still in a step of its own (a turn on the spot): never
          // both in the air; that step is hurried down first and this one holds on until it has landed
          const os = other.step;
          if (!other.lock && os && os.lift > 0 && os.u < 1) { s.wait = true; if ((1 - os.u) * os.dur > 0.08) os.dur = 0.08 / (1 - os.u); }
          else this.release(s, moving ? 0.12 : 0.24, off > 0.04 ? Math.min(0.06, 0.02 + off * 0.25) : 0);
        }
        else if (reach && other.lock) this.release(s, this.relaxed !== null ? 0.26 : 0.2, this.relaxed !== null ? this.shuffle(off) : 0.04 + Math.min(0.03, off * 0.15));
        else if (far && other.lock && !stepping()) {
          // left behind: a step, unless the other foot is the one further off and can go first
          const oo = Math.hypot(other.lock.x - fk[1 - i].B.x, other.lock.z - fk[1 - i].B.z);
          if (oo <= off) this.release(s, 0.24, 0.05 + Math.min(0.03, off * 0.2));
        }
      }
      if (s.over && !s.lock) s.over = false;
      if (!s.lock && (settle || i === dead || s.hold?.quick) && !s.step?.planned) {
        // held still with this foot in the air (the clip's swing, or a step): set down right where it is, not carried on
        // along the ground by a clip still fading out
        if (!s.hold) {
          // (drawn in toward the hip if it is further out than the leg can reach to the ground: a foot reaching out in a
          // long stride is set down where it can stand, not left hanging)
          // (from where the foot was shown last frame: the body stopped short, the pose's foot this frame is not where it
          // was carried to, and the set-down takes it on from there with no jump)
          const sh = s.shown, ox = sh ? sh.x - (B.x + s.dx) : 0, oz = sh ? sh.z - (B.z + s.dz) : 0;
          const x0 = B.x + s.dx + ox, z0 = B.z + s.dz + oz;
          let x = x0, z = z0;
          const { H, L } = legs[i], ax = A.x + s.dx + ox - H.x, az = A.z + s.dz + oz - H.z, hz = Math.hypot(ax, az);
          const dy = H.y - DROP - (floor(x, z) + s.ankle0), maxH = Math.sqrt(Math.max(0, (0.95 * L) ** 2 - dy * dy));
          if (hz > maxH) { const k = (hz - maxH) / hz; x -= ax * k; z -= az * k; }
          const drawn = Math.hypot(x - x0, z - z0), y = Math.max(0, (sh ? sh.y : B.y + s.lift) - g - s.ball0);
          // (drawn in further than a couple of centimetres: a low step of its own, up, across and down)
          // (stopped dead: straight down, no faster than it was coming down in the run, and on its spot as it lands)
          const quick = i === dead;
          s.hold = {
            x, z, yaw: yaw + s.dyaw, y, t: 0, x0, z0, quick,
            dur: quick ? Math.max(0.06, (2 * y) / 2.4) + Math.min(0.06, drawn * 0.4) : drawn > 0.02 ? 0.22 + Math.min(0.08, drawn * 0.3) : SET_DOWN,
            bump: !quick && drawn > 0.02 ? this.shuffle(drawn) : 0,
          };
          s.step = null;
        }
        const h = s.hold;
        h.t += dt;
        // across to its spot while it comes down, there before it touches (no slide along the ground)
        const m = h.bump ? smooth((h.t / h.dur - 0.08) / 0.78) : smooth(h.t / (0.75 * h.dur));
        s.dx = h.x0 + (h.x - h.x0) * m - B.x; s.dz = h.z0 + (h.z - h.z0) * m - B.z; s.dyaw = wrap(h.yaw - yaw);
        s.lift = g + s.ball0 + h.y * (h.quick ? (1 - Math.min(1, h.t / h.dur)) ** 2 : 1 - smooth(h.t / h.dur)) + h.bump * Math.sin(Math.PI * Math.min(1, h.t / h.dur)) - B.y;
        if (h.t >= h.dur) { s.lock = { x: h.x, z: h.z, yaw: h.yaw }; s.hold = null; s.lift = 0; }
      } else if (!s.lock) {
        if (s.hold) {
          // let go while being set down: what is left of it fades out as a step, from the height it had come down to
          s.step = { u: 0, dur: 0.16, dx: s.dx, dz: s.dz, dyaw: s.dyaw, lift: 0, lx: 0, lz: 0, y0: s.lift };
          s.hold = null;
        }
        if (s.step) {
          s.step.u = Math.min(1, s.step.u + dt / s.step.dur);
          // a lifted step leaves the ground before it travels and is over its spot before it comes down (no low sweep
          // along the ground at either end); a correction on the ground (no lift) slides over the whole of it
          const k = 1 - (s.step.lift > 0 ? smooth((s.step.u - 0.08) / 0.78) : smooth(s.step.u));
          s.dx = s.step.dx * k + s.step.lx * (1 - k); s.dz = s.step.dz * k + s.step.lz * (1 - k); s.dyaw = s.step.dyaw * k;
          s.lift = Math.sin(Math.PI * s.step.u) * s.step.lift + (s.step.y0 ?? 0) * (1 - smooth(s.step.u));
          // over its spot (the pose's foot down then): coming straight down there, even if the pose moves on meanwhile
          // (setting off); planted there, it then takes the pose's swing up from that spot if that has begun. (A step
          // asked for, carried along by the body coming over it (off the bench), is not.)
          if (s.step.lift > 0 && k <= 0 && !s.step.planned && (s.step.land || (contact && still))) {
            s.step.land ??= { x: B.x + s.dx, z: B.z + s.dz, yaw: yaw + s.dyaw };
            s.dx = s.step.land.x - B.x; s.dz = s.step.land.z - B.z; s.dyaw = wrap(s.step.land.yaw - yaw);
          }
          if (s.step.u >= 1) {
            // landed: planted there (ahead of the pose, if it was stepping ahead of the body)
            if (s.step.land) s.lock = { ...s.step.land };
            else if (s.step.lx || s.step.lz) s.lock = { x: B.x + s.step.lx, z: B.z + s.step.lz, yaw };
            s.step = null;
          }
          // a correction sliding along the ground (no lift) while the pose has the foot down again: plant it where it is
          else if (contact && s.step.lift < 1e-4 && s.lift < 0.005) { s.step = null; s.lock = { x: B.x + s.dx, z: B.z + s.dz, yaw: yaw + s.dyaw }; }
        } else {
          // following the clip's swing. Setting off, with the walk still only partly blended in over the stance, its
          // swing is that much lower (a foot shuffled forward over the ground): raised to the walk's own height,
          // coming down with it to its footfall
          const h = Math.max(0, B.y - g - s.ball0);
          const want = moving && walk > 0.02 && walk < 1 ? Math.min(0.05, (h * (1 - walk)) / Math.max(walk, 0.3)) : 0;
          s.dx = s.dz = s.dyaw = 0;
          s.lift += (want - s.lift) * Math.min(1, dt * (want > s.lift ? 15 : 30));
        }
        if (!s.step && !s.lock && contact && still && s.lift < 0.004) { s.lock = { x: B.x, z: B.z, yaw }; s.lift = 0; }
      } else { s.lift = 0; s.hold = null; }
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
        // (held still, it stays down however high the clip has it: standing up from the bench, being held up)
        const pin = o > 0 ? o * (settle || s.wait ? 1 : 1 - smooth((o - 0.01) / 0.015)) * w : 0;
        ball.y -= pin; T.y -= pin;
      }
      const D = fromTo(new Vector3(0, 0, 1), turnY(new Vector3(0, 0, 1), s.dyaw * w));
      const Rw = R.multiply(D);
      // never into the ground: the ball, and the sole's heel and tip as the foot (and its toe) are turned
      const Rt = fk[i].Rt.multiply(R.clone().invert()).multiply(Rw);
      const heel = T.add(Vector3.TransformNormal(s.heel, Rw));
      const ballN = T.add(Vector3.TransformNormal(s.ball, Rw));
      const tip = ballN.add(Vector3.TransformNormal(s.tip, Rt));
      const sink = Math.max(
        floor(ball.x, ball.z) + s.ball0 - 0.002 - ball.y,
        floor(heel.x, heel.z) - 0.002 - heel.y,
        floor(tip.x, tip.z) - 0.002 - tip.y, 0);
      T.y += sink;
      s.shown = new Vector3(ball.x, ball.y + sink, ball.z);
      return { T, Rw };
    });
    // the hips come down if a foot cannot be reached (a planted foot left behind, a blend of two strides)
    let drop = 0;
    this.sides.forEach((s, i) => {
      s.over = false;   // (as of this frame only: a foot out of reach a moment ago, while the other stepped, may be fine now)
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
    this.planned = true;
    if (s.lock) { this.release(s, dur, lift); s.step!.lx = lx; s.step!.lz = lz; s.step!.planned = true; }
    else if (s.step) { s.step.lx = lx; s.step.lz = lz; s.step.dur = Math.max(s.step.dur, dur); s.step.planned = true; }
    else if (s.hold) { s.step = { u: 0, dur, dx: s.dx, dz: s.dz, dyaw: s.dyaw, lift, lx, lz, planned: true }; s.hold = null; }
    return i;
  }
  /** a closing step's lift, after being held still: low, a shuffle into stance rather than a march */
  private shuffle(off: number) { return 0.025 + Math.min(0.01, off * 0.05); }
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
