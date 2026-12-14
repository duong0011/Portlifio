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

const WALK = 1.75, RUN = 5.0, TURN = 6, MAX_TURN = 2 * Math.PI, REACH = 2.2, KEEP_TALKING = 3.4;
const BOUNDS = { minX: -94, maxX: 84, maxZ: 3 };   // the riverside from the first stall to past the last bench
const SIT_LIFT = 0.1, SIT_FORWARD = 0.09, BITE_TILT = 0.35;   // the hip over the seat (a thigh's half thickness); the food tipped for a bite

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
  const legLimbs = model ? legs.map((l) => limb(meshOf.get(l)!, [KNEE, ANKLE], [0.14, 0.15])) : [];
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
  // the bite: the arm's swing forward p, its turn in toward the face r and the elbow e that bring the food's bite point
  // (in its own frame; tipped BITE_TILT toward the face) to the lips; found once per item by a coarse search, then a fine one
  function bitePose(at: Vector3) {
    const S = arms[0].position, c = Math.cos(BITE_TILT), s = Math.sin(BITE_TILT);
    const want = new Vector3(mouth.x - at.x, mouth.y - (at.y * c + at.z * s), mouth.z + 0.015 - (-at.y * s + at.z * c));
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
    // held near its bottom (the hand round its foot, a bowl on the palm, a bowl or a coconut a little out from the
    // fingers); the phở's chopsticks turned away from the face
    const lo = m ? m.min.y : 0, grip = Matrix.Translation(0, -lo - 0.03, kind === "pho" || kind === "coconut" ? 0.01 : 0);
    if (m) for (const p of m.parts) g.add(p, kind === "pho" ? Matrix.RotationY(Math.PI).multiply(grip) : grip);
    else g.box(0.07, 0.16, 0.07, T(0, 0.05, 0), lin(FOOD_COLOR[kind]));
    const mesh = g.mesh("player_food", scene, mat);
    mesh.alwaysSelectAsActiveMesh = false;
    mesh.parent = hand;
    glow?.addExcludedMesh(mesh);
    food = { mesh, bites: 0, next: 2.5, t: -1, pose: bitePose(biteAt(mesh, kind)) };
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
    plantUnder();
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
  // the thigh and shin as they are at rest (the knee and ankle a little ahead of or behind the hip): their lengths and
  // lean, so the IK puts the ankle itself where it is asked
  const KZ = legLimbs[0]?.joints[0].z ?? 0, AZ = legLimbs[0]?.joints[1].z ?? 0;
  const L1 = Math.hypot(KNEE, KZ), L2 = Math.hypot(ANKLE - KNEE, AZ - KZ), FOOT = ANKLE - sole0;
  const REST1 = Math.atan2(KZ, -KNEE), REST2 = Math.atan2(AZ - KZ, KNEE - ANKLE);
  // side: how far out (+x) of the hip the foot is (the leg rolls out to it); twist: the leg turned about the hip (the
  // foot keeps pointing the way it landed while the body turns over it)
  const solve = (leg: TransformNode, i: number, fx: number, dy: number, phi = 0, side = 0, twist = 0) => {
    leg.rotation.z = Math.atan2(side, dy); leg.rotation.y = twist;
    dy = Math.hypot(dy, side);
    const d = Math.min(L1 + L2 - 1e-4, Math.max(0.05, Math.hypot(fx, dy)));
    const bend = Math.PI - Math.acos(clamp1((L1 * L1 + L2 * L2 - d * d) / (2 * L1 * L2)));
    const thigh = Math.atan2(fx, dy) + Math.acos(clamp1((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d)));   // forward of plumb
    const shin = thigh - bend;
    leg.rotation.x = -(thigh - REST1);                // + would swing it back
    legLimbs[i]?.set([(shin - REST2) - (thigh - REST1), -phi - (shin - REST2)]);   // the knee; the foot at its pitch
    return thigh;
  };
  const REACH_LEG = L1 + L2 - 0.002;
  let hipH = FOOT + REACH_LEG;   // the hips' height over the ground, smoothed
  // the gait's step length and standing share, eased so a change of pace does not drag the feet; each leg: standing or
  // not, where its standing foot is planted (world), its last place ahead of the hip; each arm's swing (smoothed)
  let stepS = 0.13, betaS = 0.6, turning = false, turnLeft = 0, leanAcc = 0, sway = 0;
  type FootPose = { x: number; y: number; phi: number; stance: boolean; side: number; twist: number };
  const legState = legs.map(() => ({
    stance: true, px: 0, pz: 0, ax: 0, yaw: 0, side: 0, twist: 0,
    psi: 0, b0: 0.6, phi0: 0,                           // the cycle last frame; beta and the foot's pitch as it lifted
    settle: -1, lead: 0, from: null as unknown as FootPose, out: null as unknown as FootPose,   // a step into place standing
  }));
  const plantUnder = () => legs.forEach((leg, i) => {   // both feet down under the hips (at a start, a teleport)
    const L = legState[i], lx = leg.position.x;
    Object.assign(L, { stance: true, px: pos.x + Math.cos(yaw) * lx, pz: pos.z - Math.sin(yaw) * lx, ax: 0, yaw, side: 0, twist: 0, settle: -1 });
  });
  const armS = [0, 0];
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
    turnLeft = 0;
    let target = il > 0.05 ? (keys.has("Shift") || il > 0.95 && touch ? RUN : WALK) * Math.min(1, il) : 0;
    if (il > 0.05 && !seat) {
      const dx = (right.x * ix + ahead2.x * iy) / il, dz = (right.z * ix + ahead2.z * iy) / il;
      const want = Math.atan2(dx, dz);
      let d = want - yaw;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      // a sharp turn: slow to a walk to come round, pick up again once facing the way
      turnLeft = d;
      if (Math.abs(d) > 1.05) turning = true; else if (Math.abs(d) < 0.44) turning = false;
      if (turning) target = Math.min(target, 2.2);
      if (speed < 1 && Math.abs(d) > 0.8) target = 0;   // from a stand (or nearly): step round on the spot first
      // turning: quick on the spot, a step's worth at a time walking (the planted foot cannot twist further), quicker running
      const rate = speed < 0.5 ? MAX_TURN : 4 + 2.3 * Math.min(1, Math.max(0, (speed - WALK) / (RUN - WALK)));
      yaw += Math.max(-rate * dt, Math.min(rate * dt, d * Math.min(1, dt * TURN)));
      if (!follow) { follow = true; followOffset.len = Math.hypot(camera.target.x - pos.x, camera.target.z - pos.z); }
    }
    // a person's pick-up and slowing down
    const was = speed;
    speed += Math.max(-5.5 * dt, Math.min(4.5 * dt, target - speed));
    // the body leans into a pick-up (about 3 degrees), back a little slowing down
    leanAcc += ((dt > 0 ? (speed - was) / dt / 4.5 : 0) * 0.05 - leanAcc) * Math.min(1, dt * 8);
    const run = Math.min(1, Math.max(0, (speed - WALK) / (RUN - WALK)));
    const g = Math.min(1, speed / 0.6);               // 0 standing still .. 1 striding
    // gait: a step's length grows with speed (so does the cadence: about 2.3 steps a second walking, 3.2 running); each
    // foot stands for a share beta of its cycle (more than half walking: both feet down for a moment; about a third
    // running: both off the ground between steps); the standing foot is planted where it landed (on the heel, rolling
    // flat, pushing off from the toe), the other swings through, eased in the world so it leaves and meets the ground
    // at rest; running, its heel comes up behind first, the knee folding, then reaches forward to land under the body
    stepS += (((0.4 + 0.19 * speed) * (1 - run) + (0.7 + 0.17 * speed) * run) * Math.min(1, 0.3 + speed / 1.2) - stepS) * Math.min(1, dt * 6);
    betaS += (0.6 - 0.26 * run - betaS) * Math.min(1, dt * 6);
    const step = stepS, beta = betaS;
    const C = 2 * step * beta;                          // how far the body passes over a standing foot
    const front = C * (0.42 - 0.04 * run), lift = 0.06 * g, kick = 0.24 * run * g;
    const LAND = -(0.25 - 0.13 * run) * g, PUSH = (0.55 + 0.1 * run) * g;   // the foot's pitch landing and leaving
    if (seat) speed = 0;
    if (speed > 0.02) {
      const x0 = pos.x, z0 = pos.z;
      pos.x += Math.sin(yaw) * speed * dt;
      pos.z += Math.cos(yaw) * speed * dt;
      collide();
      // held up against something (a stall, a railing): the legs keep to the pace the body really goes, not on the spot
      if (dt > 0) speed = Math.min(speed, Math.hypot(pos.x - x0, pos.z - z0) / dt);
      const before = Math.floor(phase);
      // in steps: a cycle is two, one each foot (held while a foot finishes a step into place)
      if (!legState.some((L) => L.settle >= 0)) phase += (speed * dt) / step;
      // a foot lands each step, left and right in turn: the grass parts under it
      const now = Math.floor(phase);
      if (now !== before) {
        const lx = legs[((now % 2) + 2) % 2].position.x;
        grass?.footstep(pos.x + Math.cos(yaw) * lx + Math.sin(yaw) * front, pos.z - Math.sin(yaw) * lx + Math.cos(yaw) * front);
      }
    }
    const ease = (u: number) => u - Math.sin(2 * Math.PI * u) / (2 * Math.PI), smooth = (u: number) => u * u * (3 - 2 * u);
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
    type Foot = FootPose;
    const idle = speed < 0.05;
    const home = ankle(0, 0);
    // walking, the hips shift over the standing foot (about 15 mm each way)
    sway = seat ? 0 : -0.015 * g * (1 - run) * Math.sin(Math.PI * phase);
    // a foot coming down in a turn already points part of the way round (so the body turns over it, the leg twisting
    // from one side to the other, without the foot pivoting)
    const lead = Math.max(-0.7, Math.min(0.7, turnLeft));
    // the hips' lowest, running: over the foot as it lands (a foot left behind that would need them lower lifts early)
    const land = ankle(front, LAND), lowest = land.y + Math.sqrt(Math.max(0, REACH_LEG ** 2 - land.x * land.x));
    const settling = legState.some((L) => L.settle >= 0);
    const feet: Foot[] = legs.map((leg, i) => {
      const L = legState[i], psi = (((phase + i) / 2) % 1 + 1) % 1;
      const lx = leg.position.x + sway, hx = pos.x + fz * lx, hz = pos.z - fx * lx;   // the hip, in the world
      const planted = (phi: number): Foot => {
        // the body turns over the planted foot: the leg twists (so far, then the foot pivots); where the foot is, in
        // the leg's own frame: ahead of the hip, out to the side (so far, then it gives)
        L.twist = wrap(L.yaw - yaw);
        if (Math.abs(L.twist) > 0.9) { L.twist = Math.sign(L.twist) * 0.9; L.yaw = yaw + L.twist; }
        const cy = Math.cos(L.yaw), sy = Math.sin(L.yaw), dx = L.px - hx, dz = L.pz - hz;
        L.ax = dx * sy + dz * cy;
        L.side = dx * cy - dz * sy;
        if (Math.abs(L.side) > 0.22) {
          L.side = Math.sign(L.side) * 0.22;
          L.px = hx + sy * L.ax + cy * L.side; L.pz = hz + cy * L.ax - sy * L.side;
        }
        return { ...ankle(L.ax, phi), phi, stance: true, side: L.side, twist: L.twist };
      };
      const put = (f: Foot) => { L.out = f; return f; };
      // standing: a foot in the air (or, one at a time, one left behind, out or turned) steps in under the hip (and
      // finishes that step if the body sets off meanwhile)
      if (idle && L.settle < 0 && !L.stance) { L.settle = 0; L.from = L.out; L.lead = lead; }
      if (L.settle >= 0) {
        L.settle = Math.min(1, L.settle + dt / 0.22); L.psi = psi;
        const u = L.settle, e = smooth(u), f = L.from;
        if (u >= 1) {
          L.settle = -1; L.stance = true; L.yaw = yaw + L.lead; L.px = hx + fx * home.x; L.pz = hz + fz * home.x;   // ankle(0,0).x is 0
          if (!idle) { phase = i; L.psi = 0; }          // setting off: the walk goes on from this foot, just down
          return put(planted(0));
        }
        return put({ x: f.x + (home.x - f.x) * e, y: f.y + (home.y - f.y) * e + 0.05 * Math.sin(Math.PI * u), phi: f.phi * (1 - e),
          stance: false, side: f.side * (1 - e), twist: f.twist + (L.lead - f.twist) * e });
      }
      if (idle) return put(planted(0));
      // a foot stands from the start of its cycle until it reaches beta, then swings until the cycle comes round
      // (its beta kept from the moment it lifted, so a change of pace never sets it down early)
      if (L.stance && psi >= beta && !settling) { L.stance = false; L.b0 = psi; L.phi0 = PUSH; }   // (not while the other steps into place)
      else if (!L.stance && psi < L.psi - 0.5) {   // the cycle came round: it lands, pointing the way the body goes
        L.stance = true; L.yaw = yaw + lead;
        const at = front - C * Math.min(1, psi / beta);   // since a moment ago: already that much behind
        L.px = hx + fx * at; L.pz = hz + fz * at;
      }
      L.psi = psi;
      if (L.stance) {
        const v = Math.min(1, psi / beta), phi = v < 0.15 ? LAND * (1 - v / 0.15) : v > 0.55 ? PUSH * ((v - 0.55) / 0.45) ** 1.6 : 0;
        const f = planted(phi), need = f.y + Math.sqrt(Math.max(0, REACH_LEG ** 2 - f.x * f.x - f.side * f.side));
        if (v < 0.5 || need > lowest - 0.06) return put(f);
        L.stance = false; L.b0 = psi; L.phi0 = phi;     // left too far behind (slowing down): it lifts early
      }
      const b0 = L.b0, u = Math.max(0, Math.min(1, (psi - b0) / (1 - b0))), pass = 2 * step * (1 - b0);   // the body's way on while it swings
      const a = ankle(L.ax, L.phi0), b = ankle(front, LAND), e = ease(u ** (1 + 0.35 * run)), back = 1 - smooth(Math.max(0, Math.min(1, (u - 0.15) / 0.65)));   // the toe off the ground before the leg turns
      return put({
        side: L.side * back, twist: L.twist * back + lead * (1 - back),
        x: a.x + (b.x - a.x + pass) * e - pass * u,
        y: a.y + (b.y - a.y) * e + lift * Math.sin(Math.PI * u) + kick * Math.sin(Math.PI * Math.min(1, u / 0.75)) ** 2,
        // the toe stays down as it leaves (no scuff), then the foot comes level and the toes up for the heel to land
        phi: u < 0.25 ? L.phi0 + (PUSH - L.phi0) * smooth(u / 0.25) : PUSH + (LAND - PUSH) * smooth((u - 0.25) / 0.75),
        stance: false,
      });
    });
    if (idle && legState.every((L) => L.settle < 0)) {   // both down: the one farthest out of place steps in
      let worst = -1, far = 0;
      legState.forEach((L, i) => {
        const d = Math.abs(L.ax) / 0.1 + Math.abs(L.side) / 0.05 + Math.abs(L.twist) / 0.3;
        if (d > Math.max(1, far)) { far = d; worst = i; }
      });
      if (worst >= 0) { const L = legState[worst]; L.settle = 0; L.from = L.out; L.stance = false; L.lead = lead; }
    }
    // the hips: as high as the standing feet let the legs reach (a straight leg over a foot rises and falls with it, the
    // walk's bounce), the knees giving a little; between steps running, they carry on their way
    let want = FOOT + REACH_LEG;
    for (const f of feet) if (f.stance) want = Math.min(want, f.y + Math.sqrt(Math.max(0, REACH_LEG ** 2 - f.x * f.x - f.side * f.side)));
    // walking, the bounce is kept a little under the stiff leg's (never higher than the feet allow). Running it turns
    // over: lowest over the standing foot (the leg a spring), highest between steps
    if (want > lowest) want -= (want - lowest) * 0.06 * g;
    want -= 0.002 * g;
    if (run > 0) {
      const t = phase - Math.floor(phase), on = 2 * beta;   // into this step; the landing foot stands for `on` of it
      const spring = lowest - 0.01 - (t < on ? 0.025 * Math.sin(Math.PI * t / on) : -0.02 * Math.sin(Math.PI * (t - on) / (1 - on)));
      want += (spring - want) * run;
    }
    want = Math.max(want, lowest - 0.08);
    hipH = want < hipH ? want : hipH + (want - hipH) * Math.min(1, dt * 30);   // down at once (the feet must reach), up smoothly
    legs.forEach((leg, i) => solve(leg, i, feet[i].x, hipH - feet[i].y, feet[i].phi, feet[i].side, feet[i].twist));
    // arms swing against their own side's foot (with the other leg), a beat behind; elbows bend a little walking, to
    // near a right angle running, more on the arm in front; the shoulders turn a little against the hips, the body
    // leans into a run
    const talkWave = talking ? Math.sin(performance.now() / 160) * 0.25 : 0;
    const mid = front - C / 2, A = (0.31 + 0.18 * run) * g;
    feet.forEach((f, i) => { armS[i] += (-Math.max(-1, Math.min(1, (f.x - mid) / Math.max(0.05, C / 2))) - armS[i]) * Math.min(1, dt * 10); });
    arms[0].rotation.x = -armS[0] * A; arms[1].rotation.x = -armS[1] * A - (talking ? 0.6 + talkWave : 0);
    const elbow = 0.25 + g * (0.2 + 0.85 * run), reach = g * (0.35 - 0.1 * run);
    elbowSet(1, elbow + reach * Math.max(0, armS[1]) + (talking ? 0.5 : 0));
    const c = armS[0];
    body!.rotation.x = 0.035 * g + 0.1 * run + leanAcc;
    body!.rotation.y = 0.07 * g * (armS[1] - armS[0]) * 0.5;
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
    root.position.set(pos.x + Math.cos(yaw) * sway, 0, pos.z - Math.sin(yaw) * sway);
    root.rotation.y = yaw;
    grass?.setCenter(pos.x, pos.z);   // the grass is densest around the player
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
    teleport(x: number, z: number, faceYaw = yaw) { stand(); pos.x = x; pos.z = z; yaw = faceYaw; follow = true; plantUnder(); },
    get state() { return { x: pos.x, z: pos.z, yaw, seated: !!seat, food: food ? food.bites : null, pose: food?.pose, action: act?.label ?? null, talking: talking?.i ?? null }; },
    act: () => action(),
    get gait() { return { stepS, betaS, hipH, phase, speed, legs: legState.map((l) => ({ ...l })) }; },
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
