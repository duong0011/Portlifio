// Interactive grass field in Babylon.js. The mechanism comes from Duong's Unity grass system (Supercent/GrassShader):
// one blade of the GrassClump mesh, root→tip colour, travelling sine wind, distance LOD that thins the blades, and a
// per-blade bend that the player's foot pushes away and that springs back over 3 s. Each instance is a single blade:
// they are densest around the player and thin out with the distance from them. Written the Babylon way:
//   "chunked" — the field is split into 5 m chunks. Each chunk is one thin-instanced draw with a tight bounding box,
//               so the camera frustum culls whole chunks, and chunks past the fog are dropped. Inside a chunk the
//               clumps are sorted by their LOD key, so distance LOD just draws fewer instances (thinInstanceCount):
//               far chunks cost fewer vertices, not only fewer pixels. The bend state is a small float texture holding
//               (direction, amount, hit time); the vertex shader computes the recovery, so the CPU only writes the
//               texels the foot touches.
//   "naive"   — the same clumps as one mesh each (one GameObject per clump): one draw call per clump.
// Grass only exists around the player: the clumps fill one square tile centred on the point the camera looks at (just
// ahead of the player). The tile is split into chunks; when the player walks, a chunk that falls more than half a tile
// behind jumps a whole tile ahead (toroidal wrap), so the same clumps keep covering the ground in view wherever the
// player goes. The shader fades the clumps out in a ring before the tile's edge, so the wrap is never seen.
// The player's footfalls press the grass. The scene is right-handed (glTF): the field lies along −Z in front of the camera.

import type { Scene } from "@babylonjs/core/scene";
import type { Camera } from "@babylonjs/core/Cameras/camera";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import "@babylonjs/core/Meshes/thinInstanceMesh";
import "@babylonjs/core/Shaders/ShadersInclude/instancesDeclaration";
import "@babylonjs/core/Shaders/ShadersInclude/instancesVertex";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { RawTexture } from "@babylonjs/core/Materials/Textures/rawTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Constants } from "@babylonjs/core/Engines/constants";
import { Matrix, Quaternion, Vector2, Vector3, Vector4 } from "@babylonjs/core/Maths/math.vector";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { BoundingInfo } from "@babylonjs/core/Culling/boundingInfo";
import { CLUMP_POSITIONS, CLUMP_HEIGHT, CLUMP_INDICES } from "../data/grassClump.js";

/** The blade drawn per instance: one of the GrassClump's seven blades (they are stored one after another, 14 vertices
 *  and 36 indices each, as left/right pairs from root to tip). Blade 1 is the clump's middle one: 0.57 m, 7.5 cm wide. */
const BLADE = 1, BLADE_VERTS = 14, BLADE_INDICES = 36;
const bladePositions = CLUMP_POSITIONS.slice(BLADE * BLADE_VERTS * 3, (BLADE + 1) * BLADE_VERTS * 3);
const bladeHeight = CLUMP_HEIGHT.slice(BLADE * BLADE_VERTS, (BLADE + 1) * BLADE_VERTS);
const bladeIndices = Uint16Array.from(CLUMP_INDICES.slice(BLADE * BLADE_INDICES, (BLADE + 1) * BLADE_INDICES), (i) => i - BLADE * BLADE_VERTS);

export type GrassMode = "naive" | "chunked";
export interface GrassStats {
  fps: number; ms: number; draws: number; count: number; mode: GrassMode;
  chunks: number; chunksTotal: number; drawn: number;
}

/** Grass grows everywhere the player can walk on the meadow: up to the riverside path, whose land edge follows the
 *  bank's curve (bankZ(x) + pathEdge), thinning out over the last `pathFade` metres. Chunk size, in metres. */
export const FIELD = { chunk: 5, pathEdge: 6.0, pathFade: 1.2, riverMinZ: -57 };

export const GRASS = {
  // Palette of the grass fix guide (§5.3) taken 10% darker for the night field and converted through the field's tone
  // mapping, so the colours on screen land on it. The ground and the root end of every blade share groundDark/Light.
  groundDark: new Color3(0.135, 0.223, 0.075), groundLight: new Color3(0.21, 0.332, 0.116),
  dirtDark: new Color3(0.17, 0.125, 0.085), dirtLight: new Color3(0.255, 0.195, 0.135),   // the paths (setPaths), as the ground
  rootColor: new Color3(0.16, 0.265, 0.096), midColor: new Color3(0.25, 0.40, 0.135),
  tipColor: new Color3(0.391, 0.58, 0.188), tipColor2: new Color3(0.46, 0.56, 0.17),   // tipColor2: a few sun-dried clumps
  rootBlend: 0.75, rootAO: 0.08, rootAOFade: 0.4,   // root colour pulled toward the ground under it; mild shade at the root
  macroScale: 0.22, macroVariation: 0.12,           // shared ground/grass patches (per metre) and their tint on the blades
  detailStrength: 0.16,
  bumpStrength: 0.85,                               // soil relief (surface gradient bump) under the dusk light                             // the low blades drawn into the ground
  colorVariation: 0.24,                             // per blade: brightness
  // the meadow's colour fields, from world-space noise shared by the blades and the ground under them: wide swathes of
  // deep (lush) and paler yellow-green, patches where the grass is drying to straw, and a hue shift per blade
  patchScale: 0.08, dryScale: 0.13, dryCoverage: 0.58, hueJitter: 0.3,   // per metre; dry: noise threshold (higher, fewer)
  lushTint: new Color3(0.68, 0.84, 0.88), paleTint: new Color3(1.13, 1.1, 0.9),
  dryColor: new Color3(0.56, 0.47, 0.2),
  lowerBladeWidth: 1.2,                             // lower part of each blade wider; the tip keeps its width
  distributionJitter: 0.35,                         // blades on a jittered grid, offset up to this share of a cell
  windDir: new Vector3(1, 0, 0), windAmplitude: 0.12, windAngularSpeed: 2, windSpatialFrequency: 0.3,
  scaleMin: 0.65, scaleMax: 1.45, widthJitter: 0.15, rootOffset: 0.015,   // per blade: height scale, ± width
  height: 0.6,    // blades at 60% of the clump blade's height (0.22–0.5 m): the player's footsteps show in them
  stepRadius: 0.6, stepPush: 0.45, footPressDown: 0.2, maxBend: 0.45, recoverySeconds: 4.5,
  fogColor: Color3.FromHexString("#303B32").toLinearSpace(),
  moonSheen: new Color3(0.035, 0.045, 0.075),
};
/** Settings per screen shape (portrait phones draw less). tile: side of the square of grass around the player (a multiple
 *  of FIELD.chunk); ring: the blades thin out over the last metres before the tile's edge. count: blades in the tile
 *  (about 99 per m² on desktop, 75 on phones), all of them drawn within lodNear of the player, thinning out to
 *  farDensity of them by lodFar. width widens each blade; cullDistance: chunks whose nearest point is farther than this
 *  from the camera are not drawn. */
const PROFILES = {
  desktop: { tile: 45, ring: 7, count: 200000, width: 1.25, lodNear: 5, lodFar: 20, farDensity: 0.15, fogNear: 24, fogFar: 43, cullDistance: 46 },
  phone: { tile: 40, ring: 6, count: 120000, width: 1.35, lodNear: 4.5, lodFar: 17, farDensity: 0.13, fogNear: 21, fogFar: 37, cullDistance: 40 },
};

// Macro noise shared by the grass (sampled at each clump's root) and the ground: same function, scale and palette, so
// the root of a clump matches the ground around it.
const macroGLSL = `
float mHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float mNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mHash(i), mHash(i + vec2(1, 0)), f.x), mix(mHash(i + vec2(0, 1)), mHash(i + vec2(1, 1)), f.x), f.y);
}
float macroNoise(vec2 xz, float scale) {
  vec2 p = xz * scale;
  return smoothstep(0.3, 0.7, 0.5 * mNoise(p) + 0.3 * mNoise(p * 2.07 + 1.7) + 0.2 * mNoise(p * 4.13 + 3.1));
}
// a cheaper value noise (hash without sin) for the meadow's colour fields
float cHash(vec2 p) { vec3 p3 = fract(p.xyx * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float cNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(cHash(i), cHash(i + vec2(1, 0)), f.x), mix(cHash(i + vec2(0, 1)), cHash(i + vec2(1, 1)), f.x), f.y);
}
// x: deep/lush (0) … pale (1) swathes; y: dry patches (0 green … 1 straw). v = swathe scale, dry scale, dry threshold
vec2 meadow(vec2 xz, vec4 v) {
  vec2 p = xz * v.x, q = xz * v.y;
  float lush = smoothstep(0.22, 0.78, 0.65 * cNoise(p + 11.3) + 0.35 * cNoise(p * 2.3 + 5.1));
  float dry = 0.65 * cNoise(q + 23.7) + 0.35 * cNoise(q * 2.7 + 2.9);
  return vec2(lush, smoothstep(v.z, v.z + 0.16, dry));
}
// relief of the soil (0…1): soft hummocks, clods and a fine grain. The ground shades it with a bumped normal; each grass
// clump takes the relief under its root, so blades on a hummock are lighter and those in a hollow darker, like the soil
float relief(vec2 p) {
  return 0.5 * mNoise(p * 1.3 + 4.1) + 0.32 * mNoise(p * 3.7 + 9.3) + 0.18 * mNoise(p * 9.1 + 1.9);
}
// Surface Gradient bump mapping (Mikkelsen 2020): the height's volume gradient, projected into the surface's tangent
// plane, is the surface gradient; the bumped normal is the surface normal minus it. The height is a function of the
// world position, so its gradient is taken by finite differences in world space (no screen derivatives, no tangents).
vec3 bumpedNormal(vec2 p, vec3 n, float amplitude) {
  const float e = 0.025;
  float h0 = relief(p);
  vec3 grad = vec3(relief(p + vec2(e, 0.0)) - h0, 0.0, relief(p + vec2(0.0, e)) - h0) * (amplitude / e);
  vec3 surfGrad = grad - n * dot(n, grad);
  return normalize(n - surfGrad);
}`;

const vertex = (instanced: boolean) => `
precision highp float;
attribute vec3 position;          // clump-local position
attribute float aH;               // 0 root … 1 tip
${instanced ? "attribute vec2 aInst;             // per instance: lod key, state texel" : "uniform vec2 uClumpData;          // per mesh: lod key, state texel"}
#include<instancesDeclaration>
uniform mat4 viewProjection;
uniform float uTime;
uniform vec3 uWindDir;
uniform vec3 uWind;               // amplitude, angular speed, spatial frequency
uniform vec3 uCam;
uniform vec3 uLod;                // near, far, far density (distance from the player)
uniform vec2 uCenter;             // the player (x, z): the blades are densest around them
uniform vec2 uFog;                // near, far
uniform sampler2D uState;         // rg = bend direction, b = amount, a = hit time
uniform float uStateSize;
uniform vec3 uBend;               // max bend, press down, recovery seconds
uniform float uMacroScale;
uniform vec4 uFocus;              // centre of the grass tile (x, z), ring fade start, ring fade end (distance from it)
uniform vec2 uArea;               // grass stops this far from the bank line (the path's land edge), fading over y metres
uniform vec4 uMeadow;             // swathe scale, dry scale, dry threshold, hue jitter
uniform vec3 uLush;
uniform vec3 uPale;
uniform float uColorVariation;
uniform vec4 uRootShade;          // root blend, root AO, AO fade height, macro variation
varying float vH;
varying float vFog;
varying float vMacro;
varying float vPress;
varying vec3 vTint;               // per blade (all computed at the root, once per vertex instead of per pixel):
varying vec3 vVar;                //   tint = swathe and hue, vVar = brightness, soil relief, share of the dry tip colour
varying float vDry;               //   how dry the blade is
${macroGLSL}
${clearGLSL}
float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
void main() {
#include<instancesVertex>
  vec2 data = ${instanced ? "aInst" : "uClumpData"};
  vec3 basePos = (finalWorld * vec4(position, 1.0)).xyz;
  vec2 rootXZ = vec2(finalWorld[3][0], finalWorld[3][2]);
  float camDist = length(rootXZ - uCam.xz);
  float lodProgress = smoothstep(uLod.x, max(uLod.y, uLod.x + 0.1), length(rootXZ - uCenter));
  // where grass grows: thinned out (by the blade's random key) in a ring before the tile's edge and toward the river
  vec2 rel = rootXZ - uFocus.xy;
  float keep = 1.0 - smoothstep(uFocus.z, uFocus.w, max(abs(rel.x), abs(rel.y)));
  float bank = -54.0 + 1.5 * sin(0.045 * rootXZ.x + 2.2) + 0.7 * sin(0.11 * rootXZ.x + 0.7);   // = riverside bankZ
  keep *= clamp((rootXZ.y - bank - uArea.x) / uArea.y, 0.0, 1.0);
  keep *= 1.0 - max(cleared(rootXZ, 0.25), onPath(rootXZ, 0.22 * mHash(rootXZ * 3.7) - 0.06));
  if (data.x > mix(1.0, clamp(uLod.z, 0.0, 1.0), lodProgress) * keep) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vH = 0.0; vFog = 0.0; vMacro = 0.0; vPress = 0.0;
    vTint = vec3(1.0); vVar = vec3(0.0); vDry = 0.0; return;
  }
  vec2 suv = (vec2(mod(data.y, uStateSize), floor(data.y / uStateSize)) + 0.5) / uStateSize;
  vec4 state = texture2D(uState, suv);
  float progress = clamp((uTime - state.a) / max(uBend.z, 0.001), 0.0, 1.0);
  progress = progress * progress * (3.0 - 2.0 * progress);
  float recovery = (1.0 - progress) * step(0.0001, state.b);
  float amount = state.b * recovery;
  vec3 bend = vec3(state.r, 0.0, state.g) * amount;
  float pressDown = uBend.y * amount / max(uBend.x, 0.001);
  float phase = uWind.y * uTime + dot(rootXZ, uWindDir.xz) * uWind.z + hash21(rootXZ) * 6.2831853;
  float wave = 0.7 * sin(phase) + 0.3 * sin(phase * 1.73 + 0.6);
  vec3 offset = uWindDir * (uWind.x * wave) * (1.0 - 0.7 * clamp(amount / max(uBend.x, 0.001), 0.0, 1.0)) + bend;
  float h = clamp(aH, 0.0, 1.0);
  float w = h * h;
  vec3 pos = basePos + offset * w;
  pos.y -= min(pressDown * w, max(0.0, basePos.y) * 0.8);
  gl_Position = viewProjection * vec4(pos, 1.0);
  vH = h; vFog = smoothstep(uFog.x, uFog.y, camDist);
  vPress = clamp(amount / max(uBend.x, 0.001), 0.0, 1.0);   // trodden grass reads a little darker: the footprints show
  vMacro = macroNoise(rootXZ, uMacroScale);   // at the root, before wind and bending: one value per blade
  // the blade's colour, at its root: brightness, the soil's relief under it, a few sun-dried tips (tipColor2)
  vVar = vec3((hash21(rootXZ) - 0.5) * uColorVariation, (relief(rootXZ) - 0.5) * uRootShade.w * 2.2,
    hash21(rootXZ.yx + 7.1) * hash21(rootXZ + 3.7));
  // the swathe it grows in, tinted per blade toward yellow or blue-green; dry patches dry most of their blades, and
  // here and there a lone dry blade stands among the green
  vec2 field = meadow(rootXZ, uMeadow);
  float hue = (hash21(rootXZ * 1.7 + 9.2) - 0.5) * uMeadow.w;
  // and a finer layer (about 4 m) on top, so the grass right around the player varies too: darker blue-green hollows,
  // lighter yellow-green clumps, and small tufts gone to straw
  float fine = smoothstep(0.15, 0.85, cNoise(rootXZ * uMeadow.x * 3.4 + 31.7));
  vTint = mix(uLush, uPale, field.x) * mix(vec3(0.74, 0.85, 0.95), vec3(1.2, 1.12, 0.85), fine) * (1.0 + hue * vec3(0.6, 0.15, -1.2));
  float tuft = smoothstep(0.7, 0.86, cNoise(rootXZ * uMeadow.y * 6.1 + 17.3)) * 0.55;
  float lone = hash21(rootXZ * 2.3 + 4.4);
  vDry = clamp(max(field.y, tuft) * (0.35 + 0.65 * hash21(rootXZ.yx * 1.3 + 2.1)) + step(0.965, lone) * 0.75, 0.0, 1.0);
}`;

const fragment = `
precision highp float;
uniform vec3 uGroundDark;
uniform vec3 uGroundLight;
uniform vec3 uRootColor;
uniform vec3 uMidColor;
uniform vec3 uTipColor;
uniform vec3 uTipColor2;
uniform vec3 uFogColor;
uniform vec3 uMoon;
uniform vec3 uDryColor;
uniform vec4 uRootShade;          // root blend, root AO, AO fade height, macro variation
varying float vH;
varying float vFog;
varying float vMacro;
varying float vPress;
varying vec3 vTint;
varying vec3 vVar;
varying float vDry;
void main() {
  float h = clamp(vH, 0.0, 1.0);
  float rootToMid = smoothstep(0.0, 0.55, h), midToTip = smoothstep(0.45, 1.0, h);
  // the root takes most of the ground colour under the clump, so the blades grow out of it instead of a dark ring
  vec3 ground = mix(uGroundDark, uGroundLight, vMacro);
  vec3 root = mix(uRootColor, ground, clamp(uRootShade.x, 0.0, 1.0));
  vec3 tip = mix(uTipColor, uTipColor2, vVar.z);
  vec3 color = mix(mix(root, uMidColor, rootToMid), tip, midToTip);
  color *= 1.0 - (1.0 - smoothstep(0.0, max(uRootShade.z, 0.001), h)) * clamp(uRootShade.y, 0.0, 1.0);   // mild root shade
  // per-blade variation, and the shared patches tint the blade above the root the way they tint the ground
  color *= 1.0 + vVar.x + (vMacro - 0.5) * 2.0 * uRootShade.w * rootToMid;
  color *= 1.0 + vVar.y;                                                                    // the soil's relief under it
  // its swathe and hue, fully above the root (the ground carries a third of it, so the root still matches it)
  color *= mix(vec3(1.0), vTint, 0.35 + 0.65 * rootToMid);
  // dry blades turn to straw from the tip down, keeping the blade's light gradient
  color = mix(color, uDryColor * (0.5 + 0.65 * h), vDry * (0.2 + 0.8 * h));
  color += uMoon * h * h;                                                                  // moonlight silvers the tips
  color *= 1.0 - 0.38 * vPress;
  gl_FragColor = vec4(mix(color, uFogColor, vFog), 1.0);
}`;

/** Where nothing grows: up to CLEAR_MAX areas cut out of the grass and its soil (water sunk into the field, set by the
 *  festival). Each is (centre x, z, half size x, z) for a rectangle, or (centre x, z, radius, -1) for a circle. */
const CLEAR_MAX = 4;
/** Paths the festival lays on the meadow (dirt strips): no blades grow on them, at most PATH_MAX segments. */
export const PATH_MAX = 40;
const clearGLSL = `
uniform vec4 uClear[${CLEAR_MAX}];
float cleared(vec2 p, float margin) {
  float c = 0.0;
  for (int i = 0; i < ${CLEAR_MAX}; i++) {
    vec4 a = uClear[i];
    vec2 d = abs(p - a.xy);
    c = max(c, a.w < 0.0 ? step(length(p - a.xy), a.z + margin) : step(d.x, a.z + margin) * step(d.y, a.w + margin));
  }
  return c;
}
uniform vec4 uPath[${PATH_MAX}];       // path segments: a.xz, b.xz (a zero segment is unused)
uniform vec4 uPathW[${PATH_MAX / 4}];  // their half widths, four to a vec4
// how far p is outside the paths (negative inside): each segment is a capsule, so where two meet the dirt runs on
// round, with no corner sticking out; the edge wanders a little (cNoise), the same for the soil and the blades
float pathEdge(vec2 p) {
  float e = 1e4;
  for (int i = 0; i < ${PATH_MAX}; i++) {
    vec4 s = uPath[i];
    vec4 w4 = uPathW[i / 4];
    int j = i - (i / 4) * 4;
    float hw = j == 0 ? w4.x : j == 1 ? w4.y : j == 2 ? w4.z : w4.w;
    if (hw <= 0.0) continue;
    vec2 ab = s.zw - s.xy;
    float t = clamp(dot(p - s.xy, ab) / max(dot(ab, ab), 1e-4), 0.0, 1.0);
    e = min(e, length(p - s.xy - ab * t) - hw);
  }
  return e + (cNoise(p * 0.9 + 7.1) - 0.5) * 0.35 + (cNoise(p * 3.1) - 0.5) * 0.12;
}
float onPath(vec2 p, float margin) { return step(pathEdge(p), margin); }`;
const soilVertex = `
precision highp float;
attribute vec3 position;
uniform mat4 world;
uniform mat4 viewProjection;
varying vec3 vPos;
void main() { vec4 p = world * vec4(position, 1.0); vPos = p.xyz; gl_Position = viewProjection * p; }`;
const soilFragment = `
precision highp float;
uniform vec3 uCam;
uniform vec2 uFog;
uniform vec3 uGroundDark;
uniform vec3 uGroundLight;
uniform vec2 uMacro;              // scale, detail strength
uniform vec3 uFogColor;
uniform vec3 uSky;
uniform vec2 uSkyFog;
uniform vec4 uBump;               // light direction (toward the light, xyz), shading strength
uniform vec4 uMeadow;
uniform vec3 uLush;
uniform vec3 uPale;
uniform vec3 uDryColor;
uniform vec3 uDirt0;              // the dirt paths: darker, damp earth
uniform vec3 uDirt1;              //   and the dry, trodden earth
varying vec3 vPos;
${macroGLSL}
${clearGLSL}
float hash(vec2 p) { return mHash(p); }
vec2 hash2(vec2 p) { return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }
// short blades lying in the ground plane, one per cell, leaning away from the camera (-z) the way upright blades look
// from above; returns coverage, and in t how far along the blade (0 root, 1 tip) and in k a per-blade random
float blades(vec2 p, float cell, float turn, out float t, out float k) {
  vec2 q = p / cell, id = floor(q);
  float best = 0.0; t = 0.0; k = 0.0;
  for (int j = -2; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 c = id + vec2(float(i), float(j));
    vec2 r = hash2(c);
    float a = (r.x - 0.5) * turn;
    vec2 dir = vec2(sin(a), -cos(a));
    float len = 1.5 + 1.2 * r.y;
    vec2 d = q - (c + r);
    float u = dot(d, dir) / len, s = abs(dot(d, vec2(-dir.y, dir.x)));
    float w = 0.2 * (1.0 - u) + 0.02;
    float cover = (1.0 - smoothstep(w * 0.55, w, s)) * step(0.0, u) * step(u, 1.0);
    if (cover > best) { best = cover; t = u; k = hash(c + 17.0); }
  }
  return best;
}
void main() {
  vec2 p = vPos.xz;
  if (cleared(p, 0.0) > 0.5) discard;
  float d = length(p - uCam.xz);
  float near = 1.0 - smoothstep(9.0, 20.0, d), close = 1.0 - smoothstep(5.0, 11.0, d);
  // the same patches and palette as the root of the grass, so a gap between clumps reads as low grass, not a hole
  vec3 c = mix(uGroundDark, uGroundLight, macroNoise(p, uMacro.x));
  // a third of the meadow's swathes and dry patches, as at the root of the blades over it
  vec2 field = meadow(p, uMeadow);
  c *= mix(vec3(1.0), mix(uLush, uPale, field.x), 0.35);
  c = mix(c, uDryColor * 0.5, field.y * 0.22);
  // fine detail: two sizes of low blades lying in the ground, the gaps between them a little darker, the blades lighter
  // toward their tips
  float t, k;
  float b1 = blades(p, 0.17, 1.4, t, k) * near;
  float detail = mix(0.3, 0.6 + 0.4 * t * (0.6 + 0.4 * k), b1);
  float b2 = blades(p + 3.7, 0.09, 1.1, t, k) * close;
  detail = mix(detail, 0.55 + 0.45 * t * (0.6 + 0.4 * k), b2 * 0.8);
  // farther away the blades are finer than a pixel: the detail fades out to the plain shared colour, no shimmer
  detail = mix(0.5, detail, near);
  c *= 1.0 + (detail * 2.0 - 1.0) * uMacro.y;
  // the dirt paths: trodden earth with a soft, wandering edge into the grass, patches of darker damp earth, a few
  // pebbles; the same relief shading as the meadow after it, so the path lies in the ground instead of on it
  float pe = pathEdge(p);
  float dirt = 1.0 - smoothstep(-0.18, 0.12, pe);
  if (dirt > 0.0) {
    vec3 dc = mix(uDirt0, uDirt1, smoothstep(0.25, 0.75, 0.6 * cNoise(p * 0.45 + 3.3) + 0.4 * cNoise(p * 1.7)));
    dc *= 0.9 + 0.2 * cNoise(p * 9.0) * near;                                 // grain
    dc = mix(dc, c * 0.8, smoothstep(-0.55, 0.0, pe) * 0.45);                 // grass worn into the edge
    vec2 sq = p / 0.32, sid = floor(sq), sr = hash2(sid + 9.0);               // pebbles
    float peb = (1.0 - smoothstep(0.05, 0.09, length(sq - sid - 0.2 - 0.6 * sr))) * step(hash(sid + 3.0), 0.12);
    dc = mix(dc, uDirt1 * 1.35, peb * close * 0.8);
    c = mix(c, dc, dirt);
  }
  // relief: the bumped normal against the flat one under the dusk light, faded out before it gets finer than a pixel
  float bumpFade = 1.0 - smoothstep(14.0, 32.0, d);
  if (bumpFade > 0.0) {
    vec3 n = vec3(0.0, 1.0, 0.0), L = normalize(uBump.xyz);
    vec3 nb = bumpedNormal(p, n, 0.09);
    float lit = clamp(dot(nb, L), 0.0, 1.0) / max(dot(n, L), 0.05);
    c *= mix(1.0, clamp(lit, 0.45, 1.6), uBump.w * bumpFade);
    c *= 1.0 + (relief(p) - 0.5) * 0.25 * bumpFade;   // hollows hold a little shade
  }
  // a few wild flowers peeking out between the clumps
  vec2 fq = p / 0.55, fid = floor(fq), fr = hash2(fid + 41.0);
  if (hash(fid + 5.0) < 0.07) {
    float spot = 1.0 - smoothstep(0.028, 0.048, length((fq - fid - 0.15 - 0.7 * fr) * 0.55));
    vec3 petal = fr.x < 0.5 ? vec3(0.95, 0.93, 0.82) : (fr.y < 0.5 ? vec3(0.98, 0.80, 0.22) : vec3(0.86, 0.55, 0.78));
    c = mix(c, petal * 0.72, spot * close * (1.0 - dirt));
  }
  c = mix(c, uFogColor, smoothstep(uFog.x, uFog.y, d));
  gl_FragColor = vec4(mix(c, uSky, clamp((d - uSkyFog.x) / max(uSkyFog.y - uSkyFog.x, 0.1), 0.0, 1.0)), 1.0);
}`;

interface Chunk {
  mesh: Mesh | null;
  ids: number[];            // clump ids, sorted by LOD key
  keys: Float32Array;       // their LOD keys, ascending
  minX: number; maxX: number; minZ: number; maxZ: number;   // in the tile (local)
  ox: number; oz: number;   // where the tile copy holding this chunk sits in the world (a multiple of the tile)
  drawn: number;            // instances drawn this frame
}

export function createGrass(scene: Scene, camera: Camera, onStats: (s: GrassStats) => void) {
  const engine = scene.getEngine();
  const P = PROFILES[innerWidth < innerHeight ? "phone" : "desktop"];
  let mode: GrassMode = "chunked";   // the fast renderer is the default; per-clump objects are the comparison
  let count = P.count;
  let time = 0;
  const half = P.tile / 2;
  // centre of the grass tile: where the camera looks (the player walks just behind it)
  const focus = new Vector2();
  const readFocus = () => {
    const t = (camera as Camera & { target?: Vector3 }).target ?? camera.globalPosition;
    focus.set(t.x, t.z);
  };
  readFocus();
  // the player, set every frame by setCenter; until then, the focus
  const center = focus.clone();

  // per-blade data, indexed by clump id (= state texel)
  let rootX = new Float32Array(0), rootZ = new Float32Array(0), yaw = new Float32Array(0), scale = new Float32Array(0), width = new Float32Array(0), lodKey = new Float32Array(0);
  const cols = Math.round(P.tile / FIELD.chunk), rows = cols;
  let chunks: Chunk[] = [];
  let stateSize = 1, state = new Float32Array(4), stateTex: RawTexture | null = null, dirty = false;

  // dev only, for A/B review: ?grassScatter=random (the old scatter) and ?grassWidth=1 (blades at their original width)
  const ab = new URLSearchParams(import.meta.env.DEV ? location.search : "");
  const gridScatter = ab.get("grassScatter") !== "random";
  const positions = widenBlades(bladePositions, bladeHeight, Number(ab.get("grassWidth") ?? GRASS.lowerBladeWidth));
  let bladeLean = 0, bladeTop = 0;
  for (let i = 0; i < positions.length; i += 3) {
    bladeLean = Math.max(bladeLean, Math.hypot(positions[i], positions[i + 2]));
    bladeTop = Math.max(bladeTop, positions[i + 1]);
  }
  // how far a blade can move: wind + bend + its own lean at max scale
  const pad = bladeLean * GRASS.scaleMax * P.width * (1 + GRASS.widthJitter) + GRASS.windAmplitude + GRASS.maxBend;

  // the meadow's colour fields, the same on the blades and on the ground
  const setMeadow = (m: ShaderMaterial) => {
    m.setVector4("uMeadow", new Vector4(GRASS.patchScale, GRASS.dryScale, GRASS.dryCoverage, GRASS.hueJitter));
    m.setColor3("uLush", GRASS.lushTint);
    m.setColor3("uPale", GRASS.paleTint);
    m.setColor3("uDryColor", GRASS.dryColor);
  };
  const makeMaterial = (instanced: boolean) => {
    const m = new ShaderMaterial(instanced ? "grassChunked" : "grassNaive", scene,
      { vertexSource: vertex(instanced), fragmentSource: fragment }, {
        attributes: instanced ? ["position", "aH", "aInst"] : ["position", "aH"],
        uniforms: ["world", "viewProjection", "uTime", "uWindDir", "uWind", "uCam", "uLod", "uCenter", "uFog", "uStateSize", "uBend", "uFocus", "uArea",
          "uMacroScale", "uGroundDark", "uGroundLight", "uRootColor", "uMidColor", "uTipColor", "uTipColor2", "uFogColor", "uMoon",
          "uColorVariation", "uRootShade", "uClumpData", "uMeadow", "uLush", "uPale", "uDryColor", "uClear", "uPath", "uPathW"],
        samplers: ["uState"],
      });
    m.backFaceCulling = false;
    m.setVector3("uWindDir", GRASS.windDir);
    m.setVector3("uWind", new Vector3(GRASS.windAmplitude, GRASS.windAngularSpeed, GRASS.windSpatialFrequency));
    m.setVector3("uLod", new Vector3(P.lodNear, P.lodFar, P.farDensity));
    m.setVector2("uFog", new Vector2(P.fogNear, P.fogFar));
    m.setVector3("uBend", new Vector3(GRASS.maxBend, GRASS.footPressDown, GRASS.recoverySeconds));
    m.setFloat("uMacroScale", GRASS.macroScale);
    m.setColor3("uGroundDark", GRASS.groundDark);
    m.setColor3("uGroundLight", GRASS.groundLight);
    m.setColor3("uRootColor", GRASS.rootColor);
    m.setColor3("uMidColor", GRASS.midColor);
    m.setVector4("uRootShade", new Vector4(GRASS.rootBlend, GRASS.rootAO, GRASS.rootAOFade, GRASS.macroVariation));
    m.setColor3("uTipColor", GRASS.tipColor);
    m.setColor3("uTipColor2", GRASS.tipColor2);
    m.setColor3("uFogColor", GRASS.fogColor);
    m.setColor3("uMoon", GRASS.moonSheen);
    m.setFloat("uColorVariation", GRASS.colorVariation);
    m.setVector2("uArea", new Vector2(FIELD.pathEdge, FIELD.pathFade));
    setMeadow(m);
    return m;
  };
  const matChunked = makeMaterial(true), matNaive = makeMaterial(false);

  // the ground between the clumps: the grass's ground palette and patches, low blades drawn in and a few flowers, with the
  // same distance fog as the grass, so gaps read as low grass instead of a flat plane
  const soil = new ShaderMaterial("grassSoil", scene, { vertexSource: soilVertex, fragmentSource: soilFragment }, {
    attributes: ["position"], uniforms: ["world", "viewProjection", "uCam", "uFog", "uGroundDark", "uGroundLight", "uMacro", "uFogColor", "uSky", "uSkyFog", "uBump",
      "uMeadow", "uLush", "uPale", "uDryColor", "uClear", "uPath", "uPathW", "uDirt0", "uDirt1"],
  });
  setMeadow(soil);
  const clearAreas = new Array<number>(CLEAR_MAX * 4).fill(0);
  const setClearOn = (m: ShaderMaterial) => m.setArray4("uClear", clearAreas);
  for (const m of [matChunked, matNaive, soil]) setClearOn(m);
  const pathSegs = new Array<number>(PATH_MAX * 4).fill(0), pathW = new Array<number>(PATH_MAX).fill(0);
  const setPathsOn = (m: ShaderMaterial) => { m.setArray4("uPath", pathSegs); m.setArray4("uPathW", pathW); };
  for (const m of [matChunked, matNaive, soil]) setPathsOn(m);
  // farther out it follows the scene fog into the sky colour, like the river, trees and the ground extension
  soil.setColor3("uSky", scene.fogColor);
  soil.setVector2("uSkyFog", new Vector2(scene.fogStart, scene.fogEnd));
  soil.setVector2("uFog", new Vector2(P.fogNear, P.fogFar));
  soil.setColor3("uGroundDark", GRASS.groundDark);
  soil.setColor3("uGroundLight", GRASS.groundLight);
  soil.setColor3("uDirt0", GRASS.dirtDark);
  soil.setColor3("uDirt1", GRASS.dirtLight);
  soil.setVector2("uMacro", new Vector2(GRASS.macroScale, GRASS.detailStrength));
  soil.setColor3("uFogColor", GRASS.fogColor);
  // the field's dusk light comes from beyond the river, low: the relief shows as light fronts and shaded backs
  soil.setVector4("uBump", new Vector4(-0.4, 0.42, -0.85, GRASS.bumpStrength));
  const ground = scene.getMeshByName("field_ground");
  if (ground) ground.material = soil;
  // the ground extension around the Blender ground too: no colour step where the field ends in front of the camera
  const outer = scene.getMeshByName("field_outer");
  if (outer) outer.material = soil;
  // per-clump data, set while the material binds for that mesh (so it always reaches the grass program)
  matNaive.onBindObservable.add((mesh) => {
    const d = mesh.metadata?.clump as [number, number] | undefined;
    if (d) matNaive.getEffect()?.setFloat2("uClumpData", d[0], d[1]);
  });
  // grass never glows: keep it out of the glow layer's extra pass
  const glow = scene.effectLayers.find((l) => l.getClassName() === "GlowLayer") as { addExcludedMesh(m: Mesh): void } | undefined;
  const noGlow = (m: Mesh) => glow?.addExcludedMesh(m);

  // blade template: one blade of the GrassClump mesh from the Unity project
  const blade = new Mesh("grassBlade", scene);
  blade.setVerticesData(VertexBuffer.PositionKind, positions, false, 3);
  blade.setVerticesBuffer(new VertexBuffer(engine, bladeHeight, "aH", false, false, 1));
  blade.setIndices(bladeIndices);
  blade.isPickable = false;
  blade.setEnabled(false);
  let naive: Mesh[] = [];

  // ---------- scatter, binned into chunks
  function scatter() {
    let s = 12345;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    rootX = new Float32Array(count); rootZ = new Float32Array(count); yaw = new Float32Array(count);
    scale = new Float32Array(count); width = new Float32Array(count); lodKey = new Float32Array(count);
    const bins: number[][] = Array.from({ length: cols * rows }, () => []);
    // a jittered grid over the tile (one seed, so chunk borders do not show): one candidate per cell, moved up to
    // ±jitter of a cell. The tile repeats when it wraps, so the grid is sized to tile it seamlessly; extras are
    // dropped at random and a shortfall is filled with random points.
    const pts: number[] = [];
    if (gridScatter) {
      const J = GRASS.distributionJitter;
      const n = Math.max(1, Math.round(Math.sqrt(count))), cell = P.tile / n;
      for (let gz = 0; gz < n; gz++) for (let gx = 0; gx < n; gx++) {
        const x = -half + (gx + 0.5 + (rnd() * 2 - 1) * J) * cell, z = -half + (gz + 0.5 + (rnd() * 2 - 1) * J) * cell;
        pts.push(Math.min(half - 1e-3, Math.max(-half, x)), Math.min(half - 1e-3, Math.max(-half, z)));
      }
      while (pts.length / 2 > count) {
        const k = Math.floor(rnd() * (pts.length / 2)) * 2;
        pts[k] = pts[pts.length - 2]; pts[k + 1] = pts[pts.length - 1]; pts.length -= 2;
      }
    }
    while (pts.length / 2 < count) pts.push(-half + rnd() * P.tile, -half + rnd() * P.tile);
    for (let i = 0; i < count; i++) {
      const x = pts[i * 2], z = pts[i * 2 + 1];
      rootX[i] = x; rootZ[i] = z; yaw[i] = rnd() * Math.PI * 2;
      scale[i] = GRASS.scaleMin + (GRASS.scaleMax - GRASS.scaleMin) * rnd(); lodKey[i] = rnd();
      width[i] = scale[i] * (1 + (rnd() * 2 - 1) * GRASS.widthJitter);
      const cx = Math.min(cols - 1, Math.floor((x + half) / FIELD.chunk));
      const cz = Math.min(rows - 1, Math.floor((z + half) / FIELD.chunk));
      bins[cz * cols + cx].push(i);
    }
    chunks = bins.map((ids, k) => {
      ids.sort((a, b) => lodKey[a] - lodKey[b]);
      const cx = k % cols, cz = Math.floor(k / cols);
      return {
        mesh: null, ids, keys: Float32Array.from(ids, (i) => lodKey[i]), drawn: 0, ox: NaN, oz: NaN,
        minX: -half + cx * FIELD.chunk, maxX: -half + (cx + 1) * FIELD.chunk,
        minZ: -half + cz * FIELD.chunk, maxZ: -half + (cz + 1) * FIELD.chunk,
      };
    });
    stateSize = 1;
    while (stateSize * stateSize < count) stateSize *= 2;
    state = new Float32Array(stateSize * stateSize * 4);
    stateTex?.dispose();
    stateTex = new RawTexture(state, stateSize, stateSize, Constants.TEXTUREFORMAT_RGBA, scene, false, false,
      Texture.NEAREST_SAMPLINGMODE, Constants.TEXTURETYPE_FLOAT);
    stateTex.wrapU = stateTex.wrapV = Texture.CLAMP_ADDRESSMODE;
  }

  const matrix = (i: number, out: Matrix) =>
    Matrix.ComposeToRef(new Vector3(width[i] * P.width, scale[i] * GRASS.height, width[i] * P.width), Quaternion.RotationAxis(Vector3.UpReadOnly, -yaw[i]),
      new Vector3(rootX[i], GRASS.rootOffset, rootZ[i]), out);

  function clear() {
    for (const m of naive) m.dispose();
    naive = [];
    for (const c of chunks) { c.mesh?.dispose(); c.mesh = null; }
  }

  function build() {
    clear();
    if (mode === "chunked") {
      const m = new Matrix();
      chunks.forEach((c, k) => {
        if (!c.ids.length) return;
        const mesh = blade.clone("grassChunk" + k, null, true, false) as Mesh;
        // clones share the template's geometry, and thin-instance buffers live on the geometry: without this every
        // chunk would bind the last chunk's instance buffers and WebGL would drop the draws
        mesh.makeGeometryUnique();
        mesh.setEnabled(true);
        mesh.material = matChunked;
        mesh.metadata = { grass: true };
        noGlow(mesh);
        const matrices = new Float32Array(c.ids.length * 16), inst = new Float32Array(c.ids.length * 2);
        c.ids.forEach((i, n) => { matrix(i, m); m.copyToArray(matrices, n * 16); inst[n * 2] = lodKey[i]; inst[n * 2 + 1] = i; });
        mesh.thinInstanceSetBuffer("matrix", matrices, 16, true);
        mesh.thinInstanceRegisterAttribute("aInst", 2);
        mesh.thinInstanceSetBuffer("aInst", inst, 2, true);
        // tight box around the chunk, padded by how far wind and the foot can move a blade
        mesh.setBoundingInfo(new BoundingInfo(
          new Vector3(c.minX - pad, 0, c.minZ - pad),
          new Vector3(c.maxX + pad, bladeTop * GRASS.scaleMax * GRASS.height + GRASS.rootOffset + 0.05, c.maxZ + pad)));
        mesh.doNotSyncBoundingInfo = true;
        c.mesh = mesh;
        c.ox = c.oz = NaN;
        c.drawn = c.ids.length;
      });
    } else {
      blade.material = matNaive;
      for (let i = 0; i < count; i++) {
        const c = blade.clone("clump" + i, null, true, false) as Mesh;
        c.setEnabled(true);
        const w = matrix(i, Matrix.Identity());
        w.setTranslationFromFloats(rootX[i] + focus.x, GRASS.rootOffset, rootZ[i] + focus.y);
        c.freezeWorldMatrix(w);
        c.metadata = { grass: true, clump: [lodKey[i], i] };
        noGlow(c);
        naive.push(c);
      }
    }
  }

  // ---------- per-chunk distance culling and LOD (chunked mode)
  const smooth = (e0: number, e1: number, x: number) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
  function cullChunks() {
    const cam = camera.globalPosition;
    for (const c of chunks) {
      if (!c.mesh) continue;
      // the copy of the tile that puts this chunk nearest the focus: a chunk left behind jumps a whole tile ahead
      const ox = P.tile * Math.round((focus.x - (c.minX + c.maxX) / 2) / P.tile);
      const oz = P.tile * Math.round((focus.y - (c.minZ + c.maxZ) / 2) / P.tile);
      if (ox !== c.ox || oz !== c.oz) {
        c.ox = ox; c.oz = oz;
        c.mesh.unfreezeWorldMatrix();
        c.mesh.position.set(ox, 0, oz);
        c.mesh.freezeWorldMatrix();
        c.mesh.getBoundingInfo().update(c.mesh.getWorldMatrix());
      }
      const minX = c.minX + ox, maxX = c.maxX + ox, minZ = c.minZ + oz, maxZ = c.maxZ + oz;
      // nothing grows in the river or on the path beyond it
      if (maxZ < FIELD.riverMinZ + FIELD.pathEdge) { c.mesh.isVisible = false; c.drawn = 0; continue; }
      const dx = Math.max(0, minX - cam.x, cam.x - maxX), dz = Math.max(0, minZ - cam.z, cam.z - maxZ);
      const near = Math.hypot(dx, dz);
      if (near > P.cullDistance) { c.mesh.isVisible = false; c.drawn = 0; continue; }
      // the chunk's nearest point to the player sets its density, so no blade the shader would keep is ever cut
      const px = Math.max(0, minX - center.x, center.x - maxX), pz = Math.max(0, minZ - center.y, center.y - maxZ);
      const density = 1 + (P.farDensity - 1) * smooth(P.lodNear, P.lodFar, Math.hypot(px, pz));
      let n = c.keys.length;
      if (density < 1) { let lo = 0, hi = n; while (lo < hi) { const mid = (lo + hi) >> 1; if (c.keys[mid] <= density) lo = mid + 1; else hi = mid; } n = lo; }
      if (n !== c.mesh.thinInstanceCount) c.mesh.thinInstanceCount = n;
      c.drawn = n;
      c.mesh.isVisible = n > 0;
    }
  }

  // ---------- footfalls: push clumps away, keep (direction, amount, hit time) per clump; the shader springs them back
  const steps: Vector2[] = [];   // the player's footfalls, pressed once each
  function stepFoot(foot: Vector2, R: number, push: number) {
    for (const c of chunks) {
      const ox = Number.isNaN(c.ox) ? 0 : c.ox, oz = Number.isNaN(c.oz) ? 0 : c.oz;
      if (foot.x < c.minX + ox - R || foot.x > c.maxX + ox + R || foot.y < c.minZ + oz - R || foot.y > c.maxZ + oz + R) continue;
      for (const i of c.ids) {
        const dx = rootX[i] + ox - foot.x, dz = rootZ[i] + oz - foot.y, dist = Math.hypot(dx, dz);
        const influence = 1 - smooth(0, R, dist);
        if (influence <= 0.0001) continue;
        const o = i * 4;
        const p = smooth(0, 1, (time - state[o + 3]) / GRASS.recoverySeconds);
        const prev = state[o + 2] > 0.0001 ? state[o + 2] * (1 - p) : 0;
        let bx = state[o] * prev + (dist > 0.0001 ? dx / dist : 1) * push * influence;
        let bz = state[o + 1] * prev + (dist > 0.0001 ? dz / dist : 0) * push * influence;
        let amount = Math.hypot(bx, bz);
        if (amount > GRASS.maxBend) { bx *= GRASS.maxBend / amount; bz *= GRASS.maxBend / amount; amount = GRASS.maxBend; }
        state[o] = amount > 0.0001 ? bx / amount : 0; state[o + 1] = amount > 0.0001 ? bz / amount : 0;
        state[o + 2] = amount; state[o + 3] = time;
        dirty = true;
      }
    }
  }

  let c0 = 0, statT = 0;
  const costs: number[] = [];
  const before = scene.onBeforeRenderObservable.add(() => {
    c0 = performance.now();
    time += engine.getDeltaTime() / 1000;
    readFocus();
    for (const s of steps.splice(0)) stepFoot(s, GRASS.stepRadius, GRASS.stepPush);
    if (mode === "chunked") cullChunks();
    if (dirty && stateTex) { stateTex.update(state); dirty = false; }
    const m = mode === "chunked" ? matChunked : matNaive;
    m.setFloat("uTime", time);
    m.setVector4("uFocus", new Vector4(focus.x, focus.y, half - P.ring, half - 0.5));
    m.setVector2("uCenter", center);
    m.setVector3("uCam", camera.globalPosition);
    soil.setVector3("uCam", camera.globalPosition);
    m.setFloat("uStateSize", stateSize);
    if (stateTex) m.setTexture("uState", stateTex);
  });
  const after = scene.onAfterRenderObservable.add(() => {
    costs.push(performance.now() - c0);
    if (costs.length > 40) costs.shift();
    const now = performance.now();
    if (now - statT > 250 && costs.length > 5) {
      statT = now;
      const active = scene.getActiveMeshes();
      let draws = 0, drawn = 0, chunksOn = 0;
      for (let i = 0; i < active.length; i++) if (active.data[i]?.metadata?.grass) draws++;
      const total = chunks.filter((c) => c.ids.length).length;
      if (mode === "chunked") {
        for (const c of chunks) if (c.mesh && c.mesh.isVisible && active.indexOf(c.mesh) >= 0) { chunksOn++; drawn += c.drawn; }
      } else { drawn = draws; chunksOn = total; }
      onStats({ fps: Math.min(60, Math.round(engine.getFps())), ms: costs.reduce((a, b) => a + b, 0) / costs.length, draws, count, mode,
        chunks: chunksOn, chunksTotal: total, drawn });
    }
  });

  scatter();
  build();

  return {
    get mode() { return mode; },
    get count() { return count; },
    setMode(m: GrassMode) { if (m === mode) return; mode = m; costs.length = 0; build(); },
    /** A footfall of the walking player: a small patch of grass pressed aside, springing back like the rest. */
    footstep(x: number, z: number) { steps.push(new Vector2(x, z)); },
    /** Where the player stands: the blades are densest around them. */
    setCenter(x: number, z: number) { center.set(x, z); },
    /** Areas where nothing grows and the soil is cut away (water sunk into the field), at most CLEAR_MAX: a rectangle
     *  [centre x, z, half x, half z] or a circle [centre x, z, radius, -1]. An empty list gives the whole field back. */
    setClear(areas: readonly (readonly [number, number, number, number])[]) {
      clearAreas.fill(0);
      areas.slice(0, CLEAR_MAX).forEach((a, i) => a.forEach((v, k) => { clearAreas[i * 4 + k] = v; }));
      for (const m of [matChunked, matNaive, soil]) setClearOn(m);
    },
    /** Paths laid on the meadow, where no blades grow and the ground is drawn as dirt: segments [a x, a z, b x, b z,
     *  width] (rounded ends, a zero segment is a disc), at most PATH_MAX. An empty list gives the meadow back. */
    setPaths(paths: readonly (readonly [number, number, number, number, number])[]) {
      pathSegs.fill(0); pathW.fill(0);
      paths.slice(0, PATH_MAX).forEach(([ax, az, bx, bz, w], i) => { pathSegs.splice(i * 4, 4, ax, az, bx, bz); pathW[i] = w / 2; });
      for (const m of [matChunked, matNaive, soil]) setPathsOn(m);
    },
    setCount(n: number) { count = n; costs.length = 0; clear(); scatter(); build(); },
    dispose() {
      scene.onBeforeRenderObservable.remove(before);
      scene.onAfterRenderObservable.remove(after);
      clear();
      blade.dispose();
      matChunked.dispose(); matNaive.dispose(); stateTex?.dispose();
    },
  };
}
export type Grass = ReturnType<typeof createGrass>;

/** Lower blades wider (§7.2 of the grass fix guide). The clump mesh stores each blade as pairs of vertices (left, right)
 *  at the same height, so each pair moves apart about its midpoint: by `lower` at the root, easing to none at 65% of
 *  the height; the tip and the blade's length stay as they were. Done once, before wind and bending. */
function widenBlades(pos: Float32Array, height: Float32Array, lower: number) {
  const out = new Float32Array(pos);
  for (let v = 0; v + 1 < height.length; v += 2) {
    const t = Math.min(1, Math.max(0, height[v] / 0.65)), grow = 1 + (lower - 1) * (1 - t * t * (3 - 2 * t));
    for (let a = 0; a < 3; a++) {
      const mid = (pos[v * 3 + a] + pos[v * 3 + 3 + a]) / 2, half = (pos[v * 3 + 3 + a] - pos[v * 3 + a]) / 2;
      out[v * 3 + a] = mid - half * grow; out[v * 3 + 3 + a] = mid + half * grow;
    }
  }
  return out;
}
