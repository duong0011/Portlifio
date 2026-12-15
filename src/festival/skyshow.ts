// The fireworks only the stargazer sees (A13, stargaze.ts): while the player sits on the hill looking up, shells of
// thirteen kinds burst inside their view about every 1–2 s, never the same kind twice running, and now and then (first
// a few seconds after they look up, then every 25–30 s) one shell rises, bursts and its sparks fly into a drawing of
// the owner's portrait (sparkArt.ts: thousands of sparks along the strokes of its line-art), hold it, twinkling, for
// about 4 s, then droop and fall as embers. The portrait
// plays alone: the regular shells (and the field's own, sky.ts) stop going up and fade out first, and come back a
// second after its last embers (regular → draining → portrait → resume). Everything moves on the GPU: two point meshes (the shells,
// the picture), one draw call each; the CPU only picks where and when. The field's own fireworks (sky.ts) go on as ever.
import type { Scene } from "@babylonjs/core/scene";
import type { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { Constants } from "@babylonjs/core/Engines/constants";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { sparkArt, type SparkArt } from "./sparkArt.ts";

/** The portrait the picture shell draws (served from public/): its line-art (white strokes on black, aligned to the
 *  photo), which the sparks follow, and the photo, which says what each spark draws (its colour). Either missing: no
 *  picture shell (a warning in dev). */
export const STARGAZE_PICTURE = "assets/stargaze/picture.webp";
export const STARGAZE_LINES = "assets/stargaze/picture-lines.png";

const DEG = Math.PI / 180;
/** Where it all is: DIST metres out from the eye (the sky goes along with the camera, like sky.ts's). */
const DIST = 180;
/** The shells: one every gap s, rising rise s, sparks live life s; their radius in degrees; how many at once. */
export const SHELL = { gap: [1, 2], rise: 0.7, radius: [5, 8], slots: 6, sparks: 150, trail: 3 };
/** The shell kinds and how long each one's stars live (s; the shader's lifeOf has the same numbers). */
export const SHELL_TYPES = ["peony", "chrysanthemum", "ring", "willow", "palm", "crossette", "strobe", "crackle", "comet", "heart", "star", "multibreak", "kamuro"] as const;
const LIFE = [2.4, 2.8, 2.2, 3.8, 2.8, 2.6, 2.8, 2.6, 2.6, 2.6, 2.6, 3.0, 4.2];
/** How fast each kind's stars fall (rad/s², at the shells' distance), and so how far (rad) below its burst sphere they
 *  are still seen (by 0.85 of its life, faded to a few percent), which stargaze.ts keeps over the skyline. */
const GRAVITY = [0.035, 0.035, 0.02, 0.022, 0.035, 0.035, 0.035, 0.035, 0.035, 0.012, 0.015, 0.035, 0.018];
export const DROOP = LIFE.map((l, i) => 0.5 * GRAVITY[i] * (0.85 * l) ** 2);
/** The picture: first launch this long after looking up, then every; its height in degrees; its timeline (s after the
 *  burst: the sparks fly in by fly, hold until hold, fall until end; the rocket rises for rise before the burst). Each
 *  spark is `spark` times the drawing's spacing across (minPx pixels at least); up to `trail` copies behind each while they fly, fewer if the
 *  points would pass `points`. The features (eyes, brows, lips) are this much bigger and twinkle this much (the rest
 *  0.28, and crackle). Glitter flashes over the drawing. */
export const PICTURE = { first: [3.5, 5], every: [25, 30], tall: 40, rise: 1, fly: 1.45, hold: 5.45, end: 7.8, trail: 3, points: 28000,
  spark: 3.2, minPx: 2, glitter: 260, feature: { size: 0.25, twinkle: 0.06 } };
const PALETTE = [[1, 0.78, 0.3], [1, 0.3, 0.25], [0.35, 1, 0.5], [0.35, 0.85, 1], [1, 0.35, 0.85], [0.95, 0.95, 1], [1, 0.55, 0.15], [0.65, 0.45, 1]];

const FRAG = `
precision highp float;
varying vec4 vCol;
void main() {
  vec2 d = gl_PointCoord * 2.0 - 1.0;
  float r = dot(d, d);
  if (r > 1.0) discard;
  float f = exp(-r * 3.5) + 0.6 * exp(-r * 18.0);   // a soft halo round a hot core
  gl_FragColor = vec4(vCol.rgb * vCol.a * f, 1.0);
}`;

const SHELL_VS = `
precision highp float;
attribute vec3 position;   // a random direction (the unit ball's surface) × 0.6..1
attribute vec4 info;       // slot, seed, rocket (1) or star (0), trail lag (s)
attribute vec4 aux;        // a: 0..1 round the shell, r: 0..1, two more randoms
uniform mat4 worldViewProjection;
uniform mat4 projection;
uniform float uTime, uHalfH, uDist;
uniform vec4 uShell[${SHELL.slots}];   // centre (unit, from the eye), burst time
uniform vec4 uCol[${SHELL.slots}];     // colour, radius (rad)
uniform vec4 uKind[${SHELL.slots}];    // kind (SHELL_TYPES), second colour
varying vec4 vCol;
const float TAU = 6.2831853;
float hash(float n) { return fract(sin(n * 12.9898 + 4.1414) * 43758.5453); }
float lifeOf(float k) {
  ${LIFE.map((l, i) => `if (k < ${i}.5) return ${l.toFixed(2)};`).join(" ")}
  return 3.0;
}
float gravityOf(float k) {
  ${GRAVITY.map((g, i) => `if (k < ${i}.5) return ${g.toFixed(3)};`).join(" ")}
  return 0.035;
}
void main() {
  vec4 sh = vec4(0.0, 0.0, 1.0, -1000.0), co = vec4(1.0), kd = vec4(0.0);
  for (int i = 0; i < ${SHELL.slots}; i++) if (abs(float(i) - info.x) < 0.5) { sh = uShell[i]; co = uCol[i]; kd = uKind[i]; }
  float type = kd.x, seedS = sh.w * 1.618;
  vec3 cd = sh.xyz, C = cd * uDist;
  float R = co.w * uDist;
  vec3 rt = normalize(cross(cd, vec3(0.0, 1.0, 0.0))), up = normalize(cross(rt, cd));
  float lag = info.w, t = uTime - sh.w - lag, a = aux.x * TAU;
  vec3 p = C, col = co.rgb;
  float al = 0.0, size = 0.006;
  if (info.z > 0.5) {                      // the rocket
    float k = clamp(-t / ${SHELL.rise.toFixed(2)}, 0.0, 1.0);
    p = C - vec3(0.0, uDist * 0.16 * k, 0.0);
    al = (t < -${SHELL.rise.toFixed(2)} || t > 0.05) ? 0.0 : 0.9 * (1.0 - lag * 4.0);
    col = vec3(1.0, 0.8, 0.5); size = 0.0045;
  } else if (t > 0.0) {
    float life = lifeOf(type), g = gravityOf(type), sp = 3.5, trailK = 0.0, on = 1.0;
    vec3 d = position, extra = vec3(0.0);
    if (type < 0.5) {                      // peony
    } else if (type < 1.5) {               // chrysanthemum: gold trails turning to the colour
      trailK = 1.0; col = mix(vec3(1.0, 0.72, 0.32), co.rgb, smoothstep(0.8, 1.8, t));
    } else if (type < 2.5) {               // a tilted ring, half the time a second one inside
      float tilt = hash(seedS) * 3.1416, sq = 0.35 + 0.45 * hash(seedS + 1.3);
      float inner = step(0.5, aux.y) * step(0.5, hash(seedS + 2.7));
      vec2 q = vec2(cos(a), sin(a) * sq);
      q = vec2(q.x * cos(tilt) - q.y * sin(tilt), q.x * sin(tilt) + q.y * cos(tilt));
      d = (rt * q.x + up * q.y) * mix(1.0, 0.55, inner);
      col = mix(co.rgb, kd.yzw, inner); sp = 5.0;
    } else if (type < 3.5) {               // gold willow: slow, drooping, long trails
      sp = 2.2; trailK = 1.0; col = vec3(1.0, 0.7, 0.28);
    } else if (type < 4.5) {               // palm: eight thick arms
      float aa = floor(aux.x * 8.0) / 8.0 * TAU + hash(seedS) * 2.0;
      d = (rt * cos(aa) + up * (sin(aa) * 0.85 + 0.15)) * (0.35 + 0.65 * aux.y);
      sp = 3.0; trailK = 1.0; size = 0.008;
    } else if (type < 5.5) {               // crossette: six stars that each split in four
      float aa = floor(aux.x * 6.0) / 6.0 * TAU + hash(seedS) * 2.0, ts = 0.7;
      float sa = aa + floor(aux.y * 4.0) / 4.0 * TAU + 0.785;
      float e1 = 1.0 - exp(-sp * min(t, ts)), e2 = 1.0 - exp(-4.0 * max(t - ts, 0.0));
      extra = (rt * cos(aa) + up * sin(aa)) * R * 0.65 * e1 + (rt * cos(sa) + up * sin(sa)) * R * 0.45 * e2;
      d = vec3(0.0); trailK = 1.0; on = step(0.6, aux.z) * 1.4;
      col = t < ts ? vec3(1.0, 0.85, 0.55) : co.rgb;
    } else if (type < 6.5) {               // strobe: white flashing glitter
      col = mix(vec3(1.0), co.rgb, 0.25);
      if (t > 0.5) on = step(0.55, hash(floor(uTime * 14.0) + aux.z * 91.0)) * 1.6;
    } else if (type < 7.5) {               // crackle: a ball, then gold pops
      d *= 0.7;
      if (t > 0.9) { on = step(0.5, hash(floor(uTime * 18.0) + aux.z * 77.0)) * 1.8; col = vec3(1.0, 0.86, 0.55); extra = (vec3(aux.z, aux.w, aux.y) - 0.5) * R * 0.25 * (t - 0.9); }
    } else if (type < 8.5) {               // comets: a dozen thick stars with long tails
      float arm = floor(aux.x * 12.0);
      d = normalize(vec3(hash(arm + seedS), hash(arm * 1.7 + seedS), hash(arm * 2.3 + seedS)) - 0.5) * (0.8 + 0.2 * hash(arm + 9.0));
      on = step(aux.y, 0.12) * 1.3; trailK = 1.4; size = 0.011;
    } else if (type < 9.5) {               // a small heart
      float hx = 16.0 * pow(sin(a), 3.0) / 17.0, hy = (13.0 * cos(a) - 5.0 * cos(2.0 * a) - 2.0 * cos(3.0 * a) - cos(4.0 * a)) / 17.0;
      d = rt * hx + up * hy; sp = 4.5; col = mix(vec3(1.0, 0.35, 0.5), vec3(1.0, 0.62, 0.74), aux.z);
    } else if (type < 10.5) {              // a five-pointed star
      float k = floor(aux.x * 10.0), f = fract(aux.x * 10.0), odd = mod(k, 2.0);
      float a1 = 1.5708 + k * 0.6283, a2 = a1 + 0.6283;
      vec2 q = mix(vec2(cos(a1), sin(a1)) * (odd < 0.5 ? 1.0 : 0.42), vec2(cos(a2), sin(a2)) * (odd < 0.5 ? 0.42 : 1.0), f);
      d = rt * q.x + up * q.y; sp = 4.5;
    } else if (type < 11.5) {              // multi-break: a small ball whose stars burst again
      float tb = 0.8, e1 = 1.0 - exp(-sp * t), e2 = 1.0 - exp(-5.0 * max(t - tb, 0.0));
      extra = position * R * 0.5 * e1 + normalize(vec3(aux.z, aux.w, aux.y) - 0.5) * R * 0.4 * e2;
      d = vec3(0.0); col = t < tb ? co.rgb : kd.yzw;
    } else {                               // kamuro: a silver-gold glittering drop
      sp = 3.0; trailK = 1.0; col = mix(vec3(0.92, 0.9, 1.0), vec3(1.0, 0.82, 0.5), aux.z);
      on = 0.7 + 0.5 * sin(uTime * 30.0 + aux.z * 60.0);
    }
    float e = 1.0 - exp(-sp * t);
    p = C + d * R * e + extra - vec3(0.0, 0.5 * g * uDist * t * t, 0.0);
    al = pow(clamp(1.0 - t / life, 0.0, 1.0), 1.4) * on * (0.8 + 0.2 * sin(uTime * 23.0 + info.y * 60.0)) * (1.0 + 1.2 * exp(-t * 6.0));
    col = mix(vec3(1.0, 0.95, 0.85), col, smoothstep(0.0, 0.3, t));
    if (lag > 0.0) { al *= trailK * (1.0 - lag * 5.0) * 0.55; size *= 0.75; }   // trails only where the kind has them
  }
  vCol = vec4(col, al);
  gl_Position = worldViewProjection * vec4(p, 1.0);
  gl_PointSize = al <= 0.001 ? 0.0 : max(1.5, size * uDist * projection[1][1] * uHalfH / gl_Position.w);
  if (al <= 0.001) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`;

const PIC_VS = `
precision highp float;
attribute vec3 position;   // x, y on the picture (-0.5..0.5), trail lag (s)
attribute vec4 spark;      // burst direction (xyz), seed
attribute vec4 info;       // kind, weight, glitter (1), 0
uniform mat4 worldViewProjection;
uniform mat4 projection;
uniform float uT, uTime, uHalfH, uDist, uW, uSize;
uniform vec3 uC, uR, uU;
varying vec4 vCol;
vec3 palette(float k) {
  if (k < 0.5) return vec3(1.0, 0.8, 0.5);          // the face: warm gold-white
  if (k < 1.5) return vec3(1.0, 0.3, 0.45);         // the lips: pink-red
  if (k < 2.5) return vec3(0.58, 0.55, 1.0);        // the hair: blue-violet
  if (k < 3.5) return vec3(0.8, 0.84, 1.0);         // ... and silver
  if (k < 4.5) return vec3(1.0, 0.95, 0.82);        // the dress and sleeves: soft white, pale gold
  return vec3(1.0, 0.97, 0.9);                      // the eyes and brows: white-hot
}
void main() {
  float t = uT - position.z;
  vec3 burst = uC * uDist;
  vec3 target = (uC + uR * position.x * uW + uU * position.y * uW) * uDist;
  float trail = step(0.001, position.z);
  vec3 p; float a; vec3 col; float size = uSize;
  if (t < 0.0) {   // the rocket: a few sparks rise to the burst
    float k = clamp(-t / ${PICTURE.rise.toFixed(2)}, 0.0, 1.0);
    p = burst - vec3(0.0, uDist * 0.2 * k, 0.0);
    a = (spark.w < 0.006 && info.z < 0.5 && t > -${PICTURE.rise.toFixed(2)}) ? 0.9 * (1.0 - trail * 0.5) : 0.0;
    col = vec3(1.0, 0.85, 0.6);
  } else {
    float e = 1.0 - exp(-5.0 * t);
    vec3 p0 = burst + spark.xyz * uDist * 0.1 * e;
    float k = smoothstep(0.25, ${PICTURE.fly.toFixed(2)}, t);
    p = mix(p0, target, k);
    col = mix(vec3(1.0, 0.92, 0.75), palette(info.x), k);
    a = mix(0.35, 1.0, k) * info.y;
    float hold = smoothstep(${(PICTURE.fly - 0.15).toFixed(2)}, ${PICTURE.fly.toFixed(2)}, t);
    // the features (eyes, brows, the lips) read first: bigger, and steady where the rest twinkles
    float feature = step(4.5, info.x) + step(0.5, info.x) * step(info.x, 1.5);
    size *= 1.0 + ${PICTURE.feature.size.toFixed(2)} * feature * k;
    // held: a twinkle, and now and then a crackle
    float tw = mix(0.28, ${PICTURE.feature.twinkle.toFixed(2)}, feature);
    a *= mix(1.0, 1.0 - tw + tw * sin(uTime * (5.0 + spark.w * 9.0) + spark.w * 60.0) + (1.0 - feature) * 1.3 * pow(max(0.0, sin(uTime * 11.0 + spark.w * 97.0)), 40.0), hold);
    p += uU * uDist * 0.0007 * sin(uTime * 3.0 + spark.w * 20.0) * hold;
    // then they droop and fall, cooling to embers
    float f = max(0.0, t - ${PICTURE.hold.toFixed(2)});
    p += vec3(spark.x * 0.012 * f, -0.006 * f - 0.03 * f * f, spark.z * 0.012 * f) * uDist;
    col = mix(col, vec3(1.0, 0.45, 0.15), clamp(f / 1.1, 0.0, 1.0));
    a *= clamp(1.0 - f / ${(PICTURE.end - PICTURE.hold).toFixed(2)}, 0.0, 1.0);
    // the trail shows only while the sparks move
    float moving = 1.0 - hold * (1.0 - smoothstep(${PICTURE.hold.toFixed(2)}, ${(PICTURE.hold + 0.3).toFixed(2)}, t));
    a *= mix(1.0, (1.0 - position.z * 6.0) * 0.55 * moving, trail);
    size *= mix(1.0, 0.7, trail);
    if (info.z > 0.5) {   // glitter round it: brief flashes while it holds
      p = target; size *= 2.0;
      a = 1.4 * pow(max(0.0, sin(uTime * (7.0 + spark.w * 6.0) + spark.w * 80.0)), 24.0) * hold * clamp(1.0 - f, 0.0, 1.0);
      col = vec3(1.0, 0.95, 0.8);
    }
    if (t > ${PICTURE.end.toFixed(2)}) a = 0.0;
  }
  vCol = vec4(col, a);
  gl_Position = worldViewProjection * vec4(p, 1.0);
  gl_PointSize = a <= 0.001 ? 0.0 : max(${PICTURE.minPx.toFixed(1)}, size * projection[1][1] * uHalfH / gl_Position.w);
  if (a <= 0.001) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`;

/** The portrait's spark drawing, made once a page (null: there is no picture). */
let artP: Promise<SparkArt | null> | null = null;
/** The portrait's spark drawing (made once a page; null: there is none). stargaze.ts sizes the picture by it. */
export function loadArt(): Promise<SparkArt | null> {
  return (artP ??= (async () => {
    try {
      const img = new Image();
      img.src = STARGAZE_PICTURE;
      await img.decode();
      const lines = new Image();
      lines.src = STARGAZE_LINES;
      await lines.decode();
      // both whole (her dress too: not cropped), square, the lines at 1024 and the photo at 512
      const pixels = (im: HTMLImageElement, M: number) => {
        const c = document.createElement("canvas");
        c.width = c.height = M;
        const g = c.getContext("2d", { willReadFrequently: true })!;
        const s = Math.min(im.naturalWidth, im.naturalHeight);
        g.drawImage(im, (im.naturalWidth - s) / 2, (im.naturalHeight - s) / 2, s, s, 0, 0, M, M);
        return g.getImageData(0, 0, M, M).data;
      };
      return sparkArt(pixels(lines, 1024), 1024, pixels(img, 512), 512);
    } catch {
      if (import.meta.env.DEV) console.warn(`stargaze: no picture at ${STARGAZE_PICTURE} or ${STARGAZE_LINES}, so no picture firework`);
      return null;
    }
  })());
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);
/** A small seeded random (mulberry32). */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const pointsMesh = (name: string, scene: Scene, n: number, data: Record<string, [Float32Array, number]>, mat: ShaderMaterial) => {
  const m = new Mesh(name, scene);
  for (const [kind, [arr, size]] of Object.entries(data)) m.setVerticesData(kind, arr, false, size);
  const idx = new Uint32Array(n);
  for (let i = 0; i < n; i++) idx[i] = i;
  m.setIndices(idx);
  m.material = mat; m.isPickable = false; m.alwaysSelectAsActiveMesh = true; m.applyFog = false; m.doNotSyncBoundingInfo = true;
  return m;
};
const material = (name: string, scene: Scene, vertexSource: string, attributes: string[], uniforms: string[]) => {
  const mat = new ShaderMaterial(name, scene, { vertexSource, fragmentSource: FRAG },
    { attributes, uniforms: ["worldViewProjection", "projection", ...uniforms], needAlphaBlending: true });
  mat.pointsCloud = true; mat.alphaMode = Constants.ALPHA_ONEONE; mat.disableDepthWrite = true; mat.backFaceCulling = false;
  return mat;
};

/** The view the player looks along (stargaze.ts's): a heading as the player's yaw, a pitch up. */
export interface ShowView { yaw: number; pitch: number }
/** Where things may go (stargaze.ts knows the skyline, the moon and the constellation). Directions are unit vectors
 *  from the eye. */
export interface ShowPlace {
  /** May a shell of radius R (rad) burst at d, its stars seen falling `droop` (rad) under it? (picture: the picture is
   *  up, keep clear of it too) */
  shellOk(d: Vector3, R: number, droop: number, picture: Vector3 | null): boolean;
  /** Where the picture's middle goes, and how tall it is (degrees). */
  picture(): { dir: Vector3; tall: number };
  /** Stop the field's own fireworks (sky.ts) going up; seconds until those already up have faded. */
  hushSky(): number;
  /** Let them go up again. */
  unhushSky(): void;
  /** How many of the field's own shells are up now. */
  skyActive(): number;
}

export function createSkyShow(scene: Scene, view: ShowView, place: ShowPlace) {
  const camera = scene.activeCamera as ArcRotateCamera;
  const engine = scene.getEngine();
  const glow = scene.effectLayers.find((l) => l.getClassName() === "GlowLayer") as { addExcludedMesh(m: Mesh): void } | undefined;
  // ------------------------------------------------ the shells: SHELL.slots at a time, the sparks the same for each
  const per = SHELL.sparks * SHELL.trail + 6, ns = per * SHELL.slots;
  const sPos = new Float32Array(ns * 3), sInfo = new Float32Array(ns * 4), sAux = new Float32Array(ns * 4);
  for (let s = 0, k = 0; s < SHELL.slots; s++) for (let i = 0; i < per; i++, k++) {
    const rocket = i >= SHELL.sparks * SHELL.trail, j = rocket ? i - SHELL.sparks * SHELL.trail : Math.floor(i / SHELL.trail);
    // a star's copies (its trail) share its randoms
    const rs = rng(s * 10007 + j * 31 + (rocket ? 5000 : 0));
    const u = rs() * 2 - 1, ph = rs() * Math.PI * 2, q = Math.sqrt(1 - u * u), r = 0.6 + rs() * 0.4;
    sPos.set([q * Math.cos(ph) * r, u * r, q * Math.sin(ph) * r], k * 3);
    sInfo.set([s, rs(), rocket ? 1 : 0, rocket ? j * 0.03 : (i % SHELL.trail) * 0.06], k * 4);
    sAux.set([(j + rs() * 0.3) / SHELL.sparks, rs(), rs(), rs()], k * 4);
  }
  const shellMat = material("skyshow_shells", scene, SHELL_VS, ["position", "info", "aux"], ["uTime", "uHalfH", "uDist", "uShell", "uCol", "uKind"]);
  const shellMesh = pointsMesh("skyshow_shells", scene, ns, { position: [sPos, 3], info: [sInfo, 4], aux: [sAux, 4] }, shellMat);
  const shellU: number[] = new Array(SHELL.slots * 4).fill(0).map((_, i) => (i % 4 === 3 ? -1000 : 0)), colU: number[] = new Array(SHELL.slots * 4).fill(1);
  const kindU: number[] = new Array(SHELL.slots * 4).fill(0);
  const slotEnd = new Array(SHELL.slots).fill(-1000);   // when each slot's last stars have faded (clock)
  // ------------------------------------------------ the picture, once its drawing is ready
  let pic: { mesh: Mesh; mat: ShaderMaterial; n: number; points: number; copies: number; art: SparkArt } | null = null, disposed = false;
  loadArt().then((art) => {
    if (!art || disposed) return;
    const copies = 1 + Math.max(0, Math.min(PICTURE.trail, Math.floor(PICTURE.points / art.n) - 1)), n = art.n * copies + PICTURE.glitter;
    const pos = new Float32Array(n * 3), spark = new Float32Array(n * 4), info = new Float32Array(n * 4);
    for (let i = 0, k = 0; i < art.n; i++) {
      const u = rand(-1, 1), ph = rand(0, Math.PI * 2), q = Math.sqrt(1 - u * u), r = rand(0.3, 1), seed = Math.random();
      for (let c = 0; c < copies; c++, k++) {
        pos.set([art.xy[i * 2], art.xy[i * 2 + 1], c * 0.045], k * 3);
        spark.set([q * Math.cos(ph) * r, u * r, q * Math.sin(ph) * r, seed], k * 4);
        info.set([art.kind[i], art.w[i], 0, 0], k * 4);
      }
    }
    for (let g = 0, k = art.n * copies; g < PICTURE.glitter; g++, k++) {
      const j = Math.floor(Math.random() * art.n), o = art.step * 4;
      pos.set([art.xy[j * 2] + rand(-o, o), art.xy[j * 2 + 1] + rand(-o, o), 0], k * 3);
      spark.set([rand(-1, 1), rand(-1, 1), rand(-1, 1), Math.random()], k * 4);
      info.set([0, 1, 1, 0], k * 4);
    }
    const mat = material("skyshow_picture", scene, PIC_VS, ["position", "spark", "info"], ["uT", "uTime", "uHalfH", "uDist", "uW", "uSize", "uC", "uR", "uU"]);
    const mesh = pointsMesh("skyshow_picture", scene, n, { position: [pos, 3], spark: [spark, 4], info: [info, 4] }, mat);
    glow?.addExcludedMesh(mesh);
    mesh.isVisible = false;
    pic = { mesh, mat, n: art.n, points: n, copies, art };
    artAt = performance.now() - openedAt;
  });
  glow?.addExcludedMesh(shellMesh);

  // ------------------------------------------------ when and where
  const openedAt = performance.now();
  let artAt = -1;   // ms after opening that the drawing was ready
  let clock = 0, nextShell = 0.6, slot = 0, nextPic = rand(PICTURE.first[0], PICTURE.first[1]);
  let picAt = -1000;   // the picture's burst time (clock)
  const picC = new Vector3(0, 0, 1), picR = new Vector3(1, 0, 0), picU = new Vector3(0, 1, 0);
  let W = 2 * Math.tan((PICTURE.tall * DEG) / 2);
  const shells: { type: string; d: number[]; at: number; x: number; y: number; right: number; up: number; inside: boolean; r: number; droop: number }[] = [];
  let lastType = -1;
  /** regular → draining (no new shells; the field's hushed; waiting for all to fade) → portrait → resume (1 s) → regular */
  let state: "regular" | "draining" | "portrait" | "resume" = "regular", stateUntil = 0;
  const states: { state: string; at: number }[] = [];
  let overlap = 0;   // the most regular shells (ours and the field's) up at once while the portrait was on
  const setState = (st: typeof state, until = 0) => { state = st; stateUntil = until; states.push({ state: st, at: clock }); };
  const launches: { at: number; yaw: number; el: number }[] = [];
  let skipped = 0;
  const cpu: number[] = [];
  const up = Vector3.Up();
  const basis = () => {
    const cp = Math.cos(view.pitch), f = new Vector3(Math.sin(view.yaw) * cp, Math.sin(view.pitch), Math.cos(view.yaw) * cp);
    const r = Vector3.Cross(f, up).normalize(), u = Vector3.Cross(r, f).normalize();
    const P = camera.getProjectionMatrix().m;
    return { f, r, u, tanH: 1 / P[0], tanV: 1 / P[5] };
  };
  const picOn = () => clock - picAt < PICTURE.end + 0.3 && clock - picAt > -PICTURE.rise - 0.1;

  function launchShell() {
    const b = basis(), R = rand(SHELL.radius[0], SHELL.radius[1]) * DEG, tr = Math.tan(R);
    const pc = picOn() ? picC : null;
    let type = Math.floor(Math.random() * (SHELL_TYPES.length - 1));
    if (type >= lastType && lastType >= 0) type++;   // never the same kind twice running
    let d: Vector3 | null = null, at = { x: 0, y: 0 };
    for (let k = 0; k < 30 && !d; k++) {
      // inside the frame with room for the burst, where stargaze.ts allows (over the skyline, off the stars and moon)
      const x = rand(-1, 1) * (b.tanH - tr - 0.04), y = rand(-b.tanV + tr + 0.04, b.tanV - tr - 0.04);
      const c = b.f.add(b.r.scale(x)).add(b.u.scale(y)).normalize();
      if (!place.shellOk(c, R, DROOP[type], pc)) continue;
      d = c; at = { x, y };
    }
    if (!d) { skipped++; return; }
    const s = slot++ % SHELL.slots, ci = Math.floor(Math.random() * PALETTE.length), col = PALETTE[ci], col2 = PALETTE[(ci + 1 + Math.floor(Math.random() * (PALETTE.length - 1))) % PALETTE.length];
    lastType = type;
    const burst = clock + SHELL.rise;
    shellU.splice(s * 4, 4, d.x, d.y, d.z, burst);
    colU.splice(s * 4, 4, col[0], col[1], col[2], R);
    kindU.splice(s * 4, 4, type, col2[0], col2[1], col2[2]);
    slotEnd[s] = burst + LIFE[type] + 0.2;
    shells.push({ type: SHELL_TYPES[type], d: [d.x, d.y, d.z], at: burst, x: at.x, y: at.y, right: Math.atan(at.x) / DEG, up: Math.atan(at.y) / DEG, inside: Math.abs(at.x) + tr < b.tanH && Math.abs(at.y) + tr < b.tanV, r: R / DEG, droop: DROOP[type] / DEG });
    if (shells.length > 200) shells.shift();
  }
  /** Our shells up now (rising, or their stars not yet faded). */
  const activeShells = () => slotEnd.filter((e, i) => clock < e && clock >= shellU[i * 4 + 3] - SHELL.rise - 0.05).length;
  function launchPicture() {
    const { dir: c, tall } = place.picture();
    W = 2 * Math.tan((tall * DEG) / 2);
    picC.copyFrom(c);
    // upright as the view sees it (the view's up, laid on the picture's plane), not leaning with the sky's vertical
    const vu = basis().u;
    picU.copyFrom(vu.subtract(c.scale(Vector3.Dot(vu, c)))).normalize();
    Vector3.CrossToRef(c, picU, picR); picR.normalize();
    picAt = clock + PICTURE.rise;
    launches.push({ at: picAt, yaw: Math.atan2(c.x, c.z) / DEG, el: Math.asin(c.y) / DEG });
  }

  /** Each frame, after the camera is placed (stargaze.ts's tick); `on` once the player is looking up. */
  function update(on: boolean) {
    const t0 = performance.now(), dt = Math.min(0.05, engine.getDeltaTime() / 1000);
    // the eye: where the orbit puts the camera this frame
    const a = camera.alpha, bt = camera.beta, rr = camera.radius, tg = camera.target;
    const eye = new Vector3(tg.x + rr * Math.cos(a) * Math.sin(bt), tg.y + rr * Math.cos(bt), tg.z + rr * Math.sin(a) * Math.sin(bt));
    if (on) {
      clock += dt;
      if (state === "regular") {
        if (clock >= nextShell) { launchShell(); nextShell = clock + rand(SHELL.gap[0], SHELL.gap[1]); }
        if (pic && clock >= nextPic) setState("draining", Math.max(clock + place.hushSky(), ...slotEnd));
      } else if (state === "draining") {
        if (clock >= stateUntil && activeShells() === 0 && place.skyActive() === 0) { launchPicture(); setState("portrait", picAt + PICTURE.end + 0.2); }
      } else if (state === "portrait") {
        overlap = Math.max(overlap, activeShells() + place.skyActive());
        if (clock >= stateUntil) setState("resume", clock + 1);
      } else if (clock >= stateUntil) {
        place.unhushSky();
        setState("regular");
        nextShell = clock; nextPic = clock + rand(PICTURE.every[0], PICTURE.every[1]);
      }
    }
    const halfH = engine.getRenderHeight() / 2;
    shellMesh.position.copyFrom(eye);
    shellMat.setFloat("uTime", clock); shellMat.setFloat("uHalfH", halfH); shellMat.setFloat("uDist", DIST);
    shellMat.setArray4("uShell", shellU); shellMat.setArray4("uCol", colU); shellMat.setArray4("uKind", kindU);
    if (pic) {
      pic.mesh.position.copyFrom(eye);
      pic.mesh.isVisible = picOn();
      const m = pic.mat;
      m.setFloat("uT", clock - picAt); m.setFloat("uTime", clock); m.setFloat("uHalfH", halfH); m.setFloat("uDist", DIST);
      m.setFloat("uW", W); m.setFloat("uSize", W * DIST * pic.art.step * PICTURE.spark);
      m.setVector3("uC", picC); m.setVector3("uR", picR); m.setVector3("uU", picU);
    }
    cpu.push(performance.now() - t0); if (cpu.length > 120) cpu.shift();
  }

  return {
    update,
    dispose() {
      disposed = true;
      shellMesh.dispose(); shellMat.dispose();
      if (pic) { pic.mesh.dispose(); pic.mat.dispose(); }
    },
    /** For tests: the clock, the shells (where on the view, in degrees, and whether inside the frame), the picture. */
    get probe() {
      return {
        clock, state, stateUntil, states: states.slice(), overlap, active: activeShells(), skyActive: place.skyActive(), shells: shells.slice(), skipped, shellPoints: ns, pictureW: W,
        picture: pic ? { artReadyMs: artAt, sparks: pic.n, points: pic.points, copies: pic.copies, step: pic.art.step, box: pic.art.box, launches: launches.slice(), next: nextPic, t: clock - picAt, visible: pic.mesh.isVisible,
          frame: { c: picC.asArray(), r: picR.asArray(), u: picU.asArray(), W, dist: DIST } } : null,
        cpuMs: cpu.reduce((s, v) => s + v, 0) / Math.max(1, cpu.length),
      };
    },
    /** For tests: launch the picture now, or freeze its timeline at t (s after the burst; null to let it run). */
    testPicture(t?: number) { if (t === undefined) { if (pic) launchPicture(); } else { picAt = clock - t; } },
    /** For tests: start draining for the portrait now (as its time had come). */
    testPortraitNow() { nextPic = clock; },
    get meshes() { return [shellMesh, pic?.mesh ?? null]; },
    /** For tests: the drawing (its sparks on the picture). */
    get art() { return pic?.art ?? null; },
  };
}
