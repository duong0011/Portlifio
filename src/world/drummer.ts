// The player at the lion drum (festival A11), posed over its clips by IK (the rig has no drumming clip). The sticks are
// the drum's own (festival.ts / drumKit.ts: split off the kit's drum, lying crossed on the skin): the player steps up,
// leans in and takes them up off the skin, lifts them and twirls them once into the ready pose; plays the song (rim taps
// on the first three beats of each measure, the wind-up on the third, the strike on Space: an accelerating snap down, a
// small overshoot into the skin, a bounce and an eased return, the whole body in it); and at the end lays them back
// exactly where they lay. Every phase is eased; nothing waits on the strike: the stick meets the skin 30 ms after the
// press (the next frame but one at 60 fps).
// Nothing restarts from a canned pose: the beat's motion (bob, sway, rim taps, wind-up) is a smooth function of the
// song's running beat phase, with no reset at a beat; a strike starts from where that stick is and how fast it is going
// (a press during a strike re-aims the stick down from there); the body's answers to strikes and arrow keys are
// impulses that add up and die away, each starting from nothing; the play fades in from the pickup and out into the
// put-down from wherever it was.
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { fromTo, posOf, reach, rotateWorld, yawBone } from "./ik";

/** One of the drum's sticks: its mesh (origin at the grip end on its axis, +y to the knob), where it lies at rest
 *  (world), its length (grip end to the knob's far end) and where its middle is (m from the grip). */
export interface DrumStick { mesh: Mesh; pos: Vector3; rot: Quaternion; len: number; mid: number }
/** Where to drum: the skin's centre and radius (world), the way to face (yaw: out over the drum), how far from the
 *  centre to stand to play and to lean in for the sticks, the sticks. */
export interface DrumSpot { center: Vector3; rim: number; yaw: number; play: number; pick: number; sticks: DrumStick[] }
export type DrumJudge = "perfect" | "great" | "cool" | "bad" | "miss" | null;
type Arrow = "left" | "up" | "right" | "down";

export interface DrummerBody {
  bones: Record<"spine" | "chest" | "head" | "shoulderL" | "shoulderR" | "upperL" | "foreL" | "handL" | "upperR" | "foreR" | "handR", TransformNode>;
  /** The player's place on the ground (moved here while stepping in and out) and its heading. */
  pos: Vector3; yaw(): number; setYaw(y: number): void;
  /** Walk there (each point in turn), then call back. */
  walk(path: [number, number][], then: () => void): void;
}

const TAU = Math.PI * 2, UP = new Vector3(0, 1, 0);
const clamp01 = (u: number) => Math.min(1, Math.max(0, u));
const smooth = (u: number) => { u = clamp01(u); return u * u * (3 - 2 * u); };
const easeIn = (u: number) => { u = clamp01(u); return u * u; };
const lerpV = (a: Vector3, b: Vector3, u: number) => Vector3.Lerp(a, b, u);
const nlerp = (a: Vector3, b: Vector3, u: number) => Vector3.Lerp(a, b, u).normalize();
/** The leading stick's height through a strike (1 up and ready, 0 the tip on the skin, below 0 pressed into it), by the
 *  time since the press: an accelerating snap (30 ms), an overshoot, a soft bounce, a short settle, an eased return. */
export const strikeH = (s: number) => s < 0 ? 1 : s < 0.03 ? 1 - easeIn(s / 0.03)
  : s < 0.045 ? -0.06 * Math.sin((Math.PI / 2) * ((s - 0.03) / 0.015))
  : s < 0.125 ? -0.06 + 0.18 * smooth((s - 0.045) / 0.08)
  : s < 0.175 ? 0.12 - 0.06 * smooth((s - 0.125) / 0.05)
  : s < 0.6 ? 0.06 + 0.94 * smooth((s - 0.175) / 0.425) : 1;
/** When the stick meets the skin, after the press (s). */
export const CONTACT = 0.03;
/** The strike's push through the body: in just after the snap (the body follows the arm), dying away after. */
const pulse = (s: number) => s < 0 ? 0 : s < 0.1 ? smooth(s / 0.1) : Math.exp(-(s - 0.1) / 0.18);
/** A bump over u in [0, 1]: from rest to 1 and back to rest, no jolt at either end. */
const bump = (u: number) => u <= 0 || u >= 1 ? 0 : (1 - Math.cos(TAU * u)) / 2;
/** The beat's bob over a beat (phase f in [0, 1)): lowest just after the beat, periodic and smooth. */
const bob = (f: number) => 0.5 + 0.5 * Math.cos(TAU * (f - 0.12));
/** A stick's strike from where it was (h0) and how fast it was going (v0, per s): a cubic to the skin at CONTACT
 *  arriving fast, then strikeH's overshoot, bounce, settle and return. */
function strikeFrom(h0: number, v0: number, s: number) {
  if (s < 0) return h0;
  if (s >= CONTACT) return strikeH(s);
  const u = s / CONTACT, vC = -2 * Math.max(h0, 0.25) / CONTACT;
  const u2 = u * u, u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * h0 + (u3 - 2 * u2 + u) * CONTACT * v0 + (u3 - u2) * CONTACT * vC;
}
/** (the put-down: the sticks are down on the skin at RELEASE; the rest is the hands letting go and the arms easing back) */
export const STEP_IN = 0.3, GRAB = 0.38, PICK = 1.0, PUT = 0.85, RELEASE = 0.32;

export function createDrummer(b: DrummerBody) {
  const B = b.bones;
  const now = () => performance.now() / 1000;
  type Hand = { up: TransformNode; fore: TransformNode; hand: TransformNode; sg: number; stick: DrumStick; held: boolean; restAxis: Vector3; grab: Vector3; slip: Vector3; slipT: number };
  let d: {
    spot: DrumSpot; phase: "walk" | "pick" | "play" | "put"; t0: number; from: Vector3; yaw0: number; hands: Hand[];
    onReady: (() => void) | null; onDone: (() => void) | null;
    /** the song's beat phase: beat n at base + n * len (null until the first beat) */
    base: number | null; len: number; playT: number;
    /** each stick's last strike (from h0 at speed v0), and its fellow's sympathetic dips */
    strikes: ({ t: number; h0: number; v0: number } | null)[]; dips: number[][];
    /** the body's answers to strikes (amp, a Perfect's hop and toss) and arrow keys, summed */
    impulses: { t: number; amp: number; perfect: boolean }[]; moves: { a: Arrow; t: number; hand: number }[];
    twirls: number; hits: number;
    /** the play's last pose, faded out into the put-down */
    last: { lean: number; nod: number; chest: number; headYaw: number; shrug: number; y: number; lateral: number; palms: Vector3[]; dirs: Vector3[] } | null;
  } | null = null;
  // the frame: forward (the way faced), right, and the places to stand
  const F = new Vector3(), R = new Vector3();
  const frame = (yaw: number) => { F.set(Math.sin(yaw), 0, Math.cos(yaw)); R.set(Math.cos(yaw), 0, -Math.sin(yaw)); };
  const standAt = (s: DrumSpot, dist: number) => new Vector3(s.center.x - Math.sin(s.yaw) * dist, 0, s.center.z - Math.cos(s.yaw) * dist);
  const axisOf = (q: Quaternion) => { const m = new Matrix(); q.toRotationMatrix(m); return Vector3.TransformNormal(UP, m).normalize(); };

  /** Go to the drum and take the sticks up; onReady once they are in hand and up. */
  function start(spot: DrumSpot, onReady: () => void) {
    frame(spot.yaw);
    const c = spot.center;
    // the left hand takes the stick whose middle is further to the left
    const sticks = spot.sticks.map((s) => { const restAxis = axisOf(s.rot); return { s, restAxis, grab: s.pos.add(restAxis.scale(s.mid)) }; })
      .sort((p, q) => Vector3.Dot(p.grab.subtract(c), R) - Vector3.Dot(q.grab.subtract(c), R));
    const hands: Hand[] = [[B.upperL, B.foreL, B.handL, -1], [B.upperR, B.foreR, B.handR, 1]].map(([up, fore, hand, sg], i) =>
      ({ up: up as TransformNode, fore: fore as TransformNode, hand: hand as TransformNode, sg: sg as number, stick: sticks[i].s, held: false, restAxis: sticks[i].restAxis, grab: sticks[i].grab, slip: Vector3.Zero(), slipT: 0 }));
    d = { spot, phase: "walk", t0: now(), from: b.pos.clone(), yaw0: b.yaw(), hands, onReady, onDone: null,
      base: null, len: 0.577, playT: 0, strikes: [null, null], dips: [[], []], impulses: [], moves: [], twirls: 0, hits: 0, last: null };
    // walk up behind the drum (round its side when coming from the front), then step in to lean over it
    const back = standAt(spot, spot.play + 0.3), p = b.pos, rel = p.subtract(c);
    const path: [number, number][] = [];
    if (Vector3.Dot(rel, F) > -0.4) { const side = Vector3.Dot(rel, R) >= 0 ? 1 : -1; path.push([c.x + R.x * side * 1.5 - F.x * 0.3, c.z + R.z * side * 1.5 - F.z * 0.3]); }
    path.push([back.x, back.z]);
    const arrive = () => { if (d?.phase === "walk") { d.phase = "pick"; d.t0 = now(); d.from = b.pos.clone(); d.yaw0 = b.yaw(); } };
    if (Math.hypot(back.x - p.x, back.z - p.z) < 0.35 && path.length === 1) arrive();
    else b.walk(path, arrive);
  }
  /** Lay the sticks back where they lay (or, not yet taken up, just leave); onDone when they are down. */
  function stop(onDone: () => void) {
    if (!d) { onDone(); return; }
    if (d.phase === "walk" || (d.phase === "pick" && !d.hands.some((h) => h.held))) { for (const h of d.hands) rest(h); d = null; onDone(); return; }
    d.phase = "put"; d.t0 = now(); d.from = b.pos.clone(); d.onDone = onDone; d.onReady = null;
  }
  const rest = (h: Hand) => { h.held = false; h.stick.mesh.position.copyFrom(h.stick.pos); h.stick.mesh.rotationQuaternion!.copyFrom(h.stick.rot); };

  // ------------------------------------------------------------ the body, before the feet are planted
  /** Places the player (stepping in and out) and returns the root's offsets this frame (bob, dip, hop, side step). */
  function body() {
    if (!d || d.phase === "walk") return null;
    const t = now(), s = d.spot;
    frame(s.yaw);
    const pick = standAt(s, s.pick), play = standAt(s, s.play);
    let lateral = 0, y = 0;
    if (d.phase === "pick") {
      const u = t - d.t0, k = smooth(u / STEP_IN);
      if (u < STEP_IN) { b.pos.copyFrom(lerpV(d.from, pick, k)); b.setYaw(d.yaw0 + Math.atan2(Math.sin(s.yaw - d.yaw0), Math.cos(s.yaw - d.yaw0)) * k); }
      else { b.setYaw(s.yaw); b.pos.copyFrom(lerpV(pick, play, smooth((u - STEP_IN - 0.45) / 0.3))); }
    } else if (d.phase === "put") {
      const u = t - d.t0, fade = 1 - smooth(u / 0.25);
      b.pos.copyFrom(u < RELEASE ? lerpV(d.from, pick, smooth(u / 0.3)) : lerpV(pick, play, smooth((u - RELEASE - 0.06) / (PUT - RELEASE - 0.06))));
      if (d.last) { y = d.last.y * fade; lateral = d.last.lateral * fade; }
    } else {
      b.pos.copyFrom(play); b.setYaw(s.yaw);
      const f = phaseOf(t), inW = smooth((t - d.playT) / 0.2);
      y = f === null ? 0 : -0.025 * bob(f % 1) * inW;
      for (const k of d.impulses) {
        const sh = t - k.t;
        y += -0.04 * k.amp * pulse(sh) + (k.perfect ? 0.06 * bump((sh - 0.1) / 0.34) : 0);
      }
      for (const m of d.moves) {
        const env = bump((t - m.t) / 0.5);
        if (m.a === "left" || m.a === "right") lateral += (m.a === "right" ? 1 : -1) * 0.055 * env;
        if (m.a === "down") y -= 0.05 * env;
      }
      if (d.last) { d.last.y = y; d.last.lateral = lateral; }
    }
    return { x: R.x * lateral, y, z: R.z * lateral, roll: -lateral * 1.2 };
  }

  // ------------------------------------------------------------ the pose, after the clip and the feet
  const palmOf = (h: Hand) => { const w = posOf(h.hand), dir = w.subtract(posOf(h.fore)).normalize(); return { w, palm: w.add(dir.scale(0.05)), dir }; };
  /** The hand brought so that its palm (a little past the wrist) is at `to`, by w (0 the clip's, 1 all the way). */
  function handTo(h: Hand, to: Vector3, w: number, hint: Vector3) {
    // first the upper arm out from the clip's hanging to the side and a little down (the drummer's elbows out), so the
    // two-bone solve below only ever turns it part of the way: from straight down to an elbow raised high is near half
    // a turn, where the shortest turn's axis (and so the arm's twist) flips from one frame to the next
    if (w > 1e-3) {
      const cur = posOf(h.fore).subtract(posOf(h.up)).normalize(), guide = R.scale(h.sg * 0.8).subtract(UP.scale(0.6)).add(F.scale(0.1)).normalize();
      rotateWorld(h.up, fromTo(cur, nlerp(cur, guide, Math.min(1, w))));
    }
    for (let k = 0; k < 2; k++) { const p = palmOf(h); reach(h.up, h.fore, h.hand, to.subtract(p.dir.scale(0.05)), w, hint); }
  }
  /** A held stick in the palm: its grip `off` metres up from the palm along dir, turned from where it lay. */
  function hold(h: Hand, dirBase: Vector3, off: number, twirl: number, axis = R) {
    const tw = Matrix.RotationAxis(axis, twirl), dir = Vector3.TransformNormal(dirBase, tw).normalize();
    const M = new Matrix(); h.stick.rot.toRotationMatrix(M);
    const T = M.multiply(fromTo(h.restAxis, dirBase)).multiply(tw);
    Quaternion.FromRotationMatrixToRef(T, h.stick.mesh.rotationQuaternion!);
    const palm = palmOf(h).palm, slip = h.slip.scale(1 - smooth((now() - h.slipT) / 0.2));
    h.stick.mesh.position.copyFrom(palm.subtract(dir.scale(off)).add(slip));
    return { palm, tip: palm.add(dir.scale(h.stick.len - off)), dir };
  }
  const lean = (a: number) => { if (Math.abs(a) > 1e-4) rotateWorld(B.spine, fromTo(UP, UP.scale(Math.cos(a)).add(F.scale(Math.sin(a))))); };
  const nod = (a: number) => { if (Math.abs(a) > 1e-4) rotateWorld(B.head, fromTo(F, F.scale(Math.cos(a)).subtract(UP.scale(Math.sin(a))))); };
  const shrug = (bone: TransformNode, sg: number, a: number) => { if (a > 1e-4) { const s = R.scale(sg); rotateWorld(bone, fromTo(s, s.scale(Math.cos(a)).add(UP.scale(Math.sin(a))))); } };

  /** The song's beat phase now (beats since the first, fractional), or null before the first beat. */
  const phaseOf = (t: number) => d && d.base !== null ? Math.max(0, (t - d.base) / d.len) : null;
  /** Stick i's height now (1 up, 0 on the skin) from its last strike. */
  const heightOf = (i: number, t: number) => { const k = d?.strikes[i]; return k ? strikeFrom(k.h0, k.v0, t - k.t) : 1; };
  let probe: { phase: string; palms: Vector3[]; tips: Vector3[]; grabGap: number[]; elbow: number[]; bend: number[] } | null = null;
  function pose() {
    if (!d || d.phase === "walk") { probe = null; return; }
    const t = now(), s = d.spot, C = s.center;
    frame(s.yaw);
    const out = { phase: d.phase, palms: [] as Vector3[], tips: [] as Vector3[], grabGap: [] as number[], elbow: [] as number[], bend: [] as number[] };
    if (d.phase === "pick" || d.phase === "put") {
      const u = t - d.t0 - (d.phase === "pick" ? STEP_IN : 0);
      const leanK = d.phase === "pick" ? (u < 0.45 ? smooth(u / 0.35) : 1 - smooth((u - 0.45) / 0.3)) : (u < RELEASE ? smooth(u / 0.3) : 1 - smooth((u - RELEASE) / (PUT - RELEASE)));
      const fade = d.phase === "put" && d.last ? 1 - smooth(u / 0.25) : 0;
      lean(0.75 * leanK + (d.last?.lean ?? 0) * fade); nod(0.35 * leanK + (d.last?.nod ?? 0) * fade);
      if (fade > 0 && d.last) {
        yawBone(B.chest, d.last.chest * fade); yawBone(B.head, d.last.headYaw * fade);
        shrug(B.shoulderL, -1, d.last.shrug * fade); shrug(B.shoulderR, 1, d.last.shrug * fade);
      }
      for (const [i, h] of d.hands.entries()) {
        const S = posOf(h.up), hint = R.scale(h.sg * 0.9).subtract(UP.scale(0.4)).subtract(F.scale(0.3));
        const raised = raisedPose(h, S, 0), grabAt = h.grab.add(UP.scale(0.012));
        if (d.phase === "pick") {
          if (u < 0) continue;
          if (u < GRAB) { handTo(h, grabAt, smooth(u / GRAB), hint); out.grabGap.push(Vector3.Distance(palmOf(h).palm, h.grab)); continue; }
          const k = smooth((u - GRAB) / 0.3);
          handTo(h, lerpV(grabAt, raised.palm, k), 1, hint);
          if (!h.held) {
            // taken: the stick stays exactly where it lay this frame (the palm's last centimetre closed over 0.2 s)
            h.held = true; h.slipT = now(); h.slip = h.grab.subtract(palmOf(h).palm);
            out.grabGap.push(Vector3.Distance(palmOf(h).palm, h.grab));
          }
          const r = hold(h, nlerp(h.restAxis, raised.dir, k), h.stick.mid * (1 - smooth((u - 0.6) / 0.4)), TAU * smooth((u - 0.68) / 0.32));
          out.palms.push(r.palm); out.tips.push(r.tip);
        } else {
          if (u < RELEASE) {
            // from wherever the play left the stick (mid-strike, mid-tap, wound up) down onto its place
            const k = smooth(u / 0.3), from = d.last ? d.last.palms[i] : raised.palm, fromDir = d.last ? d.last.dirs[i] : raised.dir;
            handTo(h, lerpV(from, grabAt, k), 1, hint);
            h.slipT = now(); h.slip = h.grab.subtract(palmOf(h).palm).scale(k);   // set down exactly where it lay
            const r = hold(h, nlerp(fromDir, h.restAxis, k), h.stick.mid * k, 0);
            out.palms.push(r.palm); out.tips.push(r.tip);
            if (u > RELEASE - 0.03) out.grabGap.push(Vector3.Distance(palmOf(h).palm, h.grab));
          } else {
            // let go: the hands lift off the sticks and fall back into the clip's pose
            // (carried to where the clip has the hand, then given back to it: a move, not a swing of the blend)
            if (h.held) rest(h);
            const v = u - RELEASE, clipPalm = palmOf(h).palm, up = grabAt.add(UP.scale(0.1 * smooth(v / 0.15)));
            handTo(h, lerpV(up, clipPalm, smooth((v - 0.05) / 0.42)), 1 - smooth((v - 0.36) / 0.17), hint);
          }
        }
      }
      if (d.phase === "pick" && u >= PICK) { d.phase = "play"; d.playT = t; const r = d.onReady; d.onReady = null; r?.(); }
      if (d.phase === "put" && u >= PUT) { const r = d.onDone; d = null; probe = null; r?.(); return; }
    } else {
      // the song: rim taps on beats 1-3, the wind-up into the 4th (the strike's), the strike when struck; all by the
      // running beat phase and the strikes' and keys' own clocks
      const f = phaseOf(t), inW = smooth((t - d.playT) / 0.2), m4 = f === null ? 0 : f % 4;
      const wind = inW * (m4 < 2 ? 0 : m4 < 3 ? smooth((m4 - 2) / 0.85) : 1 - smooth((m4 - 3.05) / 0.6));
      let leanA = inW * (0.06 - 0.05 * wind), nodA = f === null ? 0 : inW * 0.05 * bob(f % 1), headYaw = 0;
      for (const k of d.impulses) {
        const sh = t - k.t;
        leanA += 0.12 * k.amp * pulse(sh);
        nodA += 0.17 * k.amp * pulse(sh) - (k.perfect ? 0.28 * bump((sh - 0.12) / 0.6) : 0);   // a Perfect's head toss after
      }
      for (const m of d.moves) {
        const env = bump((t - m.t) / 0.5);
        if (m.a === "down") nodA += 0.25 * env;
        if (m.a === "left" || m.a === "right") headYaw += (m.a === "right" ? 1 : -1) * 0.5 * env;   // right: toward the lion
      }
      const chestYaw = f === null ? 0 : inW * Math.sin(Math.PI * f) * 0.06;
      lean(leanA); yawBone(B.chest, chestYaw); nod(nodA); if (Math.abs(headYaw) > 1e-4) yawBone(B.head, headYaw);
      const last = { lean: leanA, nod: nodA, chest: chestYaw, headYaw, shrug: 0.18 * wind, y: d.last?.y ?? 0, lateral: d.last?.lateral ?? 0, palms: [] as Vector3[], dirs: [] as Vector3[] };
      for (const [i, h] of d.hands.entries()) {
        shrug(i ? B.shoulderR : B.shoulderL, h.sg, 0.18 * wind);
        const S = posOf(h.up), L = h.stick.len;
        const raised = raisedPose(h, S, wind);
        // its strike from where it was, less a sympathetic dip when its fellow strikes alone
        let hv = heightOf(i, t);
        for (const k of d.dips[i]) hv -= 0.15 * bump((t - k) / 0.3) * clamp01(hv);
        // a rim tap on beats 1-3 (the sticks in turn), quieter as the wind-up comes and while the stick strikes
        const k = f === null ? -1 : Math.floor(f), tapU = f === null ? 1 : f - k;
        const tap = k >= 0 && k % 4 < 3 && k % 2 === i ? inW * bump(tapU / 0.5) * (1 - wind) * clamp01((hv - 0.6) / 0.4) : 0;
        const rimK = C.subtract(F.scale(s.rim - 0.04)).add(R.scale(h.sg * 0.1)), rimDir = F.scale(0.5).subtract(UP.scale(0.85)).normalize();
        const conK = C.subtract(F.scale(0.1)).add(R.scale(h.sg * 0.13)), conDir = F.scale(0.8).subtract(UP.scale(0.6)).normalize();
        const basePalm = lerpV(raised.palm, rimK.subtract(rimDir.scale(L)), tap * 0.55), baseDir = nlerp(raised.dir, rimDir, tap * 0.55);
        const conPalm = conK.subtract(conDir.scale(L));
        const palm = hv >= 0 ? lerpV(conPalm, basePalm, hv) : conPalm.add(UP.scale(hv * 0.2));
        let dir = hv >= 0 ? nlerp(conDir, baseDir, hv) : conDir;
        const hint = R.scale(h.sg * (0.9 + 0.4 * wind)).subtract(UP.scale(0.4)).subtract(F.scale(0.3));
        handTo(h, palm, 1, hint);
        // near the skin the stick is aimed at its spot from where the palm really got to, so the tip meets the skin
        const near = 1 - clamp01(hv / 0.3), aim = conK.add(UP.scale(Math.min(0, hv) * 0.2)).subtract(palmOf(h).palm).normalize();
        dir = nlerp(dir, aim, near);
        let tw = 0;
        for (const m of d.moves) if (m.a === "up" && m.hand === i) tw += TAU * smooth((t - m.t) / 0.34);
        const r = hold(h, dir, 0, tw % TAU, F.scale(-h.sg));   // (a twirl spins it out to its side, clear of the drum)
        out.palms.push(r.palm); out.tips.push(r.tip);
        last.palms.push(r.palm); last.dirs.push(r.dir);
      }
      d.last = last;
      // what has died away
      d.impulses = d.impulses.filter((k) => t - k.t < 1.5); d.moves = d.moves.filter((m) => t - m.t < 0.65);
      d.dips = d.dips.map((L) => L.filter((k) => t - k < 0.3));
    }
    for (const h of d.hands) {
      const a = posOf(h.up), e = posOf(h.fore), w = posOf(h.hand), u1 = e.subtract(a), u2 = w.subtract(e);
      out.elbow.push(Math.acos(Math.max(-1, Math.min(1, Vector3.Dot(u1.normalizeToNew(), u2.normalizeToNew())))) * 180 / Math.PI);
      out.bend.push(Vector3.Dot(Vector3.Cross(u1, u2), F) * h.sg);   // the elbow's bend: its sign must not flip
    }
    probe = out;
  }
  /** Ready: the palm by the shoulder and a little out, the stick up and a little out; wound up (wind 1) higher and
   *  wider (clear of the face), the stick back over the shoulder, the elbows out. */
  function raisedPose(h: Hand, S: Vector3, wind: number) {
    return {
      palm: S.add(F.scale(0.17 - 0.05 * wind)).add(R.scale(h.sg * (0.09 + 0.2 * wind))).add(UP.scale(0.07 + 0.08 * wind)),
      dir: F.scale(0.45 - 0.7 * wind).add(UP).add(R.scale(h.sg * (0.12 + 0.5 * wind))).normalize(),   // (wound up: fanned out, seen beside the head)
    };
  }

  return {
    start, stop, body, pose,
    get active() { return !!d; },
    /** Holding the player still: at the drum (or walking up to it by itself). */
    get phase() { return d?.phase ?? null; },
    /** A strike (Perfect: both sticks, else each in turn), judged j (null: not in a window). */
    hit(j: DrumJudge) {
      if (d?.phase !== "play") return;
      const t = now(), dd = d;
      // the stick more ready (higher) strikes, in turn when level; a Perfect both. Each starts from where it is.
      const h = [heightOf(0, t), heightOf(1, t)];
      const lead = Math.abs(h[0] - h[1]) > 0.05 ? (h[0] > h[1] ? 0 : 1) : dd.hits % 2;
      const go = j === "perfect" ? [0, 1] : [lead];
      for (const i of go) dd.strikes[i] = { t, h0: h[i], v0: (heightOf(i, t) - heightOf(i, t - 0.008)) / 0.008 };
      if (go.length === 1) dd.dips[1 - lead].push(t);
      dd.hits++;
      dd.impulses.push({ t, amp: j === "perfect" ? 1.6 : j === "great" ? 1.2 : j === "bad" || j === "miss" ? 0.7 : 1, perfect: j === "perfect" });
    },
    /** A beat of the song (n from 0; len: a beat's length in s): keeps the running beat phase on the song's clock. */
    beat(n: number, len: number) {
      if (!d) return;
      const base = now() - n * len;
      d.len = len; d.base = d.base === null ? base : d.base + (base - d.base) * 0.3;
    },
    /** An arrow key: a step and a look to that side (right: toward the lion), a stick twirl (up), a dip (down). */
    move(a: Arrow) { if (d?.phase === "play") d.moves.push({ a, t: now(), hand: a === "up" ? d.twirls++ % 2 : 0 }); },
    get probe() { return probe; },
  };
}
export type Drummer = ReturnType<typeof createDrummer>;
