// The Tết fair: four game booths spread over the meadow, one in each of its quarters (darts, ring toss, smash the pot,
// sack race), like the market's stalls along its paths (the riverside keeps only its food stalls, for the look), and a
// fishing spot at the railing where the walk down from the meadow meets the
// quay. Someone minds each one: they turn to the player coming up and wave when the player stands at the counter.
// Walk up and press E (or the Play button over it) to play its mini game (src/game/minigames.js).
// Generated: one vertex-coloured mesh for the booths, one for the signs (a text atlas), one for the bulbs, and each
// keeper a rigged character (rig.ts, like the player). The booths block the way like the riverside's stalls.
import type { Scene } from "@babylonjs/core/scene";
import type { Camera } from "@babylonjs/core/Cameras/camera";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import { CreateCylinderVertexData } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreateSphereVertexData } from "@babylonjs/core/Meshes/Builders/sphereBuilder";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Geo, T, lin, type Riverside } from "./riverside";
import type { Kit } from "./kit";
import { endThing, startThing } from "./things.ts";
import type { Player } from "./player";
import { Actor } from "./rig";

export type GameId = "darts" | "rings" | "fishing" | "pot" | "sack";
interface Spot {
  id: GameId; sign: string; verb: string;
  /** Along the quay, and how far from the waterline toward the camera (the riverside's "lateral"): the fishing spot. */
  x: number; lateral: number;
  /** A booth on the meadow instead: where it stands and its turn (0: its front, +z, toward the camera). */
  field?: { x: number; z: number; yaw: number };
  /** The keeper: kit character, where they stand (booth frame: +x along the quay, +z toward the promenade) and facing. */
  keeper: string; kx: number; kz: number; kyaw: number;
  /** Where the player stands to play, in the booth frame. */
  px: number; pz: number;
}
// the booths: spread over the meadow, one to each quarter (Owen 2026-12-15: not side by side, not in a row along the
// river): outside the ring by the campfire and by the market, inside it either side of Sân Đình; each at least 4 m from
// any stall, tree or post and 7 m from any activity or hidden find, turned a little toward the middle, the way people
// come. The fishing spot is at the foot of the walk down, on the quay
const SIGN_W = 2.0;
const FIELD = {
  darts: { x: -53, z: -18, yaw: 0.55 }, rings: { x: -23, z: -22.5, yaw: 0.45 },
  sack: { x: 24.5, z: -22.5, yaw: -0.45 }, pot: { x: 47, z: -12, yaw: -0.6 },
};
/** Trodden earth in front of each meadow booth, where the players stand (the grass's paths: [a x, a z, b x, b z,
 *  width], from just in front of the counter to past the playing spot; the grass draws 40 at most). */
export const BOOTH_GROUND: readonly (readonly [number, number, number, number, number])[] = Object.values(FIELD).map(({ x, z, yaw }) =>
  [x + Math.sin(yaw) * 0.9, z + Math.cos(yaw) * 0.9, x + Math.sin(yaw) * 2.1, z + Math.cos(yaw) * 2.1, 2.8] as const);
export const SPOTS: Spot[] = [
  { id: "darts", sign: "DARTS", verb: "Play darts", x: 0, lateral: 0, field: FIELD.darts, keeper: "man_tshirt", kx: 0.72, kz: -0.3, kyaw: 0, px: 0, pz: 1.5 },
  { id: "rings", sign: "RING TOSS", verb: "Play ring toss", x: 0, lateral: 0, field: FIELD.rings, keeper: "woman_jacket", kx: -0.85, kz: -0.3, kyaw: 0, px: 0, pz: 1.5 },
  { id: "sack", sign: "SACK RACE", verb: "Sack race", x: 0, lateral: 0, field: FIELD.sack, keeper: "teen_girl", kx: 0.8, kz: -0.3, kyaw: 0, px: 0, pz: 1.55 },
  { id: "pot", sign: "SMASH THE POT", verb: "Smash the pot", x: 0, lateral: 0, field: FIELD.pot, keeper: "worker", kx: -0.62, kz: -0.3, kyaw: 0, px: 0, pz: 1.5 },
  { id: "fishing", sign: "FISHING", verb: "Go fishing", x: -0.5, lateral: 0, keeper: "grandpa", kx: -1.0, kz: 0.92, kyaw: Math.PI, px: 0.25, pz: 1.0 },
];
const REACH = 1.3;      // how close to the playing spot the player must be

export type Fair = ReturnType<typeof createFair>;
export function createFair(scene: Scene, camera: Camera, player: Player, river: Riverside, kit: Kit, onPlay: (id: GameId) => void) {
  const engine = scene.getEngine();
  const canvas = engine.getRenderingCanvas()!;
  // a spot's frame: on the meadow, its own; on the quay, the riverside's at x (+x along the waterline, +z away from the
  // water, y up)
  const slope = (x: number) => (river.bankZ(x + 0.01) - river.bankZ(x - 0.01)) / 0.02;
  /** The frame's turn as a yaw (Babylon's RotationY(y) is rotation.y = y). */
  const yawOf = (s: Spot) => s.field ? s.field.yaw : -Math.atan(slope(s.x));
  const frameOf = (s: Spot) => {
    if (s.field) return Matrix.RotationY(s.field.yaw).multiply(T(s.field.x, 0, s.field.z));
    const a = Math.atan(slope(s.x));
    return Matrix.RotationY(-a).multiply(T(s.x - Math.sin(a) * s.lateral, 0, river.bankZ(s.x) + Math.cos(a) * s.lateral));
  };
  const toWorld = (s: Spot, x: number, z: number) => Vector3.TransformCoordinates(new Vector3(x, 0, z), frameOf(s));

  const body = new Geo(), bulbs = new Geo();
  const RED = lin("#B8322A"), DARK = lin("#6E1C18"), GOLD = lin("#E8B64A"), WOOD = lin("#5A3A22"), YEL = lin("#F2C14E");
  const cyl = (d: number, h: number, t = 18) => CreateCylinderVertexData({ diameter: d, height: h, tessellation: t });
  const ball = (d: number) => CreateSphereVertexData({ diameter: d, segments: 6 });
  const added: { x: number; z: number; r: number }[] = [];
  const block = (s: Spot, x: number, z: number, r: number) => { const p = toWorld(s, x, z); added.push({ x: p.x, z: p.z, r }); };

  for (const s of SPOTS) {
    startThing();   // the whole booth (seeThrough.ts)
    const f = frameOf(s);
    const at = (x: number, y: number, z: number, m = Matrix.Identity()) => m.multiply(T(x, y, z)).multiply(f);
    // a kit model in the booth frame (the kit's front, +z, faces the promenade like the booth); false when the kit lacks it
    const kitModel = (name: string, x: number, y: number, z: number) => {
      const model = kit.get(name);
      if (!model) return false;
      for (const part of model.parts) (part.glow ? bulbs : body).add(part, at(x, y, z));
      return true;
    };
    const table = s.id === "rings" && kitModel("env_ringtoss_table", 0, 0, 0.02);
    const box = (w: number, h: number, d: number, x: number, y: number, z: number, c: typeof RED, m?: Matrix) => body.box(w, h, d, at(x, y, z, m), c);
    if (s.id === "fishing" && kitModel("env_fishing_spot", 0, 0, 0)) {
      // the kit's fishing spot (kit_v2 env_E14): rods over the railing, bucket, stool, net, the sign post and its lantern
      block(s, 0.9, 1.2, 0.22); block(s, 1.0, 1.75, 0.25); block(s, -1.75, 1.35, 0.15); block(s, 1.58, 1.0, 0.2);
    } else if (s.id === "fishing") {
      // at the railing: rods leaning on it out over the water, a bait bucket, a stool, a sign on a post with a lantern
      for (const [k, rx] of [1.35, 1.58, 1.8].entries()) {
        // from the foot on the quay up over the railing toward the water, fanned out a little so they read from behind
        const len = 2.4, m = Matrix.RotationX(-0.95 - k * 0.08).multiply(Matrix.RotationY(0.35 - k * 0.35));
        const c = Vector3.TransformCoordinates(new Vector3(0, len / 2, 0), m);
        box(0.03, len, 0.03, rx + c.x, c.y, 1.05 + c.z, lin("#8A5A2B"), m);
      }
      body.shape(cyl(0.32, 0.32, 14), at(0.9, 0.16, 1.2), lin("#3B6FA8"));
      body.shape(cyl(0.28, 0.02, 14), at(0.9, 0.31, 1.2), lin("#2BA6C9"));
      box(0.36, 0.38, 0.36, 1.0, 0.19, 1.75, WOOD);
      box(0.08, 2.0, 0.08, -1.75, 1.0, 1.35, WOOD);
      box(1.08, 0.34, 0.05, -1.75, 1.85, 1.38, GOLD);
      bulbs.shape(ball(0.16), at(-1.75, 2.12, 1.4), lin("#FF6A3A"));
      block(s, 0.9, 1.2, 0.22); block(s, 1.0, 1.75, 0.25); block(s, -1.75, 1.35, 0.15); block(s, 1.58, 1.0, 0.2);
    } else {
      // a booth like the food stalls: posts, counter with a gold rim, back wall, a striped awning sloping to the front.
      // The ring toss's counter is the kit's ring toss table (kit_v2 env_E8) when the kit has it: pegs, prize shelf, skirt.
      // The booth itself is the kit's (kit_v2 env_E14: posts, back wall, awning, sign board, bulbs; its counter apart).
      const booth = kitModel("env_game_booth", 0, 0, 0), counter = !table && kitModel("env_booth_counter", 0, 0, 0);
      if (!booth) for (const px of [-1.2, 1.2]) for (const pz of [0.55, -0.62]) box(0.09, 2.4, 0.09, px, 1.2, pz, WOOD);
      if (!table && !counter) {
        box(2.3, 0.92, 0.55, 0, 0.46, 0.28, RED);
        box(2.36, 0.07, 0.6, 0, 0.955, 0.28, GOLD);
        box(2.3, 0.08, 0.5, 0, 0.12, 0.3, DARK);
      }
      if (!booth) {
        box(2.4, 1.95, 0.07, 0, 1.2, -0.62, DARK);
        for (let k = 0; k < 6; k++) box(0.4, 0.05, 1.55, -1.0 + k * 0.4, 2.47, -0.02, k % 2 ? YEL : RED, Matrix.RotationX(-0.28));
        box(2.5, 0.16, 0.05, 0, 2.28, 0.74, GOLD);
        for (let k = 0; k < 9; k++) bulbs.shape(ball(0.09), at(-1.2 + k * 0.3, 2.18, 0.77), lin(k % 2 ? "#FFD27A" : "#FF8A5C"));
      }
      for (const d of [-0.75, 0, 0.75]) block(s, d, 0.25, 0.75);   // like the stalls: three circles along the counter
    }
    if (s.id === "darts") {
      // the kit's balloon board (kit_v2 env_E8) on the back wall, over the counter; else a round board and balloons
      if (kitModel("env_darts_board", 0, 0.92, -0.43)) continue;
      body.shape(cyl(1.3, 0.06, 28), at(-0.2, 1.5, -0.56, Matrix.RotationX(Math.PI / 2)), lin("#C9A26B"));
      const C = ["#E23B3B", "#F2C14E", "#3BA5E2", "#E25FB0", "#5FD06A"];
      for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) body.shape(ball(0.2), at(-0.56 + c * 0.24, 1.25 + r * 0.25, -0.47), lin(C[(r * 4 + c) % 5]));
    } else if (s.id === "rings" && !table) {
      for (let r = 0; r < 2; r++) for (let c = 0; c < 4; c++) {
        body.shape(cyl(0.09, 0.26, 10), at(-0.6 + c * 0.4, 1.12, 0.42 - r * 0.2), lin("#2E8F55"));
        body.shape(cyl(0.035, 0.08, 8), at(-0.6 + c * 0.4, 1.29, 0.42 - r * 0.2), lin("#2E8F55"));
      }
      for (let k = 0; k < 3; k++) body.shape(cyl(0.34, 0.04, 16), at(0.95, 1.0 + k * 0.045, 0.2), lin(["#F2C14E", "#E23B3B", "#3BA5E2"][k]));
    } else if (s.id === "pot" && kitModel("env_pot_game", 0, 0, 0)) {
      // the kit's smash-the-pot dressing (kit_v2 env_E14): pole, the hanging clay pot, blindfold, stick
    } else if (s.id === "pot") {
      box(2.4, 0.07, 0.07, 0, 2.05, 0.55, lin("#C8B56A"));   // bamboo pole across the front, the pot hanging from it
      box(0.015, 0.45, 0.015, 0.3, 1.82, 0.55, lin("#D8CFA8"));
      body.shape(ball(0.42), at(0.3, 1.48, 0.55, Matrix.Scaling(1, 0.85, 1)), lin("#9A5530"));
      body.shape(cyl(0.2, 0.08, 12), at(0.3, 1.67, 0.55), lin("#7E4426"));
      box(0.5, 0.05, 0.16, 0.6, 1.02, 0.3, lin("#D83A2A"));   // the blindfold, and a stick leaning on the counter
      box(0.05, 1.1, 0.05, 1.0, 0.55, 0.62, lin("#C8B56A"), Matrix.RotationZ(0.3));
    } else if (s.id === "sack" && kitModel("env_sack_race", 0, 0, 0)) {
      // the kit's sack race dressing (kit_v2 env_E14): sacks against the counter, pennants between the posts
    } else if (s.id === "sack") {
      for (let k = 0; k < 3; k++) box(0.45, 0.75, 0.12, -0.7 + k * 0.6, 0.4, 0.66, lin("#B08D57"), Matrix.RotationX(-0.25));
      for (let k = 0; k < 6; k++) bulbs.shape(ball(0.07), at(-1.0 + k * 0.4, 1.95, -0.55), lin(k % 2 ? "#FF5F5F" : "#FFE07A"));
    }
  }
  endThing();

  const mat = new StandardMaterial("fair", scene);
  mat.diffuseColor = Color3.White();
  mat.specularColor = Color3.Black();
  mat.emissiveColor = new Color3(0.15, 0.16, 0.2);   // reads at night, like the player
  const bodyMesh = body.mesh("fair_booths", scene, mat);
  const bulbMat = new StandardMaterial("fair_bulbs", scene);
  bulbMat.disableLighting = true;
  bulbMat.emissiveColor = new Color3(1, 0.78, 0.45);
  const bulbMesh = bulbs.mesh("fair_bulbs", scene, bulbMat);
  const glow = scene.effectLayers.find((l) => l.getClassName() === "GlowLayer") as { addExcludedMesh(m: Mesh): void } | undefined;

  // signs: one text atlas, one row per spot, gold letters on red; the fishing sign is half as wide
  const ROW = 128, atlas = new DynamicTexture("fair_signs", { width: 1024, height: ROW * SPOTS.length }, scene, true);
  const ctx = atlas.getContext() as CanvasRenderingContext2D;
  const signW = (s: Spot) => (s.id === "fishing" ? 1.0 : SIGN_W);
  SPOTS.forEach((s, k) => {
    const y = k * ROW, w = 1024 * Math.min(1, signW(s) / 0.25 / 8), x0 = (1024 - w) / 2;
    ctx.fillStyle = "#9E2620"; ctx.fillRect(x0, y, w, ROW);
    ctx.strokeStyle = "#E8B64A"; ctx.lineWidth = 8; ctx.strokeRect(x0 + 8, y + 8, w - 16, ROW - 16);
    ctx.fillStyle = "#FFD86B"; ctx.font = "700 78px Inter, 'Segoe UI', sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(s.sign, 512, y + ROW / 2 + 4, w - 40);
  });
  atlas.update();
  const signMat = new StandardMaterial("fair_signs", scene);
  signMat.diffuseTexture = atlas; signMat.emissiveTexture = atlas;
  signMat.specularColor = Color3.Black(); signMat.disableLighting = true; signMat.backFaceCulling = false;
  const signs = SPOTS.map((s, k) => {
    const w = signW(s), p = CreatePlane("fair_sign_" + s.id, { width: w, height: 0.25 }, scene);
    // this row of the atlas (the part of it as wide as the sign); the plane reads left to right from the promenade
    const uv = p.getVerticesData(VertexBuffer.UVKind)!.slice(), n = SPOTS.length, uw = Math.min(1, w / 0.25 / 8), u0 = (1 - uw) / 2;
    for (let j = 0; j < uv.length; j += 2) { uv[j] = u0 + uv[j] * uw; uv[j + 1] = 1 - (k + 1 - uv[j + 1]) / n; }
    p.setVerticesData(VertexBuffer.UVKind, uv);
    const local = s.id === "fishing" ? T(-1.75, 1.85, 1.415) : T(0, 2.47, 0.79);
    p.bakeTransformIntoVertices(local.multiply(frameOf(s)));
    return p;
  });
  const signMesh = Mesh.MergeMeshes(signs, true)!;
  signMesh.name = "fair_signs";
  signMesh.material = signMat;
  for (const m of [bodyMesh, bulbMesh, signMesh]) m.isPickable = false;
  glow?.addExcludedMesh(bodyMesh);

  // ------------------------------------------------------------ the keepers: rigged characters (rig.ts) playing their clips
  const keeperMat = new StandardMaterial("fair_keepers", scene);
  keeperMat.diffuseColor = Color3.White();
  keeperMat.specularColor = Color3.Black();
  keeperMat.emissiveColor = new Color3(0.15, 0.16, 0.2);
  const rigs = river.rigs;
  const anyone = [...rigs.keys()].filter((k) => !/player|kid/.test(k));
  const rodMat = lin("#8A5A2B"), lineMat = lin("#D8D8D0");
  const keepers = SPOTS.map((s, si) => {
    const asset = rigs.get(s.keeper) ?? (anyone.length ? rigs.get(anyone[si % anyone.length]) : undefined);
    if (!asset) return null;
    const root = new TransformNode("fair_keeper_" + s.id, scene);
    const pos = toWorld(s, s.kx, s.kz);
    root.position.copyFrom(pos);
    const baseYaw = s.kyaw + yawOf(s);
    root.rotation.y = baseYaw;
    const actor = new Actor(asset, scene, `${root.name}_rig`, { parent: root, material: keeperMat });
    for (const m of actor.meshes) glow?.addExcludedMesh(m);
    const fishing = s.id === "fishing" && asset.clips.has("Fish");
    const meshes: Mesh[] = [];
    let rod: { rod: Mesh; line: Mesh; hand: TransformNode; fore: TransformNode } | null = null;
    if (fishing) {   // the fisherman holds a rod out over the water (in his right hand, set each frame), its line hanging straight
      const g = new Geo(), l = new Geo();
      g.box(0.03, 2.2, 0.03, T(0, 1.0, 0), rodMat);
      l.box(0.008, 1.6, 0.008, T(0, -0.8, 0), lineMat);
      const hand = actor.bones.get("hand.R"), fore = actor.bones.get("forearm.R");
      if (!hand || !fore) throw new Error(`fair: ${asset.id} has no right hand`);
      rod = { rod: g.mesh(`${root.name}_rod`, scene, keeperMat), line: l.mesh(`${root.name}_line`, scene, keeperMat), hand, fore };
      rod.rod.rotationQuaternion = new Quaternion();
      meshes.push(rod.rod, rod.line);
      for (const m of meshes) { m.isPickable = false; glow?.addExcludedMesh(m); }
    }
    return { s, root, actor, fishing, rod, baseYaw, yaw: baseYaw, wave: 0, t: si * 1.7, meshes, pos };
  });
  const rodQ = new Quaternion(), rodDir = new Vector3(), palm = new Vector3();
  const worldOf = (n: TransformNode) => {
    const chain: TransformNode[] = [];
    for (let x: TransformNode | null = n; x; x = x.parent as TransformNode | null) chain.unshift(x);
    for (const x of chain) x.computeWorldMatrix(true);
    return n.getWorldMatrix().getTranslation();
  };

  // the booths block the way like the stalls (the player collides with the riverside's obstacles every frame). The
  // keepers stand inside their booths, which already keep the player out: a circle of their own there would push a
  // player who touches it straight through the booth to its far side (Owen 2026-12-15), so they have none
  const ours = [...added];
  river.obstacles.push(...ours);

  // ------------------------------------------------------------ walking up: Play button, E
  const touch = matchMedia("(pointer: coarse)").matches;
  const prompt = document.createElement("button");
  prompt.type = "button";
  prompt.className = "talk-prompt fair-prompt";
  document.body.appendChild(prompt);
  let near: Spot | null = null;
  const dialogOpen = () => !!document.querySelector("dialog[open]");
  const play = () => { if (near && !dialogOpen()) { prompt.classList.remove("on"); onPlay(near.id); } };
  prompt.addEventListener("click", play);
  // at a counter the game wins over the player's own E (people walk past the booths all the time: "Talk" would take it),
  // so this listens first (capture) and keeps the key from the player; a conversation already going on keeps it
  const onKey = (e: KeyboardEvent) => {
    if ((e.code !== "KeyE" && e.code !== "Enter") || e.repeat || !near || dialogOpen()) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    play();
  };
  addEventListener("keydown", onKey, true);
  const sp = new Vector3(), head = new Vector3();
  const spotsW = SPOTS.map((s) => toWorld(s, s.px, s.pz));
  const tick = () => {
    const st = player.state, dt = Math.min(0.05, engine.getDeltaTime() / 1000), t = performance.now() / 1000;
    let best: Spot | null = null, bd = REACH;
    SPOTS.forEach((s, k) => { const d = Math.hypot(st.x - spotsW[k].x, st.z - spotsW[k].z); if (d < bd) { bd = d; best = s; } });
    near = best && st.talking === null && !st.seated ? best : null;
    document.body.classList.toggle("fair-near", !!near);   // the player's own Talk button steps aside (game.css)
    // keepers: turn to the player within a few metres, wave while they stand at the counter, else a slow idle gesture
    for (const k of keepers) {
      if (!k) continue;
      const dx = st.x - k.pos.x, dz = st.z - k.pos.z, d = Math.hypot(dx, dz);
      const want = d < 5 && k.s.id !== "fishing" ? Math.atan2(dx, dz) : k.baseYaw;   // the fisherman minds his line
      let dy = want - k.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      k.yaw += dy * Math.min(1, dt * 4);
      k.root.rotation.y = k.yaw;
      k.wave += ((near === k.s && !k.fishing ? 1 : 0) - k.wave) * Math.min(1, dt * 5);
      k.t += dt;
      // standing by (the fisherman at his line), waving while the player stands at the counter
      k.actor.apply([{ clip: k.fishing ? "Fish" : "Idle", t: k.t, w: 1 - k.wave }, { clip: "Wave", t: k.t, w: k.wave }]);
      if (k.rod) {
        // out over the water at a slant, a little out to his right side, from his palm (past the wrist along the forearm)
        const h = worldOf(k.rod.hand), f = worldOf(k.rod.fore);
        palm.copyFrom(h).subtractInPlace(f).normalize().scaleInPlace(0.05).addInPlace(h);
        const c = Math.cos(k.yaw), sn = Math.sin(k.yaw);
        rodDir.set(0.8 * sn - 0.3 * c, 0.55, 0.8 * c + 0.3 * sn).normalize();
        Quaternion.FromUnitVectorsToRef(Vector3.UpReadOnly, rodDir, rodQ);
        k.rod.rod.position.copyFrom(palm).addInPlace(rodDir.scale(-0.2));
        k.rod.rod.rotationQuaternion!.copyFrom(rodQ);
        k.rod.line.position.copyFrom(palm).addInPlace(rodDir.scale(1.9));
      }
    }
    prompt.classList.toggle("on", !!near && !dialogOpen());
    if (!near) return;
    const s: Spot = near;
    if (prompt.dataset.id !== s.id) { prompt.dataset.id = s.id; prompt.innerHTML = touch ? `▶ ${s.verb}` : `<kbd>E</kbd> ${s.verb}`; }
    head.copyFrom(s.id === "fishing" ? toWorld(s, s.px, s.pz) : toWorld(s, 0, 0.8));
    head.y = s.id === "fishing" ? 2.1 : 2.8;
    const vp = camera.viewport.toGlobal(engine.getRenderWidth(), engine.getRenderHeight());
    Vector3.ProjectToRef(head, Matrix.IdentityReadOnly, scene.getTransformMatrix(), vp, sp);
    const kk = engine.getHardwareScalingLevel(), rc = canvas.getBoundingClientRect();
    prompt.style.transform = `translate(${Math.round(rc.left + sp.x * kk)}px, ${Math.round(rc.top + sp.y * kk)}px) translate(-50%, -100%)`;
    prompt.style.visibility = sp.z > 1 || sp.z < 0 ? "hidden" : "";
  };
  scene.onBeforeRenderObservable.add(tick);

  return {
    /** For tests: which game the player stands at, and where to stand for each (the festival's markers and map too). */
    get near() { return near?.id ?? null; },
    spot: (id: GameId) => { const k = SPOTS.findIndex((s) => s.id === id); return k < 0 ? null : { x: spotsW[k].x, z: spotsW[k].z }; },
    dispose() {
      scene.onBeforeRenderObservable.removeCallback(tick);
      removeEventListener("keydown", onKey, true);
      document.body.classList.remove("fair-near");
      prompt.remove();
      for (const o of ours) { const k = river.obstacles.indexOf(o); if (k >= 0) river.obstacles.splice(k, 1); }
      for (const k of keepers) if (k) { for (const m of k.meshes) m.dispose(); k.actor.dispose(); k.root.dispose(); }
      for (const m of [bodyMesh, bulbMesh, signMesh]) m.dispose();
      for (const m of [mat, bulbMat, signMat, keeperMat]) m.dispose();
      atlas.dispose();
    },
  };
}
