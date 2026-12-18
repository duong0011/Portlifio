// The riverside of the field: a curved stone quay instead of the Blender model's square bank blocks, a lit promenade
// with a railing, street lamps and string lights, market stalls with their vendors, people strolling both ways, and the
// bridge carried across the whole view with car lights crossing it.
// Everything is generated here. The static parts are a few merged meshes; the people and the cars move in their
// vertex shaders (one draw call each), so the riverside costs about a dozen draw calls in all.
import type { Scene } from "@babylonjs/core/scene";
import type { Camera } from "@babylonjs/core/Cameras/camera";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { CreateBoxVertexData } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreateSphereVertexData } from "@babylonjs/core/Meshes/Builders/sphereBuilder";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import type { Material } from "@babylonjs/core/Materials/material";
import { Constants } from "@babylonjs/core/Engines/constants";
import { Matrix, Vector2, Vector3, Vector4 } from "@babylonjs/core/Maths/math.vector";
import { Frustum } from "@babylonjs/core/Maths/math.frustum";
import type { GlowLayer } from "@babylonjs/core/Layers/glowLayer";
import type { Kit, Model } from "./kit";
import { bakeClips, packBakes, type Rigs } from "./rig";
import { createRiverWater } from "./riverWater";
import { addBlobSource, ADULT, BLOB_R } from "./blobShadow";

// ------------------------------------------------------------ layout (metres; the camera looks toward -z)
/** The near waterline: the quay's edge. The promenade runs along it; "lateral" distances are measured from it toward the camera. */
const bankZ = (x: number) => -54 + 1.5 * Math.sin(0.045 * x + 2.2) + 0.7 * Math.sin(0.11 * x + 0.7);
const bankSlope = (x: number) => 0.0675 * Math.cos(0.045 * x + 2.2) + 0.077 * Math.cos(0.11 * x + 0.7);
/** The far waterline. */
const farZ = (x: number) => -73.6 + 1.0 * Math.sin(0.05 * x + 0.3) + 0.5 * Math.sin(0.13 * x + 2.0);
const SPAN = 175;              // the river, quay and bridge run this far each way (deep in the fog)
const LAMP = { step: 10, offset: 5, reach: 115, lateral: 1.0, height: 3.35, light: 1.35 };   // light: the lantern hangs over the promenade
const PROM = { from: 0.5, to: 5.8 };   // promenade paving, lateral
const FURNITURE = 5.45;
const BENCHES = [-80, -60, -40, -20, 0, 20, 40, 60, 80], SEAT_Y = 0.46;   // the kit bench's seat height
const MEADOW_TREES: [number, number, string][] = [
  [-30, -16, "env_tree_round"], [-38, -27, "env_tree_tall"], [-33, -39, "env_tree_round"], [-46, -20, "env_tree_small"],
  [31, -18, "env_tree_tall"], [39, -30, "env_tree_round"], [34, -42, "env_tree_small"], [47, -24, "env_tree_round"],
];                // benches, bins and planters along the promenade's lawn edge, lateral
const STALLS = [-90, -70, -50, -30, -10, 10, 30, 50, 70];
const BRIDGE = { deckBottom: 2.55, deckTop: 3.25, roadTop: 3.37, zNear: -68.62, zFar: -71.38, roadNear: -69.1, roadFar: -70.9, ends: [-18, 22], scale: 0.37,
  // two pylons, one either side of the start view (about 37° off its centre), so the fireworks over the middle of the
  // river show clear between them (their outermost shells burst about 27° out)
  pylons: [-50, 50] };

const COMMON = `
float bankZ(float x) { return -54.0 + 1.5 * sin(0.045 * x + 2.2) + 0.7 * sin(0.11 * x + 0.7); }
float bankSlope(float x) { return 0.0675 * cos(0.045 * x + 2.2) + 0.077 * cos(0.11 * x + 0.7); }
uniform vec3 uCam;
uniform vec3 uSky;
uniform vec2 uSkyFog;
// warm light of the street lamps (one every ${LAMP.step} m along the quay): pools on the ground, lit fronts on people
vec3 lampLight(vec3 wp, vec3 n) {
  float k = floor((wp.x - ${LAMP.offset.toFixed(1)}) / ${LAMP.step.toFixed(1)} + 0.5);
  float acc = 0.0;
  for (int i = -1; i <= 1; i++) {
    float lx = (k + float(i)) * ${LAMP.step.toFixed(1)} + ${LAMP.offset.toFixed(1)};
    if (abs(lx) > ${LAMP.reach.toFixed(1)}) continue;
    vec3 L = vec3(lx, ${LAMP.height.toFixed(2)}, bankZ(lx) + ${LAMP.light.toFixed(2)}) - wp;
    float d2 = dot(L, L);
    acc += 1.7 * exp(-d2 / 14.0) * (0.25 + 0.75 * max(dot(L * inversesqrt(d2), n), 0.0));
  }
  vec3 c = acc * vec3(1.0, 0.66, 0.36);
  // the bulbs under each stall's awning light its counter, its vendor and the customers in front
  float sx = clamp(floor((wp.x - 10.0) / 20.0 + 0.5), -4.0, 3.0) * 20.0 + 10.0;
  vec3 S = vec3(sx, 1.95, bankZ(sx) + 2.6) - wp;
  float s2 = dot(S, S);
  c += 1.1 * exp(-s2 / 3.5) * (0.3 + 0.7 * max(dot(S * inversesqrt(s2), n), 0.0)) * vec3(1.0, 0.78, 0.5);
  return c;
}
vec3 ambient(vec3 n) { return vec3(0.17, 0.19, 0.27) * (0.65 + 0.35 * n.y); }
vec3 fogged(vec3 c, vec3 wp) {
  float f = clamp((length(wp - uCam) - uSkyFog.x) / (uSkyFog.y - uSkyFog.x), 0.0, 1.0);
  return mix(c, uSky, f);
}`;

// static props: vertex colour; alpha 0 marks a light (shown at full strength, unlit)
const propsVertex = `precision highp float;
attribute vec3 position; attribute vec3 normal; attribute vec4 color;
uniform mat4 viewProjection;
varying vec3 vW; varying vec3 vN; varying vec4 vC;
void main() { vW = position; vN = normal; vC = color; gl_Position = viewProjection * vec4(position, 1.0); }`;
const litFragment = `precision highp float;
${COMMON}
varying vec3 vW; varying vec3 vN; varying vec4 vC;
void main() {
  vec3 n = normalize(vN);
  vec3 c = vC.a < 0.5 ? vC.rgb : vC.rgb * (ambient(n) + lampLight(vW, n));
  gl_FragColor = vec4(fogged(c, vW), 1.0);
}`;

// the promenade: stone paving, lighter kerbs on both edges, the lamps' pools of light
const promFragment = `precision highp float;
${COMMON}
varying vec3 vW; varying vec3 vN; varying vec4 vC;
float h(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 15731.7); }
void main() {
  float s = vW.z - bankZ(vW.x);
  vec3 stone = vec3(0.30, 0.27, 0.235);
  stone *= 0.9 + 0.2 * h(floor(vec2(vW.x / 1.2, s / 0.9)));
  float kerb = max(1.0 - smoothstep(${PROM.from.toFixed(2)} + 0.22, ${PROM.from.toFixed(2)} + 0.3, s), smoothstep(${PROM.to.toFixed(2)} - 0.3, ${PROM.to.toFixed(2)} - 0.22, s));
  stone = mix(stone, vec3(0.42, 0.40, 0.37), kerb);
  vec3 c = stone * (ambient(vec3(0, 1, 0)) + lampLight(vW, vec3(0, 1, 0)));
  gl_FragColor = vec4(fogged(c, vW), 1.0);
}`;

// people: one instanced mesh per character model. Each instance carries its person (start x, speed, lateral, facing) and
// (phase, scale, index); each vertex its body part (part, pivot x, pivot y). Walkers follow the quay's curve and wrap
// around far out in the fog; legs and arms swing about the hip and shoulder. The models face +x here (kit +z turned).
const peopleVertex = `precision highp float;
attribute vec3 position; attribute vec3 normal; attribute vec4 color; attribute vec4 aPart; attribute vec4 aWho; attribute vec4 aInst;
uniform mat4 viewProjection; uniform float uTime;
uniform vec4 uHold;   // (person, x, facing, on): the person the player talks to stops there and turns to the player
varying vec3 vW; varying vec3 vN; varying vec4 vC;
float bankZ(float x) { return -54.0 + 1.5 * sin(0.045 * x + 2.2) + 0.7 * sin(0.11 * x + 0.7); }
float bankSlope(float x) { return 0.0675 * cos(0.045 * x + 2.2) + 0.077 * cos(0.11 * x + 0.7); }
vec2 turn(vec2 v, float a) { float c = cos(a), s = sin(a); return vec2(v.x * c - v.y * s, v.x * s + v.y * c); }
// height of a sole point (fx ahead of the ankle, on the ground at rest) once the knee folds kb and the hip swings th
float footY(float th, float kb, float hipY, float kneeY, float fx) {
  vec2 q = turn(vec2(fx, -kneeY), kb) + vec2(0.0, kneeY - hipY);
  return hipY + turn(q, th).y;
}
void main() {
  float moving = step(0.001, abs(aWho.y));
  float x = aWho.x;
  if (moving > 0.5) x = mod(aWho.x + aWho.y * uTime + 112.0, 224.0) - 112.0;
  float a = moving > 0.5 ? atan(bankSlope(x)) + (aWho.y < 0.0 ? 3.14159265 : 0.0) : aWho.w;
  float talking = uHold.w > 0.5 && abs(aInst.z - uHold.x) < 0.5 ? 1.0 : 0.0;
  if (talking > 0.5) { x = uHold.y; a = uHold.z; moving = 0.0; }
  float sc = aInst.y;
  vec3 p = position * sc;
  vec2 piv = aPart.yz * sc;   // the body's is (0, 0): it does not turn, except a skirt's hem below
  float cyc = uTime * abs(aWho.y) * 3.3 + aInst.x;
  float legAmp = floor(aPart.w) / 100.0, toe = fract(aPart.w);
  float sw = moving > 0.5 ? sin(cyc) : 0.0;
  float idle = (1.0 - moving) * sin(uTime * (1.4 + talking * 3.0) + aInst.x) * (1.0 + talking);   // standing people: a slow gesture of the arms
  float ang = 0.0;
  if (aPart.x > 0.5 && aPart.x < 1.5) ang = legAmp * sw;
  else if (aPart.x > 1.5 && aPart.x < 2.5) ang = -legAmp * sw;
  else if (aPart.x > 2.5 && aPart.x < 3.5) ang = -0.42 * sw + 0.12 * idle;
  else if (aPart.x > 3.5) ang = 0.42 * sw + 0.25 * max(idle, 0.0);
  else if (legAmp < 0.3) {
    // a skirt or dress (short swing): its lower part follows the thigh on its side about the hip, fading out to the waist,
    // so the legs stay under it
    float hipY = aInst.w;
    float follow = clamp((hipY - position.y) / (0.6 * hipY), 0.0, 1.0) * clamp(-position.z / 0.1, -1.0, 1.0);
    ang = legAmp * sw * follow;
    piv = vec2(0.0, hipY * sc);
  }
  // knees and elbows: the part below the joint folds about it, blended over 14 cm. The knee of the leg swinging forward
  // folds back (most at mid-swing), the standing one stays straight; the elbows bend a little, more on the arm forward
  float hipY = aInst.w, kneeY = 0.55 * hipY;
  float fold = (legAmp < 0.3 ? 1.2 : 1.9) * legAmp * moving, cc = cos(cyc);
  float k1 = -fold * max(0.0, cc), k2 = -fold * max(0.0, -cc);
  float jAng = 0.0, jY = 0.0;
  if (aPart.x > 0.5 && aPart.x < 1.5) { jAng = k1; jY = kneeY; }
  else if (aPart.x > 1.5 && aPart.x < 2.5) { jAng = k2; jY = kneeY; }
  else if (aPart.x > 2.5 && aPart.x < 3.5) { jAng = 0.15 + moving * (0.17 + 0.3 * max(0.0, -sw)); jY = aPart.z - 0.3 * hipY; }
  else if (aPart.x > 3.5) { jAng = 0.15 + moving * (0.17 + 0.3 * max(0.0, sw)); jY = aPart.z - 0.3 * hipY; }
  vec3 n = normal;
  if (jAng != 0.0) {
    float t = clamp((jY - position.y) / 0.14 + 0.5, 0.0, 1.0), b = jAng * t * t * (3.0 - 2.0 * t);
    vec2 jp = vec2(aPart.y, jY) * sc;
    p.xy = turn(p.xy - jp, b) + jp;
    n.xy = turn(n.xy, b);
  }
  p.xy = turn(p.xy - piv, ang) + piv;
  n.xy = turn(n.xy, ang);
  // the standing foot stays on the ground: the body comes down by as much as the lowest sole point (toe or heel of
  // either foot) has risen or sunk
  float th = legAmp * sw;
  float low = min(min(footY(th, k1, hipY, kneeY, toe), footY(th, k1, hipY, kneeY, -0.04)),
                  min(footY(-th, k2, hipY, kneeY, toe), footY(-th, k2, hipY, kneeY, -0.04)));
  p.y -= moving * sc * low;
  float ca = cos(a), sa = sin(a);
  vec3 w = vec3(p.x * ca - p.z * sa, p.y, p.x * sa + p.z * ca) + vec3(x, 0.035, bankZ(x) + aWho.z);
  vW = w; vN = vec3(n.x * ca - n.z * sa, n.y, n.x * sa + n.z * ca); vC = color;
  gl_Position = viewProjection * vec4(w, 1.0);
}`;

// rigged people (blender-rig/): the same walk along the quay, but each vertex skinned by its bones' matrices from a
// texture of baked clips (uBones: a frame's bones side by side, uBonesTex.z frames a row). Per instance aClip: the clip's
// first frame, its length, frames a second (a walker's in step with its pace), and the first frame of its Talk (all
// Talks are uTalk frames long), played when it is the one the player talks to.
const rigPeopleVertex = `precision highp float;
attribute vec3 position; attribute vec3 normal; attribute vec4 color; attribute vec4 aBoneI; attribute vec4 aBoneW;
attribute vec4 aWho; attribute vec4 aInst; attribute vec4 aClip;
uniform mat4 viewProjection; uniform float uTime; uniform vec4 uHold;
uniform sampler2D uBones; uniform vec4 uBonesTex; uniform float uTalk;   // (width, height, frames a row, bones)
varying vec3 vW; varying vec3 vN; varying vec4 vC;
float bankZ(float x) { return -54.0 + 1.5 * sin(0.045 * x + 2.2) + 0.7 * sin(0.11 * x + 0.7); }
float bankSlope(float x) { return 0.0675 * cos(0.045 * x + 2.2) + 0.077 * cos(0.11 * x + 0.7); }
mat4 bone(float b, float frame) {
  float row = floor(frame / uBonesTex.z), col = frame - row * uBonesTex.z;
  float u = (col * uBonesTex.w * 4.0 + b * 4.0 + 0.5) / uBonesTex.x, du = 1.0 / uBonesTex.x, v = (row + 0.5) / uBonesTex.y;
  return mat4(texture2D(uBones, vec2(u, v)), texture2D(uBones, vec2(u + du, v)), texture2D(uBones, vec2(u + 2.0 * du, v)), texture2D(uBones, vec2(u + 3.0 * du, v)));
}
mat4 skin(float frame) {
  return bone(aBoneI.x, frame) * aBoneW.x + bone(aBoneI.y, frame) * aBoneW.y + bone(aBoneI.z, frame) * aBoneW.z + bone(aBoneI.w, frame) * aBoneW.w;
}
void main() {
  float moving = step(0.001, abs(aWho.y));
  float x = aWho.x;
  if (moving > 0.5) x = mod(aWho.x + aWho.y * uTime + 112.0, 224.0) - 112.0;
  float a = moving > 0.5 ? atan(bankSlope(x)) + (aWho.y < 0.0 ? 3.14159265 : 0.0) : aWho.w;
  float start = aClip.x, count = aClip.y, rate = aClip.z;
  if (uHold.w > 0.5 && abs(aInst.z - uHold.x) < 0.5) { x = uHold.y; a = uHold.z; start = aClip.w; count = uTalk; rate = 30.0; }
  float f = mod(uTime * rate + aInst.x * count, count), f0 = floor(f), k = f - f0, f1 = mod(f0 + 1.0, count);
  // far ones (aInst.w, set each frame by cullCrowd): one baked frame, half the bone fetches
  mat4 m = aInst.w > 0.5 ? skin(start + f0) : skin(start + f0) * (1.0 - k) + skin(start + f1) * k;
  float sc = aInst.y;
  vec3 p = (m * vec4(position, 1.0)).xyz * sc;
  vec3 n = mat3(m) * normal;
  float ca = cos(a), sa = sin(a);
  vec3 w = vec3(p.x * ca - p.z * sa, p.y, p.x * sa + p.z * ca) + vec3(x, 0.035, bankZ(x) + aWho.z);
  vW = w; vN = vec3(n.x * ca - n.z * sa, n.y, n.x * sa + n.z * ca); vC = color;
  gl_Position = viewProjection * vec4(w, 1.0);
}`;

// car lights on the bridge: yellow headlights and red tail lights, billboards that wrap around far out in the fog
const carsVertex = `precision highp float;
attribute vec3 position; attribute vec2 uv; attribute vec4 color;
uniform mat4 viewProjection; uniform mat4 view; uniform float uTime; uniform vec3 uCam; uniform vec2 uSkyFog;
varying vec2 vUV; varying vec4 vC;
void main() {
  float x = mod(position.x + position.y * uTime + ${SPAN.toFixed(1)}, ${(2 * SPAN).toFixed(1)}) - ${SPAN.toFixed(1)};
  vec3 c = vec3(x, ${(BRIDGE.roadTop + 0.3).toFixed(2)}, position.z);
  vec3 right = vec3(view[0][0], view[1][0], view[2][0]), up = vec3(view[0][1], view[1][1], view[2][1]);
  float size = 0.75;
  vec3 wp = c + (right * (uv.x - 0.5) + up * (uv.y - 0.5)) * size;
  float f = clamp((length(c - uCam) - uSkyFog.x) / (uSkyFog.y - uSkyFog.x), 0.0, 1.0);
  vUV = uv; vC = vec4(color.rgb, color.a * (1.0 - f));
  gl_Position = viewProjection * vec4(wp, 1.0);
}`;
const carsFragment = `precision highp float;
varying vec2 vUV; varying vec4 vC;
void main() {
  float d = length(vUV - 0.5) * 2.0;
  float core = 1.0 - smoothstep(0.0, 0.32, d);
  float halo = exp(-d * d * 7.0) * 0.4 * (1.0 - smoothstep(0.8, 1.0, d));
  gl_FragColor = vec4(vC.rgb * (core * 2.4 + halo) * vC.a, 1.0);
}`;

// ------------------------------------------------------------ geometry
type RGBA = [number, number, number, number];
const BOX = new Map<string, VertexData>();
const boxData = (w: number, h: number, d: number) => {
  const k = `${w}|${h}|${d}`;
  let v = BOX.get(k);
  if (!v) { v = CreateBoxVertexData({ width: w, height: h, depth: d }); BOX.set(k, v); }
  return v;
};

/** Collects boxes (and their per-vertex extras) into one mesh. */
export class Geo {
  p: number[] = []; n: number[] = []; c: number[] = []; i: number[] = []; ex: number[][] = [];
  box(w: number, h: number, d: number, m: Matrix, color: RGBA, extras: number[][] = []) {
    this.shape(boxData(w, h, d), m, color, extras);
  }
  /** Adds any vertex data (a box, a sphere...) transformed by m, in one colour. */
  shape(vd: VertexData, m: Matrix, color: RGBA, extras: number[][] = []) {
    const P = vd.positions!, N = vd.normals!, base = this.p.length / 3;
    const v = new Vector3(), nn = new Vector3();
    for (let k = 0; k < P.length; k += 3) {
      Vector3.TransformCoordinatesFromFloatsToRef(P[k], P[k + 1], P[k + 2], m, v);
      Vector3.TransformNormalFromFloatsToRef(N[k], N[k + 1], N[k + 2], m, nn);
      this.p.push(v.x, v.y, v.z); this.n.push(nn.x, nn.y, nn.z); this.c.push(...color);
      extras.forEach((e, j) => { (this.ex[j] ||= []).push(...e); });
    }
    for (const ix of vd.indices!) this.i.push(base + ix);
  }
  /** Adds a model part (kit.ts) transformed by m; extras are the same for all its vertices. */
  add(part: { p: number[]; n: number[]; c: number[]; i: number[] }, m: Matrix, extras: number[][] = []) {
    const base = this.p.length / 3, v = new Vector3(), nn = new Vector3(), P = part.p, N = part.n;
    for (let k = 0; k < P.length; k += 3) {
      Vector3.TransformCoordinatesFromFloatsToRef(P[k], P[k + 1], P[k + 2], m, v);
      Vector3.TransformNormalFromFloatsToRef(N[k], N[k + 1], N[k + 2], m, nn);
      this.p.push(v.x, v.y, v.z); this.n.push(nn.x, nn.y, nn.z);
      extras.forEach((e, j) => { (this.ex[j] ||= []).push(...e); });
    }
    for (let k = 0; k < part.c.length; k++) this.c.push(part.c[k]);
    for (const ix of part.i) this.i.push(base + ix);
  }
  /** Adds a model bent along the quay: its length (x) stretched from x0 to x1 on the waterline, its height and depth
   *  kept in the quay's frame at each point, so modules laid end to end meet without gaps or steps at the curve. */
  bend(part: { p: number[]; n: number[]; c: number[]; i: number[] }, from: number, to: number, x0: number, x1: number, lateral: number) {
    const base = this.p.length / 3, v = new Vector3(), nn = new Vector3(), P = part.p, N = part.n;
    for (let k = 0; k < P.length; k += 3) {
      const f = quay(x0 + ((P[k] - from) / (to - from)) * (x1 - x0), lateral);
      Vector3.TransformCoordinatesFromFloatsToRef(0, P[k + 1], P[k + 2], f, v);
      Vector3.TransformNormalFromFloatsToRef(N[k], N[k + 1], N[k + 2], f, nn);
      this.p.push(v.x, v.y, v.z); this.n.push(nn.x, nn.y, nn.z);
    }
    for (let k = 0; k < part.c.length; k++) this.c.push(part.c[k]);
    for (const ix of part.i) this.i.push(base + ix);
  }
  /** Splits the triangles into pieces size metres wide along x (by their centre), so the camera can cull them. */
  split(size: number) {
    const out = new Map<number, { g: Geo; map: Map<number, number> }>();
    for (let t = 0; t < this.i.length; t += 3) {
      const a = this.i[t], b = this.i[t + 1], c = this.i[t + 2];
      const key = Math.floor((this.p[a * 3] + this.p[b * 3] + this.p[c * 3]) / 3 / size);
      let o = out.get(key);
      if (!o) out.set(key, o = { g: new Geo(), map: new Map() });
      for (const v of [a, b, c]) {
        let nv = o.map.get(v);
        if (nv === undefined) {
          nv = o.g.p.length / 3;
          o.map.set(v, nv);
          o.g.p.push(this.p[v * 3], this.p[v * 3 + 1], this.p[v * 3 + 2]);
          o.g.n.push(this.n[v * 3], this.n[v * 3 + 1], this.n[v * 3 + 2]);
          o.g.c.push(this.c[v * 4], this.c[v * 4 + 1], this.c[v * 4 + 2], this.c[v * 4 + 3]);
        }
        o.g.i.push(nv);
      }
    }
    return [...out.values()].map((o) => o.g);
  }
  mesh(name: string, scene: Scene, mat: Material, extraNames: string[] = [], colors = true) {
    const mesh = new Mesh(name, scene);
    const vd = new VertexData();
    vd.positions = this.p; vd.normals = this.n; vd.indices = this.i;
    if (colors) vd.colors = this.c;
    vd.applyToMesh(mesh, false);
    extraNames.forEach((k, j) => mesh.setVerticesData(k, this.ex[j], true, 4));
    mesh.material = mat;
    mesh.isPickable = false;
    mesh.alwaysSelectAsActiveMesh = true;   // the people and cars move in the shader: no culling by the static bounds
    return mesh;
  }
}

/** Frame on the quay at x: local +x along the waterline, +z toward the camera (away from the water), y up. */
const quay = (x: number, lateral: number, y = 0, yaw = 0) => {
  const a = Math.atan(bankSlope(x));
  return Matrix.RotationY(-a - yaw).multiply(Matrix.Translation(x - Math.sin(a) * lateral, y, bankZ(x) + Math.cos(a) * lateral));
};
export const T = (x: number, y: number, z: number) => Matrix.Translation(x, y, z);
const along = (local: Matrix, frame: Matrix) => local.multiply(frame);

/** A flat strip between two curves z = a(x) and z = b(x) at height y, normals up. */
function strip(name: string, scene: Scene, a: (x: number) => number, b: (x: number) => number, y: number, step: number) {
  const p: number[] = [], n: number[] = [], uv: number[] = [], idx: number[] = [];
  let k = 0;
  for (let x = -SPAN; x <= SPAN + 0.01; x += step, k++) {
    p.push(x, y, a(x), x, y, b(x)); n.push(0, 1, 0, 0, 1, 0); uv.push(x, 0, x, 1);
    if (k > 0) { const o = (k - 1) * 2; idx.push(o, o + 2, o + 1, o + 1, o + 2, o + 3); }
  }
  // keep the faces up, whichever winding Babylon's front face is
  const test: number[] = [];
  VertexData.ComputeNormals(p, idx, test);
  if (test[1] < 0) for (let j = 0; j < idx.length; j += 3) [idx[j + 1], idx[j + 2]] = [idx[j + 2], idx[j + 1]];
  const mesh = new Mesh(name, scene);
  const vd = new VertexData();
  vd.positions = p; vd.normals = n; vd.uvs = uv; vd.indices = idx;
  vd.applyToMesh(mesh, false);
  mesh.isPickable = false;
  return mesh;
}

// small seeded random, so the stalls and people are the same on every visit
let seed = 7;
const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const pick = <T,>(a: readonly T[]) => a[Math.floor(rnd() * a.length)];
export const lin = (hex: string, a = 1): RGBA => {
  const v = parseInt(hex.slice(1), 16), f = (c: number) => Math.pow(c / 255, 2.2);
  return [f(v >> 16), f((v >> 8) & 255), f(v & 255), a];
};
const glowing = (hex: string, k: number): RGBA => { const c = lin(hex); return [c[0] * k, c[1] * k, c[2] * k, 0]; };

const SHIRTS = ["#C8402F", "#2F6FC8", "#E0B53A", "#3BA58F", "#E8E2D4", "#8E4FB8", "#D9733A", "#4A8F3B", "#C84F86", "#5B6E8C"];
const AWNINGS = ["#C8402F", "#2F8F8A", "#E0A93A", "#7E4FB0", "#2F6FC8", "#D9733A"];
const SIGNS = ["#FF5FA2", "#4FE3FF", "#FFD24F", "#7DFF8A", "#FF8A3D"];

interface Person {
  kind: "vendor" | "customer" | "watcher" | "walker"; stall?: number;
  x: number; speed: number; lateral: number; yaw: number; scale?: number;
  idx?: number; phase?: number; head?: number;
  mesh?: Mesh; inst?: number; who?: Float32Array;   // its instance in its model's crowd mesh
}
// what the people say when the player talks to them (each press of E: the next line)
// the stalls: what each one sells (the kit's env_stall_<kind>, env_food_<kind's food>), the vendor who stands there,
// what the player gets, and what the vendor says (the first line comes with the food)
export type StallKind = "corn" | "tea" | "pho" | "skewers" | "icecream" | "sugarcane" | "banhmi" | "coconut" | "fruit";
const STALL_KINDS: StallKind[] = ["corn", "tea", "pho", "skewers", "icecream", "sugarcane", "banhmi", "coconut", "fruit"];
const OLD_STALLS: StallKind[] = ["corn", "tea", "banhmi"];
export const FOOD: Record<StallKind, { model: string; name: string; vendor: string; lines: string[] }> = {
  corn: { model: "corn", name: "a grilled corn", vendor: "vendor_corn", lines: ["Grilled corn, hot off the coals!", "The developer up in the studio buys two every Friday. Says it helps him debug."] },
  tea: { model: "tea", name: "a brown sugar bubble tea", vendor: "vendor_tea", lines: ["Bubble tea? Brown sugar is the best one.", "Heard the guy in the studio makes playable ads. The Arcade door has seven of them and his own game, go play!"] },
  pho: { model: "pho", name: "a bowl of pho", vendor: "vendor_banhmi", lines: ["Pho, the broth simmered all night!", "Looking for his skills? There's a whole bookshelf of them back in the studio."] },
  skewers: { model: "skewer", name: "a grilled skewer", vendor: "vendor_banhmi", lines: ["Skewers off the grill, two for one tonight!", "Make a wish when a shooting star crosses the sky. They do, if you wait."] },
  icecream: { model: "icecream", name: "a coconut ice cream", vendor: "vendor_tea", lines: ["Ice cream! Coconut, durian or mango?", "The CV is on the printer in the studio, if you're hiring."] },
  sugarcane: { model: "sugarcane", name: "a sugarcane juice", vendor: "vendor_corn", lines: ["Sugarcane juice, pressed right here!", "You walked all the way here through the grass? It springs back, you know. Some shader trick."] },
  banhmi: { model: "banhmi", name: "a banh mi", vendor: "vendor_banhmi", lines: ["Banh mi! Best on the river.", "Want to reach the developer? The phone in the studio has his contacts."] },
  coconut: { model: "coconut", name: "a fresh coconut", vendor: "vendor_corn", lines: ["Fresh coconut, cold and sweet!", "Stay for the fireworks over the river. The big heart comes back every few seconds."] },
  fruit: { model: "fruit", name: "a cup of mango and watermelon", vendor: "vendor_tea", lines: ["Mango, watermelon, pineapple, cut fresh!", "Chúc mừng năm mới! A sweet start to the year."] },
};
const LINES: Record<Exclude<Person["kind"], "vendor">, string[][]> = {
  customer: [["Can't decide what to get...", "Everything smells so good here."], ["I come here every night.", "The string lights make it, don't they?"], ["Mm, try the corn!"], ["Waiting for my order.", "Have you seen the cars on the bridge? Never stops."]],
  watcher: [["The moon on the water... I could stay all night."], ["Shh, I'm counting shooting stars.", "Four so far!"], ["The bridge goes on forever from here."], ["Quiet river, busy promenade. Perfect."]],
  walker: [["Lovely night for a walk!"], ["Hi there! Push through the grass, it bends around you.", "200,000 blades of it, apparently."], ["Race you to the bridge!"], ["Sorry, can't stop, the night market closes soon!"], ["Have you met Duckie? Great guide.", "Very loud quacks though."], ["Evening! Try the stalls by the lamps."]],
};

// the crowd's character models (kit.ts)
const CROWD = ["woman_dress", "man_tshirt", "woman_jacket", "man_hoodie", "office_man", "grandpa", "hijab_woman", "worker", "teen_girl", "grandma"];
const KIDS = ["kid_boy", "kid_girl"];
const SKIRTS = ["woman_dress", "teen_girl", "grandma", "kid_girl", "hijab_woman"];
const PART_ID: Record<string, number> = { body: 0, legL: 1, legR: 2, armL: 3, armR: 4 };
/** kit +z (the model's front) to +x, the way the crowd shader walks: (x, y, z) -> (z, y, -x) */
const FACE_X = Matrix.FromValues(0, 0, -1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1);
function crowdGeo(model: Model) {
  const g = new Geo();
  // packed in aPart.w: the leg swing (rad, x100; short for skirts and dresses, the legs would come through) + the toe's
  // reach out from under the hip (m, < 1), which the shader uses to keep the standing foot on the ground
  const legs = model.parts.filter((q) => q.role === "legL" || q.role === "legR"), P = legs.flatMap((q) => q.p);
  let low = Infinity, toe = 0;
  for (let k = 1; k < P.length; k += 3) low = Math.min(low, P[k]);
  for (let k = 1; k < P.length; k += 3) if (P[k] < low + 0.04) toe = Math.max(toe, Math.abs(P[k + 1] - (legs[0]?.pivot.z ?? 0)));
  // the grandma takes the shortest steps: her long skirt is the narrowest at the hem
  const swing = model.name.endsWith("grandma") ? 16 : SKIRTS.some((s) => model.name.endsWith(s)) ? 24 : 50;
  for (const part of model.parts) g.add(part, FACE_X, [[PART_ID[part.role] ?? 0, part.pivot.z, part.pivot.y, swing + Math.min(0.99, toe)]]);
  return g;
}
/** The old box figure, if the kit has no characters. */
function boxPersonGeo() {
  const g = new Geo(), shirt = lin("#2F6FC8"), pants = lin("#2A3142"), skin = lin("#C99A72"), hair = lin("#1B1512");
  const part = (id: number, pivot: number, w: number, h: number, d: number, x: number, y: number, z: number, c: RGBA) => g.box(w, h, d, T(x, y, z), c, [[id, 0, pivot, 50.07]]);
  part(1, 0.86, 0.13, 0.86, 0.13, 0, 0.43, -0.085, pants);
  part(2, 0.86, 0.13, 0.86, 0.13, 0, 0.43, 0.085, pants);
  part(0, 0, 0.24, 0.62, 0.38, 0, 1.15, 0, shirt);
  part(3, 1.42, 0.1, 0.58, 0.1, 0, 1.15, -0.25, shirt);
  part(4, 1.42, 0.1, 0.58, 0.1, 0, 1.15, 0.25, shirt);
  part(0, 0, 0.21, 0.23, 0.2, 0.01, 1.59, 0, skin);
  part(0, 0, 0.23, 0.08, 0.22, -0.01, 1.72, 0, hair);
  return g;
}

// ------------------------------------------------------------ build
export type Riverside = ReturnType<typeof createRiverside>;
export function createRiverside(scene: Scene, camera: Camera, kit: Kit = new Map(), rigs: Rigs = new Map()) {
  seed = 7;
  const engine = scene.getEngine();
  const glow = scene.effectLayers.find((l) => l.getClassName() === "GlowLayer") as GlowLayer | undefined;
  const fogStart = scene.fogStart, fogEnd = scene.fogEnd, sky = scene.fogColor;
  const owned: { dispose(): void }[] = [];
  const keep = <M extends Mesh>(m: M) => { owned.push(m); return m; };

  // the Blender model's banks were square blocks laid over the river: they go, and so does its short river
  for (const n of ["field_left_bank", "field_right_bank", "field_far_bank"]) scene.getMeshByName(n)?.setEnabled(false);
  // no "grass shader" signpost on the meadow
  for (const n of ["field_sign", "field_sign_fasteners", "field_sign_trim", "field_sign_woodwork"]) scene.getNodeByName(n)?.setEnabled(false);
  const oldRiver = scene.getMeshByName("field_river");
  const soil = scene.getMeshByName("field_ground")?.material ?? null;

  // the river, now as long as the view, between the curved quay and the far bank, in the night river water of
  // riverWater.ts (its waterlines: the quay's edge and the far bank's edge, where the strip ends)
  if (oldRiver) {
    oldRiver.name = "field_river_blender";
    oldRiver.setEnabled(false);
  }
  const river = keep(strip("field_river", scene, (x) => bankZ(x) + 0.3, (x) => farZ(x) - 0.4, 0.02, 2));
  const water = createRiverWater(scene, camera, river, { near: bankZ, far: (x) => farZ(x) - 0.4 }, LAMP);
  owned.push(water);
  // the Blender model's ripple lines would sit still on the flowing water: the shader draws the ripples now
  scene.getMeshByName("field_river_ripples")?.setEnabled(false);
  // ground on both banks, in the field's soil material: the near bank up to the promenade, the far bank to the tree line
  if (soil) {
    keep(strip("field_bank_near", scene, (x) => -30, (x) => bankZ(x) + PROM.to + 0.1, 0.0, 2)).material = soil;
    keep(strip("field_bank_far", scene, (x) => farZ(x) - 0.2, () => -94, 0.0, 2)).material = soil;
  }
  // the ripples, trees and hedge of the Blender model cover only its 100 m: repeat them on both sides
  for (const n of kit.has("env_tree_round") ? [] : ["field_tree_line_1", "field_tree_line_2", "field_low_hedge"]) {
    const src = scene.getMeshByName(n);
    if (!src) continue;
    for (const dx of [-92, 92]) {
      const c = src.clone(`${n}_${dx < 0 ? "l" : "r"}`, src.parent);
      if (!c) continue;
      c.computeWorldMatrix(true);
      c.setAbsolutePosition(src.getAbsolutePosition().add(new Vector3(dx, 0, 0)));
      c.isPickable = false;
      owned.push(c as Mesh);
    }
  }

  const uniforms = ["viewProjection", "uCam", "uSky", "uSkyFog"];
  const shader = (name: string, vertexSource: string, fragmentSource: string, attributes: string[], extra: string[] = [], needAlphaBlending = false) => {
    const m = new ShaderMaterial(name, scene, { vertexSource, fragmentSource }, { attributes, uniforms: [...uniforms, ...extra], needAlphaBlending });
    m.setColor3("uSky", sky);
    m.setVector2("uSkyFog", new Vector2(fogStart, fogEnd));
    return m;
  };
  const propsMat = shader("riversideProps", propsVertex, litFragment, ["position", "normal", "color"]);
  const promMat = shader("riversidePromenade", propsVertex, promFragment, ["position", "normal", "color"]);
  const peopleMat = shader("riversidePeople", peopleVertex, litFragment, ["position", "normal", "color", "aPart", "aWho", "aInst"], ["uTime", "uHold"]);
  peopleMat.setVector4("uHold", new Vector4(-1, 0, 0, 0));
  const rigPeopleMat = new ShaderMaterial("riversideRigPeople", scene, { vertexSource: rigPeopleVertex, fragmentSource: litFragment },
    { attributes: ["position", "normal", "color", "aBoneI", "aBoneW", "aWho", "aInst", "aClip"], uniforms: [...uniforms, "uTime", "uHold", "uBonesTex", "uTalk"], samplers: ["uBones"] });
  rigPeopleMat.setColor3("uSky", sky);
  rigPeopleMat.setVector2("uSkyFog", new Vector2(fogStart, fogEnd));
  rigPeopleMat.setVector4("uHold", new Vector4(-1, 0, 0, 0));
  const carsMat = shader("riversideCars", carsVertex, carsFragment, ["position", "uv", "color"], ["uTime", "view"], true);
  carsMat.alphaMode = Constants.ALPHA_ADD;
  carsMat.disableDepthWrite = true;
  carsMat.backFaceCulling = false;

  // promenade paving
  const prom = keep(strip("riverside_promenade", scene, (x) => bankZ(x) + PROM.from, (x) => bankZ(x) + PROM.to, 0.035, 1));
  prom.setVerticesData("color", new Array((prom.getTotalVertices()) * 4).fill(1), false, 4);
  prom.material = promMat;

  const props = new Geo(), lights = new Geo();
  /** Puts kit model `name` (if the kit has it) at frame m: its glowing parts go with the lights. */
  const place = (name: string, m: Matrix) => {
    const model = kit.get(name);
    if (!model) return false;
    for (const part of model.parts) (part.glow ? lights : props).add(part, m);
    return true;
  };
  /** Lays kit model `name` (a 2 m module, x from -1 to 1) along the quay from x0 to x1, bent to the waterline's curve
   *  (kerb and railing). Its 2 m, not its bounds: a railing's end posts stand out past the rails' ends. */
  const lay = (name: string, x0: number, x1: number, lateral: number) => {
    const model = kit.get(name);
    if (!model) return false;
    for (const part of model.parts) (part.glow ? lights : props).bend(part, -1, 1, x0, x1, lateral);
    return true;
  };
  const TURN = Matrix.RotationY(Math.PI);   // a model's front (+z) toward the water
  const IRON = lin("#16191C"), STONE = lin("#8C877C"), WOOD = lin("#6B4126"), POST = lin("#1C2621"), CREAM = lin("#EFE6D2");

  // quay: a stone kerb along the water, its face going down under the water (2 m modules)
  for (let x = -SPAN; x < SPAN; x += 2) {
    if (lay("env_kerb", x, x + 2, 0.5)) continue;
    const x1 = x + 2, z0 = bankZ(x), z1 = bankZ(x1), len = Math.hypot(2, z1 - z0) + 0.06, a = Math.atan2(z1 - z0, 2);
    const mid = new Vector3((x + x1) / 2, 0, (z0 + z1) / 2), nrm = new Vector3(-Math.sin(a), 0, Math.cos(a));
    const c = mid.add(nrm.scale(0.22));
    props.box(len, 0.72, 0.56, Matrix.RotationY(-a).multiply(T(c.x, -0.22, c.z)), STONE);
  }
  // railing: posts every 2 m, a top rail and a middle rail
  for (let x = -150; x < 150; x += 2) {
    if (lay("env_railing", x, x + 2, 0.32)) continue;
    props.box(0.07, 1.0, 0.07, quay(x, 0.32, 0.64), IRON);
    const len = Math.hypot(2, bankZ(x + 2) - bankZ(x)) + 0.02;
    for (const [y, t] of [[1.14, 0.06], [0.68, 0.035]] as const) props.box(len, t, t, quay(x + 1, 0.32, y), IRON);
  }
  // street lamps: dark posts, a glowing lantern; strings of bulbs swing between them
  const lampXs: number[] = [];
  for (let x = -LAMP.reach + ((LAMP.reach - LAMP.offset) % LAMP.step); x <= LAMP.reach; x += LAMP.step) lampXs.push(x);
  for (const x of lampXs) {
    const f = quay(x, LAMP.lateral);
    if (place("env_lamp", along(TURN, f))) continue;   // its arm reaches over the promenade
    props.box(0.28, 0.4, 0.28, along(T(0, 0.2, 0), f), POST);
    props.box(0.1, 3.0, 0.1, along(T(0, 1.6, 0), f), POST);
    props.box(0.3, 0.06, 0.3, along(T(0, 3.13, 0), f), POST);
    props.box(0.44, 0.1, 0.44, along(T(0, 3.6, 0), f), POST);
    props.box(0.08, 0.16, 0.08, along(T(0, 3.72, 0), f), POST);
    lights.box(0.26, 0.38, 0.26, along(T(0, 3.36, 0), f), glowing("#FFC47A", 2.2));
  }
  // festoons from lamp to lamp: a dark wire sagging between the lamp heads, a bulb hanging under it on a short socket
  // every 0.8 m. The bulbs have two levels of detail: round close up, a plain box farther away (riverside_bulbs_*)
  const BULBS = kit.has("env_tet_lantern_red")
    ? ["#FF3B2A", "#FFC45A", "#FF3B2A", "#FFE08A", "#FF5A3A", "#FFC45A", "#FF7A4A"]   // Tết: red and gold
    : ["#FFD08A", "#FFD08A", "#FFB45E", "#FF7A6B", "#8FE3FF", "#FFE58A", "#B49BFF"];
  const WIRE = lin("#2A2D31"), bulbsNear = new Geo(), bulbsFar = new Geo();
  const bulbShape = CreateSphereVertexData({ segments: 4, diameter: 0.1 });
  const bulbFarShape = CreateSphereVertexData({ segments: 2, diameter: 0.1 });   // far away: still round, fewer faces
  const festoonLat = kit.has("env_lamp") ? LAMP.light : LAMP.lateral;
  const wireY = (t: number) => 3.3 - Math.sin(Math.PI * t) * 0.6;
  for (let k = 0; k + 1 < lampXs.length; k++) {
    const x0 = lampXs[k], x1 = lampXs[k + 1], at = (t: number) => x0 + (x1 - x0) * t;
    for (let j = 0; j < 24; j++) {
      const ta = j / 24, tb = (j + 1) / 24, xa = at(ta), xb = at(tb), ya = wireY(ta), yb = wireY(tb);
      const run = Math.hypot(xb - xa, bankZ(xb) - bankZ(xa)), len = Math.hypot(run, yb - ya) + 0.01;
      props.box(len, 0.016, 0.016, along(Matrix.RotationZ(Math.atan2(yb - ya, run)), quay((xa + xb) / 2, festoonLat, (ya + yb) / 2)), WIRE);
    }
    // a red lantern hangs from the middle of the span (from the wire's lowest point), firecrackers down the lamp post
    place("env_tet_lantern_red", quay(at(0.5), festoonLat, wireY(0.5)));
    place("env_tet_firecrackers", quay(x0, LAMP.lateral + 0.16, 2.75));
    for (let j = 1; j < 12; j++) {
      if (j === 6 && kit.has("env_tet_lantern_red")) continue;   // the lantern's place
      const t = j / 12, x = at(t), yw = wireY(t), color = glowing(BULBS[(j + k) % BULBS.length], 1.7);
      props.box(0.03, 0.07, 0.03, quay(x, festoonLat, yw - 0.035), WIRE);
      const f = quay(x, festoonLat, yw - 0.12);
      bulbsNear.shape(bulbShape, along(Matrix.Scaling(1, 1.25, 1), f), color);
      bulbsFar.shape(bulbFarShape, along(Matrix.Scaling(1, 1.15, 1), f), color);
    }
  }

  // market stalls on the river side of the promenade, facing the people walking by (and the camera): a different food
  // at each, while the kit has its cart (else the three first ones in turn)
  const people: Person[] = [];
  const kindOf = STALLS.map((_, si) => kit.has(`env_stall_${STALL_KINDS[si % STALL_KINDS.length]}`) ? STALL_KINDS[si % STALL_KINDS.length] : OLD_STALLS[si % OLD_STALLS.length]);
  STALLS.forEach((sx, si) => {
    const f = quay(sx, 1.75), awn = lin(AWNINGS[si % AWNINGS.length]);
    const at = (x: number, y: number, z: number) => along(T(x, y, z), f);
    // the kit's cart for this stall's food: its customer side toward the promenade
    if (!place(`env_stall_${kindOf[si]}`, f)) boxStall();
    // the vendor behind the counter, and a few customers on the promenade
    people.push({ kind: "vendor", stall: si, x: sx + (rnd() - 0.5) * 0.8, speed: 0, lateral: 1.35, yaw: Math.PI / 2 });
    const customers = 1 + Math.floor(rnd() * 3);
    for (let k = 0; k < customers; k++) people.push({ kind: "customer", x: sx + (k - (customers - 1) / 2) * 0.75 + (rnd() - 0.5) * 0.2, speed: 0, lateral: 2.95 + rnd() * 0.25, yaw: -Math.PI / 2 + (rnd() - 0.5) * 0.6, scale: rnd() < 0.2 ? 0.66 : undefined });
    function boxStall() {
      props.box(2.3, 0.95, 0.85, at(0, 0.475, 0.25), WOOD);
      props.box(2.34, 0.42, 0.04, at(0, 0.62, 0.69), awn);
      for (const px of [-1.1, 1.1]) for (const pz of [-0.45, 0.62]) props.box(0.06, 2.3, 0.06, at(px, 1.15, pz), WOOD);
      // striped awning, sloping toward the front
      for (let k = 0; k < 6; k++) {
        const m = Matrix.RotationX(-0.28).multiply(T(-1.0 + k * 0.4, 2.33, 0.1)).multiply(f);
        props.box(0.4, 0.04, 1.5, m, k % 2 ? CREAM : awn);
      }
      for (let k = 0; k < 6; k++) props.box(0.36, 0.16, 0.03, at(-1.0 + k * 0.4, 2.06, 0.86), k % 2 ? awn : CREAM);
      // goods on the counter, a sign above the awning, bulbs under its edge, a paper lantern
      for (let k = 0; k < 5; k++) props.box(0.22, 0.12 + rnd() * 0.12, 0.2, at(-0.85 + k * 0.42, 1.0, 0.4), lin(pick(SHIRTS)));
      props.box(1.25, 0.4, 0.06, at(0, 2.78, -0.05), WOOD);
      lights.box(1.05, 0.24, 0.03, at(0, 2.78, 0.0), glowing(SIGNS[si % SIGNS.length], 1.5));
      for (let k = 0; k < 7; k++) lights.box(0.08, 0.1, 0.08, at(-1.05 + k * 0.35, 1.96, 0.9), glowing("#FFD08A", 1.8));
      lights.box(0.2, 0.28, 0.2, at(1.2, 1.7, 0.68), glowing("#FF5A3A", 2.2));
    }
  });
  // benches on the lawn side of the promenade facing the river, a bin beside each; planters across from the stalls
  const furniture: { x: number; z: number; r: number }[] = [];
  for (const x of BENCHES) {
    if (place("env_bench", along(TURN, quay(x, FURNITURE)))) for (const d of [-0.55, 0, 0.55]) furniture.push({ x: x + d, z: bankZ(x) + FURNITURE, r: 0.35 });
    if (place("env_bin", quay(x - 1.4, FURNITURE))) furniture.push({ x: x - 1.4, z: bankZ(x - 1.4) + FURNITURE, r: 0.3 });   // the walk down from the start stays clear
  }
  // Tết: a peach or an apricot tree in blossom across from each stall (else the planter), a kumquat by each bench
  STALLS.forEach((x, k) => {
    if (place(k % 2 ? "env_tet_apricot_tree" : "env_tet_peach_tree", along(Matrix.RotationY(k * 1.3), quay(x, FURNITURE))) || place("env_planter", quay(x, FURNITURE)))
      furniture.push({ x, z: bankZ(x) + FURNITURE, r: 0.5 });
  });
  for (const x of BENCHES) if (place("env_tet_kumquat", along(Matrix.RotationY(x * 0.07), quay(x + 2.9, FURNITURE)))) furniture.push({ x: x + 2.9, z: bankZ(x + 2.9) + FURNITURE, r: 0.45 });   // clear of the walk down at x = 1
  // the way down from the meadow: banners and couplets along the lawn's edge, goat mascots (no flower gate over the path:
  // Owen took it out)
  for (const x of [-30, 34]) if (place("env_tet_banner", quay(x, 6.4))) for (const d of [-3, 3]) furniture.push({ x: x + d, z: bankZ(x + d) + 6.4, r: 0.2 });
  for (const x of [-11, 14]) if (place("env_tet_couplets", quay(x, 6.6))) furniture.push({ x, z: bankZ(x) + 6.6, r: 0.8 });
  for (const x of [-6.5, 9.5]) if (place("env_tet_goat", along(Matrix.RotationY(x < 0 ? 0.35 : -0.35), quay(x, 8.6)))) furniture.push({ x, z: bankZ(x) + 8.6, r: 0.7 });

  // trees: palms and young trees along the far waterline, round and tall ones behind, bushes and rocks between; a few
  // groups on the meadow's sides frame the view. They replace the Blender model's flat tree lines and hedge.
  if (kit.has("env_tree_round")) {
    for (const n of ["field_tree_line_1", "field_tree_line_2", "field_low_hedge"]) scene.getMeshByName(n)?.setEnabled(false);
    let ts = 23;
    const tr = () => { ts = (ts * 16807) % 2147483647; return (ts - 1) / 2147483646; };
    const tree = (name: string, x: number, z: number, sc: number) => place(name, Matrix.Scaling(sc, sc, sc).multiply(Matrix.RotationY(tr() * 6.283)).multiply(T(x, 0, z)));
    for (let x = -150; x < 150; x += 3.2 + tr() * 2.6) {
      const f = farZ(x);
      tree(tr() < 0.55 ? "env_tree_palm" : "env_tree_small", x, f - 2.2 - tr() * 1.5, 0.55 + tr() * 0.15);
      tree(tr() < 0.6 ? "env_tree_round" : "env_tree_tall", x + 1.4, f - 7 - tr() * 6, 0.6 + tr() * 0.2);
      if (tr() < 0.35) tree(tr() < 0.6 ? "env_rock_a" : "env_rock_b", x + 0.7, f - 0.45, 0.8 + tr() * 0.5);
      if (tr() < 0.5) tree("env_bush", x + 2.2, f - 4 - tr() * 2, 0.8 + tr() * 0.5);
    }
    for (const [x, z, name] of MEADOW_TREES) {
      const sc = 0.65 + tr() * 0.15;
      if (tree(name, x, z, sc)) furniture.push({ x, z, r: 0.3 });
    }
  }

  // people at the railing looking at the river
  for (const x of [-57, -36, -15.5, 4.5, 21, 38, 59]) people.push({ kind: "watcher", x, speed: 0, lateral: 0.75, yaw: -Math.PI / 2 + (rnd() - 0.5) * 0.5 });
  // walkers both ways, each way in its own lane at one pace (nobody walks through anybody), spaced along the quay;
  // some in pairs, one behind the other
  for (let k = 0; k < 34; k++) {
    const dir = k % 2 ? 1 : -1, speed = dir * (dir > 0 ? 1.2 : 1.32), x = -112 + Math.floor(k / 2) * (224 / 17) + rnd() * 6;
    const lateral = (dir > 0 ? 3.75 : 4.65) + (rnd() - 0.5) * 0.16;   // clear of the customers, the benches and each other
    people.push({ kind: "walker", x, speed, lateral, yaw: 0, scale: rnd() < 0.12 ? 0.62 : undefined });
    if (rnd() < 0.35) people.push({ kind: "walker", x: x - dir * 0.95, speed, lateral, yaw: 0 });
  }

  // which model each person is: the stall's own vendor, kids where a small person stood, anyone else at random
  const has = (n: string) => rigs.has(n) || kit.has("char_" + n);
  const adults = CROWD.filter(has), kids = KIDS.filter(has), anyone = adults.length ? adults : kids;
  const groups = new Map<string, Person[]>();
  people.forEach((pp, idx) => {
    const small = (pp.scale ?? 1) < 0.8;
    let model = "";
    if (pp.kind === "vendor" && has(FOOD[kindOf[pp.stall!]].vendor)) model = FOOD[kindOf[pp.stall!]].vendor;
    else if (small && kids.length) model = pick(kids);
    else if (anyone.length) model = pick(anyone);
    pp.idx = idx;
    pp.phase = rnd() * 6.283;
    pp.scale = model ? (small && !kids.length ? 0.7 : 0.96 + rnd() * 0.08) : pp.scale ?? 0.92 + rnd() * 0.16;
    pp.head = (model ? rigs.get(model)?.meta.height ?? kit.get("char_" + model)!.max.y : 1.8) * pp.scale;
    const g = groups.get(model) ?? [];
    groups.set(model, g);
    g.push(pp);
  });
  const crowdMeshes: Mesh[] = [];
  // what each crowd mesh's people are (who, inst, clips: as set here and by release) and what goes to the GPU each frame
  // (gpu: only those in view, packed at the front; cullCrowd)
  type Drawn = { mesh: Mesh; n: number; who: Float32Array; inst: Float32Array; clips: Float32Array | null; rigged: boolean; head: Float32Array;
    gpu: { who: Float32Array; inst: Float32Array; clips: Float32Array | null } };
  const drawn: Drawn[] = [];
  // the rigged ones: each model's clips baked into one texture of bone matrices; what each person plays: a walker its
  // Walk, a vendor its Serve, a watcher looking out over the river, anyone else standing (each one's own phase)
  const clipOf = (pp: Person, model: string) => {
    const r = rigs.get(model)!;
    return pp.kind === "walker" ? "Walk" : pp.kind === "vendor" && r.clips.has("Serve") ? "Serve" : pp.kind === "watcher" && r.clips.has("LookOut") ? "LookOut" : "Idle";
  };
  const riggedModels = [...groups].filter(([m]) => m && rigs.has(m));
  const bakes = riggedModels.map(([model, list]) => bakeClips(rigs.get(model)!, [...new Set([...list.map((pp) => clipOf(pp, model)), "Talk"])], FACE_X));
  const bonesTex = bakes.length ? packBakes(bakes, scene) : null;
  const talkLen = bakes[0]?.rows.get("Talk")?.count ?? 90;
  if (bakes.some((b) => b.rows.get("Talk")?.count !== talkLen)) console.warn("riverside: the crowd's Talk clips differ in length");
  if (bonesTex) {
    rigPeopleMat.setTexture("uBones", bonesTex.texture);
    rigPeopleMat.setVector4("uBonesTex", new Vector4(bonesTex.width, bonesTex.height, bonesTex.perRow, bonesTex.bones));
    rigPeopleMat.setFloat("uTalk", talkLen);
    owned.push(bonesTex.texture);
  }
  riggedModels.forEach(([model, list], j) => {
    const b = bakes[j], mesh = keep(new Mesh(`riverside_people_${model}`, scene));
    const vd = new VertexData();
    vd.positions = b.positions; vd.normals = b.normals; vd.colors = b.colors; vd.indices = b.indices;
    vd.applyToMesh(mesh, false);
    mesh.setVerticesData("aBoneI", b.joints, false, 4);
    mesh.setVerticesData("aBoneW", b.weights, false, 4);
    mesh.material = rigPeopleMat;
    mesh.isPickable = false;
    mesh.alwaysSelectAsActiveMesh = true;   // its people are spread all along the quay
    const who = new Float32Array(list.length * 4), inst = new Float32Array(list.length * 4), clips = new Float32Array(list.length * 4), mats = new Float32Array(list.length * 16);
    const talk = b.rows.get("Talk")!;
    list.forEach((pp, k) => {
      const row = b.rows.get(clipOf(pp, model))!;
      // a walker's legs keep to its pace: a stride (two steps) per clip, the stride as long as the person is tall
      const rate = row.stride ? (row.count * Math.abs(pp.speed)) / (row.stride * pp.scale!) : 30;
      who.set([pp.x, pp.speed, pp.lateral, pp.yaw + Math.atan(bankSlope(pp.x))], k * 4);
      inst.set([pp.phase! / 6.283, pp.scale!, pp.idx!, 0], k * 4);
      clips.set([row.start, row.count, rate, talk.start], k * 4);
      Matrix.IdentityReadOnly.copyToArray(mats, k * 16);
      pp.mesh = mesh; pp.inst = k; pp.who = who;
    });
    const gpu = { who: who.slice(), inst: inst.slice(), clips: clips.slice() };
    mesh.thinInstanceSetBuffer("matrix", mats, 16, true);   // all identity: the shader places them (so any packing fits)
    mesh.thinInstanceSetBuffer("aWho", gpu.who, 4, false);
    mesh.thinInstanceSetBuffer("aInst", gpu.inst, 4, false);
    mesh.thinInstanceSetBuffer("aClip", gpu.clips, 4, false);
    drawn.push({ mesh, n: list.length, who, inst, clips, rigged: true, gpu, head: Float32Array.from(list, (pp) => pp.head!) });
    crowdMeshes.push(mesh);
  });
  for (const [model, list] of groups) {
    if (model && rigs.has(model)) continue;
    const g = model ? crowdGeo(kit.get("char_" + model)!) : boxPersonGeo();
    const hip = model ? kit.get("char_" + model)!.parts.find((q) => q.role === "legL")?.pivot.y ?? 0.86 : 0.86;
    const mesh = keep(g.mesh(`riverside_people_${model || "box"}`, scene, peopleMat, ["aPart"]));
    const who = new Float32Array(list.length * 4), inst = new Float32Array(list.length * 4), mats = new Float32Array(list.length * 16);
    list.forEach((pp, k) => {
      who.set([pp.x, pp.speed, pp.lateral, pp.yaw + Math.atan(bankSlope(pp.x))], k * 4);
      inst.set([pp.phase!, pp.scale!, pp.idx!, hip], k * 4);
      Matrix.IdentityReadOnly.copyToArray(mats, k * 16);
      pp.mesh = mesh; pp.inst = k; pp.who = who;
    });
    const gpu = { who: who.slice(), inst: inst.slice(), clips: null };
    mesh.thinInstanceSetBuffer("matrix", mats, 16, true);
    mesh.thinInstanceSetBuffer("aWho", gpu.who, 4, false);
    mesh.thinInstanceSetBuffer("aInst", gpu.inst, 4, false);
    drawn.push({ mesh, n: list.length, who, inst, clips: null, rigged: false, gpu, head: Float32Array.from(list, (pp) => pp.head!) });
    crowdMeshes.push(mesh);
  }


  // ------------------------------------------------------------ the bridge, carried across the whole view
  const bridgeMat = scene.getMaterialByName("PF_Field_Bridge"), roadMat = scene.getMaterialByName("PF_Field_Stay"), lanternMat = scene.getMaterialByName("PF_Field_Lantern");
  if (kit.has("env_bridge_deck")) {
    // the kit's bridge, scaled down to the scene's (its deck 9 m above the water becomes the old deck height): deck
    // modules all the way across, a pier under every other joint, two pylons (BRIDGE.pylons, either side of the view so
    // nothing stands in front of the fireworks) each with its own fan of stay cables down to the deck on both sides; the
    // city skyline on the far bank behind it
    for (const n of ["field_bridge_markers", "field_bridge_stays", "field_bridge_structure"]) {
      scene.getMeshByName(n)?.setEnabled(false);
      scene.getTransformNodeByName(n)?.setEnabled(false);
      for (const m of scene.meshes) if (m.name.startsWith(n + "_primitive")) m.setEnabled(false);
    }
    const S = BRIDGE.scale, zMid = (BRIDGE.zNear + BRIDGE.zFar) / 2, top = BRIDGE.roadTop, step = 20 * S;
    const at = (x: number, y: number, z: number) => Matrix.Scaling(S, S, S).multiply(T(x, y, z));
    for (let x = -SPAN, k = 0; x < SPAN; x += step, k++) {
      place("env_bridge_deck", at(x + step / 2, top, zMid));
      if (k % 2 === 0 && BRIDGE.pylons.every((px) => Math.abs(x - px) > step)) place("env_bridge_pier", at(x, top, zMid));
    }
    const STEEL = lin("#C9CED6");
    for (const px of BRIDGE.pylons) {
      if (!place("env_bridge_pylon", at(px, top, zMid))) break;
      const head = new Vector3(px, top + 34 * S, zMid);
      for (let j = 1; j <= 9; j++) for (const side of [-1, 1]) for (const edge of [-1, 1]) {
        const foot = new Vector3(px + side * j * 2.4, top + 0.25, zMid + edge * 6.6 * S);
        const d = foot.subtract(head), len = d.length();
        const m = Matrix.RotationYawPitchRoll(Math.atan2(d.x, d.z), -Math.asin(d.y / len), 0).multiply(T((head.x + foot.x) / 2, (head.y + foot.y) / 2, (head.z + foot.z) / 2));
        props.box(0.035, 0.035, len, m, STEEL);
      }
    }
    for (const x of [-150, -50, 50, 150]) place("env_skyline", Matrix.Scaling(0.6, 0.6, 0.6).multiply(T(x + (x > 0 ? 8 : -8), 0, -102)));
  } else if (bridgeMat && roadMat && lanternMat) {
    const body = new Geo(), road = new Geo(), lanterns = new Geo();
    const zMid = (BRIDGE.zNear + BRIDGE.zFar) / 2, deckH = BRIDGE.deckTop - BRIDGE.deckBottom;
    for (const [from, to] of [[-SPAN, BRIDGE.ends[0]], [BRIDGE.ends[1], SPAN]] as const) {
      const len = to - from, cx = (from + to) / 2;
      body.box(len, deckH, BRIDGE.zNear - BRIDGE.zFar, T(cx, BRIDGE.deckBottom + deckH / 2, zMid), [1, 1, 1, 1]);
      road.box(len, BRIDGE.roadTop - BRIDGE.deckTop, BRIDGE.roadNear - BRIDGE.roadFar, T(cx, (BRIDGE.deckTop + BRIDGE.roadTop) / 2, zMid), [1, 1, 1, 1]);
      // piers every 16 m, from the river bed to the deck
      for (let x = from < 0 ? to - 8 : from + 8; from < 0 ? x > from : x < to; x += from < 0 ? -16 : 16)
        body.box(1.0, BRIDGE.deckBottom + 0.6, 2.0, T(x, (BRIDGE.deckBottom - 0.6) / 2, zMid), [1, 1, 1, 1]);
      for (let x = from + 0.8; x < to; x += 1.6) if (Math.abs(x) < 135) lanterns.box(0.14, 0.14, 0.14, T(x, BRIDGE.roadTop - 0.05, BRIDGE.roadNear), [1, 1, 1, 1]);
    }
    keep(body.mesh("field_bridge_ext", scene, bridgeMat, [], false));
    keep(road.mesh("field_bridge_ext_road", scene, roadMat, [], false));
    keep(lanterns.mesh("field_bridge_ext_lanterns", scene, lanternMat, [], false));
  }

  // static props in 40 m pieces along the river: the camera draws only the ones in view
  const pieces = (g: Geo, name: string) => g.split(40).map((q, k) => {
    const m = keep(q.mesh(`${name}_${k}`, scene, propsMat));
    m.alwaysSelectAsActiveMesh = false;
    m.freezeWorldMatrix();
    return m;
  });
  const propsMeshes = pieces(props, "riverside_props"), lightsMeshes = pieces(lights, "riverside_lights");
  // the bulbs in 20 m pieces: each piece shows its round bulbs within 28 m of the camera, the boxes beyond
  const bulbParts = (g: Geo, name: string) => g.split(20).map((q, k) => {
    const m = keep(q.mesh(`${name}_${k}`, scene, propsMat));
    m.alwaysSelectAsActiveMesh = false;
    m.freezeWorldMatrix();
    return m;
  });
  const bulbsNearMeshes = bulbParts(bulbsNear, "riverside_bulbs_near"), bulbsFarMeshes = bulbParts(bulbsFar, "riverside_bulbs_far");
  bulbsNearMeshes.forEach((m, k) => m.addLODLevel(28, bulbsFarMeshes[k]));
  lightsMeshes.push(...bulbsNearMeshes, ...bulbsFarMeshes);

  // car lights: one lane each way, every car a yellow headlight in front and a red tail light behind
  const cars = { p: [] as number[], uv: [] as number[], c: [] as number[], i: [] as number[] };
  const lanes = [{ z: -69.55, dir: 1, n: 15 }, { z: -70.45, dir: -1, n: 15 }];
  for (const lane of lanes) {
    const v = lane.dir * (11 + rnd() * 2);
    for (let k = 0; k < lane.n; k++) {
      const x0 = -SPAN + (k + rnd() * 0.6) * (2 * SPAN / lane.n);
      for (const [dx, col] of [[1.7, [1.0, 0.82, 0.42]], [-1.7, [1.0, 0.1, 0.06]]] as const) {
        const base = cars.p.length / 3;
        for (const [u, w] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { cars.p.push(x0 + dx * lane.dir, v * (1 + (rnd() - 0.5) * 0.04), lane.z); cars.uv.push(u, w); cars.c.push(col[0], col[1], col[2], 1); }
        cars.i.push(base, base + 1, base + 2, base, base + 2, base + 3);
      }
    }
  }
  // the 4 corners of one light share its start and speed: use the first speed for all four
  for (let k = 0; k < cars.p.length; k += 12) for (let j = 1; j < 4; j++) cars.p[k + j * 3 + 1] = cars.p[k + 1];
  const carsMesh = keep(new Mesh("riverside_cars", scene));
  const cvd = new VertexData();
  cvd.positions = cars.p; cvd.uvs = cars.uv; cvd.colors = cars.c; cvd.indices = cars.i;
  cvd.applyToMesh(carsMesh, false);
  carsMesh.material = carsMat;
  carsMesh.isPickable = false;
  carsMesh.alwaysSelectAsActiveMesh = true;

  // the lights glow; the rest stays out of the glow layer's extra pass
  if (glow) {
    for (const m of lightsMeshes) glow.referenceMeshToUseItsOwnMaterial(m);
    // the crowd moves in its shader and the car lights are billboards: the glow pass would draw them in the wrong place.
    // The static props stay in it (drawn black) so they hide the lights behind them.
    for (const m of [...crowdMeshes, carsMesh]) glow.addExcludedMesh(m);
  }

  let time = 0;
  const tick = () => {
    time += engine.getDeltaTime() / 1000;
    const cam = camera.globalPosition;
    for (const m of [propsMat, promMat, peopleMat, rigPeopleMat, carsMat]) m.setVector3("uCam", cam);
    peopleMat.setFloat("uTime", time);
    rigPeopleMat.setFloat("uTime", time);
    carsMat.setFloat("uTime", time);
    carsMat.setMatrix("view", camera.getViewMatrix());
    cullCrowd();
  };
  // each frame, only the people in view go to the GPU: within CROWD_FAR of the camera and in its frustum (where the
  // shader will put them: their place along the quay at this time, or where the held one stopped). The rigged ones past
  // CROWD_NEAR play one baked frame (aInst.w). Everyone stays in who/inst/clips (release() writes there); the GPU's
  // buffers are packed from them.
  const CROWD_FAR = 55, CROWD_NEAR = 24;
  const planes = Frustum.GetPlanes(Matrix.Identity()), centre = new Vector3();
  const crowdDrawn = { near: 0, far: 0, of: 0 };
  // where the ones drawn are this frame (x, z, head height, speed along the quay): their blob shadows (blobShadow.ts)
  const placed = new Float32Array(drawn.reduce((n, d) => n + d.n, 0) * 4);
  let nPlaced = 0;
  const unblob = addBlobSource(scene, { emit: (add) => {
    for (let i = 0; i < nPlaced; i++) {
      const x = placed[i * 4], sp = placed[i * 4 + 3], s = bankSlope(x), l = Math.hypot(1, s), dir = Math.sign(sp);
      add(x, 0, placed[i * 4 + 1], BLOB_R * Math.min(1.15, placed[i * 4 + 2] / ADULT), sp ? dir / l : 0, sp ? (dir * s) / l : 0, sp ? 1.15 : 1);
    }
  } });
  const crowdCull = { on: true };   // off: everyone drawn in full (to measure what the culling saves)
  const cullCrowd = () => {
    const cam = scene.activeCamera ?? camera;
    Frustum.GetPlanesToRef(cam.getTransformationMatrix(), planes);
    const eye = cam.globalPosition;
    crowdDrawn.near = crowdDrawn.far = crowdDrawn.of = 0;
    nPlaced = 0;
    for (const d of drawn) {
      let k = 0;
      for (let i = 0; i < d.n; i++) {
        const sp = d.who[i * 4 + 1], sc = d.inst[i * 4 + 1];
        let x = sp ? wrap(d.who[i * 4] + sp * time) : d.who[i * 4];
        if (held && held.i === d.inst[i * 4 + 2]) x = held.x;
        centre.set(x, 0.9 * sc, bankZ(x) + d.who[i * 4 + 2]);
        const dist = Vector3.Distance(centre, eye);
        if (dist > CROWD_FAR && crowdCull.on) continue;
        let inside = true;
        for (let p = 0; p < 6 && inside; p++) inside = planes[p].dotCoordinate(centre) > -1.5 * sc;
        if (!inside && crowdCull.on) continue;
        d.gpu.who.set(d.who.subarray(i * 4, i * 4 + 4), k * 4);
        d.gpu.inst.set(d.inst.subarray(i * 4, i * 4 + 4), k * 4);
        if (d.clips && d.gpu.clips) d.gpu.clips.set(d.clips.subarray(i * 4, i * 4 + 4), k * 4);
        const far = d.rigged && dist > CROWD_NEAR && crowdCull.on;
        placed.set([x, centre.z, d.head[i], held && held.i === d.inst[i * 4 + 2] ? 0 : sp], nPlaced++ * 4);
        if (far) d.gpu.inst[k * 4 + 3] = 1;
        if (far) crowdDrawn.far++; else crowdDrawn.near++;
        k++;
      }
      crowdDrawn.of += d.n;
      d.mesh.thinInstanceCount = k;
      d.mesh.isVisible = k > 0;
      if (!k) continue;
      d.mesh.thinInstanceBufferUpdated("aWho");
      d.mesh.thinInstanceBufferUpdated("aInst");
      if (d.clips) d.mesh.thinInstanceBufferUpdated("aClip");
    }
  };
  scene.onBeforeRenderObservable.add(tick);
  // ------------------------------------------------------------ for the player: where everyone is, holding one to talk
  const wrap = (v: number) => ((((v + 112) % 224) + 224) % 224) - 112;
  const xOf = (pp: Person) => (pp.speed ? wrap(pp.x + pp.speed * time) : pp.x);
  let held: { i: number; x: number } | null = null;
  const lineSets = people.map((pp, i) => pp.kind === "vendor"
    ? [`Here you go, ${FOOD[kindOf[pp.stall!]].name}! Chúc mừng năm mới!`, ...FOOD[kindOf[pp.stall!]].lines]
    : LINES[pp.kind][i % LINES[pp.kind].length]);
  // seats: two on each bench, facing the river (hip at the seat's height, a little back from the bench's middle)
  const seats = BENCHES.filter(() => kit.has("env_bench")).flatMap((x) => [-0.42, 0.42].map((d) => {
    const sx = x + d, a = Math.atan(bankSlope(sx)), lat = FURNITURE + 0.08;
    return { x: sx - Math.sin(a) * lat, z: bankZ(sx) + Math.cos(a) * lat, yaw: Math.atan2(Math.sin(a), -Math.cos(a)), y: SEAT_Y };
  }));
  const obstacles: { x: number; z: number; r: number }[] = [
    ...lampXs.map((x) => ({ x, z: bankZ(x) + LAMP.lateral, r: 0.35 })),
    ...STALLS.flatMap((x) => [-0.75, 0, 0.75].map((d) => ({ x: x + d, z: bankZ(x) + 2.0, r: 0.75 }))),
    ...furniture,
  ];
  return {
    bankZ,
    /** The river's water (riverWater.ts): `water.setLights([...])` mirrors other lights on it (a pier's lanterns). */
    water,
    obstacles,
    /** How many of the crowd were drawn last frame (near: in full; far: one baked frame), of how many. */
    crowdDrawn, crowdCull,
    /** The rigged characters (rig.ts), for whoever else puts people here. */
    rigs,
    /** People near (x, z) within reach, nearest first: index, position, head height. */
    near(x: number, z: number, reach: number) {
      const out: { i: number; x: number; z: number; head: number; d: number }[] = [];
      people.forEach((pp, i) => {
        const px = held?.i === i ? held.x : xOf(pp), pz = bankZ(px) + pp.lateral, d = Math.hypot(px - x, pz - z);
        if (d < reach) out.push({ i, x: px, z: pz, head: pp.head!, d });
      });
      return out.sort((a, b) => a.d - b.d);
    },
    /** Standing people block the way; walkers step through. The vendors stand inside their stalls, which keep the
     *  player out already: a circle of theirs within the stall's would push a player who reaches it out the far side. */
    standing: () => people.filter((pp) => !pp.speed && pp.kind !== "vendor").map((pp) => ({ x: pp.x, z: bankZ(pp.x) + pp.lateral, r: 0.3 })),
    lines: (i: number) => lineSets[i],
    /** What person i sells (a vendor), else null. */
    sells: (i: number) => people[i].kind === "vendor" ? kindOf[people[i].stall!] : null,
    /** The ground's height: the promenade's paving stands a little proud of the grass. */
    groundY(x: number, z: number) {
      const lat = z - bankZ(x), f = (v: number) => Math.min(1, Math.max(0, v / 0.1));
      return 0.035 * f(lat - PROM.from + 0.05) * f(PROM.to + 0.05 - lat);
    },
    /** Bench seats: where the hips go, and the way the sitter faces. */
    seats,
    /** The kit's model of the food a stall sells (env_food_<name>), if the kit has it. */
    food: (kind: StallKind) => kit.get(`env_food_${FOOD[kind].model}`),
    /** Stop person i where it is, turned toward (tx, tz). */
    hold(i: number, tx: number, tz: number) {
      const pp = people[i], x = held?.i === i ? held.x : xOf(pp), z = bankZ(x) + pp.lateral;
      held = { i, x };
      for (const m of [peopleMat, rigPeopleMat]) m.setVector4("uHold", new Vector4(i, x, Math.atan2(tz - z, tx - x), 1));
    },
    /** Let the held person walk on from where it stopped. */
    release() {
      if (!held) return;
      const pp = people[held.i];
      if (pp.speed) {
        pp.x = held.x - pp.speed * time;
        pp.who![pp.inst! * 4] = pp.x;
        pp.mesh!.thinInstanceBufferUpdated("aWho");
      }
      held = null;
      for (const m of [peopleMat, rigPeopleMat]) m.setVector4("uHold", new Vector4(-1, 0, 0, 0));
    },
    dispose() { scene.onBeforeRenderObservable.removeCallback(tick); unblob(); for (const m of owned) m.dispose(); },
  };
}
