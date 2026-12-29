// The field's own trees and bushes, painted leaf by leaf: a crown is a heap of round puffs, and over each puff lie sprays
// of leaves, quads turned to the camera whose texture is drawn by hand-like strokes. A spray takes the light of the
// puff's round form, not its own, so light and shade run over the crown in broad brushed masses: sunlit gold on top,
// the tree's colour, cool shade below. One mesh a shape, one thin instance a plant, tinted per instance (orange, gold,
// green); some plants bloom (sprays of flowers among the leaves). Trunks and the dark inside go into the props.
import type { Scene } from "@babylonjs/core/scene";
import type { Camera } from "@babylonjs/core/Cameras/camera";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import "@babylonjs/core/Meshes/thinInstanceMesh";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { CreateSphereVertexData } from "@babylonjs/core/Meshes/Builders/sphereBuilder";
import { Matrix, Vector2, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Geo } from "./riverside";
import { fieldLightGLSL, FIELD_LIGHT_SAMPLERS, FIELD_LIGHT_UNIFORMS, MATTER, type FieldLight } from "./fieldLight";
import { SEE_ATTRIBUTES, SEE_FRAGMENT, SEE_FRAGMENT_MAIN, SEE_SAMPLERS, SEE_UNIFORMS, SEE_VERTEX, SEE_VERTEX_MAIN } from "./seeThrough";
import { endThing, startThing } from "./things.ts";

type RGB = readonly [number, number, number];
type Puff = readonly [number, number, number, number, number];   // x, y, z, radius, how flat (height / radius)
interface Shape { puffs: Puff[]; sprays: number; size: number; trunk?: { h: number; r: number; branches: number }; blooms: number }
let seed = 11;
const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const heap = (n: number, w: number, y: number, h: number, r0: number, r1: number, s: number): Puff[] => {
  seed = s;
  return Array.from({ length: n }, (_, k) => { const a = k * 2.4 + rnd(), q = Math.sqrt((k + 0.5) / n), up = 1 - q * q; return [Math.cos(a) * q * w, y + up * h + (rnd() - 0.5) * h * 0.5, Math.sin(a) * q * w, r0 + (r1 - r0) * (0.4 * up + 0.6 * rnd()), 0.72] as const; });
};
/** The plants, about as tall as they should stand (m). */
const SHAPES = {
  maple: { puffs: heap(17, 2.3, 3.5, 1.9, 0.85, 1.35, 3), sprays: 1900, size: 0.36, trunk: { h: 3.4, r: 0.24, branches: 6 }, blooms: 0 },
  broad: { puffs: heap(20, 2.9, 4.0, 1.6, 0.9, 1.45, 8), sprays: 2100, size: 0.38, trunk: { h: 3.8, r: 0.3, branches: 7 }, blooms: 0 },
  young: { puffs: heap(9, 1.1, 2.6, 1.5, 0.55, 0.9, 5), sprays: 900, size: 0.3, trunk: { h: 2.6, r: 0.12, branches: 4 }, blooms: 0 },
  far: { puffs: heap(12, 2.4, 3.2, 2.2, 1.0, 1.5, 21), sprays: 420, size: 0.62, trunk: { h: 3.0, r: 0.22, branches: 0 }, blooms: 0 },
  bush: { puffs: heap(8, 0.55, 0.42, 0.42, 0.34, 0.5, 6), sprays: 520, size: 0.17, blooms: 0.16 },
  shrub: { puffs: heap(6, 0.5, 0.25, 0.22, 0.24, 0.36, 9), sprays: 300, size: 0.15, blooms: 0.0 },
  flowers: { puffs: heap(6, 0.55, 0.16, 0.12, 0.2, 0.28, 13), sprays: 170, size: 0.15, blooms: 0.5 },
} satisfies Record<string, Shape>;
export type Plant = keyof typeof SHAPES;
export const LEAF: Record<string, RGB> = {
  orange: [0.9, 0.33, 0.07], red: [0.76, 0.2, 0.08], gold: [0.95, 0.53, 0.08], lime: [0.44, 0.55, 0.11], green: [0.24, 0.44, 0.1], deep: [0.12, 0.31, 0.17],
  peach: [0.95, 0.42, 0.42], teal: [0.12, 0.34, 0.27],
};
export const BLOOM: Record<string, RGB> = { red: [1.0, 0.13, 0.04], yellow: [1.0, 0.66, 0.06], blue: [0.3, 0.48, 1.0], pink: [1.0, 0.36, 0.5], white: [1.0, 0.92, 0.82], violet: [0.6, 0.3, 0.95] };

const VERTEX = `precision highp float;
attribute vec3 position; attribute vec3 normal; attribute vec4 color; attribute vec4 aLeaf; attribute vec4 aTint; attribute vec4 aBloom;   // corner x, y, turn, size
#include<instancesDeclaration>
uniform mat4 viewProjection; uniform mat4 view; uniform float uTime; uniform vec3 uCam;
varying vec2 vUV; varying vec3 vCol; varying vec3 vLit; varying vec3 vW; varying float vSun;
${fieldLightGLSL}${SEE_VERTEX}
void main() {
#include<instancesVertex>
  vec3 c = (finalWorld * vec4(position, 1.0)).xyz;
  vec3 n = normalize(mat3(finalWorld) * normal);
  float bloom = color.b > 0.5 ? 1.0 : 0.0;
  float s = length(finalWorld[1].xyz) * aLeaf.w * (bloom > 0.5 ? step(0.01, aBloom.a) : 1.0), ph = dot(c, vec3(0.9, 0.6, 1.3));
  // far away fewer pixels fall on each: a little larger, so the crown stays closed
  s *= 1.0 + 0.25 * smoothstep(20.0, 60.0, length(c - uCam));
  float gust = 0.6 + 0.4 * sin(uTime * 0.37 + c.x * 0.06);
  float turn = aLeaf.z + sin(uTime * 1.7 + ph) * 0.1 * gust;
  vec2 q = vec2(aLeaf.x * cos(turn) - aLeaf.y * sin(turn), aLeaf.x * sin(turn) + aLeaf.y * cos(turn)) * s;
  vec3 right = vec3(view[0][0], view[1][0], view[2][0]), up = vec3(view[0][1], view[1][1], view[2][1]);
  vec3 w = c + n * s * 0.15 + right * q.x + up * q.y;
  w.xz += vec2(1.0, 0.35) * (sin(uTime * 1.1 + c.x * 0.2) * 0.05 + sin(uTime * 3.1 + ph) * 0.02) * gust * clamp(c.y * 0.4, 0.0, 1.5);
  vW = w; vUV = vec2((aLeaf.x * 0.5 + 0.5) * 0.5 + bloom * 0.5, aLeaf.y * 0.5 + 0.5);
  float ndl = dot(n, uMoonDir.xyz), sh = fieldMoon(c + uMoonDir.xyz * 1.1, n);
  vSun = smoothstep(-0.15, 0.75, ndl) * (0.35 + 0.65 * sh);
  vec3 hue = mix(aTint.rgb, aTint.rgb * vec3(1.15, 1.3, 0.8), color.g) * (1.0 + 0.85 * vSun * step(0.78, fract(ph * 7.31)));
  vCol = bloom > 0.5 ? aBloom.rgb : hue;
  vLit = mix(uSkyDown.rgb, uSkyUp.rgb, n.y * 0.5 + 0.5) * (0.45 + 0.55 * color.r) + fieldLamps(c, normalize(n + vec3(0.0, 0.2, 0.0))) * 0.55;
  vLit += uMoonCol.rgb * vSun * (0.5 + 0.5 * color.r);
  gl_Position = viewProjection * vec4(w, 1.0);${SEE_VERTEX_MAIN}
}`;
const FRAGMENT = `precision highp float;
uniform sampler2D uLeaf; uniform vec3 uCam; uniform vec3 uSky; uniform vec2 uSkyFog;
varying vec2 vUV; varying vec3 vCol; varying vec3 vLit; varying vec3 vW; varying float vSun;
${SEE_FRAGMENT}
void main() {
  vec4 t = texture2D(uLeaf, vUV);
  if (t.a < 0.45) discard;
  bool bloom = vUV.x > 0.5;
  float v = t.r * 1.55;
  vec3 c = vCol * (bloom ? 0.32 + 0.5 * v : v) * vLit;
  if (!bloom) c = mix(c * vec3(0.85, 0.85, 1.15), c * vec3(1.12, 1.06, 0.85), smoothstep(0.1, 0.8, vSun));
  float f = clamp((length(vW - uCam) - uSkyFog.x) / (uSkyFog.y - uSkyFog.x), 0.0, 1.0);
  gl_FragColor = vec4(mix(c, uSky, f), 1.0);${SEE_FRAGMENT_MAIN}
}`;

export type Foliage = ReturnType<typeof createFoliage>;
export function createFoliage(scene: Scene, camera: Camera, light: FieldLight, wood: Geo) {
  const plants = new Map<Plant, { at: Matrix[]; tint: number[]; bloom: number[]; thing: number[] }>(), meshes: Mesh[] = [];
  const inner = CreateSphereVertexData({ diameter: 2, segments: 3 });
  let mat: ShaderMaterial | null = null, tex: DynamicTexture | null = null, obs: (() => void) | null = null, turn = 0;
  return {
    /** Plants one at (x, y, z), s times its size. */
    add(kind: Plant, x: number, z: number, s: number, tint: RGB, bloom: RGB | null = null, y = 0) {
      const S: Shape = SHAPES[kind], m = Matrix.Scaling(s, s, s).multiply(Matrix.RotationY(turn += 2.13)).multiply(Matrix.Translation(x, y, z));
      const e = plants.get(kind) ?? { at: [], tint: [], bloom: [], thing: [] }; plants.set(kind, e);
      const v = 0.88 + 0.24 * Math.abs(Math.sin(turn * 7.7));
      e.at.push(m); e.tint.push(tint[0] * v, tint[1] * v, tint[2] * v, 1); e.bloom.push(...(bloom ?? [0, 0, 0]), bloom ? 1 : 0);
      wood.stamp();
      const thing = startThing();   // its leaves, the dark inside them and its trunk
      e.thing.push(thing);
      const out = S.size * s * 0.5;   // the sprays stand out from the puffs
      light.see.plant(thing, S.puffs.map(([px, py, pz, r, f]) => { const c = Vector3.TransformCoordinates(new Vector3(px, py, pz), m); return { x: c.x, y: c.y, z: c.z, r: r * s + out, h: r * f * s + out }; }));
      for (const [px, py, pz, r, f] of S.puffs) { const k = r * 0.8; wood.shape(inner, Matrix.Scaling(k, k * f, k).multiply(Matrix.Translation(px, py, pz)).multiply(m), [tint[0] * 0.4, tint[1] * 0.42, tint[2] * 0.5 + 0.05, MATTER.leaf]); }
      if (S.trunk) trunk(wood, m, S);
      wood.stamp(); endThing();
    },
    build() {
      if (!plants.size) return;
      tex = sprayTexture(scene);
      const m = mat = new ShaderMaterial("foliage", scene, { vertexSource: VERTEX, fragmentSource: FRAGMENT }, {
        attributes: ["position", "normal", "color", "aLeaf", "aTint", "aBloom", ...SEE_ATTRIBUTES], uniforms: ["world", "viewProjection", "view", "uTime", "uCam", "uSky", "uSkyFog", ...SEE_UNIFORMS, ...FIELD_LIGHT_UNIFORMS],
        samplers: ["uLeaf", ...SEE_SAMPLERS, ...FIELD_LIGHT_SAMPLERS],
      });
      m.backFaceCulling = false;
      m.setTexture("uLeaf", tex); m.setColor3("uSky", scene.fogColor); m.setVector2("uSkyFog", new Vector2(scene.fogStart, scene.fogEnd));
      light.use(m); light.see.use(m);
      for (const [kind, e] of plants) {
        // in patches of 40 m, so the camera draws only those in view
        const cells = new Map<string, number[]>();
        e.at.forEach((x, i) => { const k = `${Math.floor(x.m[12] / 40)},${Math.floor(x.m[14] / 40)}`; cells.set(k, [...(cells.get(k) ?? []), i]); });
        for (const [key, ids] of cells) {
          const mesh = sprays(kind, scene), buf = new Float32Array(ids.length * 16);
          ids.forEach((id, i) => e.at[id].copyToArray(buf, i * 16));
          mesh.name = `foliage_${kind}_${key}`;
          mesh.thinInstanceSetBuffer("matrix", buf, 16, true);
          mesh.thinInstanceSetBuffer("aTint", Float32Array.from(ids.flatMap((i) => e.tint.slice(i * 4, i * 4 + 4))), 4, true);
          mesh.thinInstanceSetBuffer("aBloom", Float32Array.from(ids.flatMap((i) => e.bloom.slice(i * 4, i * 4 + 4))), 4, true);
          mesh.thinInstanceSetBuffer("aThing", Float32Array.from(ids, (i) => e.thing[i]), 1, true);
          mesh.thinInstanceRefreshBoundingInfo(false);
          mesh.material = m; mesh.isPickable = false;
          (scene.effectLayers.find((l) => l.getClassName() === "GlowLayer") as { addExcludedMesh(m: Mesh): void } | undefined)?.addExcludedMesh(mesh);
          meshes.push(mesh);
        }
      }
      let t = 0;
      obs = () => { t += scene.getEngine().getDeltaTime() / 1000; m.setFloat("uTime", t); m.setVector3("uCam", camera.globalPosition); m.setMatrix("view", camera.getViewMatrix()); };
      scene.onBeforeRenderObservable.add(obs);
    },
    dispose() { if (obs) scene.onBeforeRenderObservable.removeCallback(obs); for (const m of meshes) m.dispose(); mat?.dispose(); tex?.dispose(); },
  };
}

/** A bent trunk with roots and branches up into the puffs. */
function trunk(g: Geo, m: Matrix, S: Shape) {
  const { h, r, branches } = S.trunk!, bark = [0.36, 0.23, 0.17, MATTER.wood] as [number, number, number, number], N = 7;
  const limb = (a: Vector3, b: Vector3, r0: number, r1: number, bow: number, seg: number) => {
    const base = g.p.length / 3, d = b.subtract(a), side = Math.abs(d.y) > 0.9 * d.length() ? new Vector3(1, 0, 0.4) : new Vector3(0, 1, 0), v = new Vector3(), nn = new Vector3();
    const e1 = Vector3.Cross(d, side).normalize(), e2 = Vector3.Cross(d, e1).normalize();
    for (let j = 0; j <= seg; j++) {
      const t = j / seg, c = a.add(d.scale(t)).add(e1.scale(Math.sin(t * Math.PI) * bow)).add(e2.scale(Math.sin(t * 6.283) * bow * 0.5)), q = (r0 + (r1 - r0) * t) * (j === 0 ? 1.6 : 1);
      for (let k = 0; k <= N; k++) { const an = (k / N) * 6.2832, o = e1.scale(Math.cos(an)).add(e2.scale(Math.sin(an))), w = q * (1 + 0.14 * Math.sin(an * 3 + j)); Vector3.TransformCoordinatesToRef(c.add(o.scale(w)), m, v); Vector3.TransformNormalToRef(o, m, nn); nn.normalize(); g.p.push(v.x, v.y, v.z); g.n.push(nn.x, nn.y, nn.z); g.c.push(...bark); }
    }
    for (let j = 0; j < seg; j++) for (let k = 0; k < N; k++) { const o = base + j * (N + 1) + k; g.i.push(o, o + 1, o + N + 2, o, o + N + 2, o + N + 1); }
  };
  const fork = new Vector3(0.12, h * 0.62, 0.05);
  limb(new Vector3(0, -0.15, 0), fork, r, r * 0.72, r * 0.9, 6);
  for (let k = 0; k < Math.max(1, branches); k++) { const p = S.puffs[Math.floor((k * S.puffs.length) / Math.max(1, branches))]; limb(fork, new Vector3(p[0] * 0.85, p[1], p[2] * 0.85), r * 0.6, r * 0.18, r * 0.8, 4); }
}

/** The sprays over a shape's puffs. */
function sprays(kind: Plant, scene: Scene) {
  const S: Shape = SHAPES[kind], pos: number[] = [], nor: number[] = [], col: number[] = [], leaf: number[] = [], idx: number[] = [];
  seed = 29;
  const area = S.puffs.map((p) => p[3] ** 2), total = area.reduce((a, b) => a + b, 0);
  let cx = 0, cy = 0, cz = 0, top = -1e9, low = 1e9; for (const p of S.puffs) { cx += p[0]; cy += p[1]; cz += p[2]; top = Math.max(top, p[1] + p[3] * p[4]); low = Math.min(low, p[1] - p[3] * p[4]); } cx /= S.puffs.length; cy /= S.puffs.length; cz /= S.puffs.length;
  let made = 0;
  for (let tries = 0; made < S.sprays && tries < S.sprays * 6; tries++) {
    let r = rnd() * total, k = 0; while (r > area[k] && k < area.length - 1) r -= area[k++];
    const [px, py, pz, R, f] = S.puffs[k], u = rnd() * 2 - 1, a = rnd() * 6.2832, q = Math.sqrt(1 - u * u), n = [q * Math.cos(a), u, q * Math.sin(a)];
    const p = [px + n[0] * R, py + n[1] * R * f, pz + n[2] * R];
    // not inside another puff
    if (S.puffs.some((o, j) => j !== k && Math.hypot(p[0] - o[0], (p[1] - o[1]) / o[4], p[2] - o[2]) < o[3] * 0.86)) continue;
    made++;
    const g = [p[0] - cx, (p[1] - cy) * 1.3, p[2] - cz], gl = Math.hypot(...g) || 1, m = [0, 1, 2].map((j) => n[j] * 0.62 + (g[j] / gl) * 0.5), ml = Math.hypot(m[0], m[1], m[2]) || 1;
    const flower = rnd() < S.blooms && n[1] > -0.25, open = Math.min(1, Math.max(0, 0.18 + 0.82 * ((p[1] - low) / (top - low)) * (0.55 + 0.45 * n[1])));
    const base = pos.length / 3, turn = rnd() * 6.283, size = S.size * (0.7 + rnd() * 0.6) * (flower ? 0.8 : 1), hue = rnd() * rnd(), out = flower ? 1.06 : 1;
    for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { pos.push(cx + (p[0] - cx) * out, p[1] * out, cz + (p[2] - cz) * out); nor.push(m[0] / ml, m[1] / ml, m[2] / ml); leaf.push(x, y, turn, size); col.push(open, hue, flower ? 1 : 0, 1); }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const mesh = new Mesh("foliage", scene);
  mesh.setVerticesData("position", pos); mesh.setVerticesData("normal", nor); mesh.setVerticesData("color", col, false, 4); mesh.setVerticesData("aLeaf", leaf, false, 4);
  mesh.setIndices(idx);
  return mesh;
}

/** Left half: a spray of leaves, each with a lit half, a shaded half and a dark drawn edge. Right half: a few open flowers. */
function sprayTexture(scene: Scene) {
  const S = 256, t = new DynamicTexture("sprays", { width: S * 2, height: S }, scene, true), g = t.getContext() as CanvasRenderingContext2D;
  seed = 5; g.clearRect(0, 0, S * 2, S);
  const grey = (v: number) => { const q = Math.round(Math.min(255, v)); return `rgb(${q},${q},${q})`; };
  for (let k = 0; k < 26; k++) {
    const a = k * 2.399, r = Math.sqrt((26 - k) / 26) * S * 0.34, x = S / 2 + Math.cos(a) * r, y = S / 2 + Math.sin(a) * r, l = S * (0.12 + rnd() * 0.05), w = l * 0.46, v = 96 + (k / 26) * 78 + rnd() * 48;
    g.save(); g.translate(x, y); g.rotate(a * 0.35 + (rnd() - 0.5) * 3.4);
    g.strokeStyle = grey(v * 0.45); g.lineWidth = 3.2; g.beginPath(); g.moveTo(-l, 0); g.quadraticCurveTo(0, -w * 1.7, l, 0); g.quadraticCurveTo(0, w * 1.7, -l, 0); g.stroke();
    for (const side of [-1, 1]) { g.fillStyle = grey(side < 0 ? v : v * 0.78); g.beginPath(); g.moveTo(-l, 0); g.quadraticCurveTo(0, side * w * 1.7, l, 0); g.closePath(); g.fill(); }
    g.restore();
  }
  g.save(); g.beginPath(); g.rect(S, 0, S, S); g.clip();
  for (let k = 0; k < 5; k++) {
    const a = k * 2.4 + 0.5, r = k === 4 ? 0 : S * 0.24, x = S * 1.5 + Math.cos(a) * r, y = S / 2 + Math.sin(a) * r, R = S * (0.15 + rnd() * 0.05);
    for (let j = 0; j < 5; j++) { const b = (j / 5) * 6.2832 + k, v = 165 + rnd() * 75; g.save(); g.translate(x, y); g.rotate(b); g.fillStyle = grey(v); g.strokeStyle = grey(v * 0.55); g.lineWidth = 2.4; g.beginPath(); g.ellipse(R * 0.62, 0, R * 0.62, R * 0.36, 0, 0, 7); g.fill(); g.stroke(); g.restore(); }
    g.fillStyle = grey(95); g.beginPath(); g.arc(x, y, R * 0.2, 0, 7); g.fill();
  }
  g.restore();
  t.update(); t.hasAlpha = true; t.anisotropicFilteringLevel = 4;
  return t;
}
