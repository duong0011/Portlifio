// The player is never lost behind the scenery: the thing between the camera and them (a house, a stall, a tree, with the
// lanterns and signs on it) fades as a whole to a faint pane and comes back when they walk clear.
// The scenery is a few merged meshes, so each vertex knows its thing (aThing, things.ts) and a small texture holds how far
// each thing has faded. While something fades, the frame is drawn so:
//   1. everything but the fading things, as always;
//   2. the fading things' depth alone, then their colour, blended over what is behind. With the depth first only their
//      nearest surface shows, not their insides one over the other: smooth, without the grain of a dithered fade.
//   StandardMaterial, PBRMaterial — SeeThroughPlugin, put on by itself (plug), used by the meshes that have an aThing
//   ShaderMaterial — SEE_VERTEX, SEE_FRAGMENT and their calls in its shaders, SEE_ATTRIBUTES …, and use()
// The moon's shadows and the mirror in the river have the whole scenery still: what fades keeps its shadow.
// What covers the player is found on the CPU, ten times a second (solidGrid.ts): a coarse grid of the static meshes says
// what may, that thing's own triangles say how much of them it hides; a plant goes by its round heaps of leaves.
// A thing is left out in the vertex shader, its triangles thrown off the screen: a discard in the fragment shader would
// keep the GPU from skipping what is hidden behind other things (about 1.4 ms of a 6 ms frame here).
import type { Scene } from "@babylonjs/core/scene";
import type { Camera } from "@babylonjs/core/Cameras/camera";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { Material } from "@babylonjs/core/Materials/material";
import type { MaterialDefines } from "@babylonjs/core/Materials/materialDefines";
import type { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import type { UniformBuffer } from "@babylonjs/core/Materials/uniformBuffer";
import { Constants } from "@babylonjs/core/Engines/constants";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { MaterialPluginBase } from "@babylonjs/core/Materials/materialPluginBase";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { RawTexture } from "@babylonjs/core/Materials/Textures/rawTexture";
import { Vector3, Vector4 } from "@babylonjs/core/Maths/math.vector";
import { covering, crownCovers, solidGrid, type Crown, type SolidGrid } from "./solidGrid.ts";
import { endThing, startThing, THINGS } from "./things.ts";

/** ghost: how much of a faded thing is left, from `far` metres before the camera on; none of it nearer than `near` (a wall
 *  right before the lens would tint the whole picture); out, back: seconds; hold: how long the player must be clear of it before it
 *  comes back; look: how often what covers them is looked for (s); small: a thing whose middle lies in a fading one fades with it (its lanterns, its goods) if no bigger
 *  than this share of it; single: a static mesh not made of things is one if it is no wider than this (m). */
export const SEE = { ghost: 0.16, near: 2.5, far: 6.5, out: 0.3, back: 0.45, hold: 0.35, look: 0.1, small: 0.5, single: 14 };

export const SEE_ATTRIBUTES = ["aThing"], SEE_UNIFORMS = ["uSee"], SEE_SAMPLERS = ["uSeeFade"];
/** uSee.x: what is drawn: 0 everything (mirrors, maps), 1 all but the fading things, 2 only those; y: SEE.ghost. */
const DRAW = { all: 0, solid: 1, fading: 2 };

/** For a vertex shader: seeFade(), how far this vertex's thing has faded (0 … 1). */
export const seeFadeGLSL = `
attribute float aThing; uniform sampler2D uSeeFade;
float seeFade() { return aThing < 0.5 ? 0.0 : texture2D(uSeeFade, (vec2(mod(aThing, ${THINGS}.0), floor(aThing / ${THINGS}.0)) + 0.5) / ${THINGS}.0).r; }`;
/** For a ShaderMaterial: at the top of its vertex and fragment shaders, … */
export const SEE_VERTEX = `
varying float vSee; uniform vec4 uSee;${seeFadeGLSL}`;
export const SEE_FRAGMENT = `
varying float vSee; uniform vec4 uSee;`;
/** … and last in the main of each. */
export const SEE_VERTEX_MAIN = `
  vSee = seeFade();
  if (uSee.x > 1.5 ? vSee <= 0.0 : uSee.x > 0.5 && vSee > 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);`;
export const SEE_FRAGMENT_MAIN = `
  if (uSee.x > 1.5) gl_FragColor.a = 1.0 - vSee * (1.0 - uSee.y * smoothstep(${SEE.near.toFixed(1)}, ${SEE.far.toFixed(1)}, 1.0 / gl_FragCoord.w));   // 1/w: metres before the camera`;

type State = { see: Vector4; fade: RawTexture };
const hasThings = (m: AbstractMesh) => m.isVerticesDataPresent("aThing");

class SeeThroughPlugin extends MaterialPluginBase {
  constructor(material: Material, readonly state: State) {
    super(material, "SeeThrough", 290, { SEETHROUGH: false });
    this._enable(true);
  }
  getClassName() { return "SeeThroughPlugin"; }
  isCompatible(lang: ShaderLanguage) { return lang === ShaderLanguage.GLSL; }
  prepareDefines(defines: MaterialDefines, _scene: Scene, mesh: AbstractMesh) { defines.SEETHROUGH = hasThings(mesh); }
  getAttributes(attributes: string[], _scene: Scene, mesh: AbstractMesh) { if (hasThings(mesh)) attributes.push(...SEE_ATTRIBUTES); }
  getSamplers(samplers: string[]) { samplers.push(...SEE_SAMPLERS); }
  getUniforms() { return { ubo: [{ name: "uSee", size: 4, type: "vec4" }], vertex: "uniform vec4 uSee;", fragment: "uniform vec4 uSee;" }; }
  bindForSubMesh(ubo: UniformBuffer) { ubo.updateVector4("uSee", this.state.see); ubo.setTexture("uSeeFade", this.state.fade); }
  getCustomCode(type: string): Record<string, string> {
    const only = (code: string) => `\n#ifdef SEETHROUGH\n${code}\n#endif\n`;
    return type === "vertex" ? { CUSTOM_VERTEX_DEFINITIONS: only("varying float vSee;" + seeFadeGLSL), CUSTOM_VERTEX_MAIN_END: only(SEE_VERTEX_MAIN) }
      : { CUSTOM_FRAGMENT_DEFINITIONS: only("varying float vSee;"), CUSTOM_FRAGMENT_MAIN_END: only(SEE_FRAGMENT_MAIN) };
  }
}

/** Frames at the start in which the second drawing is done though nothing fades: the GPU builds what it needs for it the
 *  first time, a wait the player would see. */
const REHEARSE = 12;
/** A thing's bounds: its least and greatest x, y, z. */
type Box = [number, number, number, number, number, number];
const middleIn = (a: Box, b: Box) => [0, 1, 2].every((k) => { const c = (b[k] + b[k + 3]) / 2; return c >= a[k] && c <= a[k + 3]; });
const size = (b: Box) => (b[3] - b[0]) * (b[4] - b[1]) * (b[5] - b[2]);

export type SeeThrough = ReturnType<typeof createSeeThrough>;
export function createSeeThrough(scene: Scene, camera: Camera) {
  const engine = scene.getEngine(), data = new Uint8Array(THINGS * THINGS);
  const fade = new RawTexture(data, THINGS, THINGS, Constants.TEXTUREFORMAT_R, scene, false, false, Constants.TEXTURE_NEAREST_SAMPLINGMODE, Constants.TEXTURETYPE_UNSIGNED_BYTE);
  fade.wrapU = fade.wrapV = Constants.TEXTURE_CLAMP_ADDRESSMODE;
  const state: State = { see: new Vector4(DRAW.all, SEE.ghost, 0, 0), fade };
  const shaders = new Set<ShaderMaterial>(), plugs = new Set<Material>();
  let grid: SolidGrid | null = null, known = 0, rehearse = 0, since = 0, covers = new Set<number>();
  const boxes = new Map<number, Box>(), withIt = new Map<number, number[]>(), inMesh = new Map<AbstractMesh, Set<number>>(), plants = new Map<number, Crown>();
  /** The things faded or fading: how far (0 … 1), and how long the player has been clear of them (s). */
  const fading = new Map<number, { k: number; clear: number }>();

  const bind = (m: ShaderMaterial) => { m.setVector4("uSee", state.see); m.setTexture("uSeeFade", fade); };
  /** What is drawn from now on (DRAW). */
  const draw = (what: number) => { state.see.x = what; for (const m of shaders) bind(m); scene.resetCachedMaterial(); };
  const plug = () => {
    known = scene.materials.length;
    for (const m of scene.materials) {
      if (plugs.has(m) || /^(player|inspect)/.test(m.name) || !(m instanceof StandardMaterial || m instanceof PBRMaterial)) continue;
      plugs.add(m); new SeeThroughPlugin(m, state);
      m.onDisposeObservable.addOnce(() => plugs.delete(m));
    }
  };
  /** Where every thing is, which meshes it is in, and the grid of what can cover the player. */
  const survey = (statics: Set<AbstractMesh>) => {
    boxes.clear(); withIt.clear(); inMesh.clear(); covers.clear(); since = SEE.look;
    const solid = [], signs: Mesh[] = [];
    for (const mesh of scene.meshes) {
      if (mesh.hasThinInstances) {   // a thing an instance
        const each = mesh.getVertexBuffer("aThing")?.getData() as Float32Array | undefined;
        if (each) inMesh.set(mesh, new Set(each));
        continue;
      }
      let o = mesh.getVerticesData("aThing");
      // a static mesh that is one thing by itself (the stage's gate)
      if (!o && statics.has(mesh)) {
        const e = mesh.getBoundingInfo().boundingBox.extendSizeWorld;
        if (Math.max(e.x, e.z) < SEE.single / 2) { const id = startThing(); endThing(); mesh.setVerticesData("aThing", o = new Array(mesh.getTotalVertices()).fill(id), false, 1); }
      }
      if (!o) { if (/_signs$/.test(mesh.name)) signs.push(mesh as Mesh); continue; }
      const ids = new Set<number>();
      inMesh.set(mesh, ids);
      const p = mesh.getVerticesData(VertexBuffer.PositionKind) ?? [], m = mesh.computeWorldMatrix(true).asArray();
      for (let v = 0; v < o.length; v++) {
        const id = o[v];
        if (!id) continue;
        let b = boxes.get(id);
        if (!b) boxes.set(id, b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]);
        ids.add(id);
        for (let k = 0; k < 3; k++) {
          const w = p[v * 3] * m[k] + p[v * 3 + 1] * m[4 + k] + p[v * 3 + 2] * m[8 + k] + m[12 + k];
          if (w < b[k]) b[k] = w;
          if (w > b[k + 3]) b[k + 3] = w;
        }
      }
      if (statics.has(mesh)) solid.push({ p, i: mesh.getIndices() ?? [], m, o });
    }
    // the texts are quads made for all the stalls together: each belongs to the thing it hangs on, the smallest round it
    for (const mesh of signs) {
      const p = mesh.getVerticesData(VertexBuffer.PositionKind)!, m = mesh.computeWorldMatrix(true), o: number[] = [], c = new Vector3();
      for (let v = 0; v < p.length / 3; v += 4) {
        Vector3.TransformCoordinatesFromFloatsToRef((p[v * 3] + p[v * 3 + 6]) / 2, (p[v * 3 + 1] + p[v * 3 + 7]) / 2, (p[v * 3 + 2] + p[v * 3 + 8]) / 2, m, c);
        let on = 0;
        for (const [id, b] of boxes) if (!plants.has(id) && c.x > b[0] - 0.2 && c.x < b[3] + 0.2 && c.y > b[1] - 0.2 && c.y < b[4] + 0.2 && c.z > b[2] - 0.2 && c.z < b[5] + 0.2 && (!on || size(b) < size(boxes.get(on)!))) on = id;
        o.push(on, on, on, on);
      }
      mesh.setVerticesData("aThing", o, false, 1);
      inMesh.set(mesh, new Set(o));
    }
    grid = solidGrid(solid);
  };
  /** A thing and what is on it. A plant fades alone: what stands under a tree does not cover anyone. */
  const wholeOf = (id: number) => {
    let e = withIt.get(id);
    if (!e) {
      const b = boxes.get(id)!;
      withIt.set(id, e = plants.has(id) ? [id] : [id, ...[...boxes].filter(([j, c]) => j !== id && !plants.has(j) && size(c) < size(b) * SEE.small && middleIn(b, c)).map(([j]) => j)]);
    }
    return e;
  };

  const busy = () => fading.size > 0 || rehearse > 0;
  const before = scene.onBeforeDrawPhaseObservable.add(() => { if (busy()) draw(DRAW.solid); });
  const after = scene.onAfterDrawPhaseObservable.add(() => {
    if (!busy()) return;
    const active = scene.getActiveMeshes(), list: AbstractMesh[] = [];
    for (let k = 0; k < active.length; k++) {
      const ids = inMesh.get(active.data[k]);
      if (!ids) continue;
      if (rehearse > 0) { list.push(active.data[k]); continue; }
      for (const id of fading.keys()) if (ids.has(id)) { list.push(active.data[k]); break; }
    }
    draw(DRAW.fading);
    const each = () => { for (const m of list) for (const q of m.subMeshes) q.render(false); };
    engine.setAlphaMode(Constants.ALPHA_DISABLE);
    engine.setColorWrite(false);
    each();
    engine.setColorWrite(true);
    engine.setAlphaMode(Constants.ALPHA_COMBINE);
    each();
    engine.setAlphaMode(Constants.ALPHA_DISABLE);
    draw(DRAW.all);
    if (rehearse > 0) rehearse--;
  });

  return {
    /** The things that cover the player, and how many are faded or fading. */
    stats: { covering: [] as number[], fading: 0 },
    boxes, fading,
    /** A ShaderMaterial with the GLSL above; or one that only reads seeFade() in its vertex shader. */
    use(m: ShaderMaterial) { shaders.add(m); bind(m); },
    /** The thing is a plant: it fades by itself, and also when the player stands in it. */
    plant(id: number, crown: Crown) { plants.set(id, crown); },
    /** After static things are built: where they are, and the plugin for the new materials. */
    refresh(statics: Set<AbstractMesh>) {
      survey(statics);
      plug();
      rehearse = REHEARSE;
    },
    /** Each frame, once the player and the camera have moved: where the player's feet are, or null when nothing may fade
     *  (a framed shot, the first-person sky). */
    update(feet: { x: number; y: number; z: number } | null, dt: number) {
      if (scene.materials.length !== known) plug();   // things made while playing
      since += dt;
      if (!feet || !grid) { covers.clear(); since = SEE.look; }
      else if (since >= SEE.look) {
        since = 0;
        covers = covering(grid, camera.globalPosition, feet, (id) => fading.has(id));
        const eye = camera.globalPosition, x = (eye.x + feet.x) / 2, z = (eye.z + feet.z) / 2, reach = Math.hypot(eye.x - feet.x, eye.z - feet.z) / 2 + 5;
        for (const [id, crown] of plants) if (Math.hypot(crown[0].x - x, crown[0].z - z) < reach && crownCovers(crown, eye, feet, fading.has(id) ? 1 : 2)) covers.add(id);
      }
      for (const c of covers) for (const id of wholeOf(c)) {
        const f = fading.get(id);
        if (f) f.clear = 0; else fading.set(id, { k: 0, clear: 0 });
      }
      for (const [id, f] of fading) {
        f.k = Math.min(1, f.k + (f.clear < SEE.hold && feet ? dt / SEE.out : -dt / SEE.back));
        f.clear += dt;
        if (f.k <= 0) { fading.delete(id); f.k = 0; }
        data[id] = f.k ? Math.max(1, Math.round(255 * f.k * f.k * (3 - 2 * f.k))) : 0;
      }
      if (fading.size || this.stats.fading) fade.update(data);
      this.stats.covering = [...covers]; this.stats.fading = fading.size;
    },
    dispose() { scene.onBeforeDrawPhaseObservable.remove(before); scene.onAfterDrawPhaseObservable.remove(after); fade.dispose(); },
  };
}
