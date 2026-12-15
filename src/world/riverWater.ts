// The field's river: a stylised water surface for a river at night. Ported from the sea of pizza-ready-ocean-rescue
// (src/water.ts: its makeNoise() texture, its fragment shader's depth colouring, noise normal + two analytic waves,
// fresnel, "strokes" and Worley "cells" highlights and its shore foam), then made a river:
//   - the colours go from the tropical sea to deep blue-black water, a little lighter teal-grey along both banks
//   - everything drifts with the current along +x (each layer at its own pace); no surf, no travelling bands: a thin,
//     faint lap line on both waterlines and a few foam streaks drawn out downstream a metre or two off the banks
//   - the highlights are faint: cool moonlight on the ripples, warm where the promenade's lamps light the water by the
//     quay; each lamp (and any light given to setLights) mirrored as a short warm column cut up by the ripples. The
//     moon's own reflection is sky.ts's glitter path, drawn over this.
//   - no tone mapping and no sRGB encode (the scene's pipeline does ACES); the scene's distance fog as riverside.ts's
//     shaders apply it, so the far water fades into the sky
// Dropped from the sea: the shore distance map (the river's two waterlines are given per vertex), the sacks, the boat
// and the hull foam, the surf, the swell, the sun's specular.
import type { Scene } from "@babylonjs/core/scene";
import type { Camera } from "@babylonjs/core/Cameras/camera";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { RawTexture } from "@babylonjs/core/Materials/Textures/rawTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector2, Vector4 } from "@babylonjs/core/Maths/math.vector";

/** The look, sRGB as picked on screen; GAIN lifts the linear colours so they read about this dark after the ACES. */
const RIVER = {
  deep: "#0f2031", mid: "#112b3d", shallow: "#1e363b",   // mid-river, between, along the near bank
  bank: "#0b1613",            // the far bank mirrored in the water along it
  foam: "#5f7484",            // the lap line and the streaks: cool grey, never white
  warm: "#ffb468",            // lamp light on the ripples by the quay
  cool: "#9db4d8",            // moonlight on the ripples
  gain: 3.2,
};
// Every number below that is not the sea's is INVENTED for the river, tuned by eye and by the sampled pixels.
const FLOW = { macro: 0.22, ripple: 0.42, cells: 0.3, foam: 0.5 };   // m/s down the river (+x), per layer

/** How many lights besides the promenade's lamps can be mirrored on the water (setLights). */
const MAX_LIGHTS = 4;
/** The reflections' strength: the promenade's lamps, and a light given to setLights by default. */
const REFLECT = { lamp: 1.4, light: 3.0 };

const glf = (v: number) => (Number.isInteger(v) ? v.toFixed(1) : String(v));

/** the sea's hash(x, y, s) */
function hash(x: number, y: number, s = 0) { const v = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453123; return v - Math.floor(v); }
/** the sea's tileNoise(x, y, g, seed): value noise repeating every g cells over the unit square */
function tileNoise(x: number, y: number, g: number, seed: number) {
  x *= g; y *= g;
  const ix = Math.floor(x), iy = Math.floor(y);
  let fx = x - ix, fy = y - iy;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  const v = (a: number, b: number) => hash((a + g) % g, (b + g) % g, seed);
  return (v(ix, iy) * (1 - fx) + v(ix + 1, iy) * fx) * (1 - fy) + (v(ix, iy + 1) * (1 - fx) + v(ix + 1, iy + 1) * fx) * fy;
}
/** the sea's makeNoise(): 256², repeat, mipmapped. R, G fractal value noise; B Worley cell edges; A fine noise */
function makeNoise(scene: Scene): RawTexture {
  const n = 256, data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const u = x / n, v = y / n, ix = (y * n + x) * 4;
    data[ix] = 255 * (0.58 * tileNoise(u, v, 8, 1) + 0.28 * tileNoise(u, v, 16, 3) + 0.14 * tileNoise(u, v, 32, 4));
    data[ix + 1] = 255 * (0.6 * tileNoise(u, v, 8, 8) + 0.27 * tileNoise(u, v, 16, 9) + 0.13 * tileNoise(u, v, 32, 7));
    const gx = u * 14, gy = v * 14, px = Math.floor(gx), py = Math.floor(gy);
    let f1 = 9, f2 = 9;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const qx = px + i, qy = py + j;
      const dx = qx + hash((qx + 14) % 14, (qy + 14) % 14, 24) - gx, dy = qy + hash((qx + 14) % 14, (qy + 14) % 14, 35) - gy;
      const d = dx * dx + dy * dy;
      if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) f2 = d;
    }
    data[ix + 2] = Math.round(255 * Math.max(0, Math.min(1, 1 - (Math.sqrt(f2) - Math.sqrt(f1)) / 0.19)));
    data[ix + 3] = 255 * tileNoise(u, v, 32, 16);
  }
  const t = RawTexture.CreateRGBATexture(data, n, n, scene, true, false, Texture.TRILINEAR_SAMPLINGMODE);
  t.name = "riverWaterNoise";
  t.wrapU = t.wrapV = Texture.WRAP_ADDRESSMODE;
  return t;
}

const VERTEX = `
precision highp float;
attribute vec3 position;
attribute vec2 aShore;
uniform mat4 world;
uniform mat4 viewProjection;
varying vec3 vW;
varying vec2 vShore;
void main(void) {
  vec4 wp = world * vec4(position, 1.0);
  vW = wp.xyz;
  vShore = aShore;
  gl_Position = viewProjection * wp;
}`;

const FRAGMENT = `
precision highp float;
#define MAX_LIGHTS ${MAX_LIGHTS}
uniform sampler2D uNoise;
uniform float uTime;
uniform vec3 uCam;
uniform vec3 uSky;
uniform vec2 uSkyFog;
uniform vec3 uDeep, uMid, uShallow, uFoam, uWarm, uCool, uBank;
// the promenade's lamps: every x m, offset, out to |x| <= z, and w: m off the waterline toward the promenade
uniform vec4 uLamps;
// their height (x), and the reflections' strength (y)
uniform vec2 uLampH;
// other lights over the water (setLights): x, y, z, strength (0: none)
uniform vec4 uLights[MAX_LIGHTS];
varying vec3 vW;
// m off the near waterline (x) and the far one (y), negative under the bank
varying vec2 vShore;
float nz(vec2 p) { return texture2D(uNoise, p).r; }
// A light's reflection on the rippled water: a column on the line from the camera through the light (in plan), centred
// where a calm river would mirror it (a light h m up, seen from H m up, mirrors h / (H + h) of the way back toward the
// camera), drawn out along that line by the ripples and wider farther from it; cut into segments by the ripple crests
// (cut, 0…1) and faded with the distance off the light. A light on the quay mirrors onto the paving from up here: its
// column starts at the water instead (from start m past the light), as a rippled river's glare would. INVENTED
float column(vec2 q, vec3 l, float cut, float start) {
  vec2 c = uCam.xz, dir = l.xz - c;
  float dl = length(dir);
  dir /= dl;
  vec2 r = q - l.xz;
  float along = dot(r, dir), across = dot(r, vec2(-dir.y, dir.x));
  float m = max(-dl * l.y / (uCam.y + l.y), start), off = along - m;
  float len = off < 0. ? 2.5 : 6.;
  float w = .16 + .05 * abs(off) + .006 * dl;
  return exp(-off * off / (len * len)) * exp(-across * across / (w * w)) * cut;
}
void main(void) {
  vec2 q = vW.xz;
  float t = uTime;
  float d = max(min(vShore.x, vShore.y), 0.);
  float far = length(uCam - vW);
  // the sea's depth colour, by the distance off the nearer bank (the river is ~19 m wide: deep from ~6 m out); the far
  // bank's shallows narrower and less lifted (seen far off, a wide light band reads as a line)
  float macro = nz((q - vec2(${glf(FLOW.macro)} * t, 0.)) * vec2(.012, .02));
  float dc = vShore.x < vShore.y ? d : d * 1.8;
  float depth = clamp(dc / 6.5 + (macro - .5) * .3, 0., 1.);
  vec3 shallow = vShore.x < vShore.y ? uShallow : uMid;
  vec3 col = mix(shallow, uMid, smoothstep(0., .35, depth));
  col = mix(col, uDeep, smoothstep(.3, 1., depth));
  // ripples: noise stretched along the current, drifting with it
  vec2 rs = vec2(.09, .15), rq = (q - vec2(${glf(FLOW.ripple)} * t, 0.)) * rs;
  float n = nz(rq);
  float n2 = texture2D(uNoise, (q - vec2(${glf(FLOW.cells)} * t, 0.)) * vec2(.12, .19)).g;
  // clusters (≈ 10–20 m): where the ripples gather and where the water lies calmer
  float cl = texture2D(uNoise, (q - vec2(${glf(FLOW.cells)} * t, 0.)) * vec2(.035, .06) + vec2(.37, .61)).a;
  // low-contrast ripple shading, kept in the dark mid-river too
  col *= .8 + .2 * macro + .2 * n * (.6 + .6 * cl);
  // broad, slow patches (≈ 40–80 m) where the water lies a shade bluer, so no stretch of it reads flat
  float patches = texture2D(uNoise, q * vec2(.006, .014) + vec2(-t * .0012, t * .0005)).g;
  col = col * (.92 + .2 * smoothstep(.3, .75, patches)) + uCool * .018 * smoothstep(.4, .8, patches);

  // the sea's normal: the noise's slope plus two small analytic waves, here running with the current
  float eps = .05;
  float dx = (nz(rq + vec2(eps * rs.x, 0.)) - n) / eps;
  float dz = (nz(rq + vec2(0., eps * rs.y)) - n) / eps;
  vec2 k1 = vec2(.8, 3.1), k2 = vec2(-1.5, 2.4);
  float p1 = dot(q, k1) - t * 1.25 - n * 3., p2 = dot(q, k2) - t * .95 + n2 * 2.5;
  vec2 g = .045 * k1 * cos(p1) + .03 * k2 * cos(p2);
  vec3 nrm = normalize(vec3(-dx * .4 - g.x * .3, 1., -dz * .4 - g.y * .3));
  vec3 eye = (uCam - vW) / far;
  // fresnel: toward the horizon the water takes the night sky's colour
  float fres = pow(1. - max(dot(nrm, eye), 0.), 5.);
  col = mix(col, uSky * 1.1, clamp(fres * .8, 0., .85));
  // the far bank mirrored dark in the water along it, out a ragged 0.3–2.5 m (the bank stands still): no light rim
  // where the water meets the land
  float rag = texture2D(uNoise, q * vec2(.08, .3) + vec2(.21, .73)).r;
  float bankRefl = 1. - smoothstep(.25 + 1.2 * rag, .6 + 2.4 * rag, vShore.y);
  col = mix(col, uBank, bankRefl * .9);

  // the light the ripples pick up: warm near a promenade lamp by the quay, the moon's cool light elsewhere
  float lx = floor((q.x - uLamps.y) / uLamps.x + .5) * uLamps.x + uLamps.y, ox = q.x - lx;
  float lamp = step(abs(lx), uLamps.z) * exp(-ox * ox / 7.) * exp(-max(vShore.x, 0.) / 2.4);
  vec3 tint = mix(uCool, uWarm, clamp(lamp * 1.6, 0., 1.));
  float detail = 1. - smoothstep(22., 75., far);   // the fine highlights only up close (they shimmer far off)
  // the sea's strokes, along the current; their spacing, length and strength vary by cluster so they never line up
  // into even bands
  float sw = sin(q.y * (4.2 + 2.6 * cl) + q.x * .3 + n * 13. + cl * 9. - t * 1.1);
  float brk = texture2D(uNoise, (q - vec2(${glf(FLOW.ripple)} * t, 0.)) * vec2(.3, .21)).a;
  float strokes = smoothstep(.83, .99, sw) * smoothstep(.5, .68, n2) * smoothstep(.3, .55, brk + cl * .3) * (.2 + 1.2 * smoothstep(.4, .8, cl));
  // the sea's Worley cells, drifting downstream (faint mid-river too)
  float cells = texture2D(uNoise, (q - vec2(${glf(FLOW.cells)} * t, 0.)) * vec2(.04, .055) + n2 * .012).b;
  float facing = clamp(.5 + 2.5 * (nrm.x * .6 + nrm.z), 0., 1.);   // ripple faces tipped toward the camera catch it
  col += tint * (strokes * .05 + cells * .018 * (.3 + .7 * (1. - smoothstep(1., 9., d)))) * (.4 + .6 * facing) * (.35 + .65 * detail);
  // the lamps' warm light shimmering on the water just off the quay
  col += uWarm * lamp * (.02 + .05 * smoothstep(.45, .85, n2 * .7 + (sw * .5 + .5) * .3) * detail);

  // the lights' reflections: warm columns broken by the ripple crests. The promenade lamp whose column can pass here:
  // the one on the line from the camera through this point, at the quay
  float cut = smoothstep(.15, .6, sin(q.y * 7.5 + n * 9. + brk * 4. - t * 1.6) * .5 + .5) * (.55 + .45 * smoothstep(.3, .7, n2));
  vec2 c = uCam.xz;
  float lz = q.y + vShore.x + uLamps.w;
  float lxl = c.x + (q.x - c.x) * (lz - c.y) / min(q.y - c.y, -.01);
  lxl = floor((lxl - uLamps.y) / uLamps.x + .5) * uLamps.x + uLamps.y;
  float refl = step(abs(lxl), uLamps.z) * column(q, vec3(lxl, uLampH.x, lz), cut, uLamps.w + .6) * uLampH.y;
  for (int i = 0; i < MAX_LIGHTS; i++) if (uLights[i].w > 0.) refl += column(q, uLights[i].xyz, cut, -1e4) * uLights[i].w;
  col += uWarm * refl * (.3 + .7 * facing);

  // foam: a narrow, soft lap on both waterlines, broken along the shore and breathing slowly in and out (wider and
  // fainter far off, so it never draws a hard line), and a few streaks drawn out downstream
  vec2 fq = q - vec2(${glf(FLOW.foam)} * t, 0.);
  float fn = nz(fq * vec2(.1, .45));
  float fine = texture2D(uNoise, fq * vec2(.22, .5)).a;
  float lap = .5 + .5 * sin(t * .8 + q.x * .19 + fn * 4.);
  float edge = min(vShore.x, vShore.y) + (fn - .5) * .3;
  float soft = .006 * far;
  float foam = (1. - smoothstep(.0, .16 + .14 * lap + soft, edge)) * (.35 + .65 * fine);
  foam *= smoothstep(.3, .62, texture2D(uNoise, fq * vec2(.07, .2) + vec2(.5, .2)).g + .25 * lap);
  foam *= (1. / (1. + soft * 3.)) * (vShore.x < vShore.y ? 1. : .3);   // the far bank's lap only faint
  float sn = texture2D(uNoise, fq * vec2(.022, .3)).g;
  float streak = smoothstep(.64, .8, sn) * smoothstep(.4, 1.2, d) * (1. - smoothstep(1.8, 4.5, d)) * (.4 + .6 * fine) * .4;
  col = mix(col, uFoam, clamp((foam + streak) * .28, 0., 1.));

  // the scene's distance fog (as riverside.ts's shaders draw it): the far water fades into the sky
  float f = clamp((far - uSkyFog.x) / (uSkyFog.y - uSkyFog.x), 0., 1.);
  gl_FragColor = vec4(mix(col, uSky, f), 1.);
}`;

export interface RiverShore {
  /** z of the near waterline at x (the water lies toward −z from it) */
  near(x: number): number;
  /** z of the far waterline at x */
  far(x: number): number;
}

/** The promenade's lamps, as riverside.ts lays them out: one every `step` m from `offset`, out to |x| <= `reach`; their
 *  light `height` m up, `light` m off the quay's edge toward the promenade. */
export interface RiverLamps { step: number; offset: number; reach: number; height: number; light: number }

/** Puts the night river water on `mesh` (a flat strip along x between `shore`'s two waterlines; its vertices get the
 *  distance off each); the promenade's `lamps` are mirrored on it. */
export function createRiverWater(scene: Scene, camera: Camera, mesh: Mesh, shore: RiverShore, lamps: RiverLamps) {
  const pos = mesh.getVerticesData(VertexBuffer.PositionKind)!;
  const s = new Float32Array((pos.length / 3) * 2);
  for (let i = 0, j = 0; i < pos.length; i += 3, j += 2) {
    s[j] = shore.near(pos[i]) - pos[i + 2];
    s[j + 1] = pos[i + 2] - shore.far(pos[i]);
  }
  mesh.setVerticesData("aShore", s, false, 2);

  const noise = makeNoise(scene);
  const mat = new ShaderMaterial("riverWater", scene, { vertexSource: VERTEX, fragmentSource: FRAGMENT }, {
    attributes: ["position", "aShore"],
    uniforms: ["world", "viewProjection", "uTime", "uCam", "uSky", "uSkyFog", "uDeep", "uMid", "uShallow", "uFoam", "uWarm", "uCool", "uBank", "uLamps", "uLampH", "uLights"],
    samplers: ["uNoise"],
  });
  const lin = (hex: string, k = 1) => Color3.FromHexString(hex).toLinearSpace().scale(k);
  mat.setTexture("uNoise", noise);
  mat.setColor3("uDeep", lin(RIVER.deep, RIVER.gain));
  mat.setColor3("uMid", lin(RIVER.mid, RIVER.gain));
  mat.setColor3("uShallow", lin(RIVER.shallow, RIVER.gain));
  mat.setColor3("uFoam", lin(RIVER.foam, RIVER.gain));
  mat.setColor3("uWarm", lin(RIVER.warm));
  mat.setColor3("uCool", lin(RIVER.cool));
  mat.setColor3("uBank", lin(RIVER.bank, RIVER.gain));
  mat.setColor3("uSky", scene.fogColor);
  mat.setVector2("uSkyFog", new Vector2(scene.fogStart, scene.fogEnd));
  mat.setVector4("uLamps", new Vector4(lamps.step, lamps.offset, lamps.reach, lamps.light));
  mat.setVector2("uLampH", new Vector2(lamps.height, REFLECT.lamp));
  const lights = new Float32Array(MAX_LIGHTS * 4);
  mat.setArray4("uLights", Array.from(lights));
  mat.backFaceCulling = false;
  mesh.material = mat;

  let time = 0;
  const tick = scene.onBeforeRenderObservable.add(() => {
    time += scene.getEngine().getDeltaTime() / 1000;
    mat.setFloat("uTime", time);
    mat.setVector3("uCam", camera.globalPosition);
  });
  return {
    material: mat,
    /** Other lights standing over or by the water (a pier's lanterns, …), mirrored as the lamps are: at most
     *  MAX_LIGHTS; `strength` defaults to REFLECT.light. Replaces the ones set before. */
    setLights(list: { x: number; y: number; z: number; strength?: number }[]) {
      lights.fill(0);
      list.slice(0, MAX_LIGHTS).forEach((l, i) => lights.set([l.x, l.y, l.z, l.strength ?? REFLECT.light], i * 4));
      mat.setArray4("uLights", Array.from(lights));
    },
    dispose() { scene.onBeforeRenderObservable.remove(tick); mat.dispose(); noise.dispose(); },
  };
}
