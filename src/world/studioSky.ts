// The HDR sky lights the room and supplies its backdrop.
// morning_sky.webp is "spruit_sunrise" by Greg Zaal (Poly Haven, CC0), a latitude-longitude picture packed into eight bits
// by blender-remodel/studio_v3/bake_sky.py: linear light = (value / 255) ^ 2.2 * RANGE. Its sun is cut off at RANGE; the
// sunlight itself is a light of its own.
import type { Scene } from "@babylonjs/core/scene";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { Vector2, Vector3, Vector4 } from "@babylonjs/core/Maths/math.vector";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Constants } from "@babylonjs/core/Engines/constants";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { RawTexture } from "@babylonjs/core/Materials/Textures/rawTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { CreateSphere } from "@babylonjs/core/Meshes/Builders/sphereBuilder";
import canopyUrl from "./canopy.webp";
import skyUrl from "./morning_sky.webp";

const RANGE = 6;
/** The picture's column (0…1) with the sun in it. */
const SUN_U = 611.5 / 1024;

export const SKY_LOOK = {
  // behind the room: the camera looks down on it, so the backdrop is turned up into the sky: the elevations (degrees) it
  // shows from a steep look down to one just over eye level. The trees reach 18.5 on this side; lower than that they
  // would hang under the floor, drawn out into streaks. haze thins it: dark lettering stands on it
  low: 20.5, high: 28, haze: 0.72, back: 1,
  parallax: 0.12,
};

export interface Sky { width: number; height: number; pixels: Uint8Array; /** Linear light from direction d. */ look(d: Vector3, out: Color3): Color3 }

const DECODE = Float32Array.from({ length: 256 }, (_, i) => Math.pow(i / 255, 2.2) * RANGE);

/** Loads the sky. sunDir: where the sunlight travels; the picture is turned so that its sun shines from there. */
export async function loadSky(sunDir: Vector3): Promise<Sky> {
  const img = new Image();
  img.src = skyUrl;
  await img.decode();
  const { naturalWidth: width, naturalHeight: height } = img, c = document.createElement("canvas");
  c.width = width; c.height = height;
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0);
  const pixels = new Uint8Array(ctx.getImageData(0, 0, width, height).data.buffer), turn = skyTurn(sunDir);
  return {
    width, height, pixels,
    look(d, out) {
      const u = turn + Math.atan2(d.x, -d.z) / (2 * Math.PI), v = 0.5 - Math.asin(Math.max(-1, Math.min(1, d.y))) / Math.PI;
      const i = Math.floor((u - Math.floor(u)) * width) % width, j = Math.min(height - 1, Math.floor(v * height)), k = (j * width + i) * 4;
      return out.set(DECODE[pixels[k]], DECODE[pixels[k + 1]], DECODE[pixels[k + 2]]);
    },
  };
}
/** One flat colour all round: the picture did not load. */
export function plainSky(c: Color3): Sky {
  const px = [c.r, c.g, c.b].map((x) => Math.round(255 * Math.pow(x / RANGE, 1 / 2.2)));
  return { width: 2, height: 2, pixels: Uint8Array.from({ length: 16 }, (_, i) => px[i % 4] ?? 255), look: (_, out) => out.copyFrom(c) };
}
/** The picture's column for a look straight out of the window (−z). */
const skyTurn = (sunDir: Vector3) => SUN_U - Math.atan2(-sunDir.x, sunDir.z) / (2 * Math.PI);

const VERTEX = `precision highp float;
attribute vec3 position; uniform mat4 world; uniform mat4 viewProjection; varying vec3 vW; varying vec3 vP;
void main() { vP = position; vec4 w = world * vec4(position, 1.0); vW = w.xyz; gl_Position = viewProjection * w; }`;
const HEAD = `precision highp float;
varying vec3 vW; varying vec3 vP; uniform vec3 uEye; uniform sampler2D uSky; uniform float uTurn;
uniform vec2 uTexels;
// az: to the right of −z, el: up, both in radians. No mipmaps: the seam behind would show as a line. The picture is seen
// enlarged: a cubic spline between its texels (four reads) blurs it like a lens, where a straight blend shows them as steps
vec3 sky(float az, float el) {
  vec2 p = vec2(uTurn + az / 6.2831853, 0.5 - el / 3.1415927) * uTexels - 0.5, f = fract(p), i = p - f, g = 1.0 - f;
  vec2 w0 = g * g * g / 6.0, w1 = 2.0 / 3.0 - 0.5 * f * f * (2.0 - f), w2 = 2.0 / 3.0 - 0.5 * g * g * (2.0 - g), w3 = f * f * f / 6.0;
  vec2 a = w0 + w1, b = w2 + w3, u = (i - 0.5 + w1 / a) / uTexels, v = (i + 1.5 + w3 / b) / uTexels;
  vec3 c = a.y * (a.x * texture2D(uSky, u).rgb + b.x * texture2D(uSky, vec2(v.x, u.y)).rgb)
    + b.y * (a.x * texture2D(uSky, vec2(u.x, v.y)).rgb + b.x * texture2D(uSky, v).rgb);
  return pow(c, vec3(2.2)) * ${RANGE.toFixed(1)};
}
// toward the sun the sky keeps its colour instead of going flat white: from 0.7 up it only nears 1
vec3 soft(vec3 c) {
  float m = max(c.r, max(c.g, c.b)), over = max(m - 0.7, 0.0);
  return c * (min(m, 0.7) + over / (1.0 + over / 0.28)) / max(m, 1e-4);
}
`;

function skyMaterial(name: string, scene: Scene, body: string, uniforms: string[], map: RawTexture, turn: number) {
  const mat = new ShaderMaterial(name, scene, { vertexSource: VERTEX, fragmentSource: HEAD + body },
    { attributes: ["position"], uniforms: ["world", "viewProjection", "uEye", "uTurn", "uTexels", ...uniforms], samplers: ["uSky"] });
  mat.setTexture("uSky", map); mat.setFloat("uTurn", turn); mat.setVector2("uTexels", new Vector2(map.getSize().width, map.getSize().height));
  mat.backFaceCulling = false;
  mat.onBindObservable.add(() => { mat.getEffect()?.setVector3("uEye", scene.activeCamera!.globalPosition); });
  return mat;
}

/** Puts the sky behind the room and in the window. haze: the plain colour it is thinned with. Returns the backdrop. */
export function showSky(scene: Scene, sky: Sky, pane: AbstractMesh, sunDir: Vector3, haze: Color3) {
  const map = new RawTexture(sky.pixels, sky.width, sky.height, Constants.TEXTUREFORMAT_RGBA, scene, false, false, Texture.BILINEAR_SAMPLINGMODE);
  map.name = "studio_sky"; map.wrapU = Texture.WRAP_ADDRESSMODE; map.wrapV = Texture.CLAMP_ADDRESSMODE;
  const l = SKY_LOOK, turn = skyTurn(sunDir), rad = Math.PI / 180;

  const back = CreateSphere("studio_sky", { diameter: 240, segments: 16 }, scene);
  back.isPickable = false; back.receiveShadows = false; back.infiniteDistance = true;
  const far = skyMaterial("studio_sky", scene, `uniform vec4 uBack; uniform vec3 uHaze;
void main() {
  vec3 d = normalize(vW - uEye);
  gl_FragColor = vec4(mix(soft(sky(atan(d.x, -d.z), mix(uBack.x, uBack.y, smoothstep(-0.96, 0.14, asin(clamp(d.y, -1.0, 1.0))))) * uBack.w), uHaze * (1.0 - 0.28 * smoothstep(0.35, 0.94, -d.y)), uBack.z), 1.0);
}`, ["uBack", "uHaze"], map, turn);
  far.setVector4("uBack", new Vector4(l.low * rad, l.high * rad, l.haze, l.back)); far.setColor3("uHaze", haze);
  far.disableDepthWrite = true;
  back.material = far;

  // the pane is a picture hung in the frame rather than a hole: from up here a hole would show nothing but lawn
  const b = pane.getBoundingInfo().boundingBox, size = b.maximum.subtract(b.minimum);
  const trees = new Texture(canopyUrl, scene, false, true);
  trees.wrapU = trees.wrapV = Texture.CLAMP_ADDRESSMODE;
  const view = new ShaderMaterial("studio_window", scene, { vertexSource: VERTEX, fragmentSource: `precision highp float;
varying vec3 vP;
uniform sampler2D trees;
uniform vec3 uPane;
uniform float shift;
void main() {
  vec2 uv = vec2(0.5, 0.48) + vP.xy / uPane.xy * vec2(0.80, 0.90);
  uv.x += shift;
  vec3 paint = pow(texture2D(trees, uv).rgb, vec3(2.2));
  gl_FragColor = vec4(mix(paint, vec3(dot(paint, vec3(0.21, 0.72, 0.07))), 0.14) * 1.14 + vec3(0.042, 0.065, 0.085), 1.0);
}` }, { attributes: ["position"], uniforms: ["world", "viewProjection", "uPane", "shift"], samplers: ["trees"] });
  view.backFaceCulling = false;
  view.setTexture("trees", trees);
  view.setVector3("uPane", size);
  view.onBindObservable.add(() => {
    const d = pane.getAbsolutePosition().subtract(scene.activeCamera!.globalPosition);
    view.getEffect()?.setFloat("shift", Math.sin(Math.atan2(d.x, -d.z)) * l.parallax * 0.8);
  });
  pane.material = view;
  return back;
}
