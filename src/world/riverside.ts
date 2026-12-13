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
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import type { Material } from "@babylonjs/core/Materials/material";
import { Constants } from "@babylonjs/core/Engines/constants";
import { Matrix, Vector2, Vector3, Vector4 } from "@babylonjs/core/Maths/math.vector";
import type { GlowLayer } from "@babylonjs/core/Layers/glowLayer";

// ------------------------------------------------------------ layout (metres; the camera looks toward -z)
/** The near waterline: the quay's edge. The promenade runs along it; "lateral" distances are measured from it toward the camera. */
const bankZ = (x: number) => -54 + 1.5 * Math.sin(0.045 * x + 2.2) + 0.7 * Math.sin(0.11 * x + 0.7);
const bankSlope = (x: number) => 0.0675 * Math.cos(0.045 * x + 2.2) + 0.077 * Math.cos(0.11 * x + 0.7);
/** The far waterline. */
const farZ = (x: number) => -73.6 + 1.0 * Math.sin(0.05 * x + 0.3) + 0.5 * Math.sin(0.13 * x + 2.0);
const SPAN = 175;              // the river, quay and bridge run this far each way (deep in the fog)
const LAMP = { step: 10, offset: 5, reach: 115, lateral: 1.0, height: 3.35 };
const PROM = { from: 0.5, to: 5.8 };   // promenade paving, lateral
const STALLS = [-70, -50, -30, -10, 10, 30, 50, 70];
const BRIDGE = { deckBottom: 2.55, deckTop: 3.25, roadTop: 3.37, zNear: -68.62, zFar: -71.38, roadNear: -69.1, roadFar: -70.9, ends: [-18, 22] };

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
    vec3 L = vec3(lx, ${LAMP.height.toFixed(2)}, bankZ(lx) + ${LAMP.lateral.toFixed(1)}) - wp;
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
vec3 ambient(vec3 n) { return vec3(0.12, 0.14, 0.21) * (0.65 + 0.35 * n.y); }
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

// people: each vertex carries its person (start x, speed, lateral, facing) and its body part (part, pivot height, phase,
// scale). Walkers follow the quay's curve and wrap around far out in the fog; legs and arms swing about the hip and shoulder.
const peopleVertex = `precision highp float;
attribute vec3 position; attribute vec3 normal; attribute vec4 color; attribute vec4 aWho; attribute vec4 aPart; attribute vec4 aIdx;
uniform mat4 viewProjection; uniform float uTime;
uniform vec4 uHold;   // (person, x, facing, on): the person the player talks to stops there and turns to the player
varying vec3 vW; varying vec3 vN; varying vec4 vC;
float bankZ(float x) { return -54.0 + 1.5 * sin(0.045 * x + 2.2) + 0.7 * sin(0.11 * x + 0.7); }
float bankSlope(float x) { return 0.0675 * cos(0.045 * x + 2.2) + 0.077 * cos(0.11 * x + 0.7); }
void main() {
  float moving = step(0.001, abs(aWho.y));
  float x = aWho.x;
  if (moving > 0.5) x = mod(aWho.x + aWho.y * uTime + 112.0, 224.0) - 112.0;
  float a = moving > 0.5 ? atan(bankSlope(x)) + (aWho.y < 0.0 ? 3.14159265 : 0.0) : aWho.w;
  if (uHold.w > 0.5 && abs(aIdx.x - uHold.x) < 0.5) { x = uHold.y; a = uHold.z; moving = 0.0; }
  float sc = aPart.w;
  vec3 p = position * sc;
  float piv = aPart.y * sc;
  float cyc = uTime * abs(aWho.y) * 3.3 + aPart.z;
  float sw = moving > 0.5 ? sin(cyc) : 0.0;
  float talking = uHold.w > 0.5 && abs(aIdx.x - uHold.x) < 0.5 ? 1.0 : 0.0;
  float idle = (1.0 - moving) * sin(uTime * (1.4 + talking * 3.0) + aPart.z) * (1.0 + talking);   // standing people: a slow gesture of the arms
  float ang = 0.0;
  if (aPart.x > 0.5 && aPart.x < 1.5) ang = 0.5 * sw;
  else if (aPart.x > 1.5 && aPart.x < 2.5) ang = -0.5 * sw;
  else if (aPart.x > 2.5 && aPart.x < 3.5) ang = -0.42 * sw + 0.12 * idle;
  else if (aPart.x > 3.5) ang = 0.42 * sw - 0.25 * max(idle, 0.0);
  float cs = cos(ang), sn = sin(ang);
  vec2 r = vec2(p.x, p.y - piv);
  p.xy = vec2(r.x * cs - r.y * sn, r.x * sn + r.y * cs + piv);
  vec3 n = normal;
  n.xy = vec2(n.x * cs - n.y * sn, n.x * sn + n.y * cs);
  p.y += moving * abs(sin(cyc)) * 0.035 * sc;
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
    const vd = boxData(w, h, d), P = vd.positions!, N = vd.normals!, base = this.p.length / 3;
    const v = new Vector3(), nn = new Vector3();
    for (let k = 0; k < P.length; k += 3) {
      Vector3.TransformCoordinatesFromFloatsToRef(P[k], P[k + 1], P[k + 2], m, v);
      Vector3.TransformNormalFromFloatsToRef(N[k], N[k + 1], N[k + 2], m, nn);
      this.p.push(v.x, v.y, v.z); this.n.push(nn.x, nn.y, nn.z); this.c.push(...color);
      extras.forEach((e, j) => { (this.ex[j] ||= []).push(...e); });
    }
    for (const ix of vd.indices!) this.i.push(base + ix);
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
const PANTS = ["#2A3142", "#3B2F28", "#1F2430", "#5A4B3A", "#2E3D52", "#6B6157"];
const SKIN = ["#E8C3A0", "#C99A72", "#A8744E", "#F0D2B5", "#8A5A3C"];
const HAIR = ["#1B1512", "#3A2618", "#6B4A2A", "#C9A066", "#2A2A2A", "#8A3B22"];
const AWNINGS = ["#C8402F", "#2F8F8A", "#E0A93A", "#7E4FB0", "#2F6FC8", "#D9733A"];
const SIGNS = ["#FF5FA2", "#4FE3FF", "#FFD24F", "#7DFF8A", "#FF8A3D"];

interface Person {
  kind: "vendor" | "customer" | "watcher" | "walker"; stall?: number;
  x: number; speed: number; lateral: number; yaw: number; scale?: number;
  first?: number; count?: number;   // its vertices in the crowd mesh
}
// what the people say when the player talks to them (each press of E: the next line)
const STALL_LINES = [
  ["Grilled corn, hot off the coals!", "The developer up in the studio buys two every Friday. Says it helps him debug."],
  ["Bubble tea? Brown sugar is the best one.", "Heard the guy in the studio makes playable ads. The Arcade door has seven of them, go play!"],
  ["Paper lanterns! Light one for luck.", "Make a wish when a shooting star crosses the sky. They do, if you wait."],
  ["Spring rolls, crispy and fresh!", "Looking for his skills? There's a whole bookshelf of them back in the studio."],
  ["Balloons! Any colour you like.", "That heart in the sky? Only visitors see it. Lucky you."],
  ["Iced coffee, Vietnamese style. Strong!", "The CV is on the printer in the studio, if you're hiring."],
  ["Sweet soup, five flavours!", "You walked all the way here through the grass? It springs back, you know. Some shader trick."],
  ["Banh mi! Best on the river.", "Want to reach the developer? The phone in the studio has his contacts."],
];
const LINES: Record<Exclude<Person["kind"], "vendor">, string[][]> = {
  customer: [["Can't decide what to get...", "Everything smells so good here."], ["I come here every night.", "The string lights make it, don't they?"], ["Mm, try the corn!"], ["Waiting for my order.", "Have you seen the cars on the bridge? Never stops."]],
  watcher: [["The moon on the water... I could stay all night."], ["Shh, I'm counting shooting stars.", "Four so far!"], ["The bridge goes on forever from here."], ["Quiet river, busy promenade. Perfect."]],
  walker: [["Lovely night for a walk!"], ["Hi there! Push through the grass, it bends around you.", "22,000 clumps of it, apparently."], ["Race you to the bridge!"], ["Sorry, can't stop, the night market closes soon!"], ["Have you met Duckie? Great guide.", "Very loud quacks though."], ["Evening! Try the stalls by the lamps."]],
};

// ------------------------------------------------------------ build
export type Riverside = ReturnType<typeof createRiverside>;
export function createRiverside(scene: Scene, camera: Camera) {
  seed = 7;
  const engine = scene.getEngine();
  const glow = scene.effectLayers.find((l) => l.getClassName() === "GlowLayer") as GlowLayer | undefined;
  const fogStart = scene.fogStart, fogEnd = scene.fogEnd, sky = scene.fogColor;
  const owned: Mesh[] = [];
  const keep = <M extends Mesh>(m: M) => { owned.push(m); return m; };

  // the Blender model's banks were square blocks laid over the river: they go, and so does its short river
  for (const n of ["field_left_bank", "field_right_bank", "field_far_bank"]) scene.getMeshByName(n)?.setEnabled(false);
  const oldRiver = scene.getMeshByName("field_river");
  const soil = scene.getMeshByName("field_ground")?.material ?? null;

  // the river, now as long as the view, between the curved quay and the far bank (it keeps the Blender water material)
  if (oldRiver) {
    const river = keep(strip("field_river", scene, (x) => bankZ(x) + 0.3, (x) => farZ(x) - 0.4, 0.02, 2));
    river.material = oldRiver.material;
    oldRiver.name = "field_river_blender";
    oldRiver.setEnabled(false);
  }
  // ground on both banks, in the field's soil material: the near bank up to the promenade, the far bank to the tree line
  if (soil) {
    keep(strip("field_bank_near", scene, (x) => -30, (x) => bankZ(x) + PROM.to + 0.1, 0.0, 2)).material = soil;
    keep(strip("field_bank_far", scene, (x) => farZ(x) - 0.2, () => -94, 0.0, 2)).material = soil;
  }
  // the ripples, trees and hedge of the Blender model cover only its 100 m: repeat them on both sides
  for (const n of ["field_river_ripples", "field_tree_line_1", "field_tree_line_2", "field_low_hedge"]) {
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
  const peopleMat = shader("riversidePeople", peopleVertex, litFragment, ["position", "normal", "color", "aWho", "aPart", "aIdx"], ["uTime", "uHold"]);
  peopleMat.setVector4("uHold", new Vector4(-1, 0, 0, 0));
  const carsMat = shader("riversideCars", carsVertex, carsFragment, ["position", "uv", "color"], ["uTime", "view"], true);
  carsMat.alphaMode = Constants.ALPHA_ADD;
  carsMat.disableDepthWrite = true;
  carsMat.backFaceCulling = false;

  // promenade paving
  const prom = keep(strip("riverside_promenade", scene, (x) => bankZ(x) + PROM.from, (x) => bankZ(x) + PROM.to, 0.035, 1));
  prom.setVerticesData("color", new Array((prom.getTotalVertices()) * 4).fill(1), false, 4);
  prom.material = promMat;

  const props = new Geo(), lights = new Geo();
  const IRON = lin("#16191C"), STONE = lin("#8C877C"), WOOD = lin("#6B4126"), POST = lin("#1C2621"), CREAM = lin("#EFE6D2");

  // quay: a stone kerb along the water, its face going down under the water
  for (let x = -SPAN; x < SPAN; x += 2) {
    const x1 = x + 2, z0 = bankZ(x), z1 = bankZ(x1), len = Math.hypot(2, z1 - z0) + 0.06, a = Math.atan2(z1 - z0, 2);
    const mid = new Vector3((x + x1) / 2, 0, (z0 + z1) / 2), nrm = new Vector3(-Math.sin(a), 0, Math.cos(a));
    const c = mid.add(nrm.scale(0.22));
    props.box(len, 0.72, 0.56, Matrix.RotationY(-a).multiply(T(c.x, -0.22, c.z)), STONE);
  }
  // railing: posts every 2 m, a top rail and a middle rail
  for (let x = -150; x < 150; x += 2) {
    props.box(0.07, 1.0, 0.07, quay(x, 0.32, 0.64), IRON);
    const len = Math.hypot(2, bankZ(x + 2) - bankZ(x)) + 0.02;
    for (const [y, t] of [[1.14, 0.06], [0.68, 0.035]] as const) props.box(len, t, t, quay(x + 1, 0.32, y), IRON);
  }
  // street lamps: dark posts, a glowing lantern; strings of bulbs swing between them
  const lampXs: number[] = [];
  for (let x = -LAMP.reach + ((LAMP.reach - LAMP.offset) % LAMP.step); x <= LAMP.reach; x += LAMP.step) lampXs.push(x);
  for (const x of lampXs) {
    const f = quay(x, LAMP.lateral);
    props.box(0.28, 0.4, 0.28, along(T(0, 0.2, 0), f), POST);
    props.box(0.1, 3.0, 0.1, along(T(0, 1.6, 0), f), POST);
    props.box(0.3, 0.06, 0.3, along(T(0, 3.13, 0), f), POST);
    props.box(0.44, 0.1, 0.44, along(T(0, 3.6, 0), f), POST);
    props.box(0.08, 0.16, 0.08, along(T(0, 3.72, 0), f), POST);
    lights.box(0.26, 0.38, 0.26, along(T(0, 3.36, 0), f), glowing("#FFC47A", 2.2));
  }
  const BULBS = ["#FFD08A", "#FFD08A", "#FFB45E", "#FF7A6B", "#8FE3FF", "#FFE58A", "#B49BFF"];
  for (let k = 0; k + 1 < lampXs.length; k++) {
    const x0 = lampXs[k], x1 = lampXs[k + 1];
    for (let j = 1; j < 12; j++) {
      const t = j / 12, x = x0 + (x1 - x0) * t, y = 3.15 - Math.sin(Math.PI * t) * 0.6;
      lights.box(0.09, 0.11, 0.09, quay(x, LAMP.lateral, y), glowing(BULBS[(j + k) % BULBS.length], 1.7));
    }
  }

  // market stalls on the river side of the promenade, facing the people walking by (and the camera)
  const people: Person[] = [];
  STALLS.forEach((sx, si) => {
    const f = quay(sx, 1.75), awn = lin(AWNINGS[si % AWNINGS.length]);
    const at = (x: number, y: number, z: number) => along(T(x, y, z), f);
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
    // the vendor behind the counter, and a few customers on the promenade
    people.push({ kind: "vendor", stall: si, x: sx + (rnd() - 0.5) * 0.8, speed: 0, lateral: 1.35, yaw: Math.PI / 2 });
    const customers = 1 + Math.floor(rnd() * 3);
    for (let k = 0; k < customers; k++) people.push({ kind: "customer", x: sx + (k - (customers - 1) / 2) * 0.75 + (rnd() - 0.5) * 0.2, speed: 0, lateral: 3.0 + rnd() * 0.35, yaw: -Math.PI / 2 + (rnd() - 0.5) * 0.6, scale: rnd() < 0.2 ? 0.66 : undefined });
  });
  // people at the railing looking at the river
  for (const x of [-57, -36, -15.5, 4.5, 21, 38, 59]) people.push({ kind: "watcher", x, speed: 0, lateral: 0.75, yaw: -Math.PI / 2 + (rnd() - 0.5) * 0.5 });
  // walkers both ways; some in pairs
  for (let k = 0; k < 34; k++) {
    const dir = k % 2 ? 1 : -1, speed = dir * (1.0 + rnd() * 0.55), x = -112 + rnd() * 224;
    const lateral = dir > 0 ? 3.4 + rnd() * 0.8 : 4.5 + rnd() * 0.9;
    people.push({ kind: "walker", x, speed, lateral, yaw: 0, scale: rnd() < 0.12 ? 0.62 : undefined });
    if (rnd() < 0.35) people.push({ kind: "walker", x: x + 0.15, speed, lateral: lateral + (lateral < 4.6 ? 0.6 : -0.6), yaw: 0 });
  }

  const crowd = new Geo();
  people.forEach((pp, idx) => {
    const sc = pp.scale ?? 0.92 + rnd() * 0.16;
    pp.scale = sc;
    pp.first = crowd.p.length / 3;
    const shirt = lin(pick(SHIRTS)), pants = lin(pick(PANTS)), skin = lin(pick(SKIN)), hair = lin(pick(HAIR));
    const who = [pp.x, pp.speed, pp.lateral, pp.yaw + Math.atan(bankSlope(pp.x))];
    const phase = rnd() * 6.283;
    const part = (id: number, pivot: number, w: number, h: number, d: number, x: number, y: number, z: number, c: RGBA) =>
      crowd.box(w, h, d, T(x, y, z), c, [who, [id, pivot, phase, sc], [idx, 0, 0, 0]]);
    const dress = rnd() < 0.3;
    part(1, 0.86, 0.13, 0.86, 0.13, 0, 0.43, -0.085, pants);
    part(2, 0.86, 0.13, 0.86, 0.13, 0, 0.43, 0.085, pants);
    if (dress) part(0, 0, 0.32, 0.5, 0.42, 0, 0.72, 0, shirt);
    part(0, 0, 0.24, 0.62, 0.38, 0, 1.15, 0, shirt);
    part(3, 1.42, 0.1, 0.58, 0.1, 0, 1.15, -0.25, shirt);
    part(4, 1.42, 0.1, 0.58, 0.1, 0, 1.15, 0.25, shirt);
    part(0, 0, 0.21, 0.23, 0.2, 0.01, 1.59, 0, skin);
    part(0, 0, 0.23, 0.08, 0.22, -0.01, 1.72, 0, hair);
    part(0, 0, 0.06, 0.16, 0.22, -0.1, 1.63, 0, hair);
    if (rnd() < 0.25) part(0, 0, 0.12, 0.34, 0.28, -0.18, 1.18, 0, lin(pick(PANTS)));   // a backpack
    if (pp.speed !== 0 && rnd() < 0.15) part(4, 1.42, 0.11, 0.15, 0.11, 0, 0.8, 0.27, glowing("#FFB45E", 2.4));   // a lantern in hand
    pp.count = crowd.p.length / 3 - pp.first;
  });

  const propsMesh = keep(props.mesh("riverside_props", scene, propsMat));
  const lightsMesh = keep(lights.mesh("riverside_lights", scene, propsMat));
  const crowdMesh = keep(crowd.mesh("riverside_people", scene, peopleMat, ["aWho", "aPart", "aIdx"]));
  const whoData = crowd.ex[0];

  // ------------------------------------------------------------ the bridge, carried across the whole view
  const bridgeMat = scene.getMaterialByName("PF_Field_Bridge"), roadMat = scene.getMaterialByName("PF_Field_Stay"), lanternMat = scene.getMaterialByName("PF_Field_Lantern");
  if (bridgeMat && roadMat && lanternMat) {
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
    glow.referenceMeshToUseItsOwnMaterial(lightsMesh);
    for (const m of [propsMesh, crowdMesh, carsMesh, prom]) glow.addExcludedMesh(m);
  }

  let time = 0;
  const tick = () => {
    time += engine.getDeltaTime() / 1000;
    const cam = camera.globalPosition;
    for (const m of [propsMat, promMat, peopleMat, carsMat]) m.setVector3("uCam", cam);
    peopleMat.setFloat("uTime", time);
    carsMat.setFloat("uTime", time);
    carsMat.setMatrix("view", camera.getViewMatrix());
  };
  scene.onBeforeRenderObservable.add(tick);
  // ------------------------------------------------------------ for the player: where everyone is, holding one to talk
  const wrap = (v: number) => ((((v + 112) % 224) + 224) % 224) - 112;
  const xOf = (pp: Person) => (pp.speed ? wrap(pp.x + pp.speed * time) : pp.x);
  let held: { i: number; x: number } | null = null;
  const lineSets = people.map((pp, i) => pp.kind === "vendor" ? STALL_LINES[pp.stall! % STALL_LINES.length] : LINES[pp.kind][i % LINES[pp.kind].length]);
  const obstacles: { x: number; z: number; r: number }[] = [
    ...lampXs.map((x) => ({ x, z: bankZ(x) + LAMP.lateral, r: 0.35 })),
    ...STALLS.flatMap((x) => [-0.75, 0, 0.75].map((d) => ({ x: x + d, z: bankZ(x) + 2.0, r: 0.75 }))),
  ];
  return {
    bankZ,
    obstacles,
    /** People near (x, z) within reach, nearest first: index, position, head height. */
    near(x: number, z: number, reach: number) {
      const out: { i: number; x: number; z: number; head: number; d: number }[] = [];
      people.forEach((pp, i) => {
        const px = held?.i === i ? held.x : xOf(pp), pz = bankZ(px) + pp.lateral, d = Math.hypot(px - x, pz - z);
        if (d < reach) out.push({ i, x: px, z: pz, head: 1.8 * pp.scale!, d });
      });
      return out.sort((a, b) => a.d - b.d);
    },
    /** Standing people block the way; walkers step through. */
    standing: () => people.filter((pp) => !pp.speed).map((pp) => ({ x: pp.x, z: bankZ(pp.x) + pp.lateral, r: 0.3 })),
    lines: (i: number) => lineSets[i],
    /** Stop person i where it is, turned toward (tx, tz). */
    hold(i: number, tx: number, tz: number) {
      const pp = people[i], x = held?.i === i ? held.x : xOf(pp), z = bankZ(x) + pp.lateral;
      held = { i, x };
      peopleMat.setVector4("uHold", new Vector4(i, x, Math.atan2(tz - z, tx - x), 1));
    },
    /** Let the held person walk on from where it stopped. */
    release() {
      if (!held) return;
      const pp = people[held.i];
      if (pp.speed) {
        pp.x = held.x - pp.speed * time;
        for (let v = pp.first!; v < pp.first! + pp.count!; v++) whoData[v * 4] = pp.x;
        crowdMesh.updateVerticesData("aWho", whoData);
      }
      held = null;
      peopleMat.setVector4("uHold", new Vector4(-1, 0, 0, 0));
    },
    dispose() { scene.onBeforeRenderObservable.removeCallback(tick); for (const m of owned) m.dispose(); },
  };
}
