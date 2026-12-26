// What lives in the water: koi circling under the surface of the river's edge, the canal and the pond, lily pads and
// lotus by the banks. Two draw calls; the fish swim in their vertex shader.
import type { Scene } from "@babylonjs/core/scene";
import type { Camera } from "@babylonjs/core/Cameras/camera";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { Vector2 } from "@babylonjs/core/Maths/math.vector";
import { fieldLightGLSL, FIELD_LIGHT_SAMPLERS, FIELD_LIGHT_UNIFORMS, type FieldLight } from "./fieldLight";
import { CANAL, POND } from "../festival/layout.ts";

/** Height of each water's surface: the river's strip, the canal's and the pond's (stage.ts). */
const Y = { river: 0.02, canal: -0.07, pond: -0.01 };

export function createPondLife(scene: Scene, camera: Camera, light: FieldLight, bankZ: (x: number) => number) {
  let s = 77; const rnd = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
  const glow = scene.effectLayers.find((l) => l.getClassName() === "GlowLayer") as { addExcludedMesh(m: Mesh): void } | undefined;
  const FRAG = `precision highp float; varying vec3 vW; varying vec3 vC; varying vec3 vN; uniform vec3 uCam; uniform vec3 uSky; uniform vec2 uSkyFog; ${fieldLightGLSL}
void main() { vec3 c = vC * fieldLight(vW, normalize(vN), normalize(uCam - vW)); float f = clamp((length(vW - uCam) - uSkyFog.x) / (uSkyFog.y - uSkyFog.x), 0.0, 1.0); gl_FragColor = vec4(mix(c, uSky, f), 1.0); }`;
  const make = (name: string, vertexSource: string, attributes: string[]) => {
    const m = new ShaderMaterial(name, scene, { vertexSource, fragmentSource: FRAG }, { attributes, uniforms: ["viewProjection", "uTime", "uCam", "uSky", "uSkyFog", ...FIELD_LIGHT_UNIFORMS], samplers: FIELD_LIGHT_SAMPLERS });
    light.use(m); m.setColor3("uSky", scene.fogColor); m.setVector2("uSkyFog", new Vector2(scene.fogStart, scene.fogEnd)); m.backFaceCulling = false; return m;
  };
  const build = (name: string, m: ShaderMaterial, d: Record<string, [number[], number]>, idx: number[]) => {
    const mesh = new Mesh(name, scene); for (const [k, [v, n]] of Object.entries(d)) mesh.setVerticesData(k, v, false, n); mesh.setIndices(idx);
    mesh.material = m; mesh.isPickable = false; mesh.alwaysSelectAsActiveMesh = true; glow?.addExcludedMesh(mesh); return mesh;
  };

  // ------------------------------------------------------------ koi: a flat drawn body seen from above, swimming rings
  const p: number[] = [], c: number[] = [], o: number[] = [], w: number[] = [], idx: number[] = [];
  const HALF = [0.0, 0.075, 0.115, 0.125, 0.11, 0.08, 0.045, 0.028];   // half width from nose to tail root
  const fish = (x: number, y: number, z: number, r: number) => {
    const ph = rnd() * 6.283, sp = (rnd() < 0.5 ? -1 : 1) * (0.16 + rnd() * 0.14) / Math.max(0.6, r * 0.55), size = 0.85 + rnd() * 0.55, white = rnd() < 0.45, k0 = rnd() * 9;
    const v = (u: number, a: number, h: number, col: number[]) => { p.push(u * size, h, a * size); c.push(...col); o.push(x, y, z, r); w.push(ph, sp); return p.length / 3 - 1; };
    const RED = [0.95, 0.2, 0.03], WHITE = [0.95, 0.85, 0.74], GOLD = [1.0, 0.46, 0.08], paint = (u: number, a: number) => { const q = Math.sin(u * 17 + k0) + Math.sin(a * 30 + k0 * 2) * 0.6; return white ? (q > 0.25 ? RED : WHITE) : q > 0.7 ? GOLD : RED; };
    const rows = HALF.map((h, i) => { const u = 0.36 - i * 0.1; return [-1, -0.5, 0, 0.5, 1].map((a) => v(u, a * h, 0.02 * (1 - a * a), paint(u, a * h))); });
    for (let i = 0; i + 1 < rows.length; i++) for (let j = 0; j < 4; j++) idx.push(rows[i][j], rows[i][j + 1], rows[i + 1][j + 1], rows[i][j], rows[i + 1][j + 1], rows[i + 1][j]);
    const fin = (a: number[], b: number[], d: number[]) => { const col = white ? WHITE : GOLD; idx.push(v(a[0], a[1], 0, col), v(b[0], b[1], 0, col), v(d[0], d[1], 0, col)); };
    for (const q of [-1, 1]) { fin([0.16, 0.1 * q], [0.04, 0.24 * q], [0.02, 0.1 * q]); fin([-0.33, 0], [-0.58, 0.15 * q], [-0.46, 0.01 * q]); fin([-0.12, 0.09 * q], [-0.2, 0.16 * q], [-0.2, 0.07 * q]); }
  };
  for (let i = 0; i < 9; i++) fish(POND.c[0], Y.pond + 0.012, POND.c[1], 0.7 + i * 0.3);
  for (let i = 0; i < 14; i++) { const r = 0.6 + rnd() * 1.6; fish(CANAL.x0 + 2.6 + rnd() * 6.8, Y.canal + 0.012, CANAL.south - 3.5 - rnd() * 24, r); }
  for (let i = 0; i < 46; i++) { const x = -88 + rnd() * 172, r = 0.6 + rnd() * 1.1; fish(x, Y.river + 0.012, Math.min(bankZ(x - r), bankZ(x + r)) - 0.7 - r - rnd() * 2.2, r); }
  for (const q of [-1, 1]) for (let i = 0; i < 5; i++) { const r = 0.7 + rnd() * 0.8; fish(q * (7.2 + rnd() * 2.5), Y.river + 0.012, -58 - rnd() * 7, r); }
  const koiMat = make("koi", `precision highp float; attribute vec3 position; attribute vec3 color; attribute vec4 aHome; attribute vec2 aSwim; uniform mat4 viewProjection; uniform float uTime; varying vec3 vW; varying vec3 vC; varying vec3 vN;
void main() {
  float a = aSwim.x + uTime * aSwim.y, r = aHome.w * (1.0 + 0.16 * sin(a * 3.0 + aSwim.x)), dir = sign(aSwim.y);
  vec2 at = aHome.xz + vec2(cos(a), sin(a)) * r, fwd = vec2(-sin(a), cos(a)) * dir, side = vec2(-fwd.y, fwd.x);
  float bend = sin(uTime * 4.2 + aSwim.x * 9.0 - position.x * 5.0) * 0.07 * smoothstep(0.3, -0.6, position.x);
  vec2 q = at + fwd * position.x + side * (position.z + bend);
  vW = vec3(q.x, aHome.y + position.y * 0.3, q.y); vC = mix(color, vec3(0.05, 0.22, 0.2), 0.22); vN = vec3(0.0, 1.0, 0.0);
  gl_Position = viewProjection * vec4(vW, 1.0); }`, ["position", "color", "aHome", "aSwim"]);
  const koi = build("koi", koiMat, { position: [p, 3], color: [c, 3], aHome: [o, 4], aSwim: [w, 2] }, idx);

  // ------------------------------------------------------------ lily pads and lotus
  const lp: number[] = [], lc: number[] = [], ln: number[] = [], li: number[] = [];
  const pad = (x: number, y: number, z: number, r: number) => {
    const a0 = rnd() * 6.283, N = 14, g = [0.16 + rnd() * 0.14, 0.4 + rnd() * 0.12, 0.09], b = lp.length / 3;
    lp.push(x, y, z); lc.push(g[0] * 1.7, g[1] * 1.35, g[2]); ln.push(0, 1, 0);
    for (let k = 0; k <= N; k++) { const a = a0 + 0.22 + (k / N) * 5.85, q = r * (1 + 0.05 * Math.sin(k * 2.4)); lp.push(x + Math.cos(a) * q, y + 0.02 * r, z + Math.sin(a) * q); const v = k % 2 ? 0.8 : 1; lc.push(g[0] * v, g[1] * v, g[2] * v); ln.push(Math.cos(a) * 0.25, 1, Math.sin(a) * 0.25); }
    for (let k = 0; k < N; k++) li.push(b, b + 1 + k, b + 2 + k);
  };
  const lotus = (x: number, y: number, z: number, r: number) => {
    for (let ring = 0; ring < 3; ring++) { const n = 8 - ring, lean = 0.25 + ring * 0.42; for (let k = 0; k < n; k++) {
      const a = (k / n) * 6.283 + ring * 0.4, ca = Math.cos(a), sa = Math.sin(a), L = r * (1 - ring * 0.18), b = lp.length / 3;
      for (const [u, t, tone] of [[0.05, 0, 0.75], [0.55, 0.24, 0.92], [0.55, -0.24, 0.85], [1, 0, 1.05]] as const) { const h = Math.sin(lean) * u * L * (1 + u * 0.3), q = Math.cos(lean) * u * L; lp.push(x + ca * q - sa * t * L, y + 0.03 + h, z + sa * q + ca * t * L); lc.push(1.0 * tone, (0.38 + 0.25 * (1 - u)) * tone, 0.55 * tone); ln.push(ca * 0.3, 1, sa * 0.3); }
      li.push(b, b + 1, b + 3, b, b + 3, b + 2);
    } }
  };
  const cluster = (x: number, y: number, z: number, n: number, spread: number, ok: (x: number, z: number) => boolean) => {
    const done: number[][] = [];
    for (let k = 0; k < n * 3 && done.length < n; k++) { const a = rnd() * 6.283, q = Math.sqrt(rnd()) * spread, r = 0.2 + rnd() * 0.24, X = x + Math.cos(a) * q, Z = z + Math.sin(a) * q; if (!ok(X, Z) || done.some((d) => Math.hypot(X - d[0], Z - d[1]) < (r + d[2]) * 0.92)) continue; done.push([X, Z, r]); pad(X, y + 0.018 + done.length * 0.0006, Z, r); if (done.length % 4 === 1) lotus(X + r * 0.2, y + 0.02, Z, 0.2 + rnd() * 0.08); }
  };
  for (const a of [0.5, 2.2, 4.4]) cluster(POND.c[0] + Math.cos(a) * 2.8, Y.pond, POND.c[1] + Math.sin(a) * 2.8, 6, 1.0, (x, z) => Math.hypot(x - POND.c[0], z - POND.c[1]) < POND.r - 0.5);
  for (let i = 0; i < 9; i++) { const side = i % 2 ? 1 : -1; cluster((CANAL.x0 + CANAL.x1) / 2 + side * 5, Y.canal, CANAL.south - 1.6 - i * 2.9, 5, 1.1, (x, z) => x > CANAL.x0 + 0.4 && x < CANAL.x1 - 0.4 && z < CANAL.south - 0.4); }
  for (let x = -88; x < 86; x += 5 + rnd() * 5) if (Math.abs(x) > 8) cluster(x, Y.river, bankZ(x) - 1.5 - rnd(), 7, 1.5, (X, Z) => Z < bankZ(X) - 0.5);
  const padMat = make("lilies", `precision highp float; attribute vec3 position; attribute vec3 normal; attribute vec3 color; uniform mat4 viewProjection; uniform float uTime; varying vec3 vW; varying vec3 vC; varying vec3 vN;
void main() { vW = position + vec3(sin(uTime * 0.6 + position.x), 0.0, cos(uTime * 0.5 + position.z)) * 0.02; vC = color; vN = normal; gl_Position = viewProjection * vec4(vW, 1.0); }`, ["position", "normal", "color"]);
  const pads = build("lilies", padMat, { position: [lp, 3], normal: [ln, 3], color: [lc, 3] }, li);

  let t = 0;
  const tick = scene.onBeforeRenderObservable.add(() => { t += scene.getEngine().getDeltaTime() / 1000; for (const m of [koiMat, padMat]) { m.setFloat("uTime", t); m.setVector3("uCam", camera.globalPosition); } });
  return { dispose() { scene.onBeforeRenderObservable.remove(tick); koi.dispose(); pads.dispose(); koiMat.dispose(); padMat.dispose(); } };
}
