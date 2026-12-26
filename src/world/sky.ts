// Night sky over the field: a faint star field, two constellations (Taurus left of the bridge tower, Virgo right of it),
// the moon with its light on the scene and its glitter on the river, and the odd shooting star with a fading trail.
// The camera only sees a thin band of sky above the tree line, so both figures keep their real star positions (right
// ascension / declination, flat projection) but are scaled down to fit that band.
import type { Scene } from "@babylonjs/core/scene";
import type { Camera } from "@babylonjs/core/Cameras/camera";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { CreateLineSystem } from "@babylonjs/core/Meshes/Builders/linesBuilder";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { Constants } from "@babylonjs/core/Engines/constants";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { Vector2, Vector3, Vector4 } from "@babylonjs/core/Maths/math.vector";
import { GlowLayer } from "@babylonjs/core/Layers/glowLayer";
import { DirectionalLight } from "@babylonjs/core/Lights/directionalLight";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";

type Star = [name: string, raDeg: number, decDeg: number, mag: number];
interface Constellation { stars: Star[]; lines: [string, string][]; tint?: Record<string, [number, number, number]> }

const h = (hh: number, mm: number) => (hh + mm / 60) * 15;   // right ascension h:m → degrees

const TAURUS: Constellation = {
  stars: [
    ["aldebaran", h(4, 35.9), 16.51, 0.85], ["elnath", h(5, 26.3), 28.61, 1.65], ["zeta", h(5, 37.6), 21.14, 3.0],
    ["theta2", h(4, 28.7), 15.87, 3.4], ["gamma", h(4, 19.8), 15.63, 3.65], ["delta1", h(4, 22.9), 17.54, 3.76],
    ["epsilon", h(4, 28.6), 19.18, 3.5], ["lambda", h(4, 0.7), 12.49, 3.4], ["omicron", h(3, 24.8), 9.03, 3.6],
    ["xi", h(3, 27.2), 9.73, 3.7],
    // the Pleiades: a tight knot of blue stars
    ["alcyone", 56.87, 24.11, 2.9], ["atlas", 57.29, 24.05, 3.6], ["electra", 56.22, 24.11, 3.7], ["maia", 56.46, 24.37, 3.9],
    ["merope", 56.58, 23.95, 4.2], ["taygeta", 56.30, 24.47, 4.3], ["pleione", 57.30, 24.14, 5.0],
  ],
  lines: [["elnath", "epsilon"], ["epsilon", "delta1"], ["delta1", "gamma"], ["zeta", "aldebaran"], ["aldebaran", "theta2"],
    ["theta2", "gamma"], ["gamma", "lambda"], ["lambda", "omicron"], ["omicron", "xi"]],
  tint: { aldebaran: [1, 0.72, 0.45], alcyone: [0.7, 0.82, 1], atlas: [0.7, 0.82, 1], electra: [0.7, 0.82, 1], maia: [0.7, 0.82, 1],
    merope: [0.7, 0.82, 1], taygeta: [0.7, 0.82, 1], pleione: [0.7, 0.82, 1] },
};

const VIRGO: Constellation = {
  stars: [
    ["spica", h(13, 25.2), -11.16, 0.97], ["porrima", h(12, 41.7), -1.45, 2.7], ["vindemiatrix", h(13, 2.2), 10.96, 2.8],
    ["heze", h(13, 34.7), -0.6, 3.4], ["delta", h(12, 55.6), 3.4, 3.4], ["zavijava", h(11, 50.7), 1.76, 3.6],
    ["zaniah", h(12, 19.9), -0.67, 3.9], ["syrma", h(14, 16.0), -6.0, 4.1], ["mu", h(14, 43.1), -5.66, 3.9],
    ["109", h(14, 46.3), 1.89, 3.7], ["tau", h(14, 1.6), 1.54, 4.2], ["omicron", h(12, 5.2), 8.73, 4.1], ["nu", h(11, 45.9), 6.53, 4.0],
  ],
  lines: [["nu", "zavijava"], ["nu", "omicron"], ["zavijava", "zaniah"], ["zaniah", "porrima"], ["porrima", "delta"],
    ["delta", "vindemiatrix"], ["porrima", "spica"], ["delta", "heze"], ["heze", "spica"], ["heze", "tau"], ["tau", "109"],
    ["heze", "syrma"], ["syrma", "mu"]],
  tint: { spica: [0.72, 0.84, 1] },
};

const RADIUS = 250;          // metres from the camera target: past the trees and bridge, inside the camera's far plane
const PLEIADES = new Set(["alcyone", "atlas", "electra", "maia", "merope", "taygeta", "pleione"]);

/** Where things sit in the sky, per screen shape (a portrait phone sees ±14° of sky, a desktop ±39°). Azimuth in degrees
 *  from −z toward +x, elevation in degrees above the horizon; scale = sky degrees per real degree of a constellation. */
const LAYOUT = {
  desktop: { scale: 0.2, el: 3.0, taurus: -16, virgo: 17.5, virgoEl: 0, moon: { az: 29, el: 3.7, size: 2.4 }, heart: { az: -4.25, el: 6.5, width: 8 },
    meteors: { az: [-20, 34], el: [5.5, 8], angle: [18, 40], speed: [16, 26], trail: [3.5, 6.5], dur: [0.55, 1.05], lowRight: [18, 4.9] } },
  // phone: the band of sky under the field panel is only ~4° tall, so meteors start low and fly flatter
  phone: { scale: 0.18, el: 2.7, taurus: -7.6, virgo: 9.3, virgoEl: 0.2, moon: { az: -0.6, el: 10.2, size: 2.0 }, heart: { az: 0.85, el: 0.5, width: 4.4 },
    meteors: { az: [-8, 8], el: [3.4, 4.1], angle: [12, 22], speed: [16, 21], trail: [3.5, 5], dur: [0.55, 0.9], lowRight: [90, 90] } },
};

const starVertex = `
precision highp float;
attribute vec3 position;
attribute vec2 uv;
attribute vec4 color;            // rgb tint × brightness, a = twinkle phase
uniform mat4 viewProjection;
uniform vec3 uShift;              // the sky follows the camera target when the player walks
varying vec2 vUV;
varying vec4 vColor;
void main() { vUV = uv * 2.0 - 1.0; vColor = color; gl_Position = viewProjection * vec4(position + uShift, 1.0); }`;
const starFragment = `
precision highp float;
uniform float uTime;
varying vec2 vUV;
varying vec4 vColor;
void main() {
  float r2 = dot(vUV, vUV);
  float core = exp(-r2 * 18.0), halo = exp(-r2 * 4.0) * 0.35;
  float twinkle = 0.82 + 0.18 * sin(uTime * (1.3 + fract(vColor.a * 7.3)) + vColor.a * 6.2831853);
  gl_FragColor = vec4(vColor.rgb * (core + halo) * twinkle, 1.0);
}`;

// the moon: a lit disc with soft maria and a faint limb, inside a wide halo (the quad is 7 moon diameters across)
const moonFragment = `
precision highp float;
uniform vec2 uFade;                         // below the moon: the halo is gone at uFade.x and whole from uFade.y (moon radii)
uniform float uAlpha;                       // faded out while it moves (setMoon)
varying vec2 vUV;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
void main() {
  vec2 p = vUV * 7.0;                       // moon radius = 1, y up the sky
  float r = length(p);
  float disc = 1.0 - smoothstep(0.96, 1.02, r);
  float maria = smoothstep(0.45, 0.75, 0.6 * noise(p * 1.7 + 3.0) + 0.4 * noise(p * 4.1));
  vec3 face = vec3(1.0, 0.97, 0.88) * (1.0 - 0.28 * maria) * (1.0 - 0.18 * r * r);
  float halo = (exp(-max(r - 1.0, 0.0) * 1.1) * 0.22 + exp(-max(r - 1.0, 0.0) * 0.35) * 0.06) * (1.0 - smoothstep(5.0, 6.8, r));
  halo *= smoothstep(uFade.x, uFade.y, p.y);
  gl_FragColor = vec4((face * disc * 1.15 + vec3(0.75, 0.82, 1.0) * halo * (1.0 - disc)) * uAlpha, 1.0);
}`;

// the moon's glitter path on the river: broken horizontal streaks that drift, brightest in the middle of the path
const glintFragment = `
precision highp float;
uniform float uTime;
varying vec2 vUV;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
void main() {
  float across = exp(-vUV.x * vUV.x * 3.5);                     // vUV.x: −1 … 1 across the path
  float along = smoothstep(-1.0, -0.6, vUV.y) * (1.0 - smoothstep(0.6, 1.0, vUV.y));
  float streak = noise(vec2(vUV.x * 3.0 + uTime * 0.35, vUV.y * 26.0 - uTime * 0.6));
  streak = smoothstep(0.55, 0.9, streak) * (0.6 + 0.4 * sin(uTime * 2.3 + vUV.y * 40.0));
  // the bands broken into glints of uneven length (a finer noise on the same rows), stronger in clusters, with short
  // sparkles between them, so they never run as long parallel bars across the path
  float cluster = noise(vec2(vUV.x * 2.0 + 7.0, vUV.y * 5.0 - uTime * 0.15));
  streak *= smoothstep(0.3, 0.7, noise(vec2(vUV.x * 11.0 - uTime * 0.2, vUV.y * 26.0 - uTime * 0.6 + 3.1))) * (0.4 + 0.8 * cluster);
  streak += smoothstep(0.86, 0.97, noise(vec2(vUV.x * 24.0 + uTime * 0.5, vUV.y * 70.0 - uTime * 1.3))) * cluster;
  gl_FragColor = vec4(vec3(0.85, 0.9, 1.0) * streak * across * along * 0.55, 1.0);
}`;

// shooting stars: one stretched quad each, bright head at uv.x = 1 fading to nothing at the tail
const meteorVertex = `
precision highp float;
attribute vec3 position;
attribute vec2 uv;
attribute vec4 color;            // a = this meteor's brightness (0 when idle)
uniform mat4 viewProjection;
uniform vec3 uShift;              // the sky follows the camera target when the player walks
varying vec2 vUV;
varying float vLife;
void main() { vUV = uv; vLife = color.a; gl_Position = viewProjection * vec4(position + uShift, 1.0); }`;
const meteorFragment = `
precision highp float;
varying vec2 vUV;
varying float vLife;
void main() {
  float u = vUV.x, v = (vUV.y - 0.5) * 2.0;
  float width = mix(0.15, 1.0, u);                                // the trail thins toward its end
  float core = exp(-v * v / (width * width) * 6.0);
  float tail = pow(u, 2.2);
  float head = exp(-pow((1.0 - u) * 14.0, 2.0)) * exp(-v * v * 3.0);
  vec3 c = mix(vec3(0.55, 0.7, 1.0), vec3(1.0, 0.97, 0.9), u);
  gl_FragColor = vec4(c * (core * tail * 0.9 + head * 1.4) * vLife, 1.0);
}`;
const quadVertex = `
precision highp float;
attribute vec3 position;
attribute vec2 uv;
uniform mat4 viewProjection;
uniform vec3 uShift;              // the sky follows the camera target when the player walks
varying vec2 vUV;
void main() { vUV = uv * 2.0 - 1.0; gl_Position = viewProjection * vec4(position + uShift, 1.0); }`;

// fireworks over the river for Tết: several shells at once, each launched from behind the far bank on its own beat,
// bursting into its shape (a big heart in the middle, peonies, rings, gold willows, stars, palms, crackle), in lucky
// red, gold, blossom pink... each burst a new colour and a slightly different place. Positions are in degrees of sky
// on one plane far behind the bridge (the bridge, trees and skyline stand in front of them).
const heartVertex = `
precision highp float;
attribute vec3 position;          // the fireworks plane's origin (same for every particle)
attribute vec2 uv;                // quad corner
attribute vec4 aData;             // offset x, y from the burst centre (deg), size (deg), kind
attribute vec4 color;             // rgb (the heart's and the willow's own), a = phase / a trail spark's lag
attribute vec4 aShell;            // period (s), time offset (s), type, launch depth below the burst (deg)
attribute vec4 aAt;               // burst centre x, y (deg), seed, -
uniform mat4 viewProjection;
uniform vec3 uShift;              // the sky follows the camera target when the player walks
uniform vec3 uRight;              // metres per degree along the plane's x
uniform vec3 uUp;
uniform float uTime;
// the heart moved (A13, the view from the hill: setHeart): w of the way to a centre uHeartAt from the plane's origin,
// along uHeartRight / uHeartUp (metres per degree there), k times its size about its own centre uHeartC (deg)
uniform vec4 uHeart;              // w, k, uHeartC.x, uHeartC.y
uniform vec3 uHeartAt;
uniform vec3 uHeartRight;
uniform vec3 uHeartUp;
// hushed (A13: setFireworks): no shell whose cycle starts in [x, y) (the others) or [z, w) (the heart) goes up
uniform vec4 uHush;
varying vec2 vUV;
varying vec3 vColor;
varying float vAlpha;
// types: 0 heart, 1 peony, 2 ring, 3 gold willow, 4 star, 5 palm, 6 crackle, 7 two-colour peony
// kinds: 0 star of the burst, 1 its inner (second colour), 2 glitter falling off the heart, 3 rocket, 4 rocket trail,
// 5 burst flash, 6 a spark trailing behind a star (its lag in color.a)
const float RISE = 1.35;
float hash(float n) { return fract(sin(n * 12.9898 + 4.1414) * 43758.5453); }
vec3 palette(float h) {
  if (h < 0.24) return vec3(1.0, 0.16, 0.12);       // lucky red
  if (h < 0.44) return vec3(1.0, 0.74, 0.25);       // gold
  if (h < 0.58) return vec3(1.0, 0.42, 0.68);       // peach-blossom pink
  if (h < 0.7) return vec3(1.0, 0.9, 0.5);          // apricot yellow
  if (h < 0.8) return vec3(0.45, 1.0, 0.55);        // jade
  if (h < 0.9) return vec3(0.55, 0.78, 1.0);        // ice blue
  return vec3(0.85, 0.55, 1.0);                     // violet
}
// per type: how fast the stars fly out, gravity (deg/s²), life (s)
vec3 feel(float t) {
  if (t < 1.5) return vec3(4.0, 0.12, 2.4);
  if (t < 2.5) return vec3(5.0, 0.07, 2.2);
  if (t < 3.5) return vec3(2.2, 0.34, 4.2);
  if (t < 4.5) return vec3(5.5, 0.05, 2.9);
  if (t < 5.5) return vec3(3.0, 0.24, 2.7);
  if (t < 6.5) return vec3(4.0, 0.1, 2.6);
  return vec3(4.0, 0.12, 2.5);
}
void main() {
  float T = uTime + aShell.y, n = floor(T / aShell.x), c = T - n * aShell.x, e = c - RISE;
  float type = aShell.z, kind = aData.w, ph = color.a, seed = n * 7.31 + aAt.z;
  vec2 centre = aAt.xy + (vec2(hash(seed), hash(seed + 1.7)) - 0.5) * (type < 0.5 ? vec2(1.0, 0.4) : vec2(2.0, 1.0));
  vec3 c1 = palette(hash(seed + 3.1)), c2 = palette(hash(seed + 5.9));
  float launch = centre.y - aShell.w;
  vec2 xy = aData.xy;
  float alpha = 0.0, size = aData.z * 2.4;
  vec3 col = color.rgb;
  if (kind > 5.5 || kind < 1.5) {
    if (type < 0.5) {                     // the heart: out from the centre, a slight overshoot, then it hangs and droops
      if (e > 0.0) {
        float m3 = mod(n, 3.0);
        vec3 tint = m3 < 1.0 ? vec3(1.0) : m3 < 2.0 ? vec3(1.0, 0.72, 0.5) : vec3(1.05, 0.6, 0.45);
        float s = 1.0 - exp(-e * 5.5) * cos(e * 3.0);
        xy = centre + aData.xy * s * (kind > 0.5 ? 0.9 : 1.0);
        float sag = max(e - 1.0, 0.0);
        xy.y -= 0.16 * sag * sag;
        float fade = 1.0 - smoothstep(2.8 + ph * 0.6, 4.8 + ph * 0.5, e);
        float twinkle = 0.75 + 0.25 * sin(uTime * (9.0 + ph * 8.0) + ph * 30.0);
        alpha = (1.0 + 0.9 * exp(-e * 3.0)) * fade * mix(1.0, twinkle, smoothstep(1.5, 2.8, e)) * (kind > 0.5 ? 0.55 : 1.0);
        col = mix(vec3(1.0, 0.95, 0.9), col * tint, smoothstep(0.0, 0.45, e));
        size *= 1.0 + 0.6 * exp(-e * 4.0);
      }
    } else {                              // the other shells: stars fly out, slow down, fall and fade
      float lag = kind > 5.5 ? ph * 0.45 : 0.0, t = e - lag;
      vec3 f = feel(type);
      if (t > 0.0) {
        float s = 1.0 - exp(-t * f.x);
        xy = centre + aData.xy * s;
        xy.y -= f.y * t * t;
        float fade = 1.0 - smoothstep(f.z * 0.55, f.z, t + hash(ph * 91.0) * 0.4);
        alpha = (1.0 + 0.8 * exp(-t * 3.0)) * fade;
        vec3 fc = type > 2.5 && type < 3.5 ? col : kind > 0.5 && kind < 1.5 ? c2 : c1;
        col = mix(vec3(1.0, 0.95, 0.88), fc, smoothstep(0.0, 0.35, t));
        if (type > 3.5 && type < 4.5) alpha *= mix(1.0, 0.6 + 0.4 * sin(uTime * 14.0 + ph * 40.0), smoothstep(1.0, 1.8, t));
        if (type > 5.5 && type < 6.5 && t > 1.1) {   // crackle: the stars burst into flickering gold pops
          alpha *= step(0.5, hash(floor(uTime * 16.0) + ph * 91.0)) * 1.8;
          col = vec3(1.0, 0.88, 0.6);
        }
        if (kind > 5.5) { alpha *= (1.0 - ph) * 0.6; size *= 0.75; }
        size *= 1.0 + 0.5 * exp(-t * 4.0);
      }
    }
  } else if (kind > 4.5) {                // flash at the burst
    xy = centre; alpha = e > 0.0 ? exp(-e * 7.0) * 1.4 : 0.0; col = mix(vec3(1.0), c1, 0.25);
  } else if (kind > 3.5) {                // trail behind the rocket
    float t = c - aData.x, s = clamp(t / RISE, 0.0, 1.0);
    xy = vec2(centre.x + sin(s * 9.0 + aAt.z) * 0.05 * (1.0 - s), mix(launch, centre.y, 1.0 - (1.0 - s) * (1.0 - s)));
    xy += vec2(sin(ph * 40.0 + uTime * 20.0) * 0.03, -0.04);
    alpha = (t > 0.0 && c < RISE + 0.05) ? (1.0 - aData.x / 0.42) * (0.55 + 0.45 * sin(uTime * 37.0 + ph * 20.0)) : 0.0;
    col = vec3(1.0, 0.78, 0.5);
  } else if (kind > 2.5) {                // the rocket
    float s = clamp(c / RISE, 0.0, 1.0);
    xy = vec2(centre.x + sin(s * 9.0 + aAt.z) * 0.05 * (1.0 - s), mix(launch, centre.y, 1.0 - (1.0 - s) * (1.0 - s)));
    alpha = c < RISE ? 1.2 : 0.0; col = vec3(1.0, 0.9, 0.7);
  } else {                                // glitter dropping off the heart as it fades
    float t = e - 2.5 - ph * 1.4;
    xy = centre + aData.xy + vec2(sin(t * 3.0 + ph * 9.0) * 0.08, -t * 0.55 - t * t * 0.2);
    alpha = t > 0.0 && t < 1.8 ? sin(3.14159 * t / 1.8) * (0.6 + 0.4 * sin(uTime * 23.0 + ph * 50.0)) : 0.0;
  }
  vec2 hush = type < 0.5 ? uHush.zw : uHush.xy;
  float started = uTime - c;
  if (started >= hush.x && started < hush.y) alpha = 0.0;
  vUV = uv * 2.0 - 1.0; vColor = col; vAlpha = alpha;
  vec3 pos = position + uRight * (xy.x + (uv.x - 0.5) * size) + uUp * (xy.y + (uv.y - 0.5) * size);
  if (type < 0.5 && uHeart.x > 0.0) {
    vec2 q = (xy - uHeart.zw + (uv - 0.5) * size) * uHeart.y;
    pos = mix(pos, position + uHeartAt + uHeartRight * q.x + uHeartUp * q.y, uHeart.x);
  }
  gl_Position = viewProjection * vec4(pos + uShift, 1.0);
}`;
const heartFragment = `
precision highp float;
varying vec2 vUV;
varying vec3 vColor;
varying float vAlpha;
void main() {
  float r2 = dot(vUV, vUV);
  float core = exp(-r2 * 16.0), halo = exp(-r2 * 3.5) * 0.4;
  vec3 c = mix(vColor, vec3(1.0), core * 0.35);
  // laid over the picture, not only added to it: added to a light evening sky every colour would turn white
  float a = clamp((core * 1.5 + halo) * vAlpha, 0.0, 1.0);
  gl_FragColor = vec4(c * c * (core * 3.2 + halo * 1.6) * vAlpha, a);
}`;

/** Unit direction for azimuth (degrees from −z toward +x) and elevation (degrees above the horizon). */
function dir(az: number, el: number) {
  const a = (az * Math.PI) / 180, e = (el * Math.PI) / 180;
  return new Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e));
}

function additive(scene: Scene, name: string, vertexSource: string, fragmentSource: string, attributes: string[], uniforms: string[]) {
  const m = new ShaderMaterial(name, scene, { vertexSource, fragmentSource }, { attributes, uniforms: ["viewProjection", "uShift", ...uniforms], needAlphaBlending: true });
  m.setVector3("uShift", Vector3.Zero());
  m.alphaMode = Constants.ALPHA_ADD;
  m.disableDepthWrite = true;
  m.backFaceCulling = false;
  return m;
}
function skyMesh(scene: Scene, name: string, data: { positions: number[]; uvs: number[]; colors?: number[]; indices: number[] }, mat: ShaderMaterial) {
  const mesh = new Mesh(name, scene);
  const vd = new VertexData();
  vd.positions = data.positions; vd.uvs = data.uvs; vd.indices = data.indices;
  if (data.colors) vd.colors = data.colors;
  vd.applyToMesh(mesh, true);
  mesh.material = mat;
  mesh.isPickable = false;
  mesh.applyFog = false;
  mesh.alwaysSelectAsActiveMesh = true;
  return mesh;
}

export type Sky = ReturnType<typeof createSky>;
export function createSky(scene: Scene, camera: Camera & { target?: Vector3 }) {
  const engine = scene.getEngine();
  const L = engine.getRenderWidth() < engine.getRenderHeight() ? LAYOUT.phone : LAYOUT.desktop;
  const origin = camera.target?.clone() ?? Vector3.Zero();
  const at = (az: number, el: number, r = RADIUS) => origin.add(dir(az, el).scale(r));
  /** right and up vectors of the sky's tangent plane at a point, in metres per degree */
  const frame = (az: number, el: number, r = RADIUS) => {
    const n = dir(az, el), right = Vector3.Cross(Vector3.Up(), n).normalize(), up = Vector3.Cross(n, right);
    const k = (Math.PI / 180) * r;
    return { right: right.scale(k), up: up.scale(k) };
  };

  // ------------------------------------------------------------ stars and constellations
  const positions: number[] = [], uvs: number[] = [], colors: number[] = [], indices: number[] = [];
  const addStar = (az: number, el: number, size: number, rgb: [number, number, number], phase: number) => {
    const c = at(az, el), { right, up } = frame(az, el);
    const base = positions.length / 3;
    for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
      const p = c.add(right.scale((u - 0.5) * size)).add(up.scale((v - 0.5) * size));
      positions.push(p.x, p.y, p.z); uvs.push(u, v); colors.push(rgb[0], rgb[1], rgb[2], phase);
    }
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };

  // background: dim scattered stars, fainter toward the horizon haze
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 520; i++) {
    const az = -80 + rand() * 160, el = 0.5 + Math.pow(rand(), 1.6) * 40;
    const b = (0.12 + rand() * 0.3) * Math.min(1, 0.35 + el / 6);
    const warm = rand();
    addStar(az, el, 0.22 + rand() * 0.18, [b * (0.85 + 0.15 * warm), b * 0.92, b * (1.05 - 0.15 * warm)], rand());
  }
  // the high sky, seen only when the camera looks up (A13, stargazing from the hill's bench): stars on up to 85°, a few
  // brighter ones among them; their own seed, so everything placed after this keeps its random numbers
  let seedUp = 11;
  const randUp = () => ((seedUp = (seedUp * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 300; i++) {
    const az = -75 + randUp() * 150, el = 28 + randUp() * 57, b = 0.14 + randUp() * 0.3 + (randUp() < 0.08 ? 0.4 : 0), warm = randUp();
    addStar(az, el, 0.22 + randUp() * 0.2, [b * (0.85 + 0.15 * warm), b * 0.92, b * (1.05 - 0.15 * warm)], randUp());
  }

  const lineSets: Vector3[][] = [];
  /** The constellations' own stars and lines as placed at home (A13's setConstellations moves and enlarges them). */
  type Placed = { centre: [number, number]; stars: { v: number; az: number; el: number; size: number; rgb: [number, number, number]; phase: number }[]; lines: { i: number; a: [number, number]; b: [number, number] }[]; span: [number, number] };
  const placed: Placed[] = [];
  const place = (con: Constellation, azCenter: number, elCenter: number) => {
    const rec: Placed = { centre: [azCenter, elCenter], stars: [], lines: [], span: [0, 0] };
    placed.push(rec);
    const ras = con.stars.map((s) => s[1]), decs = con.stars.map((s) => s[2]);
    const ra0 = (Math.min(...ras) + Math.max(...ras)) / 2, dec0 = (Math.min(...decs) + Math.max(...decs)) / 2;
    const cos0 = Math.cos((dec0 * Math.PI) / 180);
    // the Pleiades are a knot 1° across: spread them out (about their middle) so they read as a cluster, not one blob
    const cl = con.stars.filter((s) => PLEIADES.has(s[0]));
    const clRa = cl.reduce((a, s) => a + s[1], 0) / Math.max(1, cl.length), clDec = cl.reduce((a, s) => a + s[2], 0) / Math.max(1, cl.length);
    const pos = new Map<string, [number, number]>();
    for (const [name, ra0Star, dec0Star, mag] of con.stars) {
      const inCluster = PLEIADES.has(name);
      const ra = inCluster ? clRa + (ra0Star - clRa) * 3.8 : ra0Star, dec = inCluster ? clDec + (dec0Star - clDec) * 3.8 : dec0Star;
      // seen from the ground facing the sky, east (higher right ascension) is on the left
      const az = azCenter - (ra - ra0) * cos0 * L.scale, el = elCenter + (dec - dec0) * L.scale;
      pos.set(name, [az, el]);
      const bright = Math.min(1.6, 0.45 + (4.5 - mag) * 0.3) * (inCluster ? 0.75 : 1);
      const tint = con.tint?.[name] ?? [0.92, 0.94, 1];
      const size = inCluster ? Math.min(0.36, 0.28 + (4.5 - mag) * 0.04) : 0.5 + (4.5 - mag) * 0.17;
      rec.stars.push({ v: positions.length / 3, az, el, size, rgb: [tint[0] * bright, tint[1] * bright, tint[2] * bright], phase: (ra0Star * 13.7) % 1 });
      addStar(az, el, size, [tint[0] * bright, tint[1] * bright, tint[2] * bright], (ra0Star * 13.7) % 1);
    }
    rec.span = [Math.max(...rec.stars.map((q) => q.az)) - Math.min(...rec.stars.map((q) => q.az)), Math.max(...rec.stars.map((q) => q.el)) - Math.min(...rec.stars.map((q) => q.el))];
    for (const [a, b] of con.lines) {
      const [az1, el1] = pos.get(a)!, [az2, el2] = pos.get(b)!;
      // stop each line just short of its stars so the stars stay round points
      const len = Math.hypot(az2 - az1, el2 - el1), t = Math.min(0.4, 0.16 / len);
      rec.lines.push({ i: lineSets.length, a: [az1 + (az2 - az1) * t, el1 + (el2 - el1) * t], b: [az2 - (az2 - az1) * t, el2 - (el2 - el1) * t] });
      lineSets.push([at(az1 + (az2 - az1) * t, el1 + (el2 - el1) * t, RADIUS - 1), at(az2 - (az2 - az1) * t, el2 - (el2 - el1) * t, RADIUS - 1)]);
    }
  };
  place(TAURUS, L.taurus, L.el);
  place(VIRGO, L.virgo, L.el + L.virgoEl);

  const starMat = additive(scene, "skyStars", starVertex, starFragment, ["position", "uv", "color"], ["uTime"]);
  const stars = skyMesh(scene, "sky_stars", { positions, uvs, colors, indices }, starMat);
  const lines = CreateLineSystem("sky_lines", { lines: lineSets, useVertexAlpha: true, updatable: true,
    colors: lineSets.map(() => [new Color4(0.62, 0.72, 0.95, 0.28), new Color4(0.62, 0.72, 0.95, 0.28)]) }, scene);
  lines.color = new Color3(1, 1, 1);
  lines.isPickable = false; lines.applyFog = false; lines.alwaysSelectAsActiveMesh = true;

  // ------------------------------------------------------------ fireworks
  // one plane 120 m out, far behind the bridge: the rockets rise from behind the far bank and the trees, bridge and
  // skyline stand in front of the bursts
  camera.getViewMatrix(true);
  const eye = camera.globalPosition.clone(), Hh = L.heart, HD = 120;
  const hc = eye.add(dir(Hh.az, 0).scale(HD)), hf = frame(Hh.az, 0, HD);
  const hp: number[] = [], huv: number[] = [], hdata: number[] = [], hcol: number[] = [], hshell: number[] = [], hat: number[] = [], hidx: number[] = [];
  type Shell = { period: number; offset: number; type: number; depth: number; x: number; y: number; seed: number };
  const spark = (sh: Shell, x: number, y: number, size: number, kind: number, rgb: number[], phase: number) => {
    const b = hp.length / 3;
    for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
      hp.push(hc.x, hc.y, hc.z); huv.push(u, v); hdata.push(x, y, size, kind); hcol.push(rgb[0], rgb[1], rgb[2], phase);
      hshell.push(sh.period, sh.offset, sh.type, sh.depth); hat.push(sh.x, sh.y, sh.seed, 0);
    }
    hidx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  };
  const rocket = (sh: Shell, w: number) => {
    for (let i = 0; i < 16; i++) spark(sh, (i / 16) * 0.4, 0, w * (0.05 - i * 0.002), 4, [1, 1, 1], rand());   // trail (x = lag)
    spark(sh, 0, 0, w * 0.07, 3, [1, 1, 1], 0);      // rocket
    spark(sh, 0, 0, w * 0.9, 5, [1, 1, 1], 0);       // burst flash
  };
  const WHITE = [1, 1, 1], GOLD = [1, 0.72, 0.28];
  // the heart, bigger than before: its outline, a few stars inside, glitter dropping off as it fades
  const cycles: { period: number; offset: number; type: number }[] = [];   // every shell's timing (A13 hushes them)
  const heartShell = (x: number, y: number, width: number, period: number, offset: number) => {
    const sh: Shell = { period, offset, type: 0, depth: y + 1.5, x, y, seed: 0.37 }, hs = width / 32;
    cycles.push({ period, offset, type: 0 });
    const pt = (t: number) => [16 * Math.sin(t) ** 3 * hs, (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t) + 2.5) * hs - 2.5 * hs];
    const rose = [1.0, 0.3, 0.42], blush = [1.0, 0.55, 0.66];
    for (let i = 0; i < 150; i++) { const t = (i / 150) * Math.PI * 2 + (rand() - 0.5) * 0.03, [px, py] = pt(t); spark(sh, px, py, width * (0.05 + rand() * 0.035), 0, rand() < 0.3 ? blush : rose, rand()); }
    for (let i = 0; i < 60; i++) { const t = rand() * Math.PI * 2, k = Math.sqrt(rand()) * 0.85, [px, py] = pt(t); spark(sh, px * k, py * k, width * (0.03 + rand() * 0.025), 1, [0.95, 0.3, 0.45], rand()); }
    for (let i = 0; i < 40; i++) { const [px, py] = pt(rand() * Math.PI * 2); spark(sh, px, py, width * 0.04, 2, blush, rand()); }
    rocket(sh, width);
  };
  // the other shells: R = burst radius (deg)
  const shell = (type: number, x: number, y: number, R: number, period: number, offset: number) => {
    const sh: Shell = { period, offset, type, depth: y + 1.5, x, y, seed: rand() * 50 }, w = R * 2;
    cycles.push({ period, offset, type });
    const ball = (k: number, kind: number, scale = 1, rgb = WHITE, size = 0.06) => {
      for (let i = 0; i < k; i++) {
        const a = rand() * Math.PI * 2, z = rand() * 2 - 1, r = R * scale * Math.sqrt(1 - z * z) * (0.9 + rand() * 0.1);
        spark(sh, Math.cos(a) * r, Math.sin(a) * r, w * size * (0.8 + rand() * 0.4), kind, rgb, rand());
      }
    };
    if (type === 1) ball(110, 0);
    if (type === 2) {   // a tilted ring and a small core
      const tilt = rand() * Math.PI, sq = 0.35 + rand() * 0.3;
      for (let i = 0; i < 80; i++) { const a = (i / 80) * Math.PI * 2, u = Math.cos(a) * R, v = Math.sin(a) * R * sq; spark(sh, u * Math.cos(tilt) - v * Math.sin(tilt), u * Math.sin(tilt) + v * Math.cos(tilt), w * 0.055, 0, WHITE, rand()); }
      ball(18, 1, 0.3);
    }
    if (type === 3) {   // gold willow: long drooping trails
      for (let i = 0; i < 60; i++) {
        const a = rand() * Math.PI * 2, z = rand() * 2 - 1, r = R * Math.sqrt(1 - z * z), x0 = Math.cos(a) * r, y0 = Math.sin(a) * r;
        spark(sh, x0, y0, w * 0.05, 0, GOLD, rand());
        for (let k = 1; k <= 3; k++) spark(sh, x0, y0, w * 0.045, 6, GOLD, k / 4);
      }
    }
    if (type === 4) {   // a five-pointed star (Tết's sao), outline and a filled core
      const tip = (k: number) => { const a = Math.PI / 2 + (k * Math.PI) / 5; return [Math.cos(a) * (k % 2 ? R * 0.42 : R), Math.sin(a) * (k % 2 ? R * 0.42 : R)]; };
      for (let k = 0; k < 10; k++) {
        const [ax, ay] = tip(k), [bx, by] = tip(k + 1);
        for (let i = 0; i < 12; i++) { const t = i / 12; spark(sh, ax + (bx - ax) * t, ay + (by - ay) * t, w * 0.05, 0, WHITE, rand()); }
      }
      ball(20, 1, 0.35);
    }
    if (type === 5) {   // palm: a few thick comets with trails
      for (let k = 0; k < 9; k++) {
        const a = (k / 9) * Math.PI * 2 + rand() * 0.2, x0 = Math.cos(a) * R, y0 = Math.sin(a) * R * 0.85 + R * 0.15;
        spark(sh, x0, y0, w * 0.1, 0, WHITE, rand());
        for (let i = 1; i <= 8; i++) spark(sh, x0, y0, w * 0.08, 6, WHITE, i / 9);
      }
    }
    if (type === 6) ball(90, 0);
    if (type === 7) { ball(80, 0); ball(45, 1, 0.55); }
    rocket(sh, w);
  };
  // desktop: a wide sky over the river, eight shells, high enough to clear the village and stand before the hills; phone: a narrow band, five
  const wide = L === LAYOUT.desktop;
  heartShell(0, Hh.el + Hh.width * 0.53, Hh.width, 9, 0);   // its bottom tip at Hh.el
  const SHELLS: [number, number, number, number, number, number][] = wide
    ? [[4, -20, 13, 3.2, 6.2, 1.1], [5, 16, 16, 3.6, 7.1, 3.3], [3, -12, 14, 3.2, 8.3, 4.6], [2, 11, 11, 3.0, 5.9, 2.2],
       [1, -27, 15, 3.4, 7.7, 5.9], [7, 27, 14, 3.6, 6.8, 0.4], [6, -4, 17, 2.8, 6.5, 6.1], [1, 6, 13, 3.0, 5.3, 3.9]]
    : [[1, -6, 3.0, 1.4, 6.2, 1.1], [7, 6, 3.2, 1.5, 7.1, 3.3], [3, -3, 3.4, 1.3, 8.3, 4.6], [4, 4, 2.8, 1.2, 7.7, 5.9], [6, 0, 3.6, 1.2, 6.5, 2.6]];
  for (const [type, x, y, R, period, offset] of SHELLS) shell(type, x, y, R, period, offset);
  const heartMat = additive(scene, "skyFireworks", heartVertex, heartFragment, ["position", "uv", "aData", "color", "aShell", "aAt"], ["uRight", "uUp", "uTime", "uHeart", "uHeartAt", "uHeartRight", "uHeartUp", "uHush"]);
  heartMat.alphaMode = Constants.ALPHA_PREMULTIPLIED;
  heartMat.setVector3("uRight", hf.right); heartMat.setVector3("uUp", hf.up);
  heartMat.setVector4("uHeart", new Vector4(0, 1, 0, 0));
  for (const u of ["uHeartAt", "uHeartRight", "uHeartUp"]) heartMat.setVector3(u, Vector3.Zero());
  heartMat.setVector4("uHush", new Vector4(1e9, 1e9, 1e9, 1e9));
  const heart = new Mesh("sky_fireworks", scene);
  { const vd = new VertexData(); vd.positions = hp; vd.uvs = huv; vd.colors = hcol; vd.indices = hidx; vd.applyToMesh(heart); }
  heart.setVerticesData("aData", hdata, false, 4);
  heart.setVerticesData("aShell", hshell, false, 4);
  heart.setVerticesData("aAt", hat, false, 4);
  heart.material = heartMat; heart.isPickable = false; heart.applyFog = false; heart.alwaysSelectAsActiveMesh = true;

  // ------------------------------------------------------------ moon, moonlight, glitter on the river
  const M = L.moon;
  const mq = { positions: [] as number[], uvs: [] as number[], indices: [0, 1, 2, 0, 2, 3] };
  {
    const c = at(M.az, M.el, RADIUS + 5), { right, up } = frame(M.az, M.el, RADIUS + 5), s = M.size * 7;
    for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
      const p = c.add(right.scale((u - 0.5) * s)).add(up.scale((v - 0.5) * s));
      mq.positions.push(p.x, p.y, p.z); mq.uvs.push(u, v);
    }
  }
  const moonMat = additive(scene, "skyMoon", quadVertex, moonFragment, ["position", "uv"], ["uFade", "uAlpha"]);
  moonMat.setFloat("uAlpha", 1);
  // the far tree line and ground (about -0.3° from the camera) would cut the lower halo with an edge: fade it out over
  // the 1.9° above that line instead
  moonMat.setVector2("uFade", new Vector2((-0.3 - M.el) / (M.size / 2), (1.6 - M.el) / (M.size / 2)));
  const moon = skyMesh(scene, "sky_moon", mq, moonMat);

  // cool light from the moon's direction: rims on the trees, bridge and sign against the warm dusk light
  const moonLight = new DirectionalLight("moonLight", dir(M.az, M.el).scale(-1), scene);
  moonLight.diffuse = new Color3(0.62, 0.72, 1); moonLight.specular = new Color3(0.18, 0.22, 0.32); moonLight.intensity = 0.9;

  let glint: Mesh | null = null;
  const glintMat = additive(scene, "skyGlint", quadVertex, glintFragment, ["position", "uv"], ["uTime"]);
  const river = scene.getMeshByName("field_river");
  if (river) {
    // no highlights from the scene lights on the water: seen this low, the dusk, sky and moon lights each spread into a
    // pale band across the whole river. The moon's reflection is the glitter path below, drawn on its own.
    if (river.material instanceof PBRMaterial) river.material.specularIntensity = 0;
    river.computeWorldMatrix(true);
    camera.getViewMatrix(true);   // the camera's position is only computed with its view matrix
    const bb = river.getBoundingInfo().boundingBox, cam = camera.globalPosition, moonAt = at(M.az, M.el, RADIUS + 5);
    const y = bb.maximumWorld.y + 0.03, a = Math.atan2(moonAt.x - cam.x, cam.z - moonAt.z);
    // the reflection lies under the moon's azimuth as seen from the camera (not from the sky's centre); wider farther away
    const xAt = (z: number) => cam.x + Math.tan(a) * (cam.z - z);
    const zn = bb.maximumWorld.z, zf = bb.minimumWorld.z;
    const g = { positions: [] as number[], uvs: [] as number[], indices: [0, 1, 2, 0, 2, 3] };
    for (const [u, v, z, w] of [[0, 0, zn, 1.6], [1, 0, zn, 1.6], [1, 1, zf, 3.2], [0, 1, zf, 3.2]] as const) {
      g.positions.push(xAt(z) + (u - 0.5) * 2 * w, y, z); g.uvs.push(u, v);
    }
    glint = skyMesh(scene, "sky_glint", g, glintMat);
  }

  /** The moon somewhere else (A13's first-person view from the hill puts it high, to one side: festival/stargaze.ts),
   *  faded by alpha; its light turns with it, and the glitter on the river (laid under the home moon for the play
   *  camera) shows only while it is home. */
  const setMoon = (az: number, el: number, alpha = 1) => {
    const c = at(az, el, RADIUS + 5), { right, up } = frame(az, el, RADIUS + 5), s = M.size * 7, p: number[] = [];
    for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { const q = c.add(right.scale((u - 0.5) * s)).add(up.scale((v - 0.5) * s)); p.push(q.x, q.y, q.z); }
    moon.updateVerticesData("position", p);
    moonMat.setVector2("uFade", new Vector2((-0.3 - el) / (M.size / 2), (1.6 - el) / (M.size / 2)));
    moonMat.setFloat("uAlpha", alpha);
    moonLight.direction.copyFrom(dir(az, el).scale(-1));
    const home = az === M.az && el === M.el;
    if (glint) glint.isVisible = home;
    moonPose.az = az; moonPose.el = el; moonPose.alpha = alpha;
  };
  const moonPose = { az: M.az, el: M.el, alpha: 1 };

  // ------------------------------------------------------------ shooting stars
  const SLOTS = 2;
  const mPos = new Float32Array(SLOTS * 12), mCol = new Float32Array(SLOTS * 16);
  const mData = { positions: Array.from(mPos), uvs: [] as number[], colors: Array.from(mCol), indices: [] as number[] };
  for (let i = 0; i < SLOTS; i++) {
    mData.uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
    mData.indices.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
  }
  const meteorMat = additive(scene, "skyMeteors", meteorVertex, meteorFragment, ["position", "uv", "color"], []);
  const meteorMesh = skyMesh(scene, "sky_meteors", mData, meteorMat);
  interface Meteor { az: number; el: number; daz: number; del: number; t: number; dur: number; trail: number; bright: number }
  const meteors: (Meteor | null)[] = Array(SLOTS).fill(null);
  let nextIn = 1.5 + Math.random() * 2;
  const R = L.meteors, pick = ([a, b]: number[]) => a + Math.random() * (b - a);
  const spawn = (): Meteor => {
    const angle = pick(R.angle) * (Math.PI / 180), speed = pick(R.speed), dur = pick(R.dur);
    const az = pick(R.az);
    // fly toward the middle of the allowed range, so the head never leaves the frame before it fades
    const toRight = az + Math.cos(angle) * speed * dur * 0.65 <= R.az[1] && (az < (R.az[0] + R.az[1]) / 2 || Math.random() < 0.5);
    const dirX = toRight ? 1 : az - Math.cos(angle) * speed * dur * 0.65 >= R.az[0] ? -1 : 1;
    // a meteor only falls, so its start is its highest point (the trail never reaches above it). Any path that reaches
    // under the desktop nav (from az lowRight[0] rightward) starts below the nav's bottom edge instead.
    const reach = Math.max(az, az + Math.cos(angle) * speed * dur * dirX);
    const el = reach > R.lowRight[0] ? R.lowRight[1] - Math.random() * 0.8 : pick(R.el);
    return { az, el, daz: Math.cos(angle) * speed * dirX, del: -Math.sin(angle) * speed, t: 0, dur, trail: pick(R.trail), bright: 0.7 + Math.random() * 0.5 };
  };
  const writeMeteor = (i: number, m: Meteor | null) => {
    if (!m) { mCol.fill(0, i * 16, i * 16 + 16); return; }
    const life = Math.sin(Math.PI * Math.min(1, m.t / m.dur));       // fade in and out
    const hAz = m.az + m.daz * m.t, hEl = m.el + m.del * m.t;
    const len = Math.min(m.trail, Math.hypot(m.daz, m.del) * m.t + 0.2);
    const sp = Math.hypot(m.daz, m.del), ux = m.daz / sp, uy = m.del / sp;
    const tAz = hAz - ux * len, tEl = hEl - uy * len;
    const { right, up } = frame(hAz, hEl, RADIUS - 2);
    const side = right.scale(-uy).add(up.scale(ux)).scale(0.115);  // perpendicular to the motion, 0.23° wide
    const head = at(hAz, hEl, RADIUS - 2), tail = at(tAz, tEl, RADIUS - 2);
    const corners = [tail.subtract(side), head.subtract(side), head.add(side), tail.add(side)];
    corners.forEach((p, k) => { mPos[i * 12 + k * 3] = p.x; mPos[i * 12 + k * 3 + 1] = p.y; mPos[i * 12 + k * 3 + 2] = p.z; });
    for (let k = 0; k < 4; k++) mCol.set([1, 1, 1, life * m.bright], i * 16 + k * 4);
  };

  for (const layer of scene.effectLayers) if (layer instanceof GlowLayer) for (const m of [stars, lines, moon, meteorMesh, glint, heart]) if (m) layer.addExcludedMesh(m);

  let time = 0;
  const shift = new Vector3();
  const tick = scene.onBeforeRenderObservable.add(() => {
    const dt = Math.min(0.1, engine.getDeltaTime() / 1000);
    time += dt;
    starMat.setFloat("uTime", time);
    glintMat.setFloat("uTime", time);
    // the player walks and the camera target follows: the sky goes along (the glitter stays on the water)
    if (camera.target) {
      camera.target.subtractToRef(origin, shift);
      for (const m of [starMat, heartMat, moonMat, meteorMat]) m.setVector3("uShift", shift);
      lines.position.copyFrom(shift);
    }
    heartMat.setFloat("uTime", time);
    nextIn -= dt;
    if (nextIn <= 0) {
      const free = meteors.indexOf(null);
      if (free >= 0) meteors[free] = spawn();
      nextIn = 2.5 + Math.random() * 5;
    }
    let moving = false;
    meteors.forEach((m, i) => {
      if (m) { m.t += dt; if (m.t >= m.dur) meteors[i] = null; }
      writeMeteor(i, meteors[i]); moving ||= !!meteors[i] || !!m;
    });
    if (moving) { meteorMesh.updateVerticesData("position", mPos); meteorMesh.updateVerticesData("color", mCol); }
  });
  // where the fireworks burst, for the stargazing on the hill (festival/stargaze.ts): the plane's centre from the camera
  // target (the sky goes along with the target, so this holds wherever the player is), its right and up in metres per
  // degree, and the highest any burst reaches on it (degrees: a shell's height plus its radius, the heart's top)
  const fireworks = { at: hc.subtract(origin), right: hf.right.clone(), up: hf.up.clone(),
    top: Math.max(Hh.el + Hh.width * 1.06, ...SHELLS.map((q) => q[2] + q[3])) };
  // ------------------------------------------------------------ A13, the view from the hill (festival/stargaze.ts)
  /** The constellations (Taurus, Virgo) somewhere else: each pose puts its middle at az/el (degrees), k times as big,
   *  its stars `bright` times as bright (null: home). Their lines go along. */
  type ConPose = { az: number; el: number; k: number; bright: number } | null;
  const starPos = new Float32Array(positions), starCol = new Float32Array(colors);
  const linePos = new Float32Array(lines.getVerticesData("position") ?? []);
  const DEGR = Math.PI / 180;
  const conAt = (rec: Placed, q: ConPose, az0: number, el0: number) => {
    if (!q) return [az0, el0];
    const el = q.el + (el0 - rec.centre[1]) * q.k;
    return [q.az + ((az0 - rec.centre[0]) * q.k) / Math.cos(el * DEGR), el];
  };
  const setConstellations = (poses: ConPose[]) => {
    placed.forEach((rec, ci) => {
      const q = poses[ci] ?? null;
      for (const st of rec.stars) {
        const [az, el] = conAt(rec, q, st.az, st.el), size = q ? st.size * Math.sqrt(q.k) : st.size, b = q ? q.bright : 1;
        const c = at(az, el), { right, up } = frame(az, el);
        [[0, 0], [1, 0], [1, 1], [0, 1]].forEach(([u, v], k) => {
          const p = c.add(right.scale((u - 0.5) * size)).add(up.scale((v - 0.5) * size));
          starPos.set([p.x, p.y, p.z], (st.v + k) * 3);
          starCol.set([st.rgb[0] * b, st.rgb[1] * b, st.rgb[2] * b, st.phase], (st.v + k) * 4);
        });
      }
      for (const ln of rec.lines) {
        const [a1, e1] = conAt(rec, q, ln.a[0], ln.a[1]), [a2, e2] = conAt(rec, q, ln.b[0], ln.b[1]);
        const pa = at(a1, e1, RADIUS - 1), pb = at(a2, e2, RADIUS - 1);
        linePos.set([pa.x, pa.y, pa.z, pb.x, pb.y, pb.z], ln.i * 6);
      }
    });
    stars.updateVerticesData("position", starPos); stars.updateVerticesData("color", starCol);
    lines.updateVerticesData("position", linePos);
  };
  const constellations = {
    /** Taurus then Virgo: their middles at home (degrees), their spans (az, el degrees), their stars (az, el). */
    get home() { return placed.map((r) => ({ az: r.centre[0], el: r.centre[1], span: r.span })); },
    /** Each star's az, el and quad size (degrees) under the poses. */
    stars: (poses: ConPose[]) => placed.map((rec, ci) => rec.stars.map((st) => { const q = poses[ci] ?? null; return [...conAt(rec, q, st.az, st.el), q ? st.size * Math.sqrt(q.k) : st.size]; })),
    set: setConstellations,
  };
  /** The heart moved: w of the way (0 home) to a middle at az/el (degrees), k times its size. */
  const heartC = new Vector2(0, Hh.el + Hh.width * 0.53);
  const setHeart = (w: number, az = 0, el = 0, k = 1) => {
    heartMat.setVector4("uHeart", new Vector4(w, k, heartC.x, heartC.y));
    if (w <= 0) return;
    const { right, up } = frame(az, el, HD);
    heartMat.setVector3("uHeartAt", origin.add(dir(az, el).scale(HD)).subtract(hc));
    heartMat.setVector3("uHeartRight", right); heartMat.setVector3("uHeartUp", up);
  };
  /** Fireworks hushed: no shell of the group (the heart, or the others) starts a cycle in [from, until) of the sky's
   *  clock (until Infinity: from now on). clearAt: when the last cycle started before `from` has faded. */
  const hushWin = { others: [1e9, 1e9], heart: [1e9, 1e9] };
  const lifeOf = (type: number) => 1.35 + (type === 0 ? 5.75 : [0, 2.4, 2.2, 4.2, 2.9, 2.7, 2.6, 2.5][type] + 0.85);
  const fireworksApi = {
    get clock() { return time; },
    hush(group: "others" | "heart", from: number, until = 1e9) {
      hushWin[group] = [from, Math.min(until, 1e9)];
      heartMat.setVector4("uHush", new Vector4(hushWin.others[0], hushWin.others[1], hushWin.heart[0], hushWin.heart[1]));
    },
    clearAt(group: "others" | "heart", from: number) {
      let end = from;
      for (const c of cycles) {
        if ((c.type === 0) !== (group === "heart")) continue;
        const start = from - (((from + c.offset) % c.period) + c.period) % c.period;
        end = Math.max(end, start + lifeOf(c.type));
      }
      return end;
    },
    /** How many shells of the group are up at sky time t (started, not hushed, not faded). */
    active(group: "others" | "heart", t: number) {
      let n = 0;
      for (const c of cycles) {
        if ((c.type === 0) !== (group === "heart")) continue;
        const ph = (((t + c.offset) % c.period) + c.period) % c.period, start = t - ph, w = hushWin[group];
        if (ph < lifeOf(c.type) && !(start >= w[0] && start < w[1])) n++;
      }
      return n;
    },
    heart: { home: { az: Hh.az, el: heartC.y, width: Hh.width }, set: setHeart },
  };
  /** The moon: where it is at home (azimuth from −z toward +x and elevation, degrees, seen from anywhere: the sky goes
   *  along with the camera), its diameter (degrees), where it is now, and setMoon. */
  const moonApi = { home: { az: M.az, el: M.el }, size: M.size, pose: moonPose, set: setMoon, setHome: () => setMoon(M.az, M.el, 1) };
  return { fireworks, moon: moonApi, constellations, show: fireworksApi, dispose() { scene.onBeforeRenderObservable.remove(tick); for (const m of [stars, lines, moon, meteorMesh, glint, heart]) m?.dispose(); moonLight.dispose(); } };
}
