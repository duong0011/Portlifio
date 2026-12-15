// A breeze for a tree drawn with a StandardMaterial: the vertex shader sways the crown about the trunk (more the higher
// above `from`, nothing at the foot) and makes each blossom and tag flutter on its own. Positions are the mesh's own,
// which for the stage's merged kit meshes are world positions.
import { MaterialPluginBase } from "@babylonjs/core/Materials/materialPluginBase";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";
import type { Material } from "@babylonjs/core/Materials/material";
import type { UniformBuffer } from "@babylonjs/core/Materials/uniformBuffer";

/** The festival's one wind clock (s): the wish tree and everything hanging at the stalls (HangPlugin) move together. */
const T0 = performance.now();
export const windTime = () => (performance.now() - T0) / 1000;

export class WindPlugin extends MaterialPluginBase {
  /** base: the trunk's foot (x, z); from: height where the sway starts; span: metres over which it grows to full. */
  constructor(material: Material, readonly base: [number, number], readonly from = 0.9, readonly span = 2.2, readonly strength = 1) {
    super(material, "Wind", 200, {});
    this._enable(true);
  }
  getClassName() { return "WindPlugin"; }
  isCompatible(lang: ShaderLanguage) { return lang === ShaderLanguage.GLSL; }
  getUniforms() {
    return { ubo: [{ name: "uWind", size: 4, type: "vec4" }, { name: "uWindArea", size: 4, type: "vec4" }],
      vertex: "uniform vec4 uWind;\nuniform vec4 uWindArea;" };
  }
  bindForSubMesh(ubo: UniformBuffer) {
    ubo.updateFloat4("uWind", windTime(), this.strength, 0, 0);
    ubo.updateFloat4("uWindArea", this.base[0], this.base[1], this.from, this.span);
  }
  getCustomCode(shaderType: string) {
    if (shaderType !== "vertex") return null;
    return {
      CUSTOM_VERTEX_UPDATE_POSITION: `
  {
    float wt = uWind.x;
    float h = clamp((positionUpdated.y - uWindArea.z) / uWindArea.w, 0.0, 1.0);
    h *= h;
    // the whole crown leans with the gusts (two slow waves), toward +x and a little +z
    float gust = 0.6 + 0.4 * sin(wt * 0.37);
    float lean = (sin(wt * 1.1) * 0.7 + sin(wt * 2.3 + 1.3) * 0.3) * gust;
    vec2 dir = normalize(vec2(1.0, 0.35));
    vec3 sway = vec3(dir.x, 0.0, dir.y) * lean * 0.12 * h;
    // a quicker flutter running through the crown: its phase a smooth function of position (a per-cell hash would
    // tear a blossom whose corners fall in different cells), two waves crossing so it never reads as one ripple
    vec3 pp = positionUpdated;
    float ph = dot(pp.xz, vec2(2.1, 1.3)) + pp.y * 3.4, ph2 = dot(pp.xz, vec2(-1.2, 2.6)) - pp.y * 2.2;
    float fl = (sin(wt * 4.6 + ph) * 0.65 + sin(wt * 6.9 + ph2) * 0.35) * 0.035 * h * gust;
    sway += vec3(fl, fl * 0.5, -fl * 0.7);
    positionUpdated += sway * uWind.y;
  }`,
    };
  }
}

/**
 * Things hanging at the stalls (lanterns, couplets, pennants, firecrackers, the string lights) swinging in the same
 * wind as the tree: each vertex carries its thing's hang point and kind (aHang: x, y, z, kind + phase), and turns about
 * that point like a pendulum, mostly downwind with the gusts, a little across, each thing at its own phase; scrolls
 * and pennants also ripple a little down their length. Static vertices (aHang.w 0) stay. Positions are world positions
 * (merged meshes); normals turn with them.
 */
export class HangPlugin extends MaterialPluginBase {
  constructor(material: Material, readonly strength = 1) {
    super(material, "Hang", 201, {});
    this._enable(true);
  }
  getClassName() { return "HangPlugin"; }
  isCompatible(lang: ShaderLanguage) { return lang === ShaderLanguage.GLSL; }
  getAttributes(attributes: string[]) { attributes.push("aHang"); }
  getUniforms() { return { ubo: [{ name: "uHang", size: 4, type: "vec4" }], vertex: "uniform vec4 uHang;" }; }
  bindForSubMesh(ubo: UniformBuffer) { ubo.updateFloat4("uHang", windTime(), this.strength, 0, 0); }
  getCustomCode(shaderType: string) {
    if (shaderType !== "vertex") return null;
    return {
      CUSTOM_VERTEX_DEFINITIONS: `
attribute vec4 aHang;
mat3 hangRot(vec3 k, float a) {
  float c = cos(a), s = sin(a), t = 1.0 - c;
  return mat3(t * k.x * k.x + c, t * k.x * k.y + s * k.z, t * k.x * k.z - s * k.y,
              t * k.x * k.y - s * k.z, t * k.y * k.y + c, t * k.y * k.z + s * k.x,
              t * k.x * k.z + s * k.y, t * k.y * k.z - s * k.x, t * k.z * k.z + c);
}`,
      CUSTOM_VERTEX_UPDATE_POSITION: `
  mat3 hangR = mat3(1.0);
  if (aHang.w > 0.5) {
    float kind = floor(aHang.w), ph = fract(aHang.w), seed = ph * 6.2832, wt = uHang.x;
    float gust = 0.6 + 0.4 * sin(wt * 0.37);
    // the same gusts reach each thing a little later or sooner (its own phase), and each swings its own amount
    float lag = wt - ph * 1.6;
    float lean = (sin(lag * 1.1) * 0.7 + sin(lag * 2.3 + 1.3) * 0.3) * gust;
    // radians at full gust: scrolls and pennants ~4°, lanterns ~6°, light things (firecrackers) ~7°; kind 4, what is
    // fixed on a wire (bulbs on a string), hardly stirs
    float amp = (kind < 1.5 ? 0.07 : kind < 2.5 ? 0.1 : kind < 3.5 ? 0.12 : 0.01) * (0.75 + 0.5 * fract(ph * 7.13)) * uHang.y;
    float a = amp * (0.6 * lean + 0.4 * sin(wt * (1.5 + ph) + seed) * (0.5 + 0.5 * gust));
    float b = amp * 0.35 * sin(wt * (1.2 + ph * 0.5) + seed * 1.7) * gust;
    vec2 dir = normalize(vec2(1.0, 0.35));
    hangR = hangRot(vec3(-dir.y, 0.0, dir.x), a) * hangRot(vec3(dir.x, 0.0, dir.y), b);
    vec3 r = positionUpdated - aHang.xyz;
    float depth = max(0.0, -r.y);
    positionUpdated = aHang.xyz + hangR * r;
    if (kind < 1.5) positionUpdated += vec3(dir.x, 0.0, dir.y) * sin(wt * 4.7 + depth * 5.0 + seed) * 0.012 * depth * gust * uHang.y;
  }`,
      CUSTOM_VERTEX_UPDATE_NORMAL: `
#ifdef NORMAL
  normalUpdated = hangR * normalUpdated;
#endif`,
    };
  }
}
