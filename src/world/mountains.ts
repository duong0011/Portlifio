// What closes the valley: wooded hills all round the field, a flat-topped cliff with waterfalls up the river's far side,
// and the forest on them. The land is one height field; the forest is painted crowns (cards turned to the camera, their
// light and shade drawn in the texture) standing thick on the slopes, orange, gold and green, fading into the haze.
// The gap of the valley straight over the river stays low: the fireworks, the moon and the star pictures show there.
import type { Scene } from "@babylonjs/core/scene";
import type { Camera } from "@babylonjs/core/Cameras/camera";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Vector2 } from "@babylonjs/core/Maths/math.vector";
import { fieldLightGLSL, FIELD_LIGHT_SAMPLERS, FIELD_LIGHT_UNIFORMS, type FieldLight } from "./fieldLight";

const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const hash = (x: number, y: number) => { const v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return v - Math.floor(v); };
const noise = (x: number, y: number) => { const i = Math.floor(x), j = Math.floor(y); let f = x - i, g = y - j; f = f * f * (3 - 2 * f); g = g * g * (3 - 2 * g);
  return (hash(i, j) * (1 - f) + hash(i + 1, j) * f) * (1 - g) + (hash(i, j + 1) * (1 - f) + hash(i + 1, j + 1) * f) * g; };
const CLIFF = { x0: -92, x1: -8, z: -172, top: 62 };
/** The land's height outside the field (0 on it). */
export function landY(x: number, z: number) {
  const n = noise(x * 0.028 + 5, z * 0.028 + 9) * 0.65 + noise(x * 0.07, z * 0.07 + 3) * 0.35;
  // across the river: high on the left and the right, low in the valley's gap
  const back = -z - 84, gap = Math.max(1 - smooth(-112, -52, x), smooth(46, 105, x));
  let h = smooth(0, 90, back) * (11 + 28 * gap) * (0.55 + 0.9 * n);
  h += smooth(80, 140, back) * 20 * (0.5 + n);   // the far range
  // the sides and behind the player
  h = Math.max(h, smooth(104, 178, Math.abs(x)) * 34 * (0.55 + 0.8 * n), smooth(15, 80, z) * 26 * (0.5 + 0.9 * n));
  // the cliff
  const cx = smooth(CLIFF.x0, CLIFF.x0 + 5, x) * (1 - smooth(CLIFF.x1 - 5, CLIFF.x1, x));
  const front = CLIFF.z + (noise(x * 0.09, 3) - 0.5) * 9;
  if (cx > 0) h = Math.max(h, cx * smooth(front + 3, front - 2, z) * (CLIFF.top + (noise(x * 0.12, 8) - 0.5) * 5));
  return h;
}

const FOG = `
uniform vec3 uCam; uniform vec3 uSky; uniform vec2 uSkyFog;
vec3 fogged(vec3 c, vec3 wp) {
  float d = length(wp - uCam), f = clamp((d - uSkyFog.x) / (uSkyFog.y - uSkyFog.x), 0.0, 1.0);
  f = min(0.94, f + (1.0 - f) * 0.5 * exp(-max(wp.y, 0.0) * 0.045) * smoothstep(60.0, 120.0, d));   // haze lies thicker in the valley
  return mix(c, uSky, f);
}`;

export function createMountains(scene: Scene, camera: Camera, light: FieldLight) {
  const glow = scene.effectLayers.find((l) => l.getClassName() === "GlowLayer") as { addExcludedMesh(m: Mesh): void } | undefined;
  const shader = (name: string, vertexSource: string, fragmentSource: string, attributes: string[], extra: string[] = [], samplers: string[] = []) => {
    const m = new ShaderMaterial(name, scene, { vertexSource, fragmentSource }, { attributes, uniforms: ["viewProjection", "view", "uCam", "uSky", "uSkyFog", "uTime", ...extra, ...FIELD_LIGHT_UNIFORMS], samplers: [...samplers, ...FIELD_LIGHT_SAMPLERS] });
    light.use(m); m.setColor3("uSky", scene.fogColor); m.setVector2("uSkyFog", new Vector2(scene.fogStart, scene.fogEnd)); m.backFaceCulling = false;
    return m;
  };
  // ------------------------------------------------------------ the land
  const R = 236, STEP = 4, N = (R * 2) / STEP, p: number[] = [], n: number[] = [], idx: number[] = [], z0 = -26;
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
    const x = -R + i * STEP, z = z0 - R + j * STEP, h = landY(x, z);
    p.push(x, h < 0.05 ? -1.2 : h, z);
    const a = landY(x + 2, z) - landY(x - 2, z), b = landY(x, z + 2) - landY(x, z - 2), l = Math.hypot(a, 4, b);
    n.push(-a / l, 4 / l, -b / l);
  }
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const o = j * (N + 1) + i; if (Math.max(p[o * 3 + 1], p[(o + 1) * 3 + 1], p[(o + N + 1) * 3 + 1], p[(o + N + 2) * 3 + 1]) < 0) continue; idx.push(o, o + N + 1, o + 1, o + 1, o + N + 1, o + N + 2); }
  const landMat = shader("land", `precision highp float; attribute vec3 position; attribute vec3 normal; uniform mat4 viewProjection; varying vec3 vW; varying vec3 vN;
void main() { vW = position; vN = normal; gl_Position = viewProjection * vec4(position, 1.0); }`, `precision highp float; varying vec3 vW; varying vec3 vN;
${fieldLightGLSL}${FOG}
void main() {
  vec3 n = normalize(vN); float steep = 1.0 - smoothstep(0.35, 0.62, n.y);
  float a = flNoise(vW.xz * 0.22), b = flNoise(vW.xz * 0.9);
  vec3 g = mix(vec3(0.10, 0.17, 0.05), vec3(0.26, 0.30, 0.08), a) * (0.8 + 0.4 * b);
  // the cliff: broad upright planes of mauve rock, cracks, lit ledges
  float bend = flNoise(vW.xy * vec2(0.11, 0.04)) * 1.5, u = vW.x * 0.3 + bend, plane = floor(u), fu = fract(u), tone = flHash(vec2(plane, floor(vW.y * 0.055 + flHash(vec2(plane, 2.0)) * 3.0)));
  vec3 r = mix(vec3(0.33, 0.22, 0.26), vec3(0.62, 0.42, 0.36), tone * 0.65 + 0.35 * fu);
  r *= 1.0 - 0.4 * smoothstep(0.1, 0.0, fu); r *= 0.84 + 0.32 * smoothstep(0.45, 0.6, flNoise(vec2(vW.x * 0.12, vW.y * 0.55)));
  r = mix(r, g * 1.2, smoothstep(0.6, 0.7, flNoise(vec2(vW.x * 0.3, vW.y * 0.16) + 5.0)) * 0.7);
  vec3 c = mix(g, r, steep);
  vec3 l = uSkyUp.rgb * (0.6 + 0.4 * n.y) + uMoonCol.rgb * (max(dot(n, uMoonDir.xyz), 0.0) * 0.8 + 0.12);
  gl_FragColor = vec4(fogged(c * l, vW), 1.0);
}`, ["position", "normal"]);
  const make = (name: string, mat: ShaderMaterial, pos: number[], ix: number[], more: [string, number[], number][]) => {
    const m = new Mesh(name, scene), vd = new VertexData(); vd.positions = pos; vd.indices = ix; vd.applyToMesh(m);
    for (const [k, d, s] of more) m.setVerticesData(k, d, false, s);
    m.material = mat; m.isPickable = false; m.alwaysSelectAsActiveMesh = true; m.freezeWorldMatrix(); glow?.addExcludedMesh(m);
    return m;
  };
  make("land", landMat, p, idx, [["normal", n, 3]]);

  // ------------------------------------------------------------ waterfalls: strips hung before the cliff, their foam rushing down
  const fp: number[] = [], fu: number[] = [], fi: number[] = [];
  for (const [x, w] of [[-66, 2.2], [-47, 1.5], [-42.5, 4.2], [-22, 2.8]]) {
    let zf = CLIFF.z + 12; while (zf > CLIFF.z - 16 && landY(x, zf) < CLIFF.top - 10) zf -= 0.5;
    const top = landY(x, zf - 2) + 0.4, o = fp.length / 3, z = zf + 4.2;
    fp.push(x - w / 2, 4, z + 1, x + w / 2, 4, z + 1, x + w / 2, top, z - 1.5, x - w / 2, top, z - 1.5); fu.push(0, 0, 1, 0, 1, 1, 0, 1); fp[o * 3] -= w * 0.35; fp[o * 3 + 3] += w * 0.35; fi.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }
  const fallMat = shader("falls", `precision highp float; attribute vec3 position; attribute vec2 uv; uniform mat4 viewProjection; varying vec3 vW; varying vec2 vU; void main() { vW = position; vU = uv; gl_Position = viewProjection * vec4(position, 1.0); }`,
    `precision highp float; varying vec3 vW; varying vec2 vU; uniform float uTime; ${fieldLightGLSL}${FOG}
void main() { float s = flNoise(vec2(vU.x * 9.0, vW.y * 0.16 + uTime * 1.6)), t = flNoise(vec2(vU.x * 22.0, vW.y * 0.3 + uTime * 2.6));
  float edge = abs(vU.x - 0.5) * 2.0;
  if (edge > 0.35 + 0.65 * s + 0.2 * t) discard;
  vec3 c = mix(vec3(0.62, 0.55, 0.68), vec3(1.2, 1.0, 0.92), smoothstep(0.25, 0.65, s * 0.5 + t * 0.5)); float foot = smoothstep(0.34, 0.12, vU.y); gl_FragColor = vec4(mix(mix(fogged(c, vW), c, 0.2 * vU.y), fogged(vec3(1.0, 0.8, 0.76), vW), foot * 0.75), 1.0); }`, ["position", "uv"]);
  make("falls", fallMat, fp, fi, [["uv", fu, 2]]);

  // ------------------------------------------------------------ the forest
  const tex = crownTexture(scene);
  const tp: number[] = [], ta: number[] = [], tc: number[] = [], ti: number[] = [];
  let s = 17; const rnd = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
  const TINT = [[0.30, 0.42, 0.12], [0.20, 0.36, 0.16], [0.46, 0.48, 0.14], [0.76, 0.42, 0.13], [0.34, 0.42, 0.14], [0.78, 0.28, 0.13], [0.15, 0.30, 0.18]];
  const items: { x: number; y: number; z: number; w: number; t: number[]; k: number }[] = [];
  for (let z = -258; z < 100; z += 4.8) for (let x = -225; x < 225; x += 4.8) {
    const X = x + (rnd() - 0.5) * 4.2, Z = z + (rnd() - 0.5) * 4.2, h = landY(X, Z);
    if (h < 0.7) continue;
    const sl = Math.hypot(landY(X + 1.5, Z) - landY(X - 1.5, Z), landY(X, Z + 1.5) - landY(X, Z - 1.5)) / 3;
    if (sl > 2.6) continue;
    const zone = noise(X * 0.035 + 40, Z * 0.035), pick = rnd() < 0.7 ? Math.floor(zone * 6.99) : Math.floor(rnd() * 7);
    items.push({ x: X, y: h, z: Z, w: 3.4 + rnd() * 2.6, t: TINT[pick], k: Math.floor(rnd() * 4) });
  }
  for (const q of items) {
    const o = tp.length / 3, v = 0.82 + rnd() * 0.36;
    for (const [x, y] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) { tp.push(q.x, q.y - 0.6, q.z); ta.push(x * q.w, y * q.w * 2, (q.k + (x + 1) / 2) / 4, y); tc.push(q.t[0] * v, q.t[1] * v, q.t[2] * v, rnd()); }
    ti.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }
  const treeMat = shader("forest", `precision highp float; attribute vec3 position; attribute vec4 aA; attribute vec4 color; uniform mat4 viewProjection; uniform mat4 view; uniform float uTime; varying vec3 vW; varying vec2 vU; varying vec3 vC;
void main() { vec3 r = vec3(view[0][0], 0.0, view[2][0]); r = normalize(r + vec3(1e-5)); vW = position + r * (aA.x + sin(uTime * 0.7 + position.x) * 0.12 * aA.w) + vec3(0.0, aA.y, 0.0); vU = aA.zw; vC = color.rgb; gl_Position = viewProjection * vec4(vW, 1.0); }`,
    `precision highp float; varying vec3 vW; varying vec2 vU; varying vec3 vC; uniform sampler2D uCrown; ${fieldLightGLSL}${FOG}
void main() { vec4 t = texture2D(uCrown, vU); if (t.a < 0.5) discard;
  // the drawn light as a ramp: cool deep shade, the tree's colour, sunlit gold
  vec3 c = mix(vC * vec3(0.30, 0.26, 0.42), vC, smoothstep(0.12, 0.52, t.r)); c = mix(c, vC * 1.35 + vec3(0.16, 0.10, 0.02), smoothstep(0.55, 0.95, t.r));
  vec3 l = uSkyUp.rgb * 0.75 + uMoonCol.rgb * 0.62;
  gl_FragColor = vec4(fogged(c * l, vW), 1.0); }`, ["position", "aA", "color"], [], ["uCrown"]);
  treeMat.setTexture("uCrown", tex);
  make("forest", treeMat, tp, ti, [["aA", ta, 4], ["color", tc, 4]]);

  let t = 0;
  scene.onBeforeRenderObservable.add(() => { t += scene.getEngine().getDeltaTime() / 1000; for (const m of [landMat, fallMat, treeMat]) { m.setVector3("uCam", camera.globalPosition); m.setFloat("uTime", t); m.setMatrix("view", camera.getViewMatrix()); } });
  return { trees: items.length };
}

/** Four crowns side by side, dabbed on back to front: dark dabs below and inside, lighter ones up and to the left. */
function crownTexture(scene: Scene) {
  const S = 512, t = new DynamicTexture("crowns", { width: S * 4, height: S }, scene, true), g = t.getContext() as CanvasRenderingContext2D;
  let s = 9; const rnd = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
  g.clearRect(0, 0, S * 4, S);
  for (let k = 0; k < 4; k++) {
    const X = S * (k + 0.5), puffs: [number, number, number][] = [];
    g.fillStyle = "rgb(30,30,30)"; g.fillRect(X - 13, S * 0.62, 26, S * 0.38);
    const m = 8 + k * 2;
    for (let j = 0; j < m; j++) { const a = rnd() * 6.28, r = Math.sqrt(rnd()); puffs.push([X + Math.cos(a) * r * S * 0.27, S * 0.43 + Math.sin(a) * r * S * 0.24, S * (0.13 + rnd() * 0.07)]); }
    puffs.sort((a, b) => b[1] - a[1]);
    // the dark inside, then each puff from the lowest up: its shade, its body, its lit cap
    for (const [x, y, r] of puffs) { g.fillStyle = "rgb(26,26,26)"; g.beginPath(); g.arc(x, y + r * 0.1, r * 0.95, 0, 7); g.fill(); }
    for (const [x, y, r] of puffs) for (let j = 0; j < 330; j++) {
      const u = j / 330, a = rnd() * 6.283, q = Math.sqrt(rnd()) * r * 1.12, px = x + Math.cos(a) * q, py = y + Math.sin(a) * q;
      const l = Math.min(1, Math.max(0, 0.42 - ((py - y) / r) * 0.36 - ((px - x) / r) * 0.22 + (rnd() - 0.5) * 0.3 - (1 - u) * 0.16 - ((py / S) - 0.42) * 0.55)), v = Math.round(30 + l * 215);
      g.save(); g.translate(px, py); g.rotate(rnd() * 6.283); g.fillStyle = `rgb(${v},${v},${v})`; g.beginPath(); g.ellipse(0, 0, 5 + rnd() * 6, 2.6 + rnd() * 3, 0, 0, 7); g.fill(); g.restore();
    }
  }
  t.update(true); t.hasAlpha = true; t.anisotropicFilteringLevel = 4;
  return t;
}
