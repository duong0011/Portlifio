// The player on the field: a little figure in the riverside people's style that walks with WASD / the arrow keys (Shift
// runs; a thumb stick on touch screens), pushes the grass aside, and talks to the people on the promenade (E, or the Talk
// button over the nearest one). The camera target follows the player once it starts moving.
import type { Scene } from "@babylonjs/core/scene";
import type { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Matrix, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Geo, T, lin, type Riverside } from "./riverside";
import type { Grass } from "./grass";
import type { Model } from "./kit";

const WALK = 3.2, RUN = 6.2, TURN = 12, REACH = 2.2, KEEP_TALKING = 3.4;
const BOUNDS = { minX: -80, maxX: 80, maxZ: 3 };
const SIGNPOST = { x: -2.2, z: -4, r: 0.3 };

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
  mat.emissiveColor = new Color3(0.15, 0.16, 0.2);    // never a dark shape against the night grass: its colours read
  const HOODIE = lin("#FFB547"), JEANS = lin("#2E3D5C"), SKIN = lin("#E2B48C"), CAP = lin("#2BB5C9"), SHOE = lin("#EDEAE2"), HAIR = lin("#1D1611"), PACK = lin("#3B4252");
  const root = new TransformNode("player", scene);
  const legs: TransformNode[] = [], arms: TransformNode[] = [];
  const part = (name: string, pivot: Vector3, build: (g: Geo) => void) => {
    const node = new TransformNode(name, scene);
    node.parent = root; node.position.copyFrom(pivot);
    const g = new Geo();
    build(g);
    const m = g.mesh(name + "_mesh", scene, mat);
    m.alwaysSelectAsActiveMesh = false;
    m.parent = node;
    return node;
  };
  // the figure faces +z (local). The kit's char_player: each part on its own pivot (body on the floor, legs at the hips,
  // arms at the shoulders), its triangles relative to that pivot. Without it: the old box figure.
  if (model) {
    const of = (role: string) => model.parts.filter((p) => p.role === role);
    const node = (role: string) => {
      const parts = of(role);
      return part("player_" + role, parts[0]?.pivot ?? Vector3.Zero(), (g) => { for (const p of parts) g.add(p, T(-p.pivot.x, -p.pivot.y, -p.pivot.z)); });
    };
    node("body");
    // legs[0] / arms[0] on the -x side, [1] on +x: the same side swings in opposite phase
    const sides = (a: string, b: string) => [a, b].sort((u, v) => (of(u)[0]?.pivot.x ?? 0) - (of(v)[0]?.pivot.x ?? 0));
    legs.push(...sides("legL", "legR").map(node));
    arms.push(...sides("armL", "armR").map(node));
  } else boxes();
  function boxes() {
    part("player_body", Vector3.Zero(), (g) => {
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
  // how far the toe reaches out from under the hip: a swinging leg puts it (or the heel) lower than the hip's height
  let toe = 0.17;
  if (model) {
    const P = model.parts.find((q) => q.role === "legL")!.p;
    let low = Infinity;
    for (let k = 1; k < P.length; k += 3) low = Math.min(low, P[k]);
    toe = 0;
    for (let k = 1; k < P.length; k += 3) if (P[k] < low + 0.04) toe = Math.max(toe, Math.abs(P[k + 1]));
  }
  const meshes = root.getChildMeshes();
  for (const m of meshes) m.isPickable = false;
  const glow = scene.effectLayers.find((l) => l.getClassName() === "GlowLayer") as { addExcludedMesh(m: unknown): void } | undefined;
  for (const m of meshes) glow?.addExcludedMesh(m);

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
    if ((e.code === "KeyE" || e.code === "Enter") && !e.repeat) { if (talkTarget() !== null) { e.preventDefault(); talk(); } }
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
  prompt.innerHTML = touch ? "Talk" : "<kbd>E</kbd> Talk";
  prompt.addEventListener("click", () => talk());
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
  function talk() {
    const i = talkTarget();
    if (i === null) return;
    const lines = river.lines(i);
    if (talking && talking.i === i) {
      if (talking.line + 1 >= lines.length) return stopTalking();
      talking.line++;
    } else {
      stopTalking();
      talking = { i, line: 0, until: 0 };
      river.hold(i, pos.x, pos.z);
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
    for (const o of [...river.obstacles, ...river.standing(), SIGNPOST]) {
      const dx = pos.x - o.x, dz = pos.z - o.z, d = Math.hypot(dx, dz), r = o.r + 0.28;
      if (d < r && d > 1e-4) { pos.x = o.x + (dx / d) * r; pos.z = o.z + (dz / d) * r; }
    }
  };

  const tick = () => {
    const dt = Math.min(0.05, engine.getDeltaTime() / 1000);
    // camera-relative directions on the ground
    camera.target.subtractToRef(camera.position, fwd);
    fwd.y = 0; fwd.normalize();
    right.set(-fwd.z, 0, fwd.x);   // looking down -z, right is +x
    let ix = stick.x, iy = stick.y;
    if (!blocked()) for (const k of keys) { const m = MOVE[k]; if (m) { ix += m[0]; iy += m[1]; } }
    const il = Math.hypot(ix, iy);
    const target = il > 0.05 ? (keys.has("Shift") || il > 0.95 && touch ? RUN : WALK) * Math.min(1, il) : 0;
    speed += (target - speed) * Math.min(1, dt * 10);
    if (il > 0.05) {
      const dx = (right.x * ix + fwd.x * iy) / il, dz = (right.z * ix + fwd.z * iy) / il;
      const want = Math.atan2(dx, dz);
      let d = want - yaw;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      yaw += d * Math.min(1, dt * TURN);
      if (!follow) { follow = true; followOffset.len = Math.hypot(camera.target.x - pos.x, camera.target.z - pos.z); }
    }
    if (speed > 0.02) {
      pos.x += Math.sin(yaw) * speed * dt;
      pos.z += Math.cos(yaw) * speed * dt;
      collide();
      const step = () => Math.floor((phase - Math.PI / 2) / Math.PI);   // a foot lands where the swing is widest
      const before = step();
      phase += (speed * dt * Math.PI) / (speed > WALK + 0.5 ? 1.05 : 0.7);   // one footfall per stride (0.7 m walking, 1.05 m running)
      // a footfall each half cycle, left and right in turn: the grass parts under that foot only
      if (step() !== before) {
        const side = step() % 2 ? 1 : -1, ahead = 0.3;
        grass?.footstep(pos.x + Math.cos(yaw) * 0.11 * side + Math.sin(yaw) * ahead, pos.z - Math.sin(yaw) * 0.11 * side + Math.cos(yaw) * ahead);
      }
    }
    // walk cycle: legs and arms swing with the speed. Swinging about the hip lifts the feet by hip (1 - cos): the body
    // comes down by as much, so the standing foot stays on the ground (lowest where the legs are widest apart);
    // running adds a little flight between the steps; around each footfall (the widest swing) both feet stay down a moment,
    // so the frame that prints the step in the grass has the foot on the ground
    const running = speed > WALK + 0.5;
    const amp = Math.min(1, speed / WALK) * (running ? 0.7 : 0.45);
    const sw = Math.sin(phase) * amp;
    legs[0].rotation.x = sw; legs[1].rotation.x = -sw;
    const talkWave = talking ? Math.sin(performance.now() / 160) * 0.25 : 0;
    arms[0].rotation.x = -sw * 0.9; arms[1].rotation.x = sw * 0.9 - (talking ? 0.6 + talkWave : 0);
    root.position.set(pos.x, -hip * (1 - Math.cos(sw)) + toe * Math.abs(Math.sin(sw)) + (running ? Math.max(0, Math.abs(Math.cos(phase)) - 0.4) / 0.6 * 0.08 : 0), pos.z);
    root.rotation.y = yaw;

    // the camera target follows, the same distance ahead of the player as at the start
    if (follow) {
      const tx = pos.x + fwd.x * followOffset.len, tz = pos.z + fwd.z * followOffset.len;
      const k = Math.min(1, dt * 4);
      camera.target.x += (tx - camera.target.x) * k;
      camera.target.z += (tz - camera.target.z) * k;
    }

    // who is close enough to talk to
    const found = river.near(pos.x, pos.z, REACH)[0] ?? null;
    near = found;
    if (talking) {
      const who = river.near(pos.x, pos.z, KEEP_TALKING + 1).find((p) => p.i === talking!.i);
      if (!who || who.d > KEEP_TALKING || performance.now() > talking.until) stopTalking();
      else place(bubble, toScreen(who.x, who.head + 0.35, who.z));
    }
    const show = near && !talking;
    prompt.classList.toggle("on", !!show);
    if (show) place(prompt, toScreen(near!.x, near!.head + 0.3, near!.z));
  };
  scene.onBeforeRenderObservable.add(tick);

  return {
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
