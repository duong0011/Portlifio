// The field's water (river, canal and pond), painted like a clear koi pond at evening: blue-green, the round stones of its
// bed showing through by the banks and paling out with depth, what stands beyond mirrored in it, thin pale lines of
// ripples drawn on it, a white line where it meets the bank. It takes the field's light (fieldLight.ts), so shadows and
// lanterns fall on it; the lamps and any light given to setLights are mirrored as short warm columns cut up by the
// ripples. The distance fog is the scene's, as in the riverside's shaders.
import type { Scene } from "@babylonjs/core/scene";
import type { Camera } from "@babylonjs/core/Cameras/camera";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { CANAL, POND } from "../festival/layout.ts";
import { fieldLightGLSL, FIELD_LIGHT_SAMPLERS, FIELD_LIGHT_UNIFORMS, type FieldLight } from "./fieldLight";
import { SKY_UNIFORMS, skyGLSL, useSky } from "./skyDome";
import { MirrorTexture } from "@babylonjs/core/Materials/Textures/mirrorTexture";
import { Plane } from "@babylonjs/core/Maths/math.plane";
import { Constants } from "@babylonjs/core/Engines/constants";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { Vector2, Vector4 } from "@babylonjs/core/Maths/math.vector";

/** m/s down the river (+x). */
const FLOW = 0.22;

/** How many lights besides the promenade's lamps can be mirrored on the water (setLights). */
const MAX_LIGHTS = 4;
/** The reflections' strength: the promenade's lamps, and a light given to setLights by default. */
const REFLECT = { lamp: 1.4, light: 3.0 };

/** The stage's water material (festival/stage.ts PALETTE.water). */
const STAGE_WATER = /^stage_#16404e/;

/** What the river mirrors. */
const MIRRORED = /^(sky_|riverside_(props|lights|bulbs_far)|foliage_|land|falls|forest|stage_kit_glow|fest_)/;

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
uniform sampler2D uMirror;
uniform vec2 uScreen;
uniform float uTime;
uniform vec3 uCam;
uniform vec3 uSky;
uniform vec2 uSkyFog;
const vec3 WARM = vec3(1.0, 0.5, 0.16);
// the promenade's lamps: every x m, offset, out to |x| <= z, and w: m off the waterline toward the promenade
uniform vec4 uLamps;
// their height (x), and the reflections' strength (y)
uniform vec2 uLampH;
// other lights over the water (setLights): x, y, z, strength (0: none)
uniform vec4 uLights[MAX_LIGHTS];
uniform vec4 uCanal; uniform vec4 uPond;
varying vec3 vW;
// m off the near waterline (x) and the far one (y), negative under the bank
varying vec2 vShore;
${skyGLSL}
${fieldLightGLSL}
// the bed: round stones of every size, ochre, slate and moss, each with its drawn outline
vec3 bed(vec2 p) {
  vec2 id = floor(p), f = fract(p); float a = 9.0, b = 9.0; vec2 who = vec2(0.0);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 o = vec2(float(i), float(j)), c = o + 0.15 + 0.7 * vec2(flHash(id + o), flHash(id + o + 41.0)) - f; float d = dot(c, c);
    if (d < a) { b = a; a = d; who = id + o; } else if (d < b) b = d;
  }
  float r = flHash(who + 7.0), e = sqrt(b) - sqrt(a);
  vec3 c = r < 0.3 ? vec3(0.42, 0.34, 0.17) : r < 0.55 ? vec3(0.22, 0.33, 0.28) : r < 0.8 ? vec3(0.36, 0.22, 0.13) : vec3(0.40, 0.44, 0.34);
  return c * (0.65 + 0.7 * flHash(who + 3.0)) * mix(0.22, 1.0, smoothstep(0.03, 0.13, e)) * (0.8 + 0.4 * smoothstep(0.75, 0.0, a));
}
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
  vec2 q = vW.xz; float t = uTime, far = length(uCam - vW);
#ifdef STILL
  // the canal between its walls, the pond's circle (festival/layout.ts)
  float d = q.x > 0.0 ? min(min(q.x - uCanal.x, uCanal.y - q.x), uCanal.z - q.y) : uPond.z - length(q - uPond.xy);
  vec2 fl = q - vec2(t * 0.04, 0.0);
#else
  float d = max(min(vShore.x, vShore.y), 0.0);
  vec2 fl = q - vec2(${FLOW} * t, 0.0);
#endif
  vec3 eye = (uCam - vW) / far;
  float close = 1.0 - smoothstep(14.0, 42.0, far);
  // slow swells and small ripples
  float a = flFbm(fl * vec2(0.55, 0.9) + 0.12 * t), b = flFbm(fl * vec2(0.6, 1.0) + vec2(17.0, -0.1 * t));
  vec2 slope = vec2(a, b) - 0.5; vec3 n = normalize(vec3(slope.x * 0.34, 1.0, slope.y * 0.34));
  float depth = smoothstep(0.0, 5.5, d + (flNoise(q * 0.35) - 0.5) * 2.2);
  // the bed, bent by the ripples and shifted by looking in aslant
  vec2 under = q - eye.xz / max(eye.y, 0.3) * (0.25 + depth * 0.9) + slope * 0.5;
  vec3 stones = mix(bed(under * 1.25), bed(under * 2.9 + 9.0), 0.5);
  vec3 water = mix(vec3(0.13, 0.34, 0.29), vec3(0.03, 0.17, 0.19), smoothstep(0.1, 0.9, depth + (a - 0.5) * 0.5));
  float see = (1.0 - depth * 0.86) * (0.35 + 0.65 * close);
  vec3 col = mix(water, stones * vec3(0.72, 1.12, 0.95) + water * 0.35, see * 0.6);
  float sh = fieldMoon(vec3(q.x, vW.y + 0.05, q.y), vec3(0.0, 1.0, 0.0));
  col *= uSkyUp.rgb * 1.5 + uMoonCol.rgb * (0.12 + 0.5 * sh) + flLampAt(q) * 0.5;
  // mirrored: what stands beyond, smeared downward and wavering
  float fres = 0.05 + 0.95 * pow(1.0 - max(dot(n, eye), 0.0), 3.6);
#ifdef STILL
  vec3 mir = skyColor(reflect(-eye, n)) * 0.7;
#else
  vec2 suv = gl_FragCoord.xy / uScreen, dist = slope * (0.05 + 0.3 / (1.0 + far * 0.12));
  vec3 mir = vec3(0.0);
  for (int i = 0; i < 4; i++) mir += texture2D(uMirror, clamp(suv + dist * (0.5 + 0.3 * float(i)) + vec2(0.0, 0.006 * float(i)), 0.002, 0.998)).rgb;
  mir *= 0.25;
#endif
  col = mix(col, mir * vec3(0.8, 0.95, 0.95), clamp(0.1 + fres * 0.72, 0.0, 0.72));
  // ripples drawn as thin pale lines, long arcs that come and go; short bright dashes
  float w1 = flNoise(fl * vec2(0.42, 1.15) + vec2(0.0, t * 0.09)) + 0.25 * flNoise(fl * vec2(1.3, 2.4)), wide = max(fwidth(w1 * 3.0), 1e-4);
  float line = smoothstep(1.9, 0.7, abs(fract(w1 * 3.0) - 0.5) / wide) * (1.0 - smoothstep(0.12, 0.3, wide)) * smoothstep(0.52, 0.68, flNoise(fl * vec2(0.5, 0.8) + 31.0));
  float dash = smoothstep(0.84, 0.9, flNoise(vec2((fl.x + fl.y * 0.6) * 1.6, fl.y * 15.0 + t * 0.3))) * smoothstep(0.5, 0.75, flNoise(fl * 0.4 + 5.0));
  vec3 pale = (uSkyUp.rgb * 1.2 + uMoonCol.rgb * (0.12 + 0.25 * sh));
  col += pale * (line * 0.5 + dash * 0.3) * (0.3 + 0.7 * close);
  // where it meets the bank: a white line and a fainter one breathing off it
  float wob = (flNoise(q * 1.7 + t * 0.15) - 0.5) * 0.12, w = 0.03 + far * 0.0016, e1 = d - 0.07 - wob, e2 = d - 0.34 - wob * 2.0 - 0.08 * sin(t * 0.8 + q.x * 0.4);
  float edge = smoothstep(w, w * 0.4, abs(e1)) * 0.8 + smoothstep(w * 0.7, w * 0.2, abs(e2)) * 0.4 * smoothstep(0.35, 0.6, flNoise(q * 0.7));
  col = mix(col, pale * 1.05, clamp(edge, 0.0, 0.85) * (0.35 + 0.65 * close));
#ifndef STILL
  // the lights' reflections: warm columns broken by the ripples. The promenade lamp whose column can pass here is the
  // one on the line from the camera through this point, at the quay
  float cut = smoothstep(0.15, 0.6, sin(q.y * 7.5 + a * 9.0 - t * 1.6) * 0.5 + 0.5) * (0.55 + 0.45 * smoothstep(0.3, 0.7, b));
  vec2 c = uCam.xz;
  float lz = q.y + vShore.x + uLamps.w, lxl = c.x + (q.x - c.x) * (lz - c.y) / min(q.y - c.y, -0.01);
  lxl = floor((lxl - uLamps.y) / uLamps.x + 0.5) * uLamps.x + uLamps.y;
  float refl = step(abs(lxl), uLamps.z) * column(q, vec3(lxl, uLampH.x, lz), cut, uLamps.w + 0.6) * uLampH.y;
  for (int i = 0; i < MAX_LIGHTS; i++) if (uLights[i].w > 0.0) refl += column(q, uLights[i].xyz, cut, -1e4) * uLights[i].w;
  col += WARM * refl * 0.8;
#endif
  float f = clamp((far - uSkyFog.x) / (uSkyFog.y - uSkyFog.x), 0.0, 1.0);
  gl_FragColor = vec4(mix(col, uSky, f), 1.0);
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

/** Puts the water on `mesh` (a flat strip along x between `shore`'s two waterlines; its vertices get the
 *  distance off each); the promenade's `lamps` are mirrored on it. */
export function createRiverWater(scene: Scene, camera: Camera, mesh: Mesh, shore: RiverShore, lamps: RiverLamps, light: FieldLight) {
  const pos = mesh.getVerticesData(VertexBuffer.PositionKind)!;
  const s = new Float32Array((pos.length / 3) * 2);
  for (let i = 0, j = 0; i < pos.length; i += 3, j += 2) {
    s[j] = shore.near(pos[i]) - pos[i + 2];
    s[j + 1] = pos[i + 2] - shore.far(pos[i]);
  }
  mesh.setVerticesData("aShore", s, false, 2);

  const make = (still: boolean) => {
    const m = new ShaderMaterial(still ? "stillWater" : "riverWater", scene, { vertexSource: VERTEX, fragmentSource: (still ? "#define STILL\n" : "") + FRAGMENT }, {
      attributes: ["position", "aShore"],
      uniforms: ["world", "viewProjection", "uTime", "uCam", "uSky", "uSkyFog", "uLamps", "uLampH", "uLights", "uScreen", "uCanal", "uPond", ...SKY_UNIFORMS, ...FIELD_LIGHT_UNIFORMS],
      samplers: ["uMirror", ...FIELD_LIGHT_SAMPLERS],
    });
    useSky(m); light.use(m); m.backFaceCulling = false;
    m.setColor3("uSky", scene.fogColor); m.setVector2("uSkyFog", new Vector2(scene.fogStart, scene.fogEnd));
    return m;
  };
  const mat = make(false), still = make(true);
  still.setVector4("uCanal", new Vector4(CANAL.x0, CANAL.x1, CANAL.south, 0)); still.setVector4("uPond", new Vector4(POND.c[0], POND.c[1], POND.r, 0));
  mat.setVector4("uLamps", new Vector4(lamps.step, lamps.offset, lamps.reach, lamps.light));
  mat.setVector2("uLampH", new Vector2(lamps.height, REFLECT.lamp));
  const lights = new Float32Array(MAX_LIGHTS * 4);
  mat.setArray4("uLights", Array.from(lights));
  mesh.material = mat;

  // the mirror: the far bank, the village, the mountains and the sky, at half size, only while the river is in view
  const mirror = new MirrorTexture("riverMirror", { ratio: 0.5 }, scene, false, Constants.TEXTURETYPE_HALF_FLOAT);
  mirror.mirrorPlane = new Plane(0, -1, 0, 0.02);
  mirror.clearColor = new Color4(scene.fogColor.r, scene.fogColor.g, scene.fogColor.b, 1);
  mirror.renderListPredicate = (m) => MIRRORED.test(m.name) && m.isEnabled() && m.isVisible;
  mat.setTexture("uMirror", mirror);

  let time = 0;
  const tick = scene.onBeforeRenderObservable.add(() => {
    time += scene.getEngine().getDeltaTime() / 1000;
    still.setFloat("uTime", time); still.setVector3("uCam", camera.globalPosition);
    mat.setFloat("uTime", time);
    mat.setVector2("uScreen", new Vector2(scene.getEngine().getRenderWidth(), scene.getEngine().getRenderHeight()));
    mat.setVector3("uCam", camera.globalPosition);
  });
  return {
    material: mat,
    /** The canal's and the pond's water, once the stage has built them: painted like the river. */
    adopt() { for (const m of scene.meshes) if (m.material && STAGE_WATER.test(m.material.name)) m.material = still; },
    /** Other lights standing over or by the water (a pier's lanterns, …), mirrored as the lamps are: at most
     *  MAX_LIGHTS; `strength` defaults to REFLECT.light. Replaces the ones set before. */
    setLights(list: { x: number; y: number; z: number; strength?: number }[]) {
      lights.fill(0);
      list.slice(0, MAX_LIGHTS).forEach((l, i) => lights.set([l.x, l.y, l.z, l.strength ?? REFLECT.light], i * 4));
      mat.setArray4("uLights", Array.from(lights));
    },
    dispose() { scene.onBeforeRenderObservable.remove(tick); mat.dispose(); still.dispose(); mirror.dispose(); },
  };
}
