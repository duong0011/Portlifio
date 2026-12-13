// Interactive grass field in Babylon.js. The mechanism comes from Duong's Unity grass system (Supercent/GrassShader):
// the GrassClump mesh, root→tip colour, travelling sine wind, distance LOD that thins clumps, and a per-clump bend
// that the player's foot pushes away and that springs back over 3 s. Written the Babylon way:
//   "chunked" — the field is split into 5 m chunks. Each chunk is one thin-instanced draw with a tight bounding box,
//               so the camera frustum culls whole chunks, and chunks past the fog are dropped. Inside a chunk the
//               clumps are sorted by their LOD key, so distance LOD just draws fewer instances (thinInstanceCount):
//               far chunks cost fewer vertices, not only fewer pixels. The bend state is a small float texture holding
//               (direction, amount, hit time); the vertex shader computes the recovery, so the CPU only writes the
//               texels the foot touches.
//   "naive"   — the same clumps as one mesh each (one GameObject per clump): one draw call per clump.
// The pointer is the foot. The scene is right-handed (glTF): the field lies along −Z in front of the camera.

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
import { Matrix, Quaternion, Vector2, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { BoundingInfo } from "@babylonjs/core/Culling/boundingInfo";
import { PointerEventTypes } from "@babylonjs/core/Events/pointerEvents";
import { CLUMP_POSITIONS, CLUMP_HEIGHT, CLUMP_INDICES } from "../data/grassClump.js";

export type GrassMode = "naive" | "chunked";
export interface GrassStats {
  fps: number; ms: number; draws: number; count: number; mode: GrassMode;
  chunks: number; chunksTotal: number; drawn: number;
}

/** Field rectangle in world space (x, z), chunk size and soft edge, in metres. */
export const FIELD = { minX: -28, maxX: 28, minZ: -42, maxZ: 0, chunk: 5, edge: 4, backFade: [-32, -42] as const };

export const GRASS = {
  rootColor: new Color3(0.10, 0.23, 0.05), tipColor: new Color3(0.30, 0.54, 0.13), tipColor2: new Color3(0.39, 0.53, 0.14),
  colorVariation: 0.18,
  windDir: new Vector3(1, 0, 0), windAmplitude: 0.12, windAngularSpeed: 2, windSpatialFrequency: 0.3,
  scaleMin: 0.75, scaleMax: 1.3, rootOffset: 0.015,
  footRadius: 1.4, footPush: 0.38, footPressDown: 0.03, maxBend: 0.45, recoverySeconds: 3,
  fogColor: Color3.FromHexString("#303B32").toLinearSpace(),
  moonSheen: new Color3(0.035, 0.045, 0.075),
};
/** Settings per screen shape (portrait phones draw less). spread widens each clump; cullDistance: chunks whose nearest point is
 *  farther than this are not drawn. */
const PROFILES = {
  desktop: { count: 22000, spread: 1.3, lodNear: 14, lodFar: 35, farDensity: 0.42, fogNear: 24, fogFar: 43, cullDistance: 46 },
  phone: { count: 15000, spread: 1.4, lodNear: 12, lodFar: 31, farDensity: 0.36, fogNear: 21, fogFar: 37, cullDistance: 40 },
};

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
uniform vec3 uLod;                // near, far, far density
uniform vec2 uFog;                // near, far
uniform sampler2D uState;         // rg = bend direction, b = amount, a = hit time
uniform float uStateSize;
uniform vec3 uBend;               // max bend, press down, recovery seconds
varying float vH;
varying vec2 vRoot;
varying float vFog;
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
  float lodProgress = smoothstep(uLod.x, max(uLod.y, uLod.x + 0.1), camDist);
  if (data.x > mix(1.0, clamp(uLod.z, 0.0, 1.0), lodProgress)) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vH = 0.0; vRoot = rootXZ; vFog = 0.0; return;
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
  vH = h; vRoot = rootXZ; vFog = smoothstep(uFog.x, uFog.y, camDist);
}`;

const fragment = `
precision highp float;
uniform vec3 uRootColor;
uniform vec3 uTipColor;
uniform vec3 uTipColor2;
uniform vec3 uFogColor;
uniform vec3 uMoon;
uniform float uColorVariation;
varying float vH;
varying vec2 vRoot;
varying float vFog;
float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
void main() {
  float variation = (hash21(vRoot) - 0.5) * uColorVariation;
  vec3 tip = mix(uTipColor, uTipColor2, hash21(vRoot.yx + 7.1) * hash21(vRoot + 3.7));   // a few sun-dried clumps
  float h = clamp(vH, 0.0, 1.0);
  vec3 color = mix(uRootColor * 0.75, tip, h * (2.0 - h)) * (1.0 + variation);           // darker at the soil
  color += uMoon * h * h;                                                                  // moonlight silvers the tips
  gl_FragColor = vec4(mix(color, uFogColor, vFog), 1.0);
}`;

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
uniform vec3 uRoot;
uniform vec3 uTip;
uniform vec3 uFogColor;
uniform vec3 uSky;
uniform vec2 uSkyFog;
varying vec3 vPos;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec2 hash2(vec2 p) { return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) { return 0.5 * noise(p) + 0.3 * noise(p * 2.07 + 1.7) + 0.2 * noise(p * 4.13 + 3.1); }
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
  float d = length(p - uCam.xz);
  float near = 1.0 - smoothstep(9.0, 20.0, d), close = 1.0 - smoothstep(5.0, 11.0, d);
  vec3 mid = mix(uRoot, uTip, 0.35);
  // ground: dark soil in shade, broad lighter and darker patches
  float region = fbm(p * 0.22);
  vec3 c = mix(uRoot * 0.5, uRoot * 0.85, region);
  float dirt = smoothstep(0.58, 0.74, fbm(p * 0.9 + 9.3)) * (1.0 - region * 0.6);
  c = mix(c, vec3(0.13, 0.10, 0.05), dirt * 0.55 * near);
  // two sizes of low blades over it
  float t, k;
  float b1 = blades(p, 0.17, 1.4, t, k);
  vec3 col1 = mix(uRoot * 0.9, mix(uRoot, uTip, 0.6), t) * (0.8 + 0.4 * k) * (0.85 + 0.3 * region);
  c = mix(c, col1, b1 * near * 0.9);
  float b2 = blades(p + 3.7, 0.09, 1.1, t, k);
  vec3 col2 = mix(uRoot * 0.8, mid, t) * (0.8 + 0.4 * k);
  c = mix(c, col2, b2 * close * 0.75);
  // farther away the blades are finer than a pixel: their average colour instead of a shimmer
  vec3 avg = mix(uRoot * 0.62, mid * 0.82, 0.45 + 0.4 * region);
  c = mix(avg, c, near);
  // a few wild flowers peeking out between the clumps
  vec2 fq = p / 0.55, fid = floor(fq), fr = hash2(fid + 41.0);
  if (hash(fid + 5.0) < 0.07) {
    float spot = 1.0 - smoothstep(0.028, 0.048, length((fq - fid - 0.15 - 0.7 * fr) * 0.55));
    vec3 petal = fr.x < 0.5 ? vec3(0.95, 0.93, 0.82) : (fr.y < 0.5 ? vec3(0.98, 0.80, 0.22) : vec3(0.86, 0.55, 0.78));
    c = mix(c, petal * 0.72, spot * close);
  }
  c = mix(c, uFogColor, smoothstep(uFog.x, uFog.y, d));
  gl_FragColor = vec4(mix(c, uSky, clamp((d - uSkyFog.x) / max(uSkyFog.y - uSkyFog.x, 0.1), 0.0, 1.0)), 1.0);
}`;

interface Chunk {
  mesh: Mesh | null;
  ids: number[];            // clump ids, sorted by LOD key
  keys: Float32Array;       // their LOD keys, ascending
  minX: number; maxX: number; minZ: number; maxZ: number;
  drawn: number;            // instances drawn this frame
}

export function createGrass(scene: Scene, camera: Camera, onStats: (s: GrassStats) => void) {
  const engine = scene.getEngine();
  const P = PROFILES[innerWidth < innerHeight ? "phone" : "desktop"];
  let mode: GrassMode = "chunked";   // the fast renderer is the default; per-clump objects are the comparison
  let count = P.count;
  let time = 0;
  let foot: Vector2 | null = null;

  // per-clump data, indexed by clump id (= state texel)
  let rootX = new Float32Array(0), rootZ = new Float32Array(0), yaw = new Float32Array(0), scale = new Float32Array(0), lodKey = new Float32Array(0);
  const cols = Math.ceil((FIELD.maxX - FIELD.minX) / FIELD.chunk), rows = Math.ceil((FIELD.maxZ - FIELD.minZ) / FIELD.chunk);
  let chunks: Chunk[] = [];
  let stateSize = 1, state = new Float32Array(4), stateTex: RawTexture | null = null, dirty = false;

  let clumpRadius = 0, clumpHeight = 0;
  for (let i = 0; i < CLUMP_POSITIONS.length; i += 3) {
    clumpRadius = Math.max(clumpRadius, Math.hypot(CLUMP_POSITIONS[i], CLUMP_POSITIONS[i + 2]));
    clumpHeight = Math.max(clumpHeight, CLUMP_POSITIONS[i + 1]);
  }
  // how far a blade can move: wind + bend + clump size at max scale
  const pad = clumpRadius * GRASS.scaleMax * P.spread + GRASS.windAmplitude + GRASS.maxBend;

  const makeMaterial = (instanced: boolean) => {
    const m = new ShaderMaterial(instanced ? "grassChunked" : "grassNaive", scene,
      { vertexSource: vertex(instanced), fragmentSource: fragment }, {
        attributes: instanced ? ["position", "aH", "aInst"] : ["position", "aH"],
        uniforms: ["world", "viewProjection", "uTime", "uWindDir", "uWind", "uCam", "uLod", "uFog", "uStateSize", "uBend",
          "uRootColor", "uTipColor", "uTipColor2", "uFogColor", "uMoon", "uColorVariation", "uClumpData"],
        samplers: ["uState"],
      });
    m.backFaceCulling = false;
    m.setVector3("uWindDir", GRASS.windDir);
    m.setVector3("uWind", new Vector3(GRASS.windAmplitude, GRASS.windAngularSpeed, GRASS.windSpatialFrequency));
    m.setVector3("uLod", new Vector3(P.lodNear, P.lodFar, P.farDensity));
    m.setVector2("uFog", new Vector2(P.fogNear, P.fogFar));
    m.setVector3("uBend", new Vector3(GRASS.maxBend, GRASS.footPressDown, GRASS.recoverySeconds));
    m.setColor3("uRootColor", GRASS.rootColor);
    m.setColor3("uTipColor", GRASS.tipColor);
    m.setColor3("uTipColor2", GRASS.tipColor2);
    m.setColor3("uFogColor", GRASS.fogColor);
    m.setColor3("uMoon", GRASS.moonSheen);
    m.setFloat("uColorVariation", GRASS.colorVariation);
    return m;
  };
  const matChunked = makeMaterial(true), matNaive = makeMaterial(false);

  // the ground between the clumps: low blades, soil patches and a few flowers in the grass root colours, with the same
  // distance fog as the grass, so gaps read as undergrowth instead of a flat plane
  const soil = new ShaderMaterial("grassSoil", scene, { vertexSource: soilVertex, fragmentSource: soilFragment }, {
    attributes: ["position"], uniforms: ["world", "viewProjection", "uCam", "uFog", "uRoot", "uTip", "uFogColor", "uSky", "uSkyFog"],
  });
  // farther out it follows the scene fog into the sky colour, like the river, trees and the ground extension
  soil.setColor3("uSky", scene.fogColor);
  soil.setVector2("uSkyFog", new Vector2(scene.fogStart, scene.fogEnd));
  soil.setVector2("uFog", new Vector2(P.fogNear, P.fogFar));
  soil.setColor3("uRoot", GRASS.rootColor);
  soil.setColor3("uTip", GRASS.tipColor);
  soil.setColor3("uFogColor", GRASS.fogColor);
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

  // clump template: the GrassClump mesh from the Unity project
  const clump = new Mesh("grassClump", scene);
  clump.setVerticesData(VertexBuffer.PositionKind, CLUMP_POSITIONS, false, 3);
  clump.setVerticesBuffer(new VertexBuffer(engine, CLUMP_HEIGHT, "aH", false, false, 1));
  clump.setIndices(CLUMP_INDICES);
  clump.isPickable = false;
  clump.setEnabled(false);
  let naive: Mesh[] = [];

  // ---------- scatter, binned into chunks
  function scatter() {
    let s = 12345;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    rootX = new Float32Array(count); rootZ = new Float32Array(count); yaw = new Float32Array(count);
    scale = new Float32Array(count); lodKey = new Float32Array(count);
    const bins: number[][] = Array.from({ length: cols * rows }, () => []);
    // soft edges: fewer clumps in the last few metres at the sides and towards the back, so the field has no hard rim
    const keep = (x: number, z: number) => {
      const side = Math.min(x - FIELD.minX, FIELD.maxX - x) / FIELD.edge;
      const back = (z - FIELD.backFade[1]) / (FIELD.backFade[0] - FIELD.backFade[1]);
      return Math.min(1, side) * Math.min(1, Math.max(0, back));
    };
    for (let i = 0; i < count; i++) {
      let x = 0, z = 0;
      do { x = FIELD.minX + rnd() * (FIELD.maxX - FIELD.minX); z = FIELD.minZ + rnd() * (FIELD.maxZ - FIELD.minZ); } while (rnd() > keep(x, z));
      rootX[i] = x; rootZ[i] = z; yaw[i] = rnd() * Math.PI * 2;
      scale[i] = GRASS.scaleMin + (GRASS.scaleMax - GRASS.scaleMin) * rnd(); lodKey[i] = rnd();
      const cx = Math.min(cols - 1, Math.floor((x - FIELD.minX) / FIELD.chunk));
      const cz = Math.min(rows - 1, Math.floor((z - FIELD.minZ) / FIELD.chunk));
      bins[cz * cols + cx].push(i);
    }
    chunks = bins.map((ids, k) => {
      ids.sort((a, b) => lodKey[a] - lodKey[b]);
      const cx = k % cols, cz = Math.floor(k / cols);
      return {
        mesh: null, ids, keys: Float32Array.from(ids, (i) => lodKey[i]), drawn: 0,
        minX: FIELD.minX + cx * FIELD.chunk, maxX: Math.min(FIELD.maxX, FIELD.minX + (cx + 1) * FIELD.chunk),
        minZ: FIELD.minZ + cz * FIELD.chunk, maxZ: Math.min(FIELD.maxZ, FIELD.minZ + (cz + 1) * FIELD.chunk),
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
    Matrix.ComposeToRef(new Vector3(scale[i] * P.spread, scale[i], scale[i] * P.spread), Quaternion.RotationAxis(Vector3.UpReadOnly, -yaw[i]),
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
        const mesh = clump.clone("grassChunk" + k, null, true, false) as Mesh;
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
          new Vector3(c.maxX + pad, clumpHeight * GRASS.scaleMax + GRASS.rootOffset + 0.05, c.maxZ + pad)));
        mesh.doNotSyncBoundingInfo = true;
        mesh.freezeWorldMatrix();
        c.mesh = mesh;
        c.drawn = c.ids.length;
      });
    } else {
      clump.material = matNaive;
      for (let i = 0; i < count; i++) {
        const c = clump.clone("clump" + i, null, true, false) as Mesh;
        c.setEnabled(true);
        c.freezeWorldMatrix(matrix(i, Matrix.Identity()));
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
      const dx = Math.max(0, c.minX - cam.x, cam.x - c.maxX), dz = Math.max(0, c.minZ - cam.z, cam.z - c.maxZ);
      const near = Math.hypot(dx, dz);
      if (near > P.cullDistance) { c.mesh.isVisible = false; c.drawn = 0; continue; }
      // the nearest point of the chunk sets its density, so no clump the shader would keep is ever cut
      const density = 1 + (P.farDensity - 1) * smooth(P.lodNear, P.lodFar, near);
      let n = c.keys.length;
      if (density < 1) { let lo = 0, hi = n; while (lo < hi) { const mid = (lo + hi) >> 1; if (c.keys[mid] <= density) lo = mid + 1; else hi = mid; } n = lo; }
      if (n !== c.mesh.thinInstanceCount) c.mesh.thinInstanceCount = n;
      c.drawn = n;
      c.mesh.isVisible = n > 0;
    }
  }

  // ---------- foot: push clumps away, keep (direction, amount, hit time) per clump; the shader springs them back
  function stepFoot() {
    if (!foot) return;
    const R = GRASS.footRadius;
    for (const c of chunks) {
      if (foot.x < c.minX - R || foot.x > c.maxX + R || foot.y < c.minZ - R || foot.y > c.maxZ + R) continue;
      for (const i of c.ids) {
        const dx = rootX[i] - foot.x, dz = rootZ[i] - foot.y, dist = Math.hypot(dx, dz);
        const influence = 1 - smooth(0, R, dist);
        if (influence <= 0.0001) continue;
        const o = i * 4;
        const p = smooth(0, 1, (time - state[o + 3]) / GRASS.recoverySeconds);
        const prev = state[o + 2] > 0.0001 ? state[o + 2] * (1 - p) : 0;
        let bx = state[o] * prev + (dist > 0.0001 ? dx / dist : 1) * GRASS.footPush * influence;
        let bz = state[o + 1] * prev + (dist > 0.0001 ? dz / dist : 0) * GRASS.footPush * influence;
        let amount = Math.hypot(bx, bz);
        if (amount > GRASS.maxBend) { bx *= GRASS.maxBend / amount; bz *= GRASS.maxBend / amount; amount = GRASS.maxBend; }
        state[o] = amount > 0.0001 ? bx / amount : 0; state[o + 1] = amount > 0.0001 ? bz / amount : 0;
        state[o + 2] = amount; state[o + 3] = time;
        dirty = true;
      }
    }
  }

  const pointerObs = scene.onPointerObservable.add((pi) => {
    if (pi.type !== PointerEventTypes.POINTERMOVE && pi.type !== PointerEventTypes.POINTERDOWN) return;
    const ray = scene.createPickingRay(scene.pointerX, scene.pointerY, Matrix.Identity(), camera);
    if (ray.direction.y >= -0.001) { foot = null; return; }
    const t = -ray.origin.y / ray.direction.y;
    foot = new Vector2(ray.origin.x + ray.direction.x * t, ray.origin.z + ray.direction.z * t);
  });
  const canvas = engine.getRenderingCanvas();
  const leave = () => { foot = null; };
  canvas?.addEventListener("pointerleave", leave);

  let c0 = 0, statT = 0;
  const costs: number[] = [];
  const before = scene.onBeforeRenderObservable.add(() => {
    c0 = performance.now();
    time += engine.getDeltaTime() / 1000;
    stepFoot();
    if (mode === "chunked") cullChunks();
    if (dirty && stateTex) { stateTex.update(state); dirty = false; }
    const m = mode === "chunked" ? matChunked : matNaive;
    m.setFloat("uTime", time);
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
    setCount(n: number) { count = n; costs.length = 0; clear(); scatter(); build(); },
    dispose() {
      scene.onPointerObservable.remove(pointerObs);
      scene.onBeforeRenderObservable.remove(before);
      scene.onAfterRenderObservable.remove(after);
      canvas?.removeEventListener("pointerleave", leave);
      clear();
      clump.dispose();
      matChunked.dispose(); matNaive.dispose(); stateTex?.dispose();
    },
  };
}
export type Grass = ReturnType<typeof createGrass>;
