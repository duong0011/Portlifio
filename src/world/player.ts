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
import type { Model } from "./kit";

const WALK = 2.0, RUN = 5.0, TURN = 9, REACH = 2.2, KEEP_TALKING = 3.4;
const BOUNDS = { minX: -94, maxX: 84, maxZ: 3 };   // the riverside from the first stall to past the last bench
const SIT_LIFT = 0.09, SIT_FORWARD = 0.07, BITE_TILT = 0.35;   // the hip over the seat (a thigh's half thickness); the food tipped for a bite

export type Player = ReturnType<typeof createPlayer>;
export function createPlayer(scene: Scene, camera: ArcRotateCamera, grass: Grass | null, river: Riverside, model?: Model) {
  const engine = scene.getEngine();
  const canvas = engine.getRenderingCanvas()!;
  // the arrow keys walk now: the camera no longer turns with them
  camera.inputs.removeByType("ArcRotateCameraKeyboardMoveInput");

  // ------------------------------------------------------------ the figure: boxes in vertex colours, limbs on pivots
  const mat = new StandardMaterial("player", scene);
  mat.diffuseColor = Color3.White();
  mat.specularColor = Color3.Black();
  mat.emissiveColor = new Color3(0.19, 0.2, 0.28);    // never a dark shape against the night grass: its colours read
  const HOODIE = lin("#FFB547"), JEANS = lin("#2E3D5C"), SKIN = lin("#E2B48C"), CAP = lin("#2BB5C9"), SHOE = lin("#EDEAE2"), HAIR = lin("#1D1611"), PACK = lin("#3B4252");
  const root = new TransformNode("player", scene);
  const legs: TransformNode[] = [], arms: TransformNode[] = [];
  const meshOf = new Map<TransformNode, Mesh>();
  const part = (name: string, pivot: Vector3, build: (g: Geo) => void) => {
    const node = new TransformNode(name, scene);
    node.parent = root; node.position.copyFrom(pivot);
    const g = new Geo();
    build(g);
    const m = g.mesh(name + "_mesh", scene, mat);
    m.alwaysSelectAsActiveMesh = false;
    m.parent = node;
    meshOf.set(node, m);
    return node;
  };
  // the figure faces +z (local). The kit's char_player: each part on its own pivot (body on the floor, legs at the hips,
  // arms at the shoulders), its triangles relative to that pivot. Without it: the old box figure.
  let body: TransformNode;
  if (model) {
    const of = (role: string) => model.parts.filter((p) => p.role === role);
    const node = (role: string) => {
      const parts = of(role);
      return part("player_" + role, parts[0]?.pivot ?? Vector3.Zero(), (g) => { for (const p of parts) g.add(p, T(-p.pivot.x, -p.pivot.y, -p.pivot.z)); });
    };
    body = node("body");
    // legs[0] / arms[0] on the -x side, [1] on +x: the same side swings in opposite phase
    const sides = (a: string, b: string) => [a, b].sort((u, v) => (of(u)[0]?.pivot.x ?? 0) - (of(v)[0]?.pivot.x ?? 0));
    legs.push(...sides("legL", "legR").map(node));
    arms.push(...sides("armL", "armR").map(node));
  } else boxes();
  function boxes() {
    body = part("player_body", Vector3.Zero(), (g) => {
      g.box(0.36, 0.62, 0.24, T(0, 1.18, 0), HOODIE);
      g.box(0.38, 0.12, 0.26, T(0, 0.86, 0), JEANS);
      g.box(0.3, 0.38, 0.14, T(0, 1.2, -0.19), PACK);
      g.box(0.24, 0.26, 0.24, T(0, 1.65, 0.0), SKIN);
      g.box(0.26, 0.1, 0.26, T(0, 1.82, -0.01), CAP);
      g.box(0.22, 0.03, 0.14, T(0, 1.78, 0.17), CAP);
      g.box(0.26, 0.12, 0.06, T(0, 1.7, -0.13), HAIR);
      g.box(0.05, 0.05, 0.02, T(-0.06, 1.67, 0.12), HAIR);
      g.box(0.05, 0.05, 0.02, T(0.06, 1.67, 0.12), HAIR);
    });
    legs.push(...[-0.1, 0.1].map((x, k) => part("player_leg" + k, new Vector3(x, 0.86, 0), (g) => {
      g.box(0.15, 0.78, 0.16, T(0, -0.4, 0), JEANS);
      g.box(0.16, 0.1, 0.26, T(0, -0.81, 0.04), SHOE);
    })));
    arms.push(...[-0.24, 0.24].map((x, k) => part("player_arm" + k, new Vector3(x, 1.44, 0), (g) => {
      g.box(0.12, 0.56, 0.13, T(0, -0.27, 0), HOODIE);
      g.box(0.1, 0.1, 0.1, T(0, -0.6, 0), SKIN);
    })));
  }
  const hip = legs[0]?.position.y ?? 0.86;
  // knees, ankles and elbows (the kit's limbs have rings of vertices at the knee and elbow; the ankle is the top of the
  // shoe): the arms ride on the body, which leans from the hips
  const lowOf = (m: Mesh) => { const P = m.getVerticesData(VertexBuffer.PositionKind)!; let lo = Infinity; for (let k = 1; k < P.length; k += 3) lo = Math.min(lo, P[k]); return lo; };
  const sole0 = model ? lowOf(meshOf.get(legs[0])!) : -hip;          // the sole, below the hip
  const KNEE = -0.45 * hip, ANKLE = sole0 + 0.15;
  const legLimbs = model ? legs.map((l) => limb(meshOf.get(l)!, [KNEE, ANKLE], [0.14, 0.11])) : [];
  const elbows = model ? arms.map((a) => limb(meshOf.get(a)!, [-0.3 * hip], [0.14])) : [];
  const elbowSet = (i: number, a: number) => elbows[i]?.set([a]);
  for (const a of arms) a.parent = body!;
  body!.setPivotPoint(new Vector3(0, hip, 0));
  const meshes = root.getChildMeshes();
  const glow0 = scene.effectLayers.find((l) => l.getClassName() === "GlowLayer") as { addExcludedMesh(m: unknown): void } | undefined;
  for (const m of meshes) m.isPickable = false;
  for (const m of meshes) glow0?.addExcludedMesh(m);

  const pos = new Vector3(1.4, 0, -6.2);
  let yaw = Math.PI;   // facing the river
  let speed = 0, phase = 0, follow = false;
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
  const onUp = (e: KeyboardEvent) => { keys.delete(e.code); if (e.key === "Shift") keys.delete("Shift"); };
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
    if (who) yaw = Math.atan2(who.x - pos.x, who.z - pos.z);
  }
  function stopTalking() {
    if (!talking) return;
    talking = null;
    river.release();
    bubble.classList.remove("on");
  }

  // ------------------------------------------------------------ food bought at a stall: in the right hand, eaten in bites
  const hand = arms[0];   // the right arm (the model's -x side)
  const handAt = (() => {
    const P = meshOf.get(hand)!.getVerticesData(VertexBuffer.PositionKind)!;
    let lo = Infinity;
    for (let k = 1; k < P.length; k += 3) lo = Math.min(lo, P[k]);
    let x = 0, z = 0, n = 0;
    for (let k = 0; k < P.length; k += 3) if (P[k + 1] < lo + 0.1) { x += P[k]; z += P[k + 2]; n++; }
    return { x: x / n, y: lo + 0.07, z: z / n + 0.03 };
  })();
  const FOOD_COLOR: Record<StallKind, string> = { corn: "#F2C14E", tea: "#C9A27E", pho: "#F4EBDD", skewers: "#A0522D", icecream: "#F7C6D9", sugarcane: "#BFE3A0", banhmi: "#D9A55B", coconut: "#5DA84E", fruit: "#F59E3B" };
  // where the food sits in the arm's frame for an elbow angle (the hand point, carried round the elbow)
  const handPoint = (e: number, out: Vector3) => {
    const J = elbows[0]?.joints[0];
    if (!J) return out.set(handAt.x, handAt.y, handAt.z);
    const dy = handAt.y - J.at, dz = handAt.z - J.z, c = Math.cos(e), sn = Math.sin(e);
    return out.set(handAt.x, J.at + dy * c + dz * sn, J.z + dz * c - dy * sn);
  };
  // the mouth, in the body's frame: the front of the face, a little over a head's height below the top
  const mouth = (() => {
    const P = meshOf.get(body!)!.getVerticesData(VertexBuffer.PositionKind)!;
    let top = -Infinity;
    for (let k = 1; k < P.length; k += 3) top = Math.max(top, P[k]);
    const y = top - 0.21;
    let z = -Infinity;
    for (let k = 0; k < P.length; k += 3) if (Math.abs(P[k + 1] - y) < 0.03 && Math.abs(P[k]) < 0.06) z = Math.max(z, P[k + 2]);
    return new Vector3(0, y, isFinite(z) ? z : 0.1);
  })();
  const tmpM = new Matrix(), tmpV = new Vector3(), tmpW = new Vector3();
  // the bite: the arm's swing forward p, its turn in toward the face r and the elbow e that bring the food's top (tipped
  // BITE_TILT) to the lips; found once per item by a coarse search, then a fine one
  function bitePose(top: number) {
    const S = arms[0].position;
    const want = new Vector3(mouth.x, mouth.y - top * Math.cos(BITE_TILT), mouth.z + 0.015 + top * Math.sin(BITE_TILT));
    let best = { y: 0, p: -0.8, r: 0, e: 2.1 }, bd = Infinity;
    const tryPose = (y: number, p: number, r: number, e: number) => {
      Matrix.RotationYawPitchRollToRef(y, p, r, tmpM);
      Vector3.TransformCoordinatesToRef(handPoint(e, tmpV), tmpM, tmpW);
      const d = Vector3.DistanceSquared(tmpW.addInPlace(S), want) + 0.0001 * (r * r + y * y);
      if (d < bd) { bd = d; best = { y, p, r, e }; }
    };
    const search = (c: typeof best, span: number, step: number) => {
      for (let y = c.y - span; y <= c.y + span + 1e-6; y += step) for (let p = c.p - span; p <= c.p + span + 1e-6; p += step)
        for (let r = c.r - span; r <= c.r + span + 1e-6; r += step) for (let e = Math.max(0.3, c.e - span); e <= Math.min(2.5, c.e + span) + 1e-6; e += step) tryPose(y, p, r, e);
    };
    search({ y: 0, p: -1.1, r: 0, e: 1.4 }, 1.2, 0.1);
    search({ ...best }, 0.1, 0.025);
    search({ ...best }, 0.025, 0.006);
    return best;
  }
  let food: { mesh: Mesh; bites: number; next: number; t: number; pose: { y: number; p: number; r: number; e: number } } | null = null;   // t: time into a bite, -1 between
  function give(kind: StallKind) {
    food?.mesh.dispose();
    const g = new Geo(), m = river.food(kind);
    // held near its bottom (the hand round its foot, a bowl on the palm); the phở's chopsticks turned away from the face
    const lo = m ? m.min.y : 0, grip = Matrix.Translation(0, -lo - 0.03, 0);
    if (m) for (const p of m.parts) g.add(p, kind === "pho" ? Matrix.RotationY(Math.PI).multiply(grip) : grip);
    else g.box(0.07, 0.16, 0.07, T(0, 0.05, 0), lin(FOOD_COLOR[kind]));
    const mesh = g.mesh("player_food", scene, mat);
    mesh.alwaysSelectAsActiveMesh = false;
    mesh.parent = hand;
    glow?.addExcludedMesh(mesh);
    food = { mesh, bites: 0, next: 2.5, t: -1, pose: bitePose(mesh.getBoundingInfo().boundingBox.maximum.y) };
  }
  function finishFood() {
    food?.mesh.dispose();
    food = null;
  }

  // ------------------------------------------------------------ benches: sit down (facing the river), get up by walking
  let seat: Riverside["seats"][number] | null = null;
  function sit(s: Riverside["seats"][number]) {
    stopTalking();
    seat = s; speed = 0;
    yaw = s.yaw; pos.x = s.x + Math.sin(yaw) * SIT_FORWARD; pos.z = s.z + Math.cos(yaw) * SIT_FORWARD;   // clear of the backrest
  }
  function stand() {
    if (!seat) return;
    pos.x += Math.sin(yaw) * 0.6; pos.z += Math.cos(yaw) * 0.6;
    seat = null;
    collide();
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

  const collide = () => {
    pos.x = Math.min(BOUNDS.maxX, Math.max(BOUNDS.minX, pos.x));
    pos.z = Math.min(BOUNDS.maxZ, Math.max(river.bankZ(pos.x) + 0.7, pos.z));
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
  // legs: two-bone IK (thigh hip→knee, shin knee→sole). The standing foot is planted, sliding back under the hip as fast
  // as the body goes on; the other swings forward, lifted, the knee folding as much as that takes. The hips stay level.
  // hip to knee, knee to ankle, ankle above the sole (the foot is kept flat: the ankle turns against the leg)
  const L1 = -KNEE, L2 = KNEE - ANKLE, FOOT = ANKLE - sole0;
  // the sole's ends, ahead of the ankle: the toe it rolls onto to push off, the heel it lands on
  const [TOE, HEEL] = (() => {
    const m = model ? meshOf.get(legs[0]) : null, J = legLimbs[0]?.joints[1];
    if (!m || !J) return [0.15, -0.05];
    const P = m.getVerticesData(VertexBuffer.PositionKind)!;
    let hi = -Infinity, lo = Infinity;
    for (let k = 0; k < P.length; k += 3) if (P[k + 1] < sole0 + 0.03) { hi = Math.max(hi, P[k + 2]); lo = Math.min(lo, P[k + 2]); }
    return [hi - J.z, lo - J.z];
  })();
  // the ankle of a foot pitched phi (+ heel up, rolling on the toe; - toes up, on the heel) whose flat ankle would be at
  // ax ahead of the hip: its place ahead of the hip and its height
  const ankle = (ax: number, phi: number) => {
    const p = phi > 0 ? TOE : HEEL, c = Math.cos(phi), sn = Math.sin(phi);
    return { x: ax + p - p * c + FOOT * sn, y: p * sn + FOOT * c };
  };
  const solve = (leg: TransformNode, i: number, fx: number, dy: number, phi = 0) => {
    const d = Math.min(L1 + L2 - 1e-4, Math.max(0.05, Math.hypot(fx, dy)));
    const bend = Math.PI - Math.acos(clamp1((L1 * L1 + L2 * L2 - d * d) / (2 * L1 * L2)));
    const thigh = Math.atan2(fx, dy) + Math.acos(clamp1((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d)));
    leg.rotation.x = -thigh;                          // + would swing it back
    legLimbs[i]?.set([-bend, bend - thigh - phi]);    // the shin folds back, the foot at its pitch
    return thigh;
  };
  const REACH_LEG = L1 + L2 - 0.002;
  let hipH = FOOT + REACH_LEG;   // the hips' height over the ground, smoothed
  const clamp1 = (v: number) => Math.min(1, Math.max(-1, v));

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
    const target = il > 0.05 ? (keys.has("Shift") || il > 0.95 && touch ? RUN : WALK) * Math.min(1, il) : 0;
    speed += (target - speed) * Math.min(1, dt * 10);
    if (il > 0.05 && !seat) {
      const dx = (right.x * ix + ahead2.x * iy) / il, dz = (right.z * ix + ahead2.z * iy) / il;
      const want = Math.atan2(dx, dz);
      let d = want - yaw;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      yaw += d * Math.min(1, dt * TURN);
      if (!follow) { follow = true; followOffset.len = Math.hypot(camera.target.x - pos.x, camera.target.z - pos.z); }
    }
    const run = Math.min(1, Math.max(0, (speed - WALK) / (RUN - WALK)));
    const g = Math.min(1, speed / 0.6);               // 0 standing still .. 1 striding
    // gait: a step's length grows with speed (so does the cadence, about 2.6 steps a second walking, 3.4 running); each
    // foot stands for a share beta of its cycle (more than half walking: both feet down for a moment; about a third
    // running: both off the ground between steps); the standing foot is planted (lands on the heel, rolls flat, pushes off
    // from the toe), the other swings through, eased in the world so it leaves and meets the ground at rest
    const step = ((0.44 + 0.16 * speed) * (1 - run) + (0.52 + 0.17 * speed) * run) * Math.min(1, 0.3 + speed / 1.2);
    const beta = 0.58 - 0.24 * run;
    const C = 2 * step * beta;                          // how far the body passes over a standing foot
    const front = C * (0.42 + 0.05 * run), lift = (0.06 + 0.1 * run) * g;
    const LAND = -0.25 * g, PUSH = (0.55 + 0.25 * run) * g;   // the foot's pitch landing and leaving
    if (seat) speed = 0;
    if (speed > 0.02) {
      pos.x += Math.sin(yaw) * speed * dt;
      pos.z += Math.cos(yaw) * speed * dt;
      collide();
      const before = Math.floor(phase);
      phase += (speed * dt) / step;   // in steps: a cycle is two, one each foot
      // a foot lands each step, left and right in turn: the grass parts under it
      const now = Math.floor(phase);
      if (now !== before) {
        const lx = legs[((now % 2) + 2) % 2].position.x;
        grass?.footstep(pos.x + Math.cos(yaw) * lx + Math.sin(yaw) * front, pos.z - Math.sin(yaw) * lx + Math.cos(yaw) * front);
      }
    }
    const ease = (u: number) => u - Math.sin(2 * Math.PI * u) / (2 * Math.PI);
    const feet = legs.map((_, i) => {
      const psi = (((phase + i) / 2) % 1 + 1) % 1;
      if (psi < beta) {
        const v = psi / beta, ax = front - C * v;
        const phi = v < 0.15 ? LAND * (1 - v / 0.15) : v > 0.55 ? PUSH * ((v - 0.55) / 0.45) ** 1.6 : 0;
        return { ...ankle(ax, phi), phi, stance: true };
      }
      const u = (psi - beta) / (1 - beta), pass = 2 * step * (1 - beta);   // the body's way on while it swings
      const a = ankle(front - C, PUSH), b = ankle(front, LAND), e = ease(u);
      return {
        x: a.x + (b.x - a.x + pass) * e - pass * u,
        y: a.y + (b.y - a.y) * e + lift * Math.sin(Math.PI * u) ** 1.3,
        phi: PUSH + (LAND - PUSH) * (u * u * (3 - 2 * u)),
        stance: false,
      };
    });
    // the hips: as high as the standing feet let the legs reach (a straight leg over a foot rises and falls with it, the
    // walk's bounce), a little lower with the knees giving; between steps running, they carry on their way up and down
    let want = FOOT + REACH_LEG;
    for (const f of feet) if (f.stance) want = Math.min(want, f.y + Math.sqrt(Math.max(0, REACH_LEG ** 2 - f.x * f.x)));
    // walking the bounce is kept to about two thirds: the knees give over the standing foot (never higher than the feet
    // allow). Running it turns over: lowest over the standing foot (the leg a spring), highest between steps
    const land = ankle(front, LAND), lowest = land.y + Math.sqrt(Math.max(0, REACH_LEG ** 2 - land.x * land.x));
    if (want > lowest) want -= (want - lowest) * 0.35 * g;
    want -= 0.012 * g;
    if (run > 0) {
      const t = phase - Math.floor(phase), on = 2 * beta;   // into this step; the landing foot stands for `on` of it
      const spring = lowest - 0.012 - (t < on ? 0.05 * Math.sin(Math.PI * t / on) : -0.03 * Math.sin(Math.PI * (t - on) / (1 - on)));
      want += (spring - want) * run;
    }
    hipH += (want - hipH) * Math.min(1, dt * 30);
    const thighs = legs.map((leg, i) => solve(leg, i, feet[i].x, hipH - feet[i].y, feet[i].phi));
    // arms swing with the other side's leg; elbows bend a little walking, to near a right angle running, more on the arm
    // in front; the shoulders turn a little against the hips, the body leans into a run
    const talkWave = talking ? Math.sin(performance.now() / 160) * 0.25 : 0;
    const A = (0.75 + 0.35 * run) * g, sw = (k: number) => Math.max(-1, Math.min(1, (thighs[k] ?? 0) / 0.5));
    const swing = [sw(1), sw(0)];                       // forward, each arm
    arms[0].rotation.x = -swing[0] * A * 0.5; arms[1].rotation.x = -swing[1] * A * 0.5 - (talking ? 0.6 + talkWave : 0);
    const elbow = 0.25 + g * (0.2 + 0.85 * run), reach = g * (0.35 - 0.1 * run);
    elbowSet(1, elbow + reach * Math.max(0, swing[1]) + (talking ? 0.5 : 0));
    const c = swing[0];
    body!.rotation.x = 0.03 * g + 0.11 * run;
    body!.rotation.y = 0.07 * g * (swing[1] - swing[0]) * 0.5;
    // a bite: the hand comes up to the mouth (the arm forward, the elbow folded), every few seconds while not running
    let bite = 0;
    if (food) {
      if (food.t < 0) { food.next -= dt; if (food.next <= 0 && run < 0.3) food.t = 0; }
      if (food.t >= 0) {
        food.t += dt;
        bite = Math.sin(Math.PI * Math.min(1, food.t / 1.4));
        if (food.t >= 1.4) { food.t = -1; food.bites++; food.next = 4 + Math.random() * 3; if (food.bites >= 6) finishFood(); }
      }
    }
    let elbowR = elbow + reach * Math.max(0, c);
    const floor = river.groundY(pos.x, pos.z);
    if (seat) {
      // sitting: the thighs on the seat (the hip a thigh's thickness above it), the feet flat on the ground a little in
      // front, hands on the lap, leaning back a little
      const hipY = seat.y + SIT_LIFT;
      legs.forEach((leg, i) => solve(leg, i, 0.45, hipY - floor - FOOT));
      arms[0].rotation.x = -0.32; arms[1].rotation.x = -0.32 - (talking ? 0.4 + talkWave : 0);
      elbowR = 0.9; elbowSet(1, 0.9 + (talking ? 0.5 : 0));
      body!.rotation.x = -0.06;
    }
    arms[0].rotation.x += ((food?.pose.p ?? -0.8) - arms[0].rotation.x) * bite;
    arms[0].rotation.z = (food?.pose.r ?? 0) * bite;
    arms[0].rotation.y = (food?.pose.y ?? 0) * bite;
    elbowR += ((food?.pose.e ?? 2.1) - elbowR) * bite;
    elbowSet(0, elbowR);
    if (food) {
      // the food stays upright in the hand (where the hand is after the elbow's fold, against the arm's turn), tipped
      // toward the mouth for a bite
      handPoint(elbowR, food.mesh.position);
      Matrix.RotationX(-BITE_TILT * bite).multiplyToRef(Matrix.RotationYawPitchRoll(arms[0].rotation.y, arms[0].rotation.x, arms[0].rotation.z).invert(), tmpM);
      food.mesh.rotationQuaternion = Quaternion.FromRotationMatrix(tmpM);
    }
    // the body comes down onto the standing foot (what is left after the IK: the sole's own tilt), or onto the seat
    root.position.set(pos.x, 0, pos.z);
    root.rotation.y = yaw;
    root.position.y = seat ? seat.y + SIT_LIFT - hip : floor + hipH - hip;

    // the camera target follows, the same distance ahead of the player as at the start
    if (follow) {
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
    const show = act && !talking;
    prompt.classList.toggle("on", !!show);
    if (show) {
      if (act!.label !== actLabel) { actLabel = act!.label; prompt.innerHTML = touch ? actLabel : `<kbd>E</kbd> ${actLabel}`; }
      place(prompt, toScreen(...act!.at));
    }
  };
  scene.onBeforeRenderObservable.add(tick);

  return {
    /** For tests (window.__world.player): put the player somewhere, see what it is doing. */
    teleport(x: number, z: number, faceYaw = yaw) { stand(); pos.x = x; pos.z = z; yaw = faceYaw; follow = true; },
    get state() { return { x: pos.x, z: pos.z, yaw, seated: !!seat, food: food ? food.bites : null, pose: food?.pose, action: act?.label ?? null, talking: talking?.i ?? null }; },
    act: () => action(),
    dispose() {
      scene.onBeforeRenderObservable.removeCallback(tick);
      removeEventListener("keydown", onDown);
      removeEventListener("keyup", onUp);
      removeEventListener("blur", onBlur);
      for (const e of [help, prompt, bubble, pad]) e?.remove();
      root.dispose(false, true);
      mat.dispose();
    },
  };
}

/** A limb that folds at joints (local y below its pivot, top first: a knee then an ankle): the vertices below each turn
 *  about it, blended over `blend` metres so the joint bends rather than breaks; a lower joint turns first, then the ones
 *  above carry it. set(angles) (rad; + brings the lower part forward); joints: each one's height and depth. */
function limb(mesh: Mesh, ats: number[], blends: number[]) {
  const P0 = Float32Array.from(mesh.getVerticesData(VertexBuffer.PositionKind)!), N0 = Float32Array.from(mesh.getVerticesData(VertexBuffer.NormalKind)!);
  const P = new Float32Array(P0), N = new Float32Array(N0), n = P0.length / 3;
  const joints = ats.map((at, j) => {
    const W = new Float32Array(n);
    let zs = 0, zn = 0;
    for (let k = 0; k < n; k++) {
      const y = P0[k * 3 + 1], t = Math.min(1, Math.max(0, (at - y) / blends[j] + 0.5));
      W[k] = t * t * (3 - 2 * t);
      if (Math.abs(y - at) < 0.04) { zs += P0[k * 3 + 2]; zn++; }
    }
    return { at, z: zn ? zs / zn : 0, W };   // z: the joint's middle, front to back
  });
  mesh.setVerticesData(VertexBuffer.PositionKind, P, true);
  mesh.setVerticesData(VertexBuffer.NormalKind, N, true);
  const last = ats.map(() => 0);
  return {
    joints: joints.map(({ at, z }) => ({ at, z })),
    set(angles: number[]) {
      if (angles.every((a, j) => Math.abs(a - last[j]) < 1e-3)) return;
      angles.forEach((a, j) => (last[j] = a));
      for (let k = 0; k < n; k++) {
        const i = k * 3;
        let y = P0[i + 1], z = P0[i + 2], ny = N0[i + 1], nz = N0[i + 2];
        for (let j = joints.length - 1; j >= 0; j--) {
          const J = joints[j], w = J.W[k];
          if (w === 0 || !angles[j]) continue;
          const b = angles[j] * w, c = Math.cos(b), sn = Math.sin(b), dy = y - J.at, dz = z - J.z;
          y = J.at + dy * c + dz * sn; z = J.z + dz * c - dy * sn;
          const ty = ny * c + nz * sn; nz = nz * c - ny * sn; ny = ty;
        }
        P[i + 1] = y; P[i + 2] = z; N[i + 1] = ny; N[i + 2] = nz;
      }
      mesh.updateVerticesData(VertexBuffer.PositionKind, P);
      mesh.updateVerticesData(VertexBuffer.NormalKind, N);
    },
  };
}
