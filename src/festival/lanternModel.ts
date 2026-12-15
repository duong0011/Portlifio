// A hoa đăng built from its parts (GDD v2: the lantern you make is the one you release): a base shaped by the frame, the
// offering on it, a word tag and a wish tag on the side, and the flame coloured by the light. Low poly, unlit emissive
// colours (readable at night and on the river), about 10 meshes; materials shared across lanterns. With the kit's hoa đăng
// parts (env_hd_*, all in one frame on the waterline) it is two meshes instead: the parts merged, painted and unlit, and
// the flame tinted by the light.
import type { Scene } from "@babylonjs/core/scene";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { GlowLayer } from "@babylonjs/core/Layers/glowLayer";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreateSphere } from "@babylonjs/core/Meshes/Builders/sphereBuilder";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreateTorus } from "@babylonjs/core/Meshes/Builders/torusBuilder";
import { Matrix } from "@babylonjs/core/Maths/math.vector";
import { Geo } from "../world/riverside";
import type { Kit } from "../world/kit";
import type { LanternState } from "./save.ts";

const FRAME: Record<string, { color: string; petals: number; shape: "lotus" | "star" | "carp" | "boat" | "lion" }> = {
  "frame.lotus": { color: "#ff9fb5", petals: 8, shape: "lotus" },
  "frame.star": { color: "#ffd86b", petals: 5, shape: "star" },
  "frame.carp": { color: "#ff8a4a", petals: 0, shape: "carp" },
  "frame.boat": { color: "#8fd0ff", petals: 0, shape: "boat" },
  "frame.lion": { color: "#ff5f5f", petals: 6, shape: "lion" },
};
const LIGHT: Record<string, string> = { "light.candle": "#ffd27a", "light.firefly": "#c8ff7a", "light.star": "#d6e6ff" };
const OFFERING: Record<string, string> = { "offering.sweets": "#ff6f91", "offering.banhchung": "#4f8f3a", "offering.mai": "#ffd84a", "offering.dao": "#ff9ec4" };

const cache = new WeakMap<Scene, Map<string, StandardMaterial>>();
function mat(scene: Scene, hex: string) {
  let m = cache.get(scene); if (!m) { m = new Map(); cache.set(scene, m); }
  let x = m.get(hex);
  if (!x) { x = new StandardMaterial("fest_lm_" + hex, scene); x.disableLighting = true; x.emissiveColor = Color3.FromHexString(hex); m.set(hex, x); }
  return x;
}

const HD_PARTS = ["env_hd_base", "env_hd_candle", "env_hd_flame"];
/** The kit's parts for this lantern, or null when the kit lacks any of them (then the lantern is built from shapes). */
function kitParts(kit: Kit | undefined, l: LanternState, gold: string[]) {
  if (!kit || !HD_PARTS.every((n) => kit.has(n))) return null;
  const shape = (FRAME[l.frame] ?? FRAME["frame.lotus"]).shape;
  const names = ["env_hd_base", `env_hd_frame_${shape}`, "env_hd_candle"];
  if (gold.includes(l.frame)) names.push("env_hd_rim_gold");
  if (l.offering) names.push(`env_hd_offering_${l.offering.replace("offering.", "")}`);
  if (l.word) names.push("env_hd_tag_word");
  if (l.wish) names.push("env_hd_tag_wish");
  const models = names.map((n) => kit.get(n));
  if (!models.every((m) => m)) return null;
  // where each part goes in the shared frame: the offering, modelled just inside the frame's front where the frame hides it
  // from the camera, moves out onto the dish's lip, or onto the top of the carp's and the star's bodies; the word tag
  // stands a little wider of the lion's side flaps
  const frame = models[1]!;
  const at = (n: string, m: NonNullable<(typeof models)[number]>) =>
    n.startsWith("env_hd_offering_") && (shape === "carp" || shape === "star") ? Matrix.Translation(0, frame.max.y - m.min.y - 0.03, 0.14)
      : n.startsWith("env_hd_offering_") ? Matrix.Translation(0, 0.01, 0.17)   // out onto the dish's front lip, before the frame's front
      : n === "env_hd_tag_word" && shape === "lion" ? Matrix.Translation(0.08, 0, 0)
        : Matrix.Identity();
  return { body: models.map((m, i) => ({ model: m!, m: at(names[i], m!) })), flame: kit.get("env_hd_flame")! };
}

/** Build a lantern (about 0.8 m across, its waterline at y 0). Gold parts get a gold rim. */
export function buildLantern(scene: Scene, l: LanternState, opts: { gold?: string[]; kit?: Kit } = {}): TransformNode {
  const root = new TransformNode("fest_lantern", scene);
  // only the flame glows; the scene's glow layer would wash the coloured parts out to white
  const glow = scene.effectLayers.find((l) => l.getClassName() === "GlowLayer") as GlowLayer | undefined;
  const kp = kitParts(opts.kit, l, opts.gold ?? []);
  if (kp) {
    const body = new Geo(), flame = new Geo(), I = Matrix.Identity();
    for (const { model, m } of kp.body) for (const q of model.parts) (q.glow ? flame : body).add(q, m);
    for (const q of kp.flame.parts) flame.add(q, I);
    // the flame's colours came through kit.ts's glow boost (about ×2): back to at most 1, so the light's tint shows
    let peak = 0;
    for (let k = 0; k < flame.c.length; k++) if (k % 4 !== 3) peak = Math.max(peak, flame.c[k]);
    if (peak > 1) for (let k = 0; k < flame.c.length; k++) if (k % 4 !== 3) flame.c[k] /= peak;
    const b = body.mesh("lm_kit", scene, mat(scene, "#ffffff")); b.parent = root; b.alwaysSelectAsActiveMesh = false; glow?.addExcludedMesh(b);
    if (flame.i.length) { const f = flame.mesh("lm_kit_flame", scene, mat(scene, LIGHT[l.light] ?? LIGHT["light.candle"])); f.parent = root; f.alwaysSelectAsActiveMesh = false; }
    return root;
  }
  const add = (m: Mesh, hex: string) => { m.material = mat(scene, hex); m.parent = root; m.isPickable = false; glow?.addExcludedMesh(m); return m; };
  const f = FRAME[l.frame] ?? FRAME["frame.lotus"];
  // the base: a low dish, then the frame's petals or body
  const dish = add(CreateCylinder("lm_dish", { diameterTop: 0.62, diameterBottom: 0.44, height: 0.12, tessellation: 12 }, scene), "#5a3a2a");
  dish.position.y = 0.06;
  if (f.shape === "lotus" || f.shape === "star" || f.shape === "lion") {
    for (let i = 0; i < f.petals; i++) {
      const a = (i / f.petals) * Math.PI * 2;
      const petal = add(CreateSphere("lm_petal", { diameterX: f.shape === "star" ? 0.16 : 0.22, diameterY: f.shape === "star" ? 0.1 : 0.3, diameterZ: f.shape === "star" ? 0.42 : 0.12, segments: 4 }, scene), f.color);
      petal.position.set(Math.sin(a) * 0.28, 0.2, Math.cos(a) * 0.28);
      petal.rotation.y = a;
      petal.rotation.x = f.shape === "star" ? 0 : -0.45;
    }
    if (f.shape === "lion") { const mane = add(CreateTorus("lm_mane", { diameter: 0.6, thickness: 0.12, tessellation: 14 }, scene), "#ffd86b"); mane.position.y = 0.28; }
  } else if (f.shape === "carp") {
    const body = add(CreateSphere("lm_carp", { diameterX: 0.36, diameterY: 0.28, diameterZ: 0.72, segments: 6 }, scene), f.color);
    body.position.y = 0.24;
    const tail = add(CreateBox("lm_tail", { width: 0.04, height: 0.26, depth: 0.2 }, scene), f.color);
    tail.position.set(0, 0.3, -0.42);
  } else {
    const hull = add(CreateBox("lm_hull", { width: 0.4, height: 0.14, depth: 0.8 }, scene), f.color);
    hull.position.y = 0.16;
    const sail = add(CreateBox("lm_sail", { width: 0.03, height: 0.4, depth: 0.3 }, scene), "#fff3d6");
    sail.position.set(0, 0.42, -0.05);
  }
  if (opts.gold?.includes(l.frame)) { const rim = add(CreateTorus("lm_rim", { diameter: 0.64, thickness: 0.035, tessellation: 18 }, scene), "#ffcc33"); rim.position.y = 0.13; }
  // the offering in front of the flame
  if (l.offering) {
    const c = OFFERING[l.offering] ?? "#ff6f91";
    if (l.offering === "offering.banhchung") { const b = add(CreateBox("lm_off", { size: 0.13 }, scene), c); b.position.set(0, 0.19, 0.14); }
    else for (let i = 0; i < 3; i++) { const s = add(CreateSphere("lm_off", { diameter: 0.07, segments: 3 }, scene), c); s.position.set(-0.07 + i * 0.07, 0.17, 0.15); }
  }
  // the word: a red tag on a stick; the wish: a cream paper tag
  if (l.word) { const t = add(CreateBox("lm_word", { width: 0.13, height: 0.17, depth: 0.015 }, scene), "#c0392b"); t.position.set(0.2, 0.42, 0); t.rotation.y = 0.5; }
  if (l.wish) { const t = add(CreateBox("lm_wish", { width: 0.1, height: 0.2, depth: 0.012 }, scene), "#f4ead2"); t.position.set(-0.2, 0.38, 0); t.rotation.y = -0.5; }
  // the candle and its flame (the light)
  const candle = add(CreateCylinder("lm_candle", { diameter: 0.08, height: 0.16, tessellation: 8 }, scene), "#f6efe0");
  candle.position.y = 0.2;
  const flame = add(CreateSphere("lm_flame", { diameterX: 0.11, diameterY: 0.18, diameterZ: 0.11, segments: 5 }, scene), LIGHT[l.light] ?? LIGHT["light.candle"]);
  flame.position.y = 0.36;
  glow?.removeExcludedMesh(flame);
  return root;
}

/** Free the shared materials (when the festival leaves the scene). */
export function disposeLanternMaterials(scene: Scene) {
  for (const m of cache.get(scene)?.values() ?? []) m.dispose();
  cache.delete(scene);
}
