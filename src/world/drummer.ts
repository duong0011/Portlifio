// The player at the lion drum (festival A11), posed over its clips by IK (the rig has no drumming clip). The sticks are
// the drum's own (festival.ts / drumKit.ts: split off the kit's drum, lying crossed on the skin): the player steps up,
// leans in and takes them up off the skin, lifts them and twirls them once into the ready pose; plays the song (rim taps
// on the first three beats of each measure, the wind-up on the third, the strike on Space: a whip to the skin,
// a bounce and an eased return, the whole body in it); and at the end lays them back
// exactly where they lay. Every phase is eased; nothing waits on the strike: the stick meets the skin 30 ms after the
// press (the next frame but one at 60 fps).
// Nothing restarts from a canned pose: the beat's motion (bob, sway, rim taps, wind-up) is a smooth function of the
// song's running beat phase, with no reset at a beat; a strike starts from the last visible pose
// (a press during a strike re-aims the stick down from there); the body's answers to strikes and arrow keys are
// impulses that add up and die away, each starting from nothing; the play fades in from the pickup and out into the
// put-down from wherever it was.
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { fromTo, posOf, setWorldRot, worldRot, rotateWorld, yawBone } from "./ik";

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
/** The nominal strike envelope for callers (1 up and ready, 0 the tip on the skin, below 0 pressed into it), by the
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
/** (the put-down: the sticks are down on the skin at RELEASE; the rest is the hands letting go and the arms easing back) */
export const STEP_IN = 0.3, GRAB = 0.38, PICK = 1.0, PUT = 0.85, RELEASE = 0.32;

export function createDrummer(b: DrummerBody) {
  const B = b.bones;
  const now = () => performance.now() / 1000;
  type Swing = { upper: Quaternion; fore: Quaternion; wrist: Quaternion; dir: Vector3 };
  type Hand = { up: TransformNode; fore: TransformNode; hand: TransformNode; sg: number; stick: DrumStick; held: boolean; restAxis: Vector3; grab: Vector3; slip: Vector3; slipT: number; swing?: Swing };
  let d: {
    spot: DrumSpot; phase: "walk" | "pick" | "play" | "put"; t0: number; from: Vector3; yaw0: number; hands: Hand[];
    onReady: (() => void) | null; onDone: (() => void) | null;
    /** the song's beat phase: beat n at base + n * len (null until the first beat) */
    base: number | null; len: number; playT: number;
    /** each stick's last strike, from its last visible pose */
    strikes: ({ t: number; variation: number; trailing: boolean; from?: Swing } | null)[];
    /** the body's answers to strikes (strength and leading hand) and arrow keys, summed */
    impulses: { t: number; amp: number; perfect: boolean; lead: number; index: number }[]; moves: { a: Arrow; t: number; hand: number }[];
    twirls: number; hits: number;
    /** the play's last pose, faded out into the put-down */
    last: { lean: number; nod: number; chest: number; headYaw: number; shrug: number[]; y: number; lateral: number; palms: Vector3[]; dirs: Vector3[]; pitches: number[]; poles: Vector3[] } | null;
  } | null = null;
  // the frame: forward (the way faced), right, and the places to stand
  const F = new Vector3(), R = new Vector3();
  const frame = (yaw: number) => { F.set(Math.sin(yaw), 0, Math.cos(yaw)); R.set(-Math.cos(yaw), 0, Math.sin(yaw)); };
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
      base: null, len: 0.577, playT: 0, strikes: [null, null], impulses: [], moves: [], twirls: 0, hits: 0, last: null };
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
  /** Places the player (stepping in and out) and returns the root's offsets this frame (bob, dip, lift, side step). */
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
      y = f === null ? 0 : -0.014 * bob(f % 1) * inW;
      for (const k of d.impulses) {
        const sh = t - k.t;
        y += -0.024 * k.amp * pulse(sh) + (k.perfect ? 0.023 * bump((sh - 0.11) / 0.4) : 0);
      }
      for (const m of d.moves) {
        const env = bump((t - m.t) / 0.5);
        if (m.a === "left" || m.a === "right") lateral += (m.a === "right" ? 1 : -1) * 0.044 * env;
        if (m.a === "down") y -= 0.032 * env;
      }
      if (d.last) { d.last.y = y; d.last.lateral = lateral; }
    }
    // Lateral and roll follow the screen. Camera right is Minh’s left.
    return { x: -R.x * lateral, y, z: -R.z * lateral, roll: -lateral * 1.2 };
  }

  // ------------------------------------------------------------ the pose, after the clip and the feet
  // Minh's fingers lie along local +x on the left, -x on the right. The thumb is on +z.
  const grip = 0.055, readyPitch = 0.31;
  const palmOf = (h: Hand) => {
    const dir = Vector3.TransformNormal(new Vector3(-h.sg, 0, 0), worldRot(h.hand));
    return { palm: posOf(h.hand).add(dir.scale(grip)) };
  };
  /** Solve to the fist with an explicit elbow plane. The clip supplies the upper arm's twist. */
  function handTo(h: Hand, to: Vector3, w: number, hint: Vector3, pitch = 0, elbow = 0, wrist = 0, accent = 0) {
    const A = posOf(h.up), E = posOf(h.fore), W = posOf(h.hand);
    const arm = E.subtract(A), fore = W.subtract(E), a = arm.length(), b = fore.length();
    const target = to.subtract(A), n = target.normalizeToNew();
    const pole = hint.subtract(n.scale(Vector3.Dot(n, hint))).normalize();
    // The wrist turns about the forearm's transverse axis. Account for that turn in the reach.
    const span = Math.hypot(b + grip * Math.cos(pitch), grip * Math.sin(pitch));
    const dist = Math.max(0.1, Math.min(target.length(), a + span - 0.003));
    const x = (a * a + dist * dist - span * span) / (2 * dist);
    const low = n.scale(x).add(pole.scale(Math.sqrt(Math.max(0, a * a - x * x))));
    // In the high guard the elbow goes forward first. Leave room beside the headset.
    const side = R.scale(h.sg);
    const highArm = F.scale(0.81).add(side.scale(0.6 + 0.13 * accent)).add(UP.scale(0.565 + 0.115 * accent));
    const highFore = UP.add(F.scale(0.145 - 0.025 * accent)).add(side.scale(0.095));
    const upper = nlerp(low.normalizeToNew(), highArm.normalize(), elbow);
    const lower = nlerp(n.scale(dist).subtract(low).normalize(), highFore.normalize(), wrist);
    const across = Vector3.Cross(UP, lower).normalize();
    const turn = Math.atan2(grip * Math.sin(pitch), b + grip * Math.cos(pitch));
    const down = (v: Vector3, angle: number) => Vector3.TransformNormal(v, Matrix.RotationAxis(across, angle));
    const foreDir = down(lower, -turn), fist = down(lower, pitch - turn);
    const original = [h.up, h.fore, h.hand].map(bone => bone.rotationQuaternion!.clone());
    rotateWorld(h.up, fromTo(arm, upper));
    rotateWorld(h.fore, fromTo(posOf(h.hand).subtract(posOf(h.fore)), foreDir));
    const X = fist.scale(-h.sg), Y = across.scale(-h.sg), Z = Vector3.Cross(X, Y);
    setWorldRot(h.hand, Matrix.FromXYZAxesToRef(X, Y, Z, new Matrix()));
    [h.up, h.fore, h.hand].forEach((bone, i) => {
      const q = bone.rotationQuaternion!;
      Quaternion.SlerpToRef(original[i], q, w, q);
    });
    // Close the fingers into the palm and oppose the thumb.
    for (const child of h.hand.getChildren()) {
      const bone = child as TransformNode;
      if (/Fingers_[LR]$/.test(child.name)) bone.rotationQuaternion!.multiplyInPlace(Quaternion.RotationAxis(new Vector3(0, 0, 1), h.sg * 1.48 * w));
      if (/Thumb_[LR]$/.test(child.name)) bone.rotationQuaternion!.multiplyInPlace(Quaternion.RotationYawPitchRoll(h.sg * 0.55 * w, 0.45 * w, h.sg * 0.48 * w));
    }
  }
  // A short phrase of stronger and softer blows, including different accents on the same side.
  const phrase = [0.8, -0.95, 1, -0.7, 0.72, -1, 0.92];
  const emphasis = (index: number) => phrase[index % phrase.length];
  const swingWeights = (u: number) => [smooth(u / 0.68), smooth((u - 0.27) / 0.73), smooth((u - 0.53) / 0.47)];
  /** Stagger the peaks inside the 30 ms snap. Keep the wrist relative to the moving forearm. */
  function whip(h: Hand, from: Swing, u: number) {
    const weights = swingWeights(u);
    const turn = (bone: TransformNode, start: Quaternion, end: Quaternion, k: number) => {
      const q = Quaternion.Slerp(start, end, k);
      setWorldRot(bone, Matrix.FromQuaternionToRef(q, new Matrix()));
    };
    const fore = Quaternion.FromRotationMatrix(worldRot(h.fore));
    turn(h.up, from.upper, Quaternion.FromRotationMatrix(worldRot(h.up)), weights[0]);
    turn(h.fore, from.fore, fore, weights[1]);
    const wrist = h.hand.rotationQuaternion!;
    Quaternion.SlerpToRef(from.wrist, wrist, weights[2], wrist);
  }
  /** A held stick in the palm: its grip `off` metres up from the palm along dir, turned from where it lay. */
  function hold(h: Hand, dirBase: Vector3, off: number, twirl: number, axis = R) {
    const tw = Matrix.RotationAxis(axis, twirl), dir = Vector3.TransformNormal(dirBase, tw).normalize();
    const M = new Matrix(); h.stick.rot.toRotationMatrix(M);
    const T = M.multiply(fromTo(h.restAxis, dirBase)).multiply(tw);
    Quaternion.FromRotationMatrixToRef(T, h.stick.mesh.rotationQuaternion!);
    const palm = palmOf(h).palm, slip = h.slip.scale(1 - smooth((now() - h.slipT) / 0.2));
    h.stick.mesh.position.copyFrom(palm.subtract(dir.scale(off)).add(slip));
    const centre = palm.add(slip);
    return { palm: centre, tip: centre.add(dir.scale(h.stick.len - off)), dir };
  }
  const lean = (a: number) => { if (Math.abs(a) > 1e-4) rotateWorld(B.spine, fromTo(UP, UP.scale(Math.cos(a)).add(F.scale(Math.sin(a))))); };
  const nod = (a: number) => { if (Math.abs(a) > 1e-4) rotateWorld(B.head, fromTo(F, F.scale(Math.cos(a)).subtract(UP.scale(Math.sin(a))))); };
  const shrug = (bone: TransformNode, sg: number, a: number) => { if (a > 1e-4) { const s = R.scale(sg); rotateWorld(bone, fromTo(s, s.scale(Math.cos(a)).add(UP.scale(Math.sin(a))))); } };

  /** The song's beat phase now (beats since the first, fractional), or null before the first beat. */
  const phaseOf = (t: number) => d && d.base !== null ? Math.max(0, (t - d.base) / d.len) : null;
  const lowPole = (h: Hand) => R.scale(h.sg * 0.31).subtract(UP).subtract(F.scale(0.12));
  function guard(h: Hand, shoulder: Vector3, skin: number) {
    const palm = shoulder.add(F.scale(0.35)).add(R.scale(h.sg * 0.018));
    palm.y = skin + 0.085 + h.sg * 0.007 + 0.36 * (shoulder.y - 1.2);
    return { palm, dir: F.subtract(R.scale(h.sg * 0.34)).add(UP.scale(0.065 + h.sg * 0.025)).normalize() };
  }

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
      lean(0.59 * leanK + (d.last?.lean ?? 0) * fade); nod(0.19 * leanK + (d.last?.nod ?? 0) * fade);
      if (fade > 0 && d.last) {
        yawBone(B.chest, d.last.chest * fade); yawBone(B.head, d.last.headYaw * fade);
        shrug(B.shoulderL, -1, d.last.shrug[0] * fade); shrug(B.shoulderR, 1, d.last.shrug[1] * fade);
      }
      for (const [i, h] of d.hands.entries()) {
        const S = posOf(h.up), hint = R.scale(h.sg * 0.9).subtract(UP.scale(0.4)).subtract(F.scale(0.3));
        const raised = guard(h, S, C.y), grabAt = h.grab.add(UP.scale(0.004));
        if (d.phase === "pick") {
          if (u < 0) continue;
          if (u < GRAB) { handTo(h, grabAt, smooth(u / GRAB), hint); out.grabGap.push(Vector3.Distance(palmOf(h).palm, h.grab)); continue; }
          const k = smooth((u - GRAB) / 0.3);
          const lift = bump((u - 0.58) / 0.42);
          handTo(h, lerpV(grabAt, raised.palm, k).add(UP.scale(0.095 * lift)), 1, nlerp(hint, lowPole(h), k), readyPitch * k);
          if (!h.held) {
            // taken: the stick stays exactly where it lay this frame (the palm's last centimetre closed over 0.2 s)
            h.held = true; h.slipT = now(); h.slip = h.grab.subtract(palmOf(h).palm);
            out.grabGap.push(Vector3.Distance(palmOf(h).palm, h.grab));
          }
          const spin = smooth((u - 0.58) / 0.42);
          const r = hold(h, nlerp(h.restAxis, raised.dir, k), h.stick.mid + (grip - h.stick.mid) * spin, TAU * spin, F.scale(h.sg));
          out.palms.push(r.palm); out.tips.push(r.tip);
        } else {
          if (u < RELEASE) {
            // from wherever the play left the stick (mid-strike, mid-tap, wound up) down onto its place
            const k = smooth(u / 0.3), from = d.last ? d.last.palms[i] : raised.palm, fromDir = d.last ? d.last.dirs[i] : raised.dir;
            const pole = nlerp(d.last?.poles[i] ?? lowPole(h), hint, k);
            handTo(h, lerpV(from, grabAt, k), 1, pole, (d.last?.pitches[i] ?? readyPitch) * (1 - k));
            if (h.swing) whip(h, h.swing, smooth(u / 0.26));
            h.slipT = now(); h.slip = h.grab.subtract(grabAt).scale(k);   // set down exactly where it lay
            const r = hold(h, nlerp(fromDir, h.restAxis, k), grip + (h.stick.mid - grip) * k, 0);
            out.palms.push(r.palm); out.tips.push(r.tip);
            if (u > RELEASE - 0.03) out.grabGap.push(Vector3.Distance(palmOf(h).palm, h.grab));
          } else {
            // let go: the hands lift off the sticks and fall back into the clip's pose
            if (h.held) rest(h);
            const v = u - RELEASE, up = grabAt.add(UP.scale(0.1 * smooth(v / 0.15)));
            handTo(h, up, 1 - smooth((v - 0.04) / 0.44), hint);
          }
        }
      }
      if (d.phase === "pick" && u >= PICK) { d.phase = "play"; d.playT = t; const r = d.onReady; d.onReady = null; r?.(); }
      if (d.phase === "put" && u >= PUT) { const r = d.onDone; d = null; probe = null; r?.(); return; }
    } else {
      const f = phaseOf(t), inW = smooth((t - d.playT) / 0.2);
      const beat = f === null ? -1 : Math.floor(f), fraction = f === null ? 0 : f - beat;
      const bar = f === null ? 0 : f % 4, next = d.hits % 2;
      const since = (bar - 3) * d.len;
      // Both hands prepare on the bar clock. Keep the same lead if another press follows in this bar.
      const { strikes, impulses, hits } = d;
      const start = t - since - 0.39;
      const first = impulses.find(hit => hit.t >= start);
      const prepared = first?.lead ?? next;
      const index = first?.index ?? hits;
      const strength = (n: number) => 0.91 + 0.09 * emphasis(n);
      const lift = (i: number, delay: number) => {
        const lead = i === prepared, phase = since + 0.39 - delay - (lead ? 0 : 0.075);
        const strike = strikes[i], sh = strike ? t - strike.t : Infinity;
        const height = lead ? strength(index) : 0.49;
        let amount = inW * height * smooth(phase / 0.305) * (1 - smooth((phase - 0.46) / 0.32));
        if (strike && strike.t >= start) amount = 0;
        for (const hit of impulses) {
          if (hit.t < (strike?.t ?? -Infinity)) continue;
          const u = t - hit.t;
          if (hit.perfect) {
            const v = u - delay - (hit.lead === i ? 0.05 : 0.12);
            amount = Math.max(amount, smooth(v / 0.315) * (1 - smooth((v - 0.33) / 0.34)));
          } else if (hit.lead === i) {
            // Rebound straight into a waiting guard, even if there is no further input.
            const v = sh - delay * 0.45;
            amount = Math.max(amount, 0.49 * smooth((v - CONTACT) / 0.19) * (1 - smooth((v - 0.39) / 0.31)));
          } else {
            // Finish the lift at normal speed. If the hand is low, give it the full arc.
            if (strike?.trailing !== undefined && impulses.some(k => k.perfect && k.t === strike.t && hit.t - k.t < 0.32)) continue;
            const v = u - delay * 0.15;
            const peak = strength(hit.index + 1) * (1 - smooth((v - 0.34) / 0.34));
            amount += Math.max(0, peak - amount) * smooth(v / 0.24);
          }
        }
        return amount;
      };
      // Transfer the chest turn over the rebound, independently of the waiting hand.
      let turn = (prepared ? -1 : 1) * (1 + 0.07 * emphasis(index)) * inW *
        smooth((since + 0.39) / 0.29) * (1 - smooth((since - 0.055) / 0.27));
      for (const hit of impulses) {
        const u = t - hit.t;
        const target = hit.perfect ? 0 : (hit.lead ? 1 : -1) * (1 + 0.07 * emphasis(hit.index + 1));
        const fade = 1 - smooth((u - 0.31) / 0.26);
        turn += (target - turn) * smooth(u / 0.15) * fade;
      }
      let forward = bump((since + 0.16) / 0.39);
      for (const hit of d.impulses) if (!hit.perfect) forward = Math.max(forward, bump((t - hit.t - 0.135) / 0.36));
      let leanA = inW * 0.105 - 0.035 * Math.abs(turn) + 0.12 * forward, nodA = inW * 0.105 - 0.078 * forward, headYaw = 0;
      for (const k of d.impulses) {
        leanA += 0.058 * k.amp * pulse(t - k.t - 0.018);
        nodA -= 0.035 * k.amp * pulse(t - k.t - 0.028);
      }
      for (const m of d.moves) {
        const env = bump((t - m.t - 0.025) / 0.5);
        if (m.a === "down") nodA += 0.11 * env;
        if (m.a === "left" || m.a === "right") headYaw += (m.a === "right" ? 1 : -1) * 0.42 * env;
      }
      // Keep Idle's turn in the guard. At full lift aim the chest relative to the drum.
      const facing = Vector3.TransformNormal(new Vector3(0, 0, 1), worldRot(B.chest));
      const idleYaw = Math.atan2(-Vector3.Dot(facing, R), Vector3.Dot(facing, F));
      const chestYaw = 0.26 * turn - idleYaw * clamp01(Math.abs(turn)) + (f === null ? 0 : inW * Math.sin(Math.PI * f) * 0.005);
      headYaw -= chestYaw * 0.72;
      lean(leanA); yawBone(B.chest, chestYaw); nod(nodA); yawBone(B.head, headYaw);
      const last = { lean: leanA, nod: nodA, chest: chestYaw, headYaw, shrug: [] as number[], y: d.last?.y ?? 0, lateral: d.last?.lateral ?? 0,
        palms: [] as Vector3[], dirs: [] as Vector3[], pitches: [] as number[], poles: [] as Vector3[] };
      for (const [i, h] of d.hands.entries()) {
        const strike = d.strikes[i], sh = strike ? t - strike.t : Infinity;
        const swing = sh < CONTACT ? strike?.from : undefined;
        let accent = 0;
        for (const hit of d.impulses) if (hit.perfect) accent = Math.max(accent, bump((t - hit.t - 0.1) / 0.6));
        const shoulder = 0.13 * lift(i, 0.015);
        shrug(i ? B.shoulderR : B.shoulderL, h.sg, shoulder);
        last.shrug.push(shoulder);
        const S = posOf(h.up), side = R.scale(h.sg), length = h.stick.len - grip;
        const ready = guard(h, S, C.y);
        // Three alternating taps per measure. The shaft trails the short forearm lift.
        const tapping = beat >= 0 && beat % 4 < 3 && (beat - Math.floor(beat / 4)) % 2 === i;
        let tap = tapping ? inW : 0;
        for (const hit of impulses) {
          const u = t - hit.t;
          tap *= 1 - smooth(u / 0.12) * (1 - smooth((u - 0.54) / 0.2));
        }
        const tapUp = tap * bump(fraction / 0.49);
        const rim = tap * bump((fraction - 0.29) / 0.41);
        const rimPalm = C.add(side.scale(0.31)).subtract(F.scale(0.585)).add(UP.scale(0.074));
        const rimTap = F.subtract(side.scale(0.02)).normalize();
        const rimDir = rimTap.scale(Math.sqrt(1 - (0.074 / length) ** 2)).subtract(UP.scale(0.074 / length));
        const lowPalm = lerpV(ready.palm.add(UP.scale(0.055 * tapUp)), rimPalm, rim);
        const tapDir = nlerp(ready.dir, UP.add(F.scale(0.72)).subtract(side.scale(0.21)), tap * bump((fraction - 0.025) / 0.47));
        const lowDir = nlerp(tapDir, rimDir, rim);
        // The free hand rises for the next blow. Perfect opens both arms after the shared contact.
        const release = i === prepared && !first ? smooth((since + 0.075) / 0.1) : 0;
        const elbow = lift(i, 0.03) * (1 - 0.115 * release), wrist = lift(i, 0.055), stick = lift(i, 0.075);
        const highDir = UP.add(side.scale(0.18 + 0.18 * accent)).subtract(F.scale(0.55)).normalize();
        // Fan the tip out on its way past the face.
        const baseDir = nlerp(lowDir, highDir, stick).add(side.scale(0.55 * bump(stick))).normalize();
        const variation = strike ? strike.variation : 0;
        const contact = C.add(side.scale(0.147 + 0.009 * variation)).subtract(F.scale(0.057 + 0.004 * variation));
        // Set the fist height and lateral offset, then solve its depth for a softly bent elbow.
        const reach = 0.547 + 0.004 * variation;
        const offset = contact.add(side.scale(0.23 * length)).add(UP.scale(0.18 * length)).subtract(S);
        const across = Vector3.Dot(offset, side);
        const depth = Math.sqrt(Math.max(0, reach * reach - offset.y ** 2 - across ** 2));
        const conPalm = S.add(side.scale(across)).add(UP.scale(offset.y)).add(F.scale(depth));
        const recovery = smooth((sh - CONTACT) / (0.206 + 0.016 * variation));
        const rebound = bump((sh - CONTACT) / 0.17);
        const hint = lowPole(h);
        let flourish = 0, tw = 0;
        for (const m of d.moves) if (m.a === "up" && m.hand === i) {
          const spin = (t - m.t) / 0.38;
          flourish += bump(spin);
          tw += TAU * smooth(spin);
        }
        const palm = lerpV(conPalm, lowPalm, recovery).add(UP.scale(0.035 * rebound + 0.14 * flourish * recovery));
        const pitch = (readyPitch - 0.48 * tapUp - 0.42 * wrist * recovery + 0.16 * rim) * recovery + 0.52 * (1 - recovery);
        handTo(h, palm, 1, hint, pitch, elbow, wrist, accent);
        last.pitches.push(pitch); last.poles.push(hint);
        // At full extension keep the tip on the skin even if the shoulder has turned away.
        const delta = contact.subtract(palmOf(h).palm);
        const vertical = Math.max(-1, Math.min(1, delta.y / length));
        const aim = delta.subtract(UP.scale(delta.y)).normalize().scale(Math.sqrt(1 - vertical * vertical)).add(UP.scale(vertical));
        const spun = Vector3.TransformNormal(baseDir, Matrix.RotationAxis(F, h.sg * tw));
        // The lower hand on a Perfect has less distance to travel. Keep it folded until the lead starts down.
        const delay = strike?.trailing ? 0.23 : 0;
        const swingTime = (sh / CONTACT - delay) / (1 - delay);
        if (swing) whip(h, swing, swingTime);
        const dir = swing ? nlerp(swing.dir, aim, smooth((swingTime - 0.55) / 0.45))
          : nlerp(aim, spun, recovery).add(UP.scale(0.24 * rebound)).normalize();
        const r = hold(h, dir, grip, 0);
        h.swing = { upper: Quaternion.FromRotationMatrix(worldRot(h.up)), fore: Quaternion.FromRotationMatrix(worldRot(h.fore)),
          wrist: h.hand.rotationQuaternion!.clone(), dir: r.dir };
        out.palms.push(r.palm); out.tips.push(r.tip);
        last.palms.push(r.palm); last.dirs.push(r.dir);
      }
      d.last = last;
      // what has died away
      d.impulses = d.impulses.filter((k) => t - k.t < 1.5); d.moves = d.moves.filter((m) => t - m.t < 0.65);
    }
    for (const h of d.hands) {
      const a = posOf(h.up), e = posOf(h.fore), w = posOf(h.hand), u1 = e.subtract(a), u2 = w.subtract(e);
      out.elbow.push(Math.acos(Math.max(-1, Math.min(1, Vector3.Dot(u1.normalizeToNew(), u2.normalizeToNew())))) * 180 / Math.PI);
      out.bend.push(Vector3.Dot(Vector3.Cross(u1, u2), F) * h.sg);   // the elbow's bend: its sign must not flip
    }
    probe = out;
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
      const lead = dd.hits % 2, go = j === "perfect" ? [0, 1] : [lead];
      const variation = emphasis(dd.hits);
      for (const i of go) dd.strikes[i] = { t, variation, trailing: i !== lead, from: dd.hands[i].swing };
      dd.hits++;
      dd.impulses.push({ t, lead, index: dd.hits - 1, amp: j === "perfect" ? 1.6 : j === "great" ? 1.2 : j === "bad" || j === "miss" ? 0.7 : 1, perfect: j === "perfect" });
    },
    /** A beat of the song (n from 0; len: a beat's length in s): keeps the running beat phase on the song's clock. */
    beat(n: number, len: number) {
      if (!d) return;
      const base = now() - n * len;
      d.len = len; d.base = d.base === null ? base : d.base + (base - d.base) * 0.3;
    },
    /** An arrow key: a step and a look to that side, a stick twirl (up), a dip (down). */
    move(a: Arrow) { if (d?.phase === "play") d.moves.push({ a, t: now(), hand: a === "up" ? d.twirls++ % 2 : 0 }); },
    get probe() { return probe; },
  };
}
export type Drummer = ReturnType<typeof createDrummer>;
