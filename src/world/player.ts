// The player on the field: a little figure in the riverside people's style that walks with WASD / the arrow keys (Shift
// runs; a thumb stick on touch screens), pushes the grass aside, and talks to the people on the promenade (E, or the Talk
// button over the nearest one). The camera target follows the player once it starts moving.
import type { Scene } from "@babylonjs/core/scene";
import type { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { Geo, T, lin, type Riverside, type StallKind } from "./riverside";
import type { Grass } from "./grass";
import { Actor, type RigAsset } from "./rig";
import { Feet, posOf, reach, yawBone } from "./ik";
import { createDrummer, type DrumJudge, type DrumSpot } from "./drummer";

const WALK = 1.75, RUN = 5.0, TURN = 6, STAND_TURN = 4.2, REACH = 2.2, KEEP_TALKING = 3.4;
const BOUNDS = { minX: -94, maxX: 84, maxZ: 3 };   // the riverside from the first stall to past the last bench
const SIT_FORWARD = 0.09, BITE_TILT = 0.35;   // the hips a little forward of the seat's middle; the food tipped for a bite
const EAT_RATE = 0.6;   // the Eat clip played a little slower than authored: the hand comes up to the mouth unhurried

export type Player = ReturnType<typeof createPlayer>;
export function createPlayer(scene: Scene, camera: ArcRotateCamera, grass: Grass | null, river: Riverside, rig: RigAsset) {
  const engine = scene.getEngine();
  const canvas = engine.getRenderingCanvas()!;
  // the arrow keys walk now: the camera no longer turns with them
  camera.inputs.removeByType("ArcRotateCameraKeyboardMoveInput");

  // ------------------------------------------------------------ the figure: the rigged char_player (blender-rig/), posed by
  // mixing its keyframed clips: Idle / Walk / Run by speed (the cycle kept in step with the ground), Talk, Eat on the right
  // arm, SitDown / SitIdle / StandUp on the benches
  const mat = new StandardMaterial("player", scene);
  mat.diffuseColor = Color3.White();
  mat.specularColor = Color3.Black();
  mat.emissiveColor = new Color3(0.19, 0.2, 0.28);    // never a dark shape against the night grass: its colours read
  const root = new TransformNode("player", scene);
  const actor = new Actor(rig, scene, "player_rig", { parent: root, material: mat });
  for (const n of ["Idle", "Walk", "Run", "Talk", "Eat", "SitDown", "SitIdle", "StandUp"]) if (!rig.clips.has(n)) throw new Error(`player rig: no ${n} clip`);
  const clip = (n: string) => rig.clips.get(n)!;
  const bone = (n: string) => { const b = actor.bones.get(n); if (!b) throw new Error(`player rig: no bone ${n}`); return b; };
  const head = bone("head"), handR = bone("hand.R"), forearmR = bone("forearm.R"), footL = bone("foot.L"), footR = bone("foot.R");
  const SEAT_H = rig.meta.seatHeight ?? 0.45, SEAT_BACK = rig.meta.seatBack ?? 0.17;
  const WALK_STRIDE = clip("Walk").meta.stride ?? 1.42, RUN_STRIDE = clip("Run").meta.stride ?? 2.45;
  const ARMS = new Set(["shoulder.L", "upper_arm.L", "forearm.L", "hand.L", "shoulder.R", "upper_arm.R", "forearm.R", "hand.R", "head", "neck", "Mouth"]);   // Mouth: Minh talks seated too
  const EAT_ARM = new Set(["upper_arm.R", "forearm.R", "hand.R"]), EAT_HEAD = new Set(["head", "Mouth"]);   // Mouth: Minh opens it for the bite
  const glow0 = scene.effectLayers.find((l) => l.getClassName() === "GlowLayer") as { addExcludedMesh(m: unknown): void } | undefined;
  for (const m of actor.meshes) glow0?.addExcludedMesh(m);
  // a bone's world matrix, its chain brought up to date (the pose was just set)
  const worldOf = (n: TransformNode) => {
    const chain: TransformNode[] = [];
    for (let x: TransformNode | null = n; x; x = x.parent as TransformNode | null) chain.unshift(x);
    for (const x of chain) x.computeWorldMatrix(true);
    return n.getWorldMatrix();
  };
  // the lips, in the head bone's frame (at rest): the mouth part (its material Cork, or named mouth) a little out from its front, where
  // the skin is; without one, the front of the face a little over a head's height below the top
  const mouthInHead = (() => {
    root.computeWorldMatrix(true);
    const pts = (m: Mesh) => {
      const P = m.getVerticesData(VertexBuffer.PositionKind)!, W = worldOf(m as unknown as TransformNode), out: Vector3[] = [];
      for (let k = 0; k < P.length; k += 3) out.push(Vector3.TransformCoordinates(new Vector3(P[k], P[k + 1], P[k + 2]), W));
      return out;
    };
    const lips = actor.meshes.filter((m) => /cork|mouth|lip/i.test(actor.materialOf.get(m) ?? "")).flatMap(pts).filter((v) => Math.abs(v.x) < 0.06);
    let mouth: Vector3;
    if (lips.length) {
      const y = lips.reduce((a, v) => a + v.y, 0) / lips.length, z = Math.max(...lips.map((v) => v.z));
      mouth = new Vector3(0, y, z + 0.006);
    } else {
      const all = actor.meshes.flatMap(pts), top = Math.max(...all.map((v) => v.y)), y = top - 0.245;
      let z = -Infinity;
      for (const v of all) if (Math.abs(v.y - y) < 0.03 && Math.abs(v.x) < 0.06) z = Math.max(z, v.z);
      mouth = new Vector3(0, y, (isFinite(z) ? z : 0.1) + 0.006);
    }
    return Vector3.TransformCoordinates(mouth, worldOf(head).clone().invert());
  })();
  // the feet kept on the ground: planted where they touch down, a step when left behind
  // the soles: how far the model's underside (the shoes' soles) sits above the root at rest; the body is let down by
  // that, so they stand on the ground rather than over it
  const sole0 = (() => {
    root.computeWorldMatrix(true);
    let lo = Infinity;
    for (const m of actor.meshes) {
      const P = m.getVerticesData(VertexBuffer.PositionKind)!, W = worldOf(m as unknown as TransformNode);
      for (let k = 0; k < P.length; k += 3) lo = Math.min(lo, Vector3.TransformCoordinates(new Vector3(P[k], P[k + 1], P[k + 2]), W).y);
    }
    return isFinite(lo) ? Math.max(0, Math.min(0.05, lo - root.position.y)) : 0;
  })();
  const feet = new Feet(actor.bones, () => new Vector3(Math.sin(yaw), 0, Math.cos(yaw)));
  feet.calibrate(sole0);
  const upperArmR = bone("upper_arm.R"), chest = bone("chest");
  const upperArmL = bone("upper_arm.L"), forearmL = bone("forearm.L"), handL = bone("hand.L");

  const pos = new Vector3(1.4, 0, -6.2);
  let yaw = Math.PI;   // facing the river
  let speed = 0, follow = false;
  const followOffset = { len: 0 };
  root.position.copyFrom(pos);

  // ------------------------------------------------------------ input
  const keys = new Set<string>();
  const stick = { x: 0, y: 0 };
  const typing = () => { const a = document.activeElement; return !!a && (a.tagName === "INPUT" || a.tagName === "TEXTAREA"); };
  const blocked = () => !!document.querySelector("dialog[open]") || typing();
  const MOVE: Record<string, [number, number]> = { KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0] };
  const onDown = (e: KeyboardEvent) => {
    if (blocked() || e.metaKey || e.ctrlKey || e.altKey) return;
    if (MOVE[e.code]) { keys.add(e.code); e.preventDefault(); hideHelp(); }
    if (e.code === "ShiftLeft" || e.code === "ShiftRight") keys.add("Shift");
    if ((e.code === "KeyE" || e.code === "Enter") && !e.repeat) { if (act || talking) { e.preventDefault(); action(); } }
  };
  const onUp = (e: KeyboardEvent) => { keys.delete(e.code); if (e.key === "Shift" || e.code === "ShiftLeft" || e.code === "ShiftRight") keys.delete("Shift"); };
  const onBlur = () => keys.clear();
  addEventListener("keydown", onDown);
  addEventListener("keyup", onUp);
  addEventListener("blur", onBlur);

  // ------------------------------------------------------------ on-screen parts: help, talk button, speech bubble, stick
  const touch = matchMedia("(pointer: coarse)").matches;
  const el = (cls: string, tag = "div") => { const e = document.createElement(tag); e.className = cls; document.body.appendChild(e); return e; };
  const help = el("walk-help");
  help.innerHTML = touch ? "Use the stick to walk · <b>Talk</b> to people by the river" : "<b>W A S D</b> to walk · <b>Shift</b> to run · <b>E</b> to talk";
  let helpHidden = false;
  function hideHelp() { if (helpHidden) return; helpHidden = true; help.classList.add("gone"); }
  const prompt = el("talk-prompt", "button") as HTMLButtonElement;
  prompt.type = "button";
  prompt.addEventListener("click", () => action());
  const bubble = el("talk-bubble");
  bubble.setAttribute("role", "status");
  let pad: HTMLElement | null = null, knob: HTMLElement | null = null;
  if (touch) {
    pad = el("walk-stick");
    knob = document.createElement("i");
    pad.appendChild(knob);
    let id: number | null = null;
    const set = (e: PointerEvent) => {
      const r = pad!.getBoundingClientRect(), R = r.width / 2;
      let dx = e.clientX - (r.left + R), dy = e.clientY - (r.top + R);
      const len = Math.hypot(dx, dy);
      if (len > R) { dx *= R / len; dy *= R / len; }
      stick.x = dx / R; stick.y = -dy / R;
      knob!.style.transform = `translate(${dx}px, ${dy}px)`;
    };
    const end = () => { id = null; stick.x = stick.y = 0; knob!.style.transform = ""; };
    pad.addEventListener("pointerdown", (e) => { id = e.pointerId; pad!.setPointerCapture(e.pointerId); set(e); hideHelp(); e.preventDefault(); });
    pad.addEventListener("pointermove", (e) => { if (e.pointerId === id) set(e); });
    pad.addEventListener("pointerup", end);
    pad.addEventListener("pointercancel", end);
  }

  // ------------------------------------------------------------ talking
  let near: ReturnType<Riverside["near"]>[number] | null = null;
  let talking: { i: number; line: number; until: number } | null = null;
  let faceTo: number | null = null;   // a yaw to turn to on the spot (toward someone talked to)
  const talkTarget = () => talking?.i ?? near?.i ?? null;
  const glow = scene.effectLayers.find((l) => l.getClassName() === "GlowLayer") as { addExcludedMesh(m: unknown): void } | undefined;
  function talk(person?: number) {
    const i = person ?? talkTarget();
    if (i === null) return;
    const lines = river.lines(i);
    if (talking && talking.i === i) {
      if (talking.line + 1 >= lines.length) return stopTalking();
      talking.line++;
    } else {
      stopTalking();
      talking = { i, line: 0, until: 0 };
      river.hold(i, pos.x, pos.z);
      const kind = river.sells(i);
      if (kind) give(kind);    // a vendor hands over their food with the first line
    }
    talking.until = performance.now() + 4500 + lines[talking.line].length * 45;
    bubble.textContent = lines[talking.line];
    bubble.classList.add("on");
    // turn to face them
    const who = river.near(pos.x, pos.z, 6).find((p) => p.i === i);
    if (who && !seat) faceTo = Math.atan2(who.x - pos.x, who.z - pos.z);
  }
  function stopTalking() {
    if (!talking) return;
    talking = null;
    river.release();
    bubble.classList.remove("on");
  }

  // ------------------------------------------------------------ food bought at a stall: in the right hand, eaten in bites
  const FOOD_COLOR: Record<StallKind, string> = { corn: "#F2C14E", tea: "#C9A27E", pho: "#F4EBDD", skewers: "#A0522D", icecream: "#F7C6D9", sugarcane: "#BFE3A0", banhmi: "#D9A55B", coconut: "#5DA84E", fruit: "#F59E3B" };
  let food: { mesh: Mesh; bites: number; next: number; t: number; at: Vector3 } | null = null;   // t: time into a bite, -1 between
  function give(kind: StallKind) {
    food?.mesh.dispose();
    const g = new Geo(), m = river.food(kind);
    // held near its bottom (the hand round its foot, a bowl on the palm, a bowl or a coconut a little out from the
    // fingers); the phở's chopsticks turned away from the face
    const lo = m ? m.min.y : 0, grip = Matrix.Translation(0, -lo - 0.03, kind === "pho" || kind === "coconut" ? 0.01 : 0);
    if (m) for (const p of m.parts) g.add(p, kind === "pho" ? Matrix.RotationY(Math.PI).multiply(grip) : grip);
    else g.box(0.07, 0.16, 0.07, T(0, 0.05, 0), lin(FOOD_COLOR[kind]));
    const mesh = g.mesh("player_food", scene, mat);
    mesh.alwaysSelectAsActiveMesh = false;
    mesh.isPickable = false;
    mesh.rotationQuaternion = new Quaternion();
    glow?.addExcludedMesh(mesh);
    food = { mesh, bites: 0, next: 2.5, t: -1, at: biteAt(mesh, kind) };
  }
  // where the lips go: the top of it (a straw's tip, the top of a cob or a cone), or for a bowl its rim on the near side
  function biteAt(mesh: Mesh, kind: StallKind) {
    const P = mesh.getVerticesData("position") ?? [], C = mesh.getVerticesData("color");
    let top = -Infinity;
    for (let k = 1; k < P.length; k += 3) top = Math.max(top, P[k]);
    if (kind === "pho" && C) {
      // the bowl: the commonest colour; its rim's height and radius
      const count = new Map<string, number>(), key = (j: number) => `${C[j].toFixed(2)},${C[j + 1].toFixed(2)},${C[j + 2].toFixed(2)}`;
      for (let j = 0; j < C.length; j += 4) count.set(key(j), (count.get(key(j)) ?? 0) + 1);
      const bowl = [...count].sort((a, b) => b[1] - a[1])[0][0];
      let rimY = -Infinity, R = 0, cz = 0, n = 0;
      for (let k = 0, j = 0; k < P.length; k += 3, j += 4) if (key(j) === bowl) { rimY = Math.max(rimY, P[k + 1]); R = Math.max(R, Math.hypot(P[k], P[k + 2])); cz += P[k + 2]; n++; }
      return new Vector3(0, rimY, cz / n - R * 0.92);
    }
    const at = new Vector3(), n = { v: 0 };
    for (let k = 0; k < P.length; k += 3) if (P[k + 1] > top - 0.01) { at.x += P[k]; at.y += P[k + 1]; at.z += P[k + 2]; n.v++; }
    return at.scaleInPlace(1 / Math.max(1, n.v));
  }
  function finishFood() {
    food?.mesh.dispose();
    food = null;
  }
  // the Eat clip's arm: up over its first 40%, held for the bite until 62%, down again (as authored in blender-rig)
  const eatUp = (u: number) => { const s = (v: number) => { v = Math.min(1, Math.max(0, v)); return v * v * (3 - 2 * v); }; return u < 0.4 ? s(u / 0.38) : u < 0.62 ? 1 : 1 - s((u - 0.62) / 0.38); };
  // ------------------------------------------------------------ benches: sit down (facing the river), get up by walking
  // sitting: the feet SIT_FORWARD + the clip's seatBack ahead of the seat's hip point; down, a while sat, then up again
  let seat: Riverside["seats"][number] | null = null;
  let sitting = { phase: "down" as "down" | "idle" | "up", t: 0, x0: 0, z0: 0, yaw0: 0, x1: 0, z1: 0, fixed: 0 };
  // the bench clip just left, faded out over a few frames so one clip's last pose does not jump to the next one's first
  let sitPrev: { clip: string; t: number; w: number } | null = null;
  const sitPhase = (phase: "down" | "idle" | "up") => {
    const name = { down: "SitDown", idle: "SitIdle", up: "StandUp" };
    sitPrev = { clip: name[sitting.phase], t: sitting.t, w: 1 };
    sitting.phase = phase; sitting.t = 0;
  };
  let glide: { x0: number; z0: number; x1: number; z1: number; t: number; dur: number; foot?: number } | null = null;   // a step clear of the bench, after standing
  function sit(s: Riverside["seats"][number]) {
    stopTalking();
    seat = s; speed = 0; glide = null; faceTo = null; sitPrev = null;
    const d = SIT_FORWARD + SEAT_BACK;
    sitting = { phase: "down", t: 0, x0: pos.x, z0: pos.z, yaw0: yaw, x1: s.x + Math.sin(s.yaw) * d, z1: s.z + Math.cos(s.yaw) * d, fixed: 0 };
  }
  function stand() {
    if (!seat || sitting.phase === "up") return;
    sitPhase("up");
  }
  // a seat that is not a riverside bench (the festival's stone bench on the star hill): walk up to where the feet go,
  // round the seat's end when coming from behind it, then sit as on a bench; on getting up, the same way back to where
  // the walk started, turning to face the way the player faced there (away)
  let walkTo: { path: [number, number][]; t: number; then: () => void } | null = null;
  let away: { path: [number, number][]; yaw: number } | null = null;
  function sitOn(s: Riverside["seats"][number]) {
    stopTalking(); faceTo = null;
    const fx = Math.sin(s.yaw), fz = Math.cos(s.yaw), d = SIT_FORWARD + SEAT_BACK, x1 = s.x + fx * d, z1 = s.z + fz * d;
    const path: [number, number][] = [[x1, z1]];
    if ((pos.x - s.x) * fx + (pos.z - s.z) * fz < 0.2) {   // behind the seat: round its nearer end (1.3 m out from its middle)
      const side = (pos.x - s.x) * fz - (pos.z - s.z) * fx >= 0 ? 1 : -1, ex = s.x + side * fz * 1.3, ez = s.z - side * fx * 1.3;
      path.unshift([ex, ez], [ex + fx * 0.6, ez + fz * 0.6]);
    }
    away = { path: [...path.slice(0, -1).reverse(), [pos.x, pos.z]], yaw };
    if (Math.hypot(x1 - pos.x, z1 - pos.z) < 0.3) { walkTo = null; return sit(s); }
    walkTo = { path, t: 0, then: () => sit(s) };
  }
  function goBack() {
    if (!away) return;
    const yaw0 = away.yaw, [hx, hz] = away.path[away.path.length - 1];
    // arrived (within the walk's 12 cm): the last bit as a small step onto the very spot, then turn round to the old way
    walkTo = { path: away.path, t: 0, then: () => { faceTo = yaw0; speed = 0; glide = { x0: pos.x, z0: pos.z, x1: hx, z1: hz, t: 0, dur: 0.3 }; } };
    away = null;
  }
  function stood() {   // StandUp done: off the bench, a step forward clear of it (or back to where sitOn started)
    seat = null;
    const x0 = pos.x, z0 = pos.z;
    collide();
    const L = Math.hypot(pos.x - x0, pos.z - z0);
    // at the walk's own pace, so its steps carry the body there (and the feet do not slide or hurry)
    glide = L > 0.05 ? { x0, z0, x1: pos.x, z1: pos.z, t: 0, dur: Math.min(0.9, Math.max(0.4, L / (WALK_STRIDE / clip("Walk").duration))) } : null;
    pos.x = x0; pos.z = z0;
    goBack();
  }
  // what E (or the button over it) does here: get up, sit down, buy from a vendor, talk
  type Act = { label: string; run: () => void; at: [number, number, number] };
  let act: Act | null = null, actLabel = "";
  const nearestSeat = () => {
    let best: Riverside["seats"][number] | null = null, bd = 1.2;
    for (const s of river.seats) { const d = Math.hypot(s.x - pos.x, s.z - pos.z); if (d < bd) { bd = d; best = s; } }
    return best ? { s: best, d: bd } : null;
  };
  function action() {
    if (talking) return talk();
    act?.run();
  }

  // ------------------------------------------------------------ the lion drum (festival A11): drummer.ts poses the player
  // over the clips (taking the drum's sticks up, playing, laying them back); held still meanwhile (the strip's dialog
  // holds the keys too). Off the drum, a step clear of it (the spot is nearer it than walking would let the player come).
  const drummer = createDrummer({
    bones: { spine: bone("spine"), chest, head, shoulderL: bone("shoulder.L"), shoulderR: bone("shoulder.R"),
      upperL: upperArmL, foreL: forearmL, handL, upperR: upperArmR, foreR: forearmR, handR },
    pos, yaw: () => yaw, setYaw: (y) => { yaw = lastYaw = y; },
    walk: (path, then) => { walkTo = { path, t: 0, then }; },
  });
  function drumAt(spot: DrumSpot, onReady: () => void) {
    stopTalking(); finishFood();
    if (seat) { seat = null; sitPrev = null; }
    walkTo = null; away = null; glide = null; faceTo = null;
    drummer.start(spot, onReady);
  }
  function drumOff(onDone: () => void) {
    if (drummer.phase === "walk") walkTo = null;   // closed on the way to the drum: stop there, don't walk on to it
    drummer.stop(() => {
      const x0 = pos.x, z0 = pos.z;
      collide();
      if (Math.hypot(pos.x - x0, pos.z - z0) > 0.02) glide = { x0, z0, x1: pos.x, z1: pos.z, t: 0, dur: 0.35 };
      pos.x = x0; pos.z = z0;
      onDone();
    });
  }
  // a framed shot (stage): the camera off the follow, at a fixed angle (alpha, beta, a slow sway of alpha) and as near as
  // it can be with every point of the shot in view, above the part of the window the caller's HUD covers at the bottom
  // (cover, 0..1 of the height) and a margin under the top; eased in, and back out to the framing it had (its angles and
  // radius, its target as an offset from the player), the limits put back
  type Shot = { pts: Vector3[]; alpha: number; beta: number; sway: number; cover: () => number };
  let shot: { want: Shot | null; u: number; t: number; a: number; b: number; r: number; T: Vector3; set: boolean;
    alpha: number; beta: number; radius: number; fov: number; punch: { t: number; k: number } | null; off: Vector3; lim: (number | null)[] } | null = null;
  const fitShot = (pts: Vector3[], alpha: number, beta: number, cover: number, fov: number) => {
    const aspect = engine.getAspectRatio(camera), tf = Math.tan(fov / 2);
    const tanV = camera.fovMode === 1 ? tf / aspect : tf, tanH = tanV * aspect;
    const u = new Vector3(Math.cos(alpha) * Math.sin(beta), Math.cos(beta), Math.sin(alpha) * Math.sin(beta));
    const f = u.negate(), rt = Vector3.Cross(Vector3.UpReadOnly, f).normalize(), up = Vector3.Cross(f, rt);
    const c = pts.reduce((a, p) => a.addInPlace(p), new Vector3()).scaleInPlace(1 / pts.length);
    const bot = -1 + 2 * Math.min(0.6, cover) + 0.05, top = 0.78, wide = 0.9;
    const T = new Vector3(), C = new Vector3(), d = new Vector3();
    let lo = 1, hi = 80, best = c.clone();
    for (let k = 0; k < 28; k++) {
      const r = (lo + hi) / 2;
      T.copyFrom(c);
      let fits = false;
      for (let n = 0; n < 6; n++) {
        C.copyFrom(T).addInPlace(u.scale(r));
        let y0 = Infinity, y1 = -Infinity, x0 = Infinity, x1 = -Infinity, ok = true;
        for (const p of pts) {
          p.subtractToRef(C, d);
          const z = Vector3.Dot(d, f); if (z < 0.3) { ok = false; break; }
          const y = Vector3.Dot(d, up) / (z * tanV), x = Vector3.Dot(d, rt) / (z * tanH);
          y0 = Math.min(y0, y); y1 = Math.max(y1, y); x0 = Math.min(x0, x); x1 = Math.max(x1, x);
        }
        if (!ok) break;
        fits = y1 - y0 <= top - bot && x1 - x0 <= 2 * wide;
        T.subtractInPlace(up.scale(((bot + top) / 2 - (y0 + y1) / 2) * r * tanV)).subtractInPlace(rt.scale((-(x0 + x1) / 2) * r * tanH));
      }
      if (fits) { hi = r; best = T.clone(); } else lo = r;
    }
    return { r: hi, T: best };
  };

  // ------------------------------------------------------------ per frame
  const fwd = new Vector3(), right = new Vector3(), screen = new Vector3();
  const toScreen = (x: number, y: number, z: number) => {
    const vp = camera.viewport.toGlobal(engine.getRenderWidth(), engine.getRenderHeight());
    Vector3.ProjectToRef(new Vector3(x, y, z), Matrix.IdentityReadOnly, scene.getTransformMatrix(), vp, screen);
    const k = engine.getHardwareScalingLevel(), r = canvas.getBoundingClientRect();
    return { x: r.left + screen.x * k, y: r.top + screen.y * k, behind: screen.z > 1 || screen.z < 0 };
  };
  const place = (e: HTMLElement, p: { x: number; y: number; behind: boolean }) => {
    e.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px) translate(-50%, -100%)`;
    e.style.visibility = p.behind ? "hidden" : "";
  };

  // walkable ground with height (festival/ground.ts), when the festival sets one; else the bank is the edge
  let ground: { constrain(x: number, z: number): [number, number]; y(x: number, z: number): number } | null = null;
  const floorAt = (x: number, z: number) => river.groundY(x, z) + (ground?.y(x, z) ?? 0);
  const collide = () => {
    pos.x = Math.min(BOUNDS.maxX, Math.max(BOUNDS.minX, pos.x));
    pos.z = Math.min(BOUNDS.maxZ, pos.z);
    if (ground) [pos.x, pos.z] = ground.constrain(pos.x, pos.z);
    else pos.z = Math.max(river.bankZ(pos.x) + 0.7, pos.z);
    for (const o of [...river.obstacles, ...river.standing()]) {
      const dx = pos.x - o.x, dz = pos.z - o.z, d = Math.hypot(dx, dz), r = o.r + 0.28;
      if (d < r && d > 1e-4) { pos.x = o.x + (dx / d) * r; pos.z = o.z + (dz / d) * r; }
    }
  };

  // steering: the directions of the keys (or stick) are taken from the camera when they start and kept while they are
  // held, so the camera swinging round behind the player does not turn the way they go (no endless circles); a turn of
  // the camera by hand takes over at once
  let steer = "", camSet = NaN;
  const ahead2 = new Vector3();
  let turning = false;
  // the clips' clocks and weights (each eased, so one way of moving blends into the next)
  let held = 0, lead = 0, cycle = 0, idleT = 0, talkT = 0, talkW = 0, sitW = 0, moveW = 0, runW = 0, lastYaw = yaw, turnRate = 0, leanX = 0, leanZ = 0;
  const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
  // where the walk sets off from a stand: with a planted foot just where the clip's stance has it under the body, the
  // other in its swing. That foot then goes back under the body as the clip has it (never left behind out of reach), and
  // the other steps through to the clip's next footfall. Of the two, the one with more of its stance left (the one
  // further forward: after a turn on the spot they are seldom side by side). Sampled from the clip: each foot's stance
  // is the longest run of its ball on the ground; forward is the way the ball goes back over it, reversed.
  const STANCE = (() => {
    const n = 72, walk = clip("Walk"), hips = bone("hips"), toes = [bone("toe.L"), bone("toe.R")], P: Vector3[][] = [[], []];
    for (let k = 0; k < n; k++) {
      actor.apply([{ clip: "Walk", t: (k / n) * walk.duration, w: 1 }]);
      const H = posOf(hips);
      toes.forEach((t, i) => P[i].push(posOf(t).subtract(H)));
    }
    actor.apply([{ clip: "Idle", t: 0, w: 1 }]);
    const runs = P.map((Q) => {
      const lo = Math.min(...Q.map((p) => p.y)), down = (k: number) => Q[((k % n) + n) % n].y <= lo + 0.006;
      let k0 = 0, m = 0;   // the longest run on the ground: its first sample and its length
      for (let k = 0; k < n; k++) if (down(k) && !down(k - 1)) { let j = 0; while (j < n && down(k + j)) j++; if (j > m) { k0 = k; m = j; } }
      return { Q, k0, m };
    });
    const { Q, k0, m } = runs[0], a = Q[k0], b = Q[(k0 + Math.max(1, m) - 1) % n];
    const fwd = new Vector3(a.x - b.x, 0, a.z - b.z).normalize();   // (the clip's forward, in the frame it was sampled in)
    return { n, feet: runs.map(({ Q, k0, m }) => ({ k0, m, along: Q.map((p) => p.x * fwd.x + p.z * fwd.z) })) };
  })();
  const startPhase = () => {
    const f = new Vector3(Math.sin(yaw), 0, Math.cos(yaw)), H = posOf(bone("hips")), { n } = STANCE;
    let at = 0, left = -1;
    STANCE.feet.forEach(({ k0, m, along }, i) => {
      const lock = feet.sides[i].lock;
      if (!lock || m < 2) return;
      const d = (lock.x - H.x) * f.x + (lock.z - H.z) * f.z;
      let j = 0;
      for (let q = 1; q < m; q++) if (Math.abs(along[(k0 + q) % n] - d) < Math.abs(along[(k0 + j) % n] - d)) j = q;
      if (m - j > left) { left = m - j; at = ((k0 + j) % n) / n; }
    });
    return at;
  };
  const approach = (v: number, to: number, rate: number, dt: number) => v + (to - v) * Math.min(1, dt * rate);
  const smooth = (u: number) => { u = Math.min(1, Math.max(0, u)); return u * u * (3 - 2 * u); };
  let probe: { bite: number; lips: Vector3; tip: Vector3; wrist: Vector3 } | null = null;   // the last bite, for tests
  // the sky from a seat, in first person (lookUp, the festival's stargazing on the hill): once the sit has settled the
  // camera comes in to the eyes (GAZE.up over and GAZE.ahead in front of the head bone) over GAZE.ease seconds, by way
  // of a three-quarter view, and looks the way the caller's view says (a heading as the player's yaw, a pitch up); the
  // player is hidden once the camera is in the head. Under the blend, the framing the camera had when it started (alpha,
  // beta, radius, its target as an offset from the player, so it comes along on the walk to the seat), put back exactly
  // at the end with the limits
  const GAZE = { up: 0.1, ahead: 0.1, r: 0.6, ease: 1.5, settle: 0.6, side: 0.5, hide: 0.8 };
  type View = { yaw: number; pitch: number };
  let gaze: { view: View | null; last: View; u: number; eye: Vector3 | null; hidden: boolean; alpha: number; beta: number; radius: number; off: Vector3; lim: [number | null, number | null, number | null, number | null] } | null = null;
  const hideSelf = (h: boolean) => { for (const m of actor.meshes) m.isVisible = !h; if (food) food.mesh.isVisible = !h; };
  const palm = new Vector3(), mouthW = new Vector3(), tmpM = new Matrix(), tmpQ = new Quaternion();

  const tick = () => {
    const dt = Math.min(0.05, engine.getDeltaTime() / 1000);
    // camera-relative directions on the ground
    camera.target.subtractToRef(camera.position, fwd);
    fwd.y = 0; fwd.normalize();
    const combo = (blocked() ? "" : [...keys].filter((k) => MOVE[k]).sort().join()) + (stick.x || stick.y ? "stick" : "");
    if (combo !== steer || (!isNaN(camSet) && Math.abs(camera.alpha - camSet) > 1e-3)) { steer = combo; ahead2.copyFrom(fwd); }
    right.set(-ahead2.z, 0, ahead2.x);   // looking down -z, right is +x
    let ix = stick.x, iy = stick.y;
    if (!blocked()) for (const k of keys) { const m = MOVE[k]; if (m) { ix += m[0]; iy += m[1]; } }
    const il = Math.hypot(ix, iy);
    if (seat && il > 0.05) stand();
    let target = il > 0.05 ? (keys.has("Shift") || il > 0.95 && touch ? RUN : WALK) * Math.min(1, il) : 0;
    if (il > 0.05) faceTo = null;
    // walking up to a seat by itself (sitOn): each point of the way in turn, at a walk; the keys take over at once
    let auto: number | null = null;
    if (il > 0.05) walkTo = null;
    if (walkTo && !seat) {
      walkTo.t += dt;
      const [wx, wz] = walkTo.path[0], d = Math.hypot(wx - pos.x, wz - pos.z);
      if (d < (walkTo.path.length > 1 ? 0.35 : 0.12) || walkTo.t > 6) walkTo.path.shift();
      if (!walkTo.path.length || walkTo.t > 6) { const then = walkTo.then; walkTo = null; then(); }
      else { const [nx, nz] = walkTo.path[0]; auto = Math.atan2(nx - pos.x, nz - pos.z); target = WALK * Math.min(1, 0.3 + Math.hypot(nx - pos.x, nz - pos.z) * 0.8); }
    }
    let brake = 5.5;
    const drumming = !!drummer.phase && drummer.phase !== "walk";
    if ((il > 0.05 || auto !== null) && !seat && !drumming) {
      const dx = (right.x * ix + ahead2.x * iy) / il, dz = (right.z * ix + ahead2.z * iy) / il;
      const want = auto ?? Math.atan2(dx, dz);
      const d = wrap(want - yaw);
      // a sharp turn: brake to a jog first, keeping to the heading until then, then come round
      if (Math.abs(d) > 1.05) turning = true; else if (Math.abs(d) < 0.3) turning = false;
      if (turning) { target = Math.min(target, 2.2); if (speed > 2.4) brake = 9; }
      if (speed < 1 && Math.abs(d) > 0.45) target = 0;   // from a stand (or nearly): turn on the spot first, stepping round
      let rate = speed < 0.5 ? STAND_TURN : 4 + 2.3 * Math.min(1, Math.max(0, (speed - WALK) / (RUN - WALK)));
      if (turning && speed > 2.4) rate = 1.6;
      yaw += Math.max(-rate * dt, Math.min(rate * dt, d * Math.min(1, dt * TURN)));
      if (!follow) { follow = true; followOffset.len = Math.hypot(camera.target.x - pos.x, camera.target.z - pos.z); }
    } else if (faceTo !== null && !seat) {
      // turning to someone talked to, on the spot
      const d = wrap(faceTo - yaw);
      yaw += Math.max(-STAND_TURN * dt, Math.min(STAND_TURN * dt, d * Math.min(1, dt * TURN)));
      if (Math.abs(d) < 0.02) { yaw += wrap(faceTo - yaw); faceTo = null; }   // the last degree straight onto it
    }
    if (seat || drumming) target = 0;
    // a person's pick-up and slowing down
    speed += Math.max(-brake * dt, Math.min(4.5 * dt, target - speed));
    if (seat) speed = 0;
    let gait = speed;   // how fast the legs go (a step clear of the bench too)
    const pushing = target > 0.05;   // asked to go (not turning on the spot first)
    let stuck = false;                 // and held up (by a stall, a railing): going less than half as far as asked
    if (speed > 0.02) {
      const x0 = pos.x, z0 = pos.z;
      pos.x += Math.sin(yaw) * speed * dt;
      pos.z += Math.cos(yaw) * speed * dt;
      collide();
      // held up against something (a stall, a railing): the legs keep to the pace the body really goes, not on the spot
      const asked = speed * dt, went = Math.hypot(pos.x - x0, pos.z - z0);
      stuck = went < 0.5 * asked;
      if (dt > 0) gait = speed = Math.min(speed, went / dt);
      if (gait < 0.03) gait = 0;
      glide = null;
    } else if (glide) {
      // eased in and out over the first and last fifth, at a steady pace between
      const ease = (u: number) => { const a = 0.2, v = 1 / (1 - a); return u < a ? v * u * u / (2 * a) : u > 1 - a ? 1 - v * (1 - u) * (1 - u) / (2 * a) : v * (u - a / 2); };
      // the body carried by two even steps of the feet (ik.ts) over the standing pose, not by the walk: the foot behind
      // first, the other from about halfway
      const gx = glide.x1 - glide.x0, gz = glide.z1 - glide.z0;
      // (each lands where the pose's foot will be when the body gets there)
      if (glide.foot === undefined) glide.foot = feet.stepNow(-1, glide.dur * 0.55, 0.05, gx, gz, gx * 0.45, gz * 0.45);
      else if (glide.foot >= 0 && glide.t >= 0.45) { feet.stepNow(1 - glide.foot, glide.dur * 0.55, 0.05); glide.foot = -1; }
      glide.t = Math.min(1, glide.t + dt / glide.dur);
      const e = ease(glide.t);
      pos.x = glide.x0 + gx * e; pos.z = glide.z0 + gz * e;
      gait = 0;
      if (glide.t >= 1) glide = null;
    }
    // the rate of turn (for the lean into it); turning on the spot is the feet's steps (ik.ts), not the walk cycle
    const dyaw = wrap(yaw - lastYaw);
    lastYaw = yaw;
    turnRate = approach(turnRate, dt > 0 ? dyaw / dt : 0, 10, dt);
    const run = Math.min(1, Math.max(0, (gait - WALK) / (RUN - WALK)));
    if (moveW < 0.02 && gait > 0.05 && !seat) cycle = startPhase();   // set off from where the feet stand
    moveW = approach(moveW, Math.min(1, gait / 0.7), 8, dt);
    runW = approach(runW, run, 6, dt);
    // the gait's cycle: one stride (two steps) at a time, as far as the clips' feet go, so they do not slide
    const before = Math.floor(cycle * 2);
    cycle += (gait * dt) / (WALK_STRIDE + (RUN_STRIDE - WALK_STRIDE) * runW);
    idleT += dt;
    // the lean into a turn: toward its centre, a hint of it (half what the speed and the rate of turn would take, at
    // most 3°), only while really turning (none under ~0.2 rad/s: running straight it is 0), settling back quickly
    {
      const k = 0.5 * smooth((Math.abs(turnRate) - 0.2) / 0.4);
      let lx = (Math.cos(yaw) * turnRate * gait * k) / 9.81, lz = (-Math.sin(yaw) * turnRate * gait * k) / 9.81;
      const l = Math.hypot(lx, lz), cap = 0.052;
      if (l > cap) { lx *= cap / l; lz *= cap / l; }
      leanX = approach(leanX, seat ? 0 : lx, 12, dt); leanZ = approach(leanZ, seat ? 0 : lz, 12, dt);
      feet.lean.set(leanX, 1, leanZ).normalize();
    }
    // sitting: down onto the seat (sliding the last bit into place, turning to face the river), sat, then up again
    if (seat) {
      sitting.t += dt;
      const sd = clip("SitDown").duration, su = clip("StandUp").duration;
      if (sitting.phase === "down") {
        // (in place by the time the first foot's step back is down: planted then, it is where the clip has it; from
        // further off, at no more than a step's pace, the feet stepping back with it)
        const far = Math.hypot(sitting.x1 - sitting.x0, sitting.z1 - sitting.z0);
        const e = smooth(sitting.t / Math.min(0.8 * sd, Math.max(0.22, far / 0.9)));
        pos.x = sitting.x0 + (sitting.x1 - sitting.x0) * e; pos.z = sitting.z0 + (sitting.z1 - sitting.z0) * e;
        yaw = sitting.yaw0 + Math.atan2(Math.sin(seat.yaw - sitting.yaw0), Math.cos(seat.yaw - sitting.yaw0)) * e;
        lastYaw = yaw;
        if (sitting.t >= sd) sitPhase("idle");
      } else if (sitting.phase === "up" && sitting.t >= su) stood();
    }
    sitW = approach(sitW, seat ? 1 : 0, 12, dt);
    talkW = approach(talkW, talking ? 1 : 0, 5, dt);
    talkT = talking || talkW > 0.02 ? talkT + dt : 0;

    // the pose: standing (idle or talking), walking and running in step, or the bench's clip; then the arm with the food
    const stillW = (1 - moveW) * (1 - sitW), walkW = moveW * (1 - runW) * (1 - sitW), runL = moveW * runW * (1 - sitW);
    if (sitPrev) { sitPrev.w -= dt / 0.35; if (sitPrev.w <= 0) sitPrev = null; }
    const prevW = sitPrev ? smooth(sitPrev.w) : 0;
    const sitClip = !seat && sitW < 0.01 ? null : sitting.phase === "down" ? "SitDown" : sitting.phase === "up" ? "StandUp" : "SitIdle";
    const layers = [
      { clip: "Idle", t: idleT, w: stillW * (1 - talkW) },
      { clip: "Talk", t: talkT, w: stillW * talkW },
      { clip: "Walk", t: cycle * clip("Walk").duration, w: walkW },
      { clip: "Run", t: cycle * clip("Run").duration, w: runL },
      ...(sitClip ? [{ clip: sitClip, t: seat ? sitting.t : clip("StandUp").duration, w: sitW * (1 - prevW) }] : []),
      ...(sitClip && sitPrev ? [{ clip: sitPrev.clip, t: sitPrev.t, w: sitW * prevW }] : []),
    ];
    // a bite: the hand comes up to the mouth every few seconds while not running
    let bite = 0, eat = 0;
    if (food) {
      if (food.t < 0) { food.next -= dt; if (food.next <= 0 && runW < 0.3) food.t = 0; }
      if (food.t >= 0) {
        const dur = clip("Eat").duration / EAT_RATE;
        food.t += dt;
        const u = Math.min(1, food.t / dur);
        bite = eatUp(u);
        const ramp = 0.24 + 0.1 * moveW;   // slower on the move, where the arm comes from (and goes back to) its swing
        // the clip takes the arm over, then gives it back (on the move, more slowly still: back into the swing without a beat)
        eat = smooth(u / ramp) * smooth((1 - u) / (ramp + 0.06 * moveW));
        if (food.t >= dur) { food.t = -1; food.bites++; food.next = 4 + Math.random() * 3; if (food.bites >= 6) finishFood(); }
      }
    }
    const eatT = food && food.t >= 0 ? food.t * EAT_RATE : 0;
    const carry = 0.5 * moveW;
    actor.apply(layers, [
      { clip: "Talk", t: talkT, w: talkW * sitW, mask: ARMS },
      // the food arm, carried (half out of the walk's swing) while there is food, and the bite over that
      { clip: "Eat", t: eatT, w: food ? carry + (1 - carry) * eat : 0, mask: EAT_ARM },
      { clip: "Eat", t: eatT, w: eat * 0.7, mask: EAT_HEAD },
    ]);

    // the body: on the ground (or, sitting, the seat's height over the clip's), facing the way it goes
    const floor = floorAt(pos.x, pos.z);
    root.position.set(pos.x, floor - sole0 * (1 - sitW) + (seat ? Math.max(0, seat.y - floor - SEAT_H) * sitW : 0), pos.z);
    root.rotation.y = yaw;
    const drumBody = drummer.body();
    if (drumBody) {
      // at the drum: stepping in and out (pos moved by the drummer), the bob, dip, hop and side step
      root.position.set(pos.x + drumBody.x, floor - sole0 + drumBody.y, pos.z + drumBody.z);
      root.rotation.y = yaw;
      root.rotation.z = drumBody.roll;
    } else root.rotation.z = 0;
    // walked into something and held there: the feet stay put (no steps to the pose's stance) until it moves or turns
    held = pushing && stuck && !glide && !seat && Math.abs(turnRate) < 0.5 ? held + dt : 0;
    // sitting down, the feet stay planted where they are while the body slides back onto the seat, each until the
    // clip's own step back takes it (then down where the clip puts it, under the seat), and are then left to the clip
    // (sat, it places them); standing up, they stay planted where they were (the clip draws them back under the seat;
    // the step out from the bench takes them on from there)
    const rising = !!seat && sitting.phase === "up";
    let sitFeet = !seat || rising ? 1 : 0;
    if (seat && sitting.phase === "down") {
      // all but sat (the clip's steps back done), a foot still off the clip's place (slid onto the seat over it, or set
      // down a little short) is lifted onto it in a small step of its own, one and then the other, rather than slid
      const u = sitting.t / clip("SitDown").duration;
      for (const i of [0, 1]) {
        if (sitting.fixed & (1 << i) || u < 0.56 + 0.1 * i) continue;
        sitting.fixed |= 1 << i;
        const f = feet.sides[i];
        if (f.lock && Math.hypot(f.dx, f.dz) > 0.012) feet.stepNow(i, 0.24, 0.03);
      }
      sitFeet = 1 - smooth((u - 0.84) / 0.14);
    }
    feet.update(dt, floorAt, speed > 0.3 || !!glide, sitFeet, turning && speed > 0.3, held > 0 || rising || !!glide, moveW);
    // turning on the spot: the head and shoulders lead the hips round a little
    lead = approach(lead, gait < 0.5 && !seat ? Math.max(-0.2, Math.min(0.2, turnRate * 0.06)) : 0, 10, dt);
    yawBone(chest, lead * 0.45);
    yawBone(head, lead * 0.55);
    drummer.pose();
    grass?.setCenter(pos.x, pos.z);   // the grass is densest around the player
    // a foot lands each step, left and right in turn: the grass parts under the lower one
    if (Math.floor(cycle * 2) !== before && moveW > 0.3 && !seat) {
      const l = worldOf(footL).getTranslation(), r = worldOf(footR).getTranslation(), f = l.y < r.y ? l : r;
      grass?.footstep(f.x, f.z);
    }
    if (food) {
      // in the palm (a little past the wrist, along the forearm), upright; for a bite tipped toward the face, and the hand
      // brings it there: the wrist reaches for where the food's bite point meets the lips
      Matrix.RotationX(-BITE_TILT * bite).multiplyToRef(Matrix.RotationY(yaw), tmpM);
      Quaternion.FromRotationMatrixToRef(tmpM, tmpQ);
      food.mesh.rotationQuaternion!.copyFrom(tmpQ);
      const palmAt = () => { const h = posOf(handR), fa = posOf(forearmR); return { h, dir: h.subtract(fa).normalize() }; };
      if (bite > 0) {
        Vector3.TransformCoordinatesToRef(mouthInHead, worldOf(head), mouthW);
        mouthW.subtractInPlace(Vector3.TransformNormal(food.at, tmpM));
        const hint = new Vector3(-Math.cos(yaw) * 0.6 - Math.sin(yaw) * 0.2, -1, Math.sin(yaw) * 0.6 - Math.cos(yaw) * 0.2);
        reach(upperArmR, forearmR, handR, mouthW.subtract(palmAt().dir.scale(0.06)), bite, hint);
        // at the mouth: a couple more passes, since bringing the wrist round turns the palm a little too
        if (bite > 0.99) for (let k = 0; k < 3; k++) reach(upperArmR, forearmR, handR, mouthW.subtract(palmAt().dir.scale(0.06)), 1, hint);
      }
      const { h, dir } = palmAt();
      palm.copyFrom(h).addInPlace(dir.scaleInPlace(0.06));
      food.mesh.position.copyFrom(palm);
      if (bite > 0) probe = { bite, lips: Vector3.TransformCoordinates(mouthInHead, worldOf(head)), tip: palm.add(Vector3.TransformNormal(food.at, tmpM)), wrist: h };
    }
    // the camera target follows, the same distance ahead of the player as at the start
    if (follow && !shot) {
      // the camera swings round behind the player, the way they face (not while they walk back toward it); the mouse
      // can still turn it, it comes back once they walk on
      camera.lowerAlphaLimit = camera.upperAlphaLimit = null;
      if (speed > 0.3 || seat) {
        const want = Math.atan2(-Math.cos(yaw), -Math.sin(yaw));
        const ahead = seat ? 0.6 : Math.max(0, Math.sin(yaw) * fwd.x + Math.cos(yaw) * fwd.z + 0.35) / 1.35;
        const d = Math.atan2(Math.sin(want - camera.alpha), Math.cos(want - camera.alpha));
        camera.alpha += d * Math.min(1, dt * 1.6 * (seat ? 1 : Math.min(1, speed / WALK))) * ahead;
      }
      camSet = camera.alpha;
      const tx = pos.x + fwd.x * followOffset.len, tz = pos.z + fwd.z * followOffset.len;
      const k = Math.min(1, dt * 4);
      camera.target.x += (tx - camera.target.x) * k;
      camera.target.z += (tz - camera.target.z) * k;
    }
    // the first-person sky from the seat (lookUp): in to the eyes once sat, out again on standing up (or lookUp(null)),
    // back to the framing it started from once the player is back where the walk to the seat began
    if (gaze) {
      const v = gaze.view;
      if (v) { gaze.last.yaw = v.yaw; gaze.last.pitch = v.pitch; }
      const up = !!v && !!seat && sitting.phase === "idle" && (sitting.t > GAZE.settle || gaze.u > 0);   // once the sit has settled
      gaze.u = Math.min(1, Math.max(0, gaze.u + (up ? dt : -dt) / GAZE.ease));
      const w = smooth(gaze.u), h = posOf(head), fx = Math.sin(yaw), fz = Math.cos(yaw);
      const ex = h.x + fx * GAZE.ahead, ey = h.y + GAZE.up, ez = h.z + fz * GAZE.ahead;
      if (!gaze.eye) gaze.eye = new Vector3(ex, ey, ez);
      else gaze.eye.set(approach(gaze.eye.x, ex, 4, dt), approach(gaze.eye.y, ey, 4, dt), approach(gaze.eye.z, ez, 4, dt));   // without the idle's bob
      const cp = Math.cos(gaze.last.pitch), dx = Math.sin(gaze.last.yaw) * cp, dy = Math.sin(gaze.last.pitch), dz = Math.cos(gaze.last.yaw) * cp;
      const aG = Math.atan2(-dz, -dx), e = gaze.eye;   // the orbit's angles for a camera at the eye looking along d
      const bx = pos.x + gaze.off.x, by = gaze.off.y, bz = pos.z + gaze.off.z;
      camera.target.set(bx + (e.x + dx * GAZE.r - bx) * w, by + (e.y + dy * GAZE.r - by) * w, bz + (e.z + dz * GAZE.r - bz) * w);
      camera.alpha = gaze.alpha + wrap(aG - gaze.alpha) * w + GAZE.side * Math.sin(Math.PI * w);   // a three-quarter view on the way
      camera.beta = gaze.beta + (Math.PI / 2 + gaze.last.pitch - gaze.beta) * w;
      camera.radius = gaze.radius + (GAZE.r - gaze.radius) * w;
      camera.inertialAlphaOffset = camera.inertialBetaOffset = camera.inertialRadiusOffset = 0;   // the mouse turns the view, not the orbit
      if ((w > GAZE.hide) !== gaze.hidden) { gaze.hidden = w > GAZE.hide; hideSelf(gaze.hidden); }
      if (!v && gaze.u <= 0 && !seat && !walkTo && faceTo === null && !glide) {   // out, and back where it started
        [camera.lowerBetaLimit, camera.upperBetaLimit, camera.lowerRadiusLimit, camera.upperRadiusLimit] = gaze.lim;
        camera.alpha = gaze.alpha; camera.beta = gaze.beta; camera.radius = gaze.radius;
        if (gaze.hidden) hideSelf(false);
        gaze = null;
      }
      camSet = camera.alpha;
    }

    // the framed shot (stage): in over a second, a slow sway while on, out again to the follow's framing
    if (shot) {
      shot.u = Math.min(1, Math.max(0, shot.u + (shot.want ? dt : -dt) / 1.1));
      const w = smooth(shot.u);
      if (shot.want) {
        shot.t += dt;
        const a = shot.want.alpha + shot.want.sway * Math.sin(shot.t * 0.21), fit = fitShot(shot.want.pts, a, shot.want.beta, shot.want.cover(), shot.fov);
        if (!shot.set) { shot.set = true; shot.r = fit.r; shot.T.copyFrom(fit.T); }
        shot.a = a; shot.b = shot.want.beta;
        shot.r = approach(shot.r, fit.r, 3, dt);
        shot.T.set(approach(shot.T.x, fit.T.x, 3, dt), approach(shot.T.y, fit.T.y, 3, dt), approach(shot.T.z, fit.T.z, 3, dt));
      }
      const hx = pos.x + shot.off.x, hy = shot.off.y, hz = pos.z + shot.off.z;
      camera.target.set(hx + (shot.T.x - hx) * w, hy + (shot.T.y - hy) * w, hz + (shot.T.z - hz) * w);
      camera.alpha = shot.alpha + wrap(shot.a - shot.alpha) * w;
      camera.beta = shot.beta + (shot.b - shot.beta) * w;
      camera.radius = shot.radius + (shot.r - shot.radius) * w;
      // a punch: the view 1.5 % narrower at once, eased back over a quarter second
      const pu = shot.punch ? (performance.now() / 1000 - shot.punch.t) / 0.25 : 1;
      camera.fov = shot.fov * (1 - (pu >= 0 && pu < 1 ? 0.015 * shot.punch!.k * (1 - smooth(pu)) : 0));
      camera.inertialAlphaOffset = camera.inertialBetaOffset = camera.inertialRadiusOffset = 0;
      camera.inertialPanningX = camera.inertialPanningY = 0;
      if (!shot.want && shot.u <= 0) {
        [camera.lowerAlphaLimit, camera.upperAlphaLimit, camera.lowerBetaLimit, camera.upperBetaLimit, camera.lowerRadiusLimit, camera.upperRadiusLimit] = shot.lim;
        camera.alpha = shot.alpha; camera.beta = shot.beta; camera.radius = shot.radius; camera.fov = shot.fov;
        shot = null;
      }
      camSet = camera.alpha;
    }

    // who is close enough to talk to; at a stall the vendor comes first (the customers there stand nearer)
    const around = river.near(pos.x, pos.z, REACH);
    near = around[0] ?? null;
    const vendor = around.find((p) => river.sells(p.i)) ?? null;
    if (talking) {
      const who = river.near(pos.x, pos.z, KEEP_TALKING + 1).find((p) => p.i === talking!.i);
      if (!who || who.d > KEEP_TALKING || performance.now() > talking.until) stopTalking();
      else place(bubble, toScreen(who.x, who.head + 0.35, who.z));
    }
    // what E does here: get up from the seat, sit on the nearest seat (if no one is nearer), buy or talk
    const s = seat ? null : nearestSeat();
    act = seat ? { label: "Stand up", run: stand, at: [pos.x, seat.y + 1.05, pos.z] }
      : s && (!near || s.d < near.d) ? { label: "Sit", run: () => sit(s.s), at: [s.s.x, 1.25, s.s.z] }
      : vendor ? { label: "Buy", run: () => talk(vendor.i), at: [vendor.x, vendor.head + 0.3, vendor.z] }
      : near ? { label: "Talk", run: () => talk(near!.i), at: [near.x, near.head + 0.3, near.z] }
      : null;
    const show = act && !talking && !blocked();   // not over a dialog (the stargazing one shows the sky through)
    prompt.classList.toggle("on", !!show);
    if (show) {
      if (act!.label !== actLabel) { actLabel = act!.label; prompt.innerHTML = touch ? actLabel : `<kbd>E</kbd> ${actLabel}`; }
      place(prompt, toScreen(...act!.at));
    }
  };
  scene.onBeforeRenderObservable.add(tick);

  return {
    /** For tests (window.__world.player): put the player somewhere, see what it is doing. */
    teleport(x: number, z: number, faceYaw = yaw) { seat = null; glide = null; faceTo = null; walkTo = null; away = null; pos.x = x; pos.z = z; yaw = lastYaw = faceYaw; follow = true; feet.reset(); },
    get state() { return { x: pos.x, z: pos.z, yaw, seated: !!seat, sitting: seat ? sitting.phase : null, food: food ? food.bites : null, action: act?.label ?? null, talking: talking?.i ?? null }; },
    act: () => action(),
    /** Walkable ground with height (festival/ground.ts); null goes back to the flat field. */
    setGround(g: typeof ground) { ground = g; },
    /** The floor's height at (x, z): the ground's, the promenade's paving (for blobShadow.ts). */
    floorAt: (x: number, z: number) => floorAt(x, z),
    /** Sit on a seat that is not one of the riverside's benches (the star hill's stone bench), walking up to it first. */
    sitOn(s: Riverside["seats"][number]) { sitOn(s); },
    /** Get up from the seat (or stop walking up to it); a seat from sitOn is then walked away from, back to where it started. */
    standUp() { if (seat) stand(); else { walkTo = null; goBack(); } },
    /** Look at the sky in first person once sat, the way `view` says (read every frame: the caller turns it), or (null)
     *  ease back out to the framing the camera had before. */
    lookUp(view: View | null) {
      if (gaze) { gaze.view = view; return; }
      if (!view) return;
      gaze = { view, last: { ...view }, u: 0, eye: null, hidden: false, alpha: camera.alpha, beta: camera.beta, radius: camera.radius,
        off: camera.target.subtract(new Vector3(pos.x, 0, pos.z)), lim: [camera.lowerBetaLimit, camera.upperBetaLimit, camera.lowerRadiusLimit, camera.upperRadiusLimit] };
      camera.upperBetaLimit = Math.PI - 0.02;
      camera.lowerRadiusLimit = Math.min(camera.lowerRadiusLimit ?? GAZE.r, GAZE.r);
    },
    /** The lion drum (festival A11): walk up behind it, take its sticks up off the skin (onReady once they are up). */
    drumAt(spot: DrumSpot, onReady: () => void) { drumAt(spot, onReady); },
    /** Lay the sticks back on the skin and step clear (onDone then). */
    drumOff(onDone: () => void) { drumOff(onDone); },
    /** A strike (its judgement: Perfect strikes with both sticks and the whole body). */
    drumHit(j: DrumJudge) { drummer.hit(j); },
    /** A beat of the song (n from 0, len its length in s): rim taps, the wind-up, the bob. */
    drumBeat(n: number, len: number) { drummer.beat(n, len); },
    /** An arrow key: a step and a look to that side, a stick twirl (up), a dip (down). */
    drumStep(dir: "left" | "up" | "right" | "down") { drummer.move(dir); },
    /** For tests: the drummer's phase and this frame's palms, stick tips, grab gaps, elbow angles and bends. */
    get drum() { return drummer.phase ? { phase: drummer.phase, ...(drummer.probe ?? {}) } : null; },
    /** A small punch of the framed shot (a Perfect): the view narrows a little and eases back. */
    punch(k = 1, after = 0) { if (shot) shot.punch = { t: performance.now() / 1000 + after, k }; },
    /** Frame a shot (see Shot) instead of following the player, or (null) ease back to the follow's framing. */
    frame(want: Shot | null) {
      if (shot) { shot.want = want; return; }
      if (!want) return;
      shot = { want, u: 0, t: 0, a: camera.alpha, b: camera.beta, r: camera.radius, T: camera.target.clone(), set: false,
        alpha: camera.alpha, beta: camera.beta, radius: camera.radius, fov: camera.fov, punch: null, off: camera.target.subtract(new Vector3(pos.x, 0, pos.z)),
        lim: [camera.lowerAlphaLimit, camera.upperAlphaLimit, camera.lowerBetaLimit, camera.upperBetaLimit, camera.lowerRadiusLimit, camera.upperRadiusLimit] };
      camera.lowerAlphaLimit = camera.upperAlphaLimit = camera.lowerBetaLimit = camera.upperBetaLimit = camera.lowerRadiusLimit = camera.upperRadiusLimit = null;
    },
    /** The camera is on a framed shot (or easing back from one). */
    get framed() { return !!shot; },
    /** How far the camera has come in to the eyes (0 following the player, 1 in first person). */
    get gaze() { return gaze ? smooth(gaze.u) : 0; },
    /** Where the eyes are while lookUp is on (the first-person camera's place; null otherwise). */
    get eye() { return gaze?.eye ?? null; },
    /** The camera is still under lookUp's control (looking up, or on its way back to the framing it started from). */
    get lookingUp() { return !!gaze; },
    get gait() { return { cycle, speed, moveW, runW, sitW, talkW }; },
    /** For tests: the last frame of a bite (the lips, the food's bite point, the wrist). */
    get bite() { return probe; },
    /** For tests: hands the player a stall's food, as its vendor would. */
    give(kind: StallKind) { give(kind); },
    /** For tests: the feet's IK state (planted, stepping, this frame's correction). */
    get feet() { return feet.sides.map((s) => ({ lock: !!s.lock, step: s.step ? { u: s.step.u, lift: s.step.lift } : null, dx: s.dx, dz: s.dz, up: s.up })); },
    dispose() {
      scene.onBeforeRenderObservable.removeCallback(tick);
      removeEventListener("keydown", onDown);
      removeEventListener("keyup", onUp);
      removeEventListener("blur", onBlur);
      for (const e of [help, prompt, bubble, pad]) e?.remove();
      actor.dispose();
      root.dispose(false, true);
      mat.dispose();
    },
  };
}
