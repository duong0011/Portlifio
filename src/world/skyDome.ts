// The field's sky behind the stars: the last of a sunset over the valley. A violet zenith falling to a band of afterglow at the
// horizon, banks of painted cloud, gold where the sun still reaches them. Drawn first, at infinity
// (it follows the camera), without depth. HORIZON is the scene's fog colour too, so far things melt into it.
import type { Scene } from "@babylonjs/core/scene";
import type { Camera } from "@babylonjs/core/Cameras/camera";
import { CreateSphere } from "@babylonjs/core/Meshes/Builders/sphereBuilder";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { LIGHT } from "./fieldLight";

/** Linear light, before the ACES. */
export const SKY = {
  zenith: new Color3(0.16, 0.2, 0.5), middle: new Color3(0.4, 0.34, 0.56), horizon: new Color3(0.68, 0.42, 0.4),
  glow: new Color3(0.75, 0.32, 0.08), cloudDark: new Color3(0.52, 0.34, 0.46), cloudLit: new Color3(1.5, 0.98, 0.62),
};
/** The sky's colour toward a direction (y up), for the dome and for what mirrors it (the river). */
export const skyGLSL = `
uniform vec3 uZenith, uMiddle, uHorizon, uGlow;
vec3 skyColor(vec3 d) {
  float e = clamp(d.y, 0.0, 1.0);
  vec3 c = mix(uHorizon, uMiddle, smoothstep(0.0, 0.2, e));
  c = mix(c, uZenith, smoothstep(0.12, 0.75, e));
  float side = 0.45 + 0.55 * smoothstep(-0.9, 0.7, -d.x * 0.75 - d.z * 0.25);
  return c + uGlow * exp(-e * 13.0) * side;
}`;
export const SKY_UNIFORMS = ["uZenith", "uMiddle", "uHorizon", "uGlow"];
export function useSky(m: ShaderMaterial) {
  m.setColor3("uZenith", SKY.zenith); m.setColor3("uMiddle", SKY.middle); m.setColor3("uHorizon", SKY.horizon); m.setColor3("uGlow", SKY.glow);
}

export function createSkyDome(scene: Scene, camera: Camera) {
  const mesh = CreateSphere("sky_dome", { diameter: 2, segments: 24, sideOrientation: 2 }, scene);
  const mat = new ShaderMaterial("skyDome", scene, {
    vertexSource: `precision highp float; attribute vec3 position; uniform mat4 viewProjection; uniform vec3 uCam; varying vec3 vD;
void main() { vD = position; gl_Position = viewProjection * vec4(position * 300.0 + uCam, 1.0); }`,
    fragmentSource: `precision highp float; varying vec3 vD; uniform float uTime; uniform vec3 uCloudDark, uCloudLit, uMoon;
${skyGLSL}
float h2(vec2 p) { vec3 q = fract(p.xyx * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += a * n2(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 3.1; a *= 0.5; } return s; }
void main() {
  vec3 d = normalize(vD);
  vec3 c = skyColor(d);
  if (d.y > 0.0) {
    vec2 p = d.xz / (d.y + 0.16) * 0.62 + vec2(uTime * 0.003, 0.0);
    float warp = fbm(p * 0.7 + 7.0), a = fbm(p * 1.5 + warp * 0.7), b = fbm(p * 1.5 + warp * 0.7 + uMoon.xz * 0.2);
    float cover = smoothstep(0.42, 0.52, a);   // firm edges, as laid on with a brush
    float lit = smoothstep(0.3, 0.7, clamp((a - b) * 3.4 + 0.45, 0.0, 1.0));
    float low = exp(-d.y * 6.0);
    vec3 cl = mix(uCloudDark, uCloudLit, lit) + uGlow * low * 0.55 * lit;
    c = mix(c, cl, cover * 0.8 * smoothstep(0.0, 0.09, d.y));
  }
  // dithered: a smooth gradient this dark would band
  c += (h2(gl_FragCoord.xy) - 0.5) * 0.004;
  gl_FragColor = vec4(c, 1.0);
}` }, { attributes: ["position"], uniforms: ["viewProjection", "uCam", "uTime", "uCloudDark", "uCloudLit", "uMoon", ...SKY_UNIFORMS] });
  mat.backFaceCulling = false; mat.disableDepthWrite = true;
  useSky(mat);
  mat.setColor3("uCloudDark", SKY.cloudDark); mat.setColor3("uCloudLit", SKY.cloudLit); mat.setVector3("uMoon", LIGHT.moonDir);
  mesh.material = mat; mesh.isPickable = false; mesh.applyFog = false; mesh.alwaysSelectAsActiveMesh = true;
  mesh.alphaIndex = -1e6;
  (scene.effectLayers.find((l) => l.getClassName() === "GlowLayer") as { addExcludedMesh(m: unknown): void } | undefined)?.addExcludedMesh(mesh);
  let t = 0;
  scene.onBeforeRenderObservable.add(() => { t += scene.getEngine().getDeltaTime() / 1000; mat.setFloat("uTime", t); mat.setVector3("uCam", camera.globalPosition); });
  return mesh;
}
