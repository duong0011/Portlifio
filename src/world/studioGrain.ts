// Fine unevenness for the studio's plain materials: the flat finishes of the props and Duong's clothes, one colour and
// one roughness each in their GLBs. One small tiling noise texture, made here (nothing to download), is laid on them from
// three sides in the mesh's own space, before the skeleton moves it, so it stays put on a sleeve that bends:
//   broad — slow patches (R): where a hand has polished the plastic, where cloth is worn; roughness and a little colour
//   fine  — the grain up close (G, its slopes in B and A): flecks of colour and a slight relief. From across the room its
//           mipmaps fade it to nothing, so it never glitters.
import type { Scene } from "@babylonjs/core/scene";
import type { Material } from "@babylonjs/core/Materials/material";
import type { UniformBuffer } from "@babylonjs/core/Materials/uniformBuffer";
import type { BaseTexture } from "@babylonjs/core/Materials/Textures/baseTexture";
import { MaterialPluginBase } from "@babylonjs/core/Materials/materialPluginBase";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";
import { RawTexture } from "@babylonjs/core/Materials/Textures/rawTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";

type Look = {
  /** Metres one tile of the broad and of the fine noise covers. */
  broad: number; fine: number;
  /** Below 1: the fine grain runs in threads up the body. */
  thread: number;
  /** Most the broad noise adds to the roughness (it only ever dulls: patches with more shine look wet); share of the colour the broad and the fine noise change. */
  rough: number; tint: number; fleck: number;
  /** Slope of the relief's steepest flanks. */
  relief: number;
};
const FINISH: Look = { broad: 0.42, fine: 0.11, thread: 1, rough: 0.14, tint: 0.035, fleck: 0.02, relief: 0.1 };
const KNIT: Look = { broad: 0.5, fine: 0.1, thread: 1, rough: 0.16, tint: 0.05, fleck: 0.08, relief: 0.1 };
const DENIM: Look = { broad: 0.45, fine: 0.12, thread: 0.25, rough: 0.16, tint: 0.06, fleck: 0.12, relief: 0.1 };
export const GRAIN: Record<string, Look> = { "Workshop finishes": FINISH, DS_Indigo: KNIT, DS_Rib: KNIT, DS_Denim: DENIM };

const SIZE = 256;

/** Tiling value noise: octaves of a lattice of `from`, 2·from … `to` cells a side, each half as strong, spread to −1…1. */
function fbm(from: number, to: number, seed: number) {
  const out = new Float32Array(SIZE * SIZE);
  const hash = (x: number, y: number, s: number) => {
    let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 1274126177);
    h = Math.imul(h ^ (h >>> 13), 1103515245);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  };
  for (let n = from, a = 1; n <= to; n *= 2, a /= 2) for (let j = 0; j < SIZE; j++) for (let i = 0; i < SIZE; i++) {
    const u = (i / SIZE) * n, v = (j / SIZE) * n, x = Math.floor(u), y = Math.floor(v);
    const ease = (t: number) => t * t * t * (t * (t * 6 - 15) + 10), fx = ease(u - x), fy = ease(v - y);
    const at = (dx: number, dy: number) => hash((x + dx) % n, (y + dy) % n, seed + n);
    out[j * SIZE + i] += a * ((at(0, 0) * (1 - fx) + at(1, 0) * fx) * (1 - fy) + (at(0, 1) * (1 - fx) + at(1, 1) * fx) * fy);
  }
  const mean = out.reduce((s, x) => s + x, 0) / out.length, most = out.reduce((m, x) => Math.max(m, Math.abs(x - mean)), 0);
  return out.map((x) => (x - mean) / most);
}

function grainMap(scene: Scene) {
  const broad = fbm(4, 64, 1), fine = fbm(32, 128, 2), px = new Uint8Array(SIZE * SIZE * 4);
  const at = (i: number, j: number) => fine[((j + SIZE) % SIZE) * SIZE + ((i + SIZE) % SIZE)];
  const slope = new Float32Array(SIZE * SIZE * 2);
  for (let j = 0; j < SIZE; j++) for (let i = 0; i < SIZE; i++) {
    slope[(j * SIZE + i) * 2] = at(i + 1, j) - at(i - 1, j); slope[(j * SIZE + i) * 2 + 1] = at(i, j + 1) - at(i, j - 1);
  }
  const most = slope.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
  for (let k = 0; k < SIZE * SIZE; k++) px.set([broad[k], fine[k], slope[k * 2] / most, slope[k * 2 + 1] / most].map((x) => Math.round(127.5 + 127.5 * x)), k * 4);
  const tex = RawTexture.CreateRGBATexture(px, SIZE, SIZE, scene, true, false, Texture.TRILINEAR_SAMPLINGMODE);
  tex.name = "studio_grain"; tex.wrapU = tex.wrapV = Texture.WRAP_ADDRESSMODE; tex.anisotropicFilteringLevel = 4;
  return tex;
}

export class GrainPlugin extends MaterialPluginBase {
  /** 0: as the GLB has it … 1: the look in full. */
  strength = 1;
  constructor(material: Material, readonly look: Look, readonly map: BaseTexture) {
    super(material, "StudioGrain", 210, {});
    this._enable(true);
  }
  getClassName() { return "GrainPlugin"; }
  isCompatible(lang: ShaderLanguage) { return lang === ShaderLanguage.GLSL; }
  getSamplers(s: string[]) { s.push("uGrainMap"); }
  getUniforms() {
    return { ubo: [{ name: "uGrainSize", size: 4, type: "vec4" }, { name: "uGrainLook", size: 4, type: "vec4" }],
      fragment: "uniform vec4 uGrainSize;\nuniform vec4 uGrainLook;" };
  }
  bindForSubMesh(ubo: UniformBuffer) {
    const l = this.look, k = this.strength;
    ubo.updateFloat4("uGrainSize", 1 / l.broad, 1 / l.fine, l.thread, l.relief * k);
    ubo.updateFloat4("uGrainLook", l.rough * k, l.tint * k, l.fleck * k, 0);
    ubo.setTexture("uGrainMap", this.map);
  }
  getCustomCode(type: string): Record<string, string> | null {
    if (type === "vertex") return {
      CUSTOM_VERTEX_DEFINITIONS: "varying vec3 vGrainP; varying vec3 vGrainN;",
      CUSTOM_VERTEX_MAIN_BEGIN: "vGrainP = position; vGrainN = normal;",
    };
    return {
      CUSTOM_FRAGMENT_DEFINITIONS: "varying vec3 vGrainP; varying vec3 vGrainN; uniform sampler2D uGrainMap;",
      // once the reflectivity block has the surface's roughness, before anything is lit with it
      "!float microSurface=reflectivityOut\\.microSurface;": `
{
  vec3 gw = pow(abs(vGrainN) + 1e-4, vec3(4.0)); gw /= gw.x + gw.y + gw.z;
  vec3 gp = vGrainP * uGrainSize.x, gs = vec3(1.0, uGrainSize.z, 1.0) * uGrainSize.y, gq = vGrainP * gs;
  float broad = dot(gw, vec3(texture2D(uGrainMap, gp.zy).r, texture2D(uGrainMap, gp.xz).r, texture2D(uGrainMap, gp.xy).r)) * 2.0 - 1.0;
  vec3 gx = texture2D(uGrainMap, gq.zy).gba * 2.0 - 1.0, gy = texture2D(uGrainMap, gq.xz).gba * 2.0 - 1.0, gz = texture2D(uGrainMap, gq.xy).gba * 2.0 - 1.0;
  float fine = dot(gw, vec3(gx.x, gy.x, gz.x));
  reflectivityOut.roughness = clamp(reflectivityOut.roughness + (broad * 0.5 + 0.5) * uGrainLook.x, 0.06, 1.0);
  reflectivityOut.microSurface = 1.0 - reflectivityOut.roughness;
  reflectivityOut.surfaceAlbedo *= 1.0 + broad * uGrainLook.y + fine * uGrainLook.z;
  // the relief: its slope in the mesh's space, carried to the screen and from there to the normal (Mikkelsen's surface
  // gradient). Polished things (a phone's glass, chrome) have none
  float relief = uGrainSize.w * smoothstep(0.38, 0.62, reflectivityOut.roughness);
  vec3 g = (gw.x * vec3(0.0, gx.z, gx.y) + gw.y * vec3(gy.y, 0.0, gy.z) + gw.z * vec3(gz.yz, 0.0)) * vec3(1.0, uGrainSize.z, 1.0) * relief;
  vec3 dx = dFdx(vPositionW), dy = dFdy(vPositionW), r1 = cross(dy, normalW), r2 = cross(normalW, dx);
  float det = dot(dx, r1);
  vec3 bent = abs(det) * normalW - sign(det) * (dot(g, dFdx(vGrainP)) * r1 + dot(g, dFdy(vGrainP)) * r2);
  if (dot(bent, bent) > 0.0) normalW = normalize(bent);
}
$0`,
    };
  }
}

/** Lays the grain on the materials named in GRAIN (Duong's are not in scene.materials: they came with his rig). Returns its map. */
export function studioGrain(scene: Scene) {
  const map = grainMap(scene), todo = new Set(Object.keys(GRAIN)), done = new Set<Material>();
  for (const { material: m } of scene.meshes) {
    if (!m || !GRAIN[m.name] || done.has(m)) continue;
    new GrainPlugin(m, GRAIN[m.name], map);
    done.add(m); todo.delete(m.name);
  }
  if (todo.size) console.error(`studioGrain: no material ${[...todo].join(", ")} (studio.glb or duong_studio.glb changed?)`);
  return map;
}
