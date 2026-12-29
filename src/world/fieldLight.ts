// The field's light, one model for everything drawn there (the riverside's shaders, the grass and its soil, the river,
// and every StandardMaterial through FieldLightPlugin):
//   lamps — a map of the light on the ground (RGB, LAMP_RES texels a metre), made from the glowing parts themselves:
//           every glowing triangle of the field's static meshes throws its colour around it, so a new lantern lights what
//           stands by it without being listed anywhere. Which way a wall must face to catch it is the map's own slope.
//   moon  — the key light, from beyond the river, with real shadows of the static scene (a depth map around the player,
//           drawn again only when they have walked STEP metres; soft edges, 8 taps).
//   sky   — how much open sky a point sees: a height map of the same meshes from straight above. Under awnings, against
//           walls and at the foot of things it darkens (ambient occlusion that also holds for grass and moving people).
// People cast blob shadows (blobShadow.ts); they receive all three.
import type { Scene } from "@babylonjs/core/scene";
import type { Camera } from "@babylonjs/core/Cameras/camera";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import type { Material } from "@babylonjs/core/Materials/material";
import type { MaterialDefines } from "@babylonjs/core/Materials/materialDefines";
import type { UniformBuffer } from "@babylonjs/core/Materials/uniformBuffer";
import type { SubMesh } from "@babylonjs/core/Meshes/subMesh";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { MaterialPluginBase } from "@babylonjs/core/Materials/materialPluginBase";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { RawTexture } from "@babylonjs/core/Materials/Textures/rawTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { RenderTargetTexture } from "@babylonjs/core/Materials/Textures/renderTargetTexture";
import { Constants } from "@babylonjs/core/Engines/constants";
import { Matrix, Vector3, Vector4 } from "@babylonjs/core/Maths/math.vector";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { createSeeThrough } from "./seeThrough";

/** The look (linear light, before the ACES): the last sun of a Tết evening, low and golden from behind the player's left
 *  shoulder, under a mauve sky; the lanterns are lit already. moonDir / moon: that key light. */
export const LIGHT = {
  moonDir: new Vector3(-0.56, 0.6, 0.57).normalize(),
  moon: new Color3(1.5, 0.86, 0.44).scale(0.95),
  skyUp: new Color3(0.36, 0.33, 0.52), skyDown: new Color3(0.2, 0.15, 0.17),
  lamp: 0.55,
  rim: new Color3(0.75, 0.42, 0.36).scale(0.4),
};
/** What a vertex colour's alpha says the thing is made of (0: a light): fieldSurface paints each its own way. */
export const MATTER = { any: 1, wood: 0.95, plaster: 0.9, tile: 0.85, stone: 0.8, leaf: 0.75 };
const LAMP_RECT = { x0: -128, z0: -80, w: 256, h: 96 }, LAMP_RES = 4;
const HALF = 42, STEP = 5, MOON_SIZE = 3072, SKY_SIZE = 1024, TALL = 30;

export const FIELD_LIGHT_UNIFORMS = ["uLampRect", "uMoonMat", "uSkyRect", "uMoonDir", "uMoonCol", "uSkyUp", "uSkyDown", "uRim"];
export const FIELD_LIGHT_SAMPLERS = ["uLampMap", "uMoonMap", "uSkyMap"];

const DECLARE = `
uniform sampler2D uLampMap; uniform sampler2D uMoonMap; uniform sampler2D uSkyMap;`;
const UNIFORMS = `
uniform vec4 uLampRect; uniform mat4 uMoonMat; uniform vec4 uSkyRect;
uniform vec4 uMoonDir; uniform vec4 uMoonCol; uniform vec4 uSkyUp; uniform vec4 uSkyDown; uniform vec4 uRim;`;
const FUNCTIONS = `
vec3 flLampAt(vec2 p) { return texture2D(uLampMap, (p - uLampRect.xy) * uLampRect.zw).rgb; }
// the lanterns' light on a surface at wp facing n: strongest at their height (about 2 m) and under them; a face turned
// up the map's slope looks at the lantern
vec3 fieldLamps(vec3 wp, vec3 n) {
  vec3 c = flLampAt(wp.xz);
  const vec3 W = vec3(0.35, 0.45, 0.2);
  float l = dot(c, W);
  if (l < 0.002) return c;
  const float e = 0.7;
  vec2 g = vec2(dot(flLampAt(wp.xz + vec2(e, 0.0)), W), dot(flLampAt(wp.xz + vec2(0.0, e)), W)) - l;
  vec3 L = normalize(vec3(g / (l * 0.35 + 0.01), clamp(2.3 - wp.y, -0.7, 1.4) * 0.8).xzy + vec3(0.0, 0.02, 0.0));
  float wrap = max(dot(n, L) * 0.72 + 0.28, 0.0);
  return c * wrap * (1.0 + 0.45 * clamp(wp.y, 0.0, 2.0)) * exp(-pow(max(wp.y - 2.6, 0.0) * 0.42, 2.0)) * 1.25;
}
float flHash(vec2 p) { vec3 q = fract(p.xyx * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float fieldMoon(vec3 wp, vec3 n) {
  vec4 s = uMoonMat * vec4(wp + n * 0.06, 1.0);
  vec2 uv = s.xy * 0.5 + 0.5;
  vec2 edge = min(uv, 1.0 - uv);
  if (min(edge.x, edge.y) <= 0.003) return 1.0;
  float z = s.z * 0.5 + 0.5 - 0.0012, a = flHash(floor(wp.xz * 90.0) + floor(wp.y * 90.0)) * 6.2832, lit = 0.0;
  for (int i = 0; i < 8; i++) {
    float r = sqrt((float(i) + 0.5) / 8.0) * 2.6 / ${MOON_SIZE.toFixed(1)}, t = a + float(i) * 2.39996;
    lit += step(z, texture2D(uMoonMap, uv + r * vec2(cos(t), sin(t))).r);
  }
  return mix(1.0, lit / 8.0, smoothstep(0.003, 0.06, min(edge.x, edge.y)));
}
// open sky over wp (1) … shut in (0): the heights round about against its own
float fieldSky(vec3 wp, vec3 n) {
  vec2 uv = (wp.xz + n.xz * 0.12 - uSkyRect.xy) * uSkyRect.zw;
  if (min(min(uv.x, uv.y), min(1.0 - uv.x, 1.0 - uv.y)) <= 0.01) return 1.0;
  float o = 0.0;
  for (int i = 0; i < 8; i++) {
    float r = i < 4 ? 0.28 : 0.85, t = float(i) * 1.5708 + (i < 4 ? 0.4 : 1.15);
    float h = texture2D(uSkyMap, uv + r * vec2(cos(t), sin(t)) * uSkyRect.zw).r - wp.y - 0.06;
    o += clamp(h / (r * 1.6), 0.0, 1.0);
  }
  return 1.0 - 0.62 * o / 8.0;
}
float flNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(flHash(i), flHash(i + vec2(1, 0)), f.x), mix(flHash(i + vec2(0, 1)), flHash(i + vec2(1, 1)), f.x), f.y); }
float flFbm(vec2 p) { return flNoise(p) * 0.55 + flNoise(p * 2.3 + 7.0) * 0.3 + flNoise(p * 5.1 + 3.0) * 0.15; }
// large flat stones laid in courses across the way (their long sides along x): x how near the stone's edge (0 joint … 1
// middle), y the stone's own random, z and w which way its edge falls (the bevel)
vec4 flagstones(vec2 p, vec2 size) {
  p += (vec2(flNoise(p * 1.1), flNoise(p * 1.1 + 19.0)) - 0.5) * 0.34 * size + (vec2(flNoise(p * 4.7), flNoise(p * 4.7 + 31.0)) - 0.5) * 0.07;
  float v = p.y / size.y, row = floor(v), fv = v - row;
  float u = p.x / size.x + flHash(vec2(row, 3.7)) * 7.0, cell = floor(u), fu = u - cell;
  float a = (flHash(vec2(cell, row)) - 0.5) * 0.5, b = 1.0 + (flHash(vec2(cell + 1.0, row)) - 0.5) * 0.5;
  if (fu < a) { cell -= 1.0; b = a; a = (flHash(vec2(cell, row)) - 0.5) * 0.5 - 1.0; } else if (fu > b) { cell += 1.0; a = b; b = 2.0 + (flHash(vec2(cell + 1.0, row)) - 0.5) * 0.5 - 0.0; }
  vec2 lo = vec2(fu - a, fv) * size, hi = vec2(b - fu, 1.0 - fv) * size;
  vec2 e = min(lo, hi), dir = vec2(lo.x < hi.x ? -1.0 : 1.0, lo.y < hi.y ? -1.0 : 1.0);
  // rounded corners
  float c = 0.13, d = e.x < c && e.y < c ? c - length(vec2(c) - e) : min(e.x, e.y);
  dir = e.x < e.y ? vec2(dir.x, 0.0) : vec2(0.0, dir.y);
  return vec4(d, flHash(vec2(cell * 1.7, row * 3.1)), dir);
}
// a stone floor: warm and blue-grey stones, dark joints with a little moss, a lit rim where the edge faces the light.
// gives the colour (linear) and bends n
vec3 stoneFloor(vec2 p, vec2 size, float dist, inout vec3 n) {
  vec4 f = flagstones(p, size);
  float aa = clamp(dist * 0.0022, 0.004, 0.05);
  float joint = 1.0 - smoothstep(0.028 - aa, 0.045 + aa, f.x), rim = (1.0 - smoothstep(0.05, 0.12, f.x)) * (1.0 - joint);
  vec3 c = f.y < 0.34 ? vec3(0.36, 0.32, 0.245) : f.y < 0.62 ? vec3(0.31, 0.32, 0.29) : f.y < 0.84 ? vec3(0.42, 0.335, 0.25) : vec3(0.23, 0.29, 0.31);
  c *= 0.78 + 0.5 * flHash(vec2(f.y * 91.0, 4.0));
  // brushed: broad strokes along the stone, chips and cracks
  float b = flFbm(p * vec2(1.3, 4.6) + f.y * 40.0), fine = flNoise(p * vec2(7.0, 30.0) + f.y * 9.0);
  c *= 0.8 + 0.24 * b + 0.26 * fine;
  float chip = smoothstep(0.66, 0.72, flNoise(p * vec2(5.0, 8.0) + f.y * 13.0)) * (1.0 - smoothstep(8.0, 22.0, dist));
  c *= 1.0 - 0.16 * chip;
  c = mix(c, vec3(0.17, 0.22, 0.08), smoothstep(0.62, 0.8, flNoise(p * 0.8 + 3.0)) * 0.45 * (1.0 - smoothstep(0.02, 0.2, f.x)));
  n = normalize(n + vec3(f.z, 0.0, f.w) * rim * 0.75 + vec3(flNoise(p * 2.1) - 0.5, 0.0, flNoise(p * 2.1 + 8.0) - 0.5) * 0.28);
  c *= 1.0 + 0.35 * rim * step(f.z * 0.4 + f.w * -0.6, 0.0);
  return mix(c, mix(vec3(0.055, 0.04, 0.045), vec3(0.07, 0.09, 0.03), flNoise(p * 1.3)), joint * 0.92);
}
// a hand-painted surface on flat vertex colour, by what the thing is made of (MATTER): broad uneven washes of warm and
// cool, brushed grain, drawn seams. The plane is the one the surface faces most
vec3 fieldSurface(vec3 base, vec3 wp, vec3 n, float dist, float matter) {
  base = pow(max(base, 0.0), vec3(1.65)) * 1.12;   // the kits' colours are display values (display_colors.py)
  vec3 a = abs(n);
  vec2 p = a.y > a.x && a.y > a.z ? wp.xz : a.x > a.z ? wp.zy : wp.xy;
  float near = 1.0 - smoothstep(12.0, 34.0, dist), wash = flFbm(p * 1.3), k = 1.0;
  vec3 warm = mix(vec3(0.86, 0.93, 1.14), vec3(1.12, 1.02, 0.86), smoothstep(0.3, 0.7, wash));
  if (matter > 1.5) return base * 1.7 + 0.018;
  if (matter > 0.97) k = 0.84 + 0.3 * wash + (flNoise(p * vec2(38.0, 9.0)) - 0.5) * 0.2 * near;
  else if (matter > 0.925) {          // wood: long dark grain lines, knots, worn light edges
    float g = flNoise(vec2(p.x * 13.0, p.y * 1.1)) * 0.6 + flNoise(vec2(p.y * 13.0, p.x * 1.1)) * 0.4, l = smoothstep(0.05, 0.0, abs(fract(g * 5.0) - 0.5) - 0.02);
    k = 0.72 + 0.55 * g - 0.22 * l * near;
  } else if (matter > 0.875) {        // plaster: a clean lilac white, faint stains running down from the beams
    float st = flNoise(vec2(p.x * 3.0, p.y * 0.35));
    k = 1.12 + 0.14 * wash - 0.08 * smoothstep(0.55, 0.8, st); warm = mix(warm, vec3(1.0, 0.95, 1.1), 0.6);
  } else if (matter > 0.825) {        // roof tiles: a course every hand's breadth, each tile its own tone, a drawn lap line, moss
    float yy = wp.y * 5.2, row = floor(yy), fy = fract(yy); vec2 id = vec2(floor((a.x > a.z ? wp.z : wp.x) * 3.1), row);
    float r = flHash(id); k = (0.62 + 0.6 * r) * (0.8 + 0.35 * fy) * (1.0 - 0.5 * near * (1.0 - smoothstep(0.0, 0.14, fy)));
    base = mix(base, vec3(0.16, 0.2, 0.06), smoothstep(0.6, 0.78, flFbm(wp.xz * 0.7)) * 0.5); base = mix(base, base * vec3(1.3, 0.9, 0.8), step(0.86, r));
  } else if (matter > 0.775) {        // stone: blocks
    float up = step(0.7, a.y); vec4 f = flagstones(up > 0.5 ? wp.xz : p, vec2(0.62, 0.34)); float s = step(0.5, 1.0 - up);
    k = (0.7 + 0.55 * f.y) * (0.75 + 0.45 * wash); k *= mix(1.0, 0.35, (1.0 - smoothstep(0.012, 0.035, f.x)) * s * near);
    base = mix(base, vec3(0.13, 0.17, 0.05), smoothstep(0.58, 0.75, flFbm(p * 1.1 + 2.0)) * 0.45);
  } else { k = 0.8 + 0.3 * wash; warm = vec3(1.0); }
  k *= mix(0.74, 1.0, smoothstep(0.0, 0.6, wp.y));
  return base * k * warm;
}
// everything together on albedo 1; the caller multiplies its colour in
vec3 fieldLight(vec3 wp, vec3 n, vec3 eye) {
  float sky = fieldSky(wp, n);
  vec3 c = mix(uSkyDown.rgb, uSkyUp.rgb, n.y * 0.5 + 0.5) * sky;
  float ndl = max(dot(n, uMoonDir.xyz), 0.0), sh = fieldMoon(wp, n);
  c += uMoonCol.rgb * ndl * sh;
  c += fieldLamps(wp, n) * (0.55 + 0.45 * sky);
  // the sky behind things catches their edges
  float f = pow(1.0 - clamp(dot(n, eye), 0.0, 1.0), 3.0);
  c += uRim.rgb * f * (0.35 + 0.65 * max(dot(n, normalize(vec3(uMoonDir.x, 0.35, uMoonDir.z))), 0.0)) * sky;
  return c;
}`;
/** For a ShaderMaterial's own GLSL. */
export const fieldLightGLSL = DECLARE + UNIFORMS + FUNCTIONS;

const FLOAT4 = ["uLampRect", "uSkyRect", "uMoonDir", "uMoonCol", "uSkyUp", "uSkyDown", "uRim"] as const;

/** Lights a StandardMaterial with the field's light instead of the scene's lights. */
class FieldLightPlugin extends MaterialPluginBase {
  constructor(material: Material, readonly fl: FieldLight) {
    super(material, "FieldLight", 300, {});
    this._enable(true);
  }
  getClassName() { return "FieldLightPlugin"; }
  isCompatible(lang: ShaderLanguage) { return lang === ShaderLanguage.GLSL; }
  // with no scene lights the material would drop its normals and rebuild flat ones from the screen
  prepareDefinesBeforeAttributes(defines: MaterialDefines) { (defines as MaterialDefines & { _needNormals: boolean })._needNormals = true; }
  getSamplers(s: string[]) { s.push(...FIELD_LIGHT_SAMPLERS); }
  getUniforms() {
    return { ubo: [...FLOAT4.map((name) => ({ name, size: 4, type: "vec4" })), { name: "uMoonMat", size: 16, type: "mat4" }], fragment: UNIFORMS };
  }
  bindForSubMesh(ubo: UniformBuffer, _s: Scene, _e: unknown, _m: SubMesh) {
    const f = this.fl;
    for (const k of FLOAT4) ubo.updateVector4(k, f.values[k]);
    ubo.updateMatrix("uMoonMat", f.moonMatrix);
    ubo.setTexture("uLampMap", f.lampMap); ubo.setTexture("uMoonMap", f.moonMap); ubo.setTexture("uSkyMap", f.skyMap);
  }
  getCustomCode(type: string) {
    if (type !== "fragment") return null;
    return {
      CUSTOM_FRAGMENT_DEFINITIONS: DECLARE + FUNCTIONS,
      // after the material's own fog and colour space steps (it hands on display colours squared up to linear): the
      // lit colour is linear already, so it replaces them
      CUSTOM_FRAGMENT_BEFORE_FRAGCOLOR: `
  vec3 flN = normalW, flBase;
  // the plaza round Cây Nêu is laid with the same great stones as the paths
  if (normalW.y > 0.95 && vPositionW.y < 0.12 && length(vPositionW.xz - vec2(0.0, -26.0)) < 14.2) flBase = stoneFloor(vPositionW.xz, vec2(1.45, 0.7), length(vEyePosition.xyz - vPositionW), flN);
  else flBase = fieldSurface(baseColor.rgb, vPositionW, normalW, length(vEyePosition.xyz - vPositionW), ${/^(player|crowd)/i.test(this._material.name) ? "2.0" : "1.0"});
  color.rgb = flBase * (fieldLight(vPositionW, flN, viewDirectionW) + vEmissiveColor * 0.25);
#ifdef FOG
  color.rgb = mix(vFogColor, color.rgb, fog);
#endif`,
    };
  }
}

export type FieldLight = ReturnType<typeof createFieldLight>;
export function createFieldLight(scene: Scene, camera: Camera & { target?: Vector3 }) {
  // ------------------------------------------------------------ the lamp map
  const W = LAMP_RECT.w * LAMP_RES, H = LAMP_RECT.h * LAMP_RES, lampData = new Float32Array(W * H * 4);
  const lampMap = new RawTexture(lampData, W, H, Constants.TEXTUREFORMAT_RGBA, scene, false, false, Texture.BILINEAR_SAMPLINGMODE, Constants.TEXTURETYPE_HALF_FLOAT);
  lampMap.wrapU = lampMap.wrapV = Texture.CLAMP_ADDRESSMODE;

  const values = {
    uLampRect: new Vector4(LAMP_RECT.x0, LAMP_RECT.z0, 1 / LAMP_RECT.w, 1 / LAMP_RECT.h), uSkyRect: new Vector4(0, 0, 1, 1),
    uMoonDir: new Vector4(LIGHT.moonDir.x, LIGHT.moonDir.y, LIGHT.moonDir.z, 0),
    uMoonCol: v4(LIGHT.moon), uSkyUp: v4(LIGHT.skyUp), uSkyDown: v4(LIGHT.skyDown), uRim: v4(LIGHT.rim),
  };
  const moonMatrix = Matrix.Identity(), skyMatrix = Matrix.Identity();

  // ------------------------------------------------------------ depth from the moon, heights from above
  const casters = new Set<AbstractMesh>();
  const depthTarget = (name: string, size: number, frag: string, matrix: Matrix, clear: number) => {
    const rt = new RenderTargetTexture(name, size, scene, { generateMipMaps: false, type: Constants.TEXTURETYPE_HALF_FLOAT, format: Constants.TEXTUREFORMAT_RGBA, samplingMode: Texture.NEAREST_SAMPLINGMODE, generateDepthBuffer: true });
    rt.clearColor = new Color4(clear, clear, clear, 1);
    rt.wrapU = rt.wrapV = Texture.CLAMP_ADDRESSMODE;
    rt.renderList = []; rt.renderParticles = false; rt.ignoreCameraViewport = true;
    rt.refreshRate = RenderTargetTexture.REFRESHRATE_RENDER_ONCE;
    const mat = new ShaderMaterial(name + "Mat", scene, {
      vertexSource: `precision highp float; attribute vec3 position; uniform mat4 world; uniform mat4 uTo; varying float vY; varying float vZ;
void main() { vec4 p = world * vec4(position, 1.0); vY = p.y; gl_Position = uTo * p; vZ = gl_Position.z * 0.5 + 0.5; }`,
      fragmentSource: `precision highp float; varying float vY; varying float vZ; void main() { gl_FragColor = vec4(${frag}, 0.0, 0.0, 1.0); }`,
    }, { attributes: ["position"], uniforms: ["world", "uTo"] });
    mat.backFaceCulling = false;
    mat.setMatrix("uTo", matrix);
    scene.customRenderTargets.push(rt);
    return { rt, mat };
  };
  const moonT = depthTarget("fieldMoon", MOON_SIZE, "vZ", moonMatrix, 1), skyT = depthTarget("fieldSky", SKY_SIZE, "vY", skyMatrix, -10);

  const at = new Vector3(1e9, 0, 0);
  const aim = (x: number, z: number) => {
    at.set(x, 0, z);
    const c = new Vector3(x, 0, z);
    Matrix.LookAtRH(c.add(LIGHT.moonDir.scale(80)), c, Vector3.Up()).multiplyToRef(Matrix.OrthoOffCenterRH(-HALF, HALF, -HALF, HALF, 20, 140), moonMatrix);
    // from above: screen x = +x, screen y = +z
    Matrix.FromValuesToRef(1 / HALF, 0, 0, 0, 0, 0, -1 / TALL, 0, 0, 1 / HALF, 0, 0, -x / HALF, -z / HALF, 0, 1, skyMatrix);
    values.uSkyRect.set(x - HALF, z - HALF, 0.5 / HALF, 0.5 / HALF);
    moonT.mat.setMatrix("uTo", moonMatrix); skyT.mat.setMatrix("uTo", skyMatrix);
    moonT.rt.resetRefreshCounter(); skyT.rt.resetRefreshCounter();
  };

  // ------------------------------------------------------------ who uses it
  const shaders = new Set<ShaderMaterial>(), plugged = new WeakSet<Material>();
  const bind = (m: ShaderMaterial) => {
    for (const k of FLOAT4) m.setVector4(k, values[k]);
    m.setMatrix("uMoonMat", moonMatrix);
    m.setTexture("uLampMap", lampMap); m.setTexture("uMoonMap", moonT.rt); m.setTexture("uSkyMap", skyT.rt);
  };

  const lamps: Lamp[] = [];
  const fl = {
    /** The fading of whatever covers the player (seeThrough.ts). */
    see: createSeeThrough(scene, camera),
    /** The lamps found by refresh(): where, their colour, their strength (1: a lantern). */
    lamps,
    values, moonMatrix, lampMap, moonMap: moonT.rt as Texture, skyMap: skyT.rt as Texture,
    /** A ShaderMaterial whose GLSL includes fieldLightGLSL. */
    use(m: ShaderMaterial) { shaders.add(m); bind(m); },
    /** After static things are built (or taken away): plugs the light into the new StandardMaterials, takes the static
     *  meshes as casters, and makes the lamp map from the glowing ones. */
    refresh() {
      casters.clear();
      lampData.fill(0);
      lamps.length = 0;
      for (const m of scene.meshes) {
        const mat = m.material;
        if (!mat || m.getTotalVertices() === 0) continue;
        if (mat instanceof StandardMaterial && !mat.disableLighting && !plugged.has(mat) && !/^inspect/.test(mat.name)) {
          plugged.add(mat);
          new FieldLightPlugin(mat, fl);
          mat.disableLighting = false; mat.maxSimultaneousLights = 0;
        }
        if (isStatic(m)) casters.add(m);
        if (GLOWING.test(m.name) && m instanceof Mesh) throwLight(m, lampData, W, H, lamps);
      }
      for (let i = 0; i < lampData.length; i += 4) {   // many lamps together do not burn out: a soft shoulder
        const l = Math.max(lampData[i], lampData[i + 1], lampData[i + 2]) * LIGHT.lamp, k = l > 0 ? (LIGHT.lamp * (1 + l / 9)) / (1 + l * 0.42) : 1;
        lampData[i] *= k; lampData[i + 1] *= k; lampData[i + 2] *= k; lampData[i + 3] = 1;
      }
      lampMap.update(toHalf(lampData));
      fl.see.refresh(casters);
      for (const t of [moonT, skyT]) {
        t.rt.renderList = [...casters];
        t.rt.setMaterialForRendering([...casters], t.mat);
      }
      at.x = 1e9;
    },
    dispose() {
      scene.onBeforeRenderObservable.remove(tick);
      for (const t of [moonT, skyT]) { const i = scene.customRenderTargets.indexOf(t.rt); if (i >= 0) scene.customRenderTargets.splice(i, 1); t.rt.dispose(); t.mat.dispose(); }
      lampMap.dispose(); fl.see.dispose();
    },
  };
  const tick = scene.onBeforeRenderObservable.add(() => {
    const t = camera.target ?? camera.globalPosition;
    if (Math.hypot(t.x - at.x, t.z - at.z) > STEP) aim(Math.round(t.x), Math.round(t.z));
    // the festival dims and lifts the night by the scene's lights (festival.ts, its moods): the sky and moon go along
    const k = (scene.getLightByName("sun")?.intensity ?? SUN) / SUN;
    set(values.uMoonCol, LIGHT.moon, k); set(values.uSkyUp, LIGHT.skyUp, k); set(values.uSkyDown, LIGHT.skyDown, k); set(values.uRim, LIGHT.rim, k);
    for (const m of shaders) bind(m);
  });
  return fl;
}

/** The sun's intensity as world.ts sets it: the measure of the night's mood. */
const SUN = 1.1;
const set = (v: Vector4, c: Color3, k: number) => v.set(c.r * k, c.g * k, c.b * k, 1);
const v4 = (c: Color3) => new Vector4(c.r, c.g, c.b, 1);
/** Static scenery: merged, never moved, and not flat on the ground (a floor throws no shadow and would hide the sky). */
const STATIC = /^(riverside_props_|stage_|market_hang$|fair_booths|explore_)/, FLAT = /lantern_light|_signs|explore_light|stage_(hill|cyl)/;
const isStatic = (m: AbstractMesh) => STATIC.test(m.name) && !FLAT.test(m.name) && !(m as Mesh).hasThinInstances && !/glow/i.test(m.name);
const GLOWING = /^(riverside_lights_|riverside_bulbs_far|stage_kit_glow|market_hang_glow|fair_bulbs|stage_tree_kit-glow)/;

/** thing: the one it hangs on (things.ts), or 0. */
export interface Lamp { x: number; y: number; z: number; r: number; g: number; b: number; k: number; thing: number }
/** Each glowing triangle's colour × area, gathered in half-metre cells, thrown on the ground round it as a lamp hung
 *  about its height would. */
function throwLight(mesh: Mesh, out: Float32Array, W: number, H: number, lamps: Lamp[]) {
  const P = mesh.getVerticesData(VertexBuffer.PositionKind), C = mesh.getVerticesData(VertexBuffer.ColorKind), I = mesh.getIndices(), O = mesh.getVerticesData("aThing");
  if (!P || !I) return;
  const cells = new Map<string, number[]>();
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const area = 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
    if (!area) continue;
    const x = (P[a] + P[b] + P[c]) / 3, y = (P[a + 1] + P[b + 1] + P[c + 1]) / 3, z = (P[a + 2] + P[b + 2] + P[c + 2]) / 3;
    const key = `${Math.floor(x * 1.4)},${Math.floor(z * 1.4)}`;
    let e = cells.get(key);
    if (!e) cells.set(key, e = [0, 0, 0, 0, 0, 0, 0, O?.[I[t]] ?? 0]);
    e[0] += x * area; e[1] += y * area; e[2] += z * area; e[3] += area;
    for (let j = 0; j < 3; j++) e[4 + j] += (C ? C[I[t] * 4 + j] : [1, 0.78, 0.45][j]) * area;
  }
  for (const e of cells.values()) {
    const x = e[0] / e[3], y = Math.max(1.1, Math.min(4.5, e[1] / e[3])), z = e[2] / e[3];
    // a lantern of a quarter square metre is a whole lamp; a sheet of light does not count for more than two
    const k = Math.min(1.7, Math.sqrt(e[3] / 0.45)) * 1.15, col = [e[4] / e[3], e[5] / e[3], e[6] / e[3]];
    lamps.push({ x, y: e[1] / e[3], z, r: col[0], g: col[1], b: col[2], k, thing: e[7] });
    const R = 8, cx = (x - LAMP_RECT.x0) * LAMP_RES, cz = (z - LAMP_RECT.z0) * LAMP_RES, r = R * LAMP_RES;
    for (let j = Math.max(0, Math.ceil(cz - r)); j < Math.min(H, cz + r); j++) for (let i = Math.max(0, Math.ceil(cx - r)); i < Math.min(W, cx + r); i++) {
      const d2 = ((i + 0.5 - cx) ** 2 + (j + 0.5 - cz) ** 2) / (LAMP_RES * LAMP_RES);
      if (d2 >= R * R) continue;
      const s = y * 0.95, f = k * Math.pow(1 + d2 / (s * s), -1.6) * (1 - d2 / (R * R)) ** 2, o = (j * W + i) * 4;
      out[o] += col[0] * f; out[o + 1] += col[1] * f; out[o + 2] += col[2] * f;
    }
  }
}

function toHalf(f: Float32Array) {
  const out = new Uint16Array(f.length), i32 = new Int32Array(1), f32 = new Float32Array(i32.buffer);
  for (let i = 0; i < f.length; i++) {
    f32[0] = Math.min(60000, Math.max(0, f[i]));
    const x = i32[0], e = ((x >> 23) & 255) - 112;
    out[i] = e <= 0 ? 0 : (e << 10) | ((x >> 13) & 1023);
  }
  return out;
}
