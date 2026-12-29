// The air over the field: a soft halo round every lantern (the haze its light hangs in; not the paper windows, whose light has the least blue), petals of apricot and peach
// blossom drifting down round the camera, and mist lying on the river. All additive or alpha quads placed in their
// vertex shaders: three draw calls.
import type { Scene } from "@babylonjs/core/scene";
import type { Camera } from "@babylonjs/core/Cameras/camera";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { Constants } from "@babylonjs/core/Engines/constants";
import type { FieldLight } from "./fieldLight";
import { SEE_ATTRIBUTES, SEE_SAMPLERS, seeFadeGLSL } from "./seeThrough";

const PETALS = 240, BOX = [26, 7, 26];
const quadMesh = (scene: Scene, name: string, items: number[][], mat: ShaderMaterial) => {
  const p: number[] = [], a: number[] = [], b: number[] = [], idx: number[] = [];
  for (const q of items) {
    const o = p.length / 3;
    for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { p.push(q[0], q[1], q[2]); a.push(x, y, q[3], q[4]); b.push(q[5], q[6], q[7], q[8]); }
    idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }
  const m = new Mesh(name, scene);
  m.setVerticesData("position", p); m.setVerticesData("aA", a, false, 4); m.setVerticesData("aB", b, false, 4); m.setIndices(idx);
  m.material = mat; m.isPickable = false; m.alwaysSelectAsActiveMesh = true;
  (scene.effectLayers.find((l) => l.getClassName() === "GlowLayer") as { addExcludedMesh(m: Mesh): void } | undefined)?.addExcludedMesh(m);
  return m;
};

export function createAtmosphere(scene: Scene, camera: Camera, light: FieldLight, bankZ: (x: number) => number) {
  const make = (name: string, vertexSource: string, fragmentSource: string, additive: boolean) => {
    const m = new ShaderMaterial(name, scene, { vertexSource, fragmentSource }, { attributes: ["position", "aA", "aB", ...SEE_ATTRIBUTES], uniforms: ["viewProjection", "view", "uTime", "uCam"], samplers: SEE_SAMPLERS, needAlphaBlending: true });
    m.backFaceCulling = false; m.disableDepthWrite = true; m.alphaMode = additive ? Constants.ALPHA_ADD : Constants.ALPHA_COMBINE;
    return m;
  };
  const HEAD = `precision highp float; attribute vec3 position; attribute vec4 aA; attribute vec4 aB; uniform mat4 viewProjection; uniform mat4 view; uniform float uTime; uniform vec3 uCam;
varying vec2 vQ; varying vec4 vB;
void main() { vQ = aA.xy; vB = aB; vec3 right = vec3(view[0][0], view[1][0], view[2][0]), up = vec3(view[0][1], view[1][1], view[2][1]);`;
  const halo = make("halos", `${HEAD.replace("void main()", `${seeFadeGLSL}\nvoid main()`)}
  float d = length(position - uCam);
  vec3 w = position + (uCam - position) / d * min(0.7, d * 0.3) + (right * aA.x + up * aA.y) * aA.z;   // drawn over its own lantern
  vB.a *= (1.0 - smoothstep(45.0, 85.0, d)) * smoothstep(0.6, 2.5, d) * (0.94 + 0.06 * sin(uTime * 3.0 + aA.w * 6.3)) * (1.0 - 0.8 * seeFade());   // it fades with its lantern (seeThrough.ts)
  gl_Position = viewProjection * vec4(w, 1.0); }`,
    `precision highp float; varying vec2 vQ; varying vec4 vB;
void main() { float r = length(vQ); float g = max(1.0 - r, 0.0); gl_FragColor = vec4(vB.rgb * (g * g * 0.55 + pow(g, 6.0) * 0.8) * vB.a, 1.0); }`, true);
  light.see.use(halo);
  const petal = make("petals", `${HEAD}
  vec3 box = vec3(${BOX.map((v) => v.toFixed(1)).join(",")});
  vec3 p = position * box + vec3(uTime * 0.35 * (0.7 + aA.w), -uTime * 0.32 * (0.6 + aA.w), uTime * 0.12);
  p.xz += vec2(sin(uTime * 0.9 + aA.w * 40.0), cos(uTime * 0.7 + aA.w * 31.0)) * 0.35;
  vec3 c = vec3(uCam.x, 0.0, uCam.z - 9.0) - vec3(box.x, 0.0, box.z) * 0.5;
  vec3 w = c + mod(p - c, box);
  float a = uTime * (1.2 + aA.w * 2.0) + aA.w * 50.0;
  vec2 q = vec2(aA.x * cos(a) - aA.y * sin(a), (aA.x * sin(a) + aA.y * cos(a)) * (0.35 + 0.65 * abs(sin(a * 0.7))));
  w += (right * q.x + up * q.y) * aA.z;
  vB.a *= smoothstep(1.5, 4.0, length(w - uCam)) * smoothstep(0.02, 0.3, w.y);
  gl_Position = viewProjection * vec4(w, 1.0); }`,
    `precision highp float; varying vec2 vQ; varying vec4 vB;
void main() { float r = length(vQ * vec2(1.0, 1.35) + vec2(0.0, 0.2 * vQ.x * vQ.x)); if (r > 0.95) discard; gl_FragColor = vec4(vB.rgb * (0.75 + 0.35 * vQ.y), vB.a * (1.0 - smoothstep(0.75, 0.95, r))); }`, false);
  const mist = make("mist", `${HEAD}
  vec3 w = position + vec3(mod(uTime * 0.25 + aA.w * 60.0, 24.0) - 12.0, 0.0, 0.0) + right * aA.x * aA.z + vec3(0.0, 1.0, 0.0) * aA.y * aA.z * 0.16;
  float k = mod(uTime * 0.25 + aA.w * 60.0, 24.0) / 24.0;
  vB.a *= sin(k * 3.14159) * smoothstep(6.0, 16.0, length(w - uCam));
  gl_Position = viewProjection * vec4(w, 1.0); }`,
    `precision highp float; varying vec2 vQ; varying vec4 vB;
void main() { float g = max(1.0 - length(vQ), 0.0); gl_FragColor = vec4(vB.rgb, vB.a * g * g); }`, false);

  let s = 3; const rnd = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
  const petals = quadMesh(scene, "petals", Array.from({ length: PETALS }, () => {
    const pink = rnd() < 0.45;
    return [rnd(), rnd(), rnd(), 0.028 + rnd() * 0.022, rnd(), ...(pink ? [0.95, 0.42, 0.55] : [1.0, 0.74, 0.2]), 0.9];
  }), petal);
  // fireflies: warm sparks hanging in the air round the player, each swelling and dying away as it wanders
  const spark = make("sparks", `${HEAD}
  vec3 box = vec3(30.0, 5.5, 30.0), p = position * box + vec3(sin(uTime * 0.31 + aA.w * 60.0) * 1.3 + uTime * 0.12, sin(uTime * 0.43 + aA.w * 90.0) * 0.6, cos(uTime * 0.27 + aA.w * 40.0) * 1.3);
  vec3 c = vec3(uCam.x, 0.25, uCam.z - 12.0) - vec3(box.x, 0.0, box.z) * 0.5;
  vec3 w = c + mod(p - c, box); float d = length(w - uCam);
  vB.a *= smoothstep(1.6, 4.0, d) * pow(0.5 + 0.5 * sin(uTime * (0.9 + aA.w) + aA.w * 70.0), 2.0);
  w += (right * aA.x + up * aA.y) * aA.z * (0.6 + 0.05 * d);
  gl_Position = viewProjection * vec4(w, 1.0); }`,
    `precision highp float; varying vec2 vQ; varying vec4 vB;
void main() { float r = length(vQ), g = max(1.0 - r, 0.0); gl_FragColor = vec4((vB.rgb * (pow(g, 2.5) * 0.7) + vec3(1.0, 0.62, 0.2) * smoothstep(0.2, 0.08, r) * 1.2) * vB.a, 1.0); }`, true);
  quadMesh(scene, "sparks", Array.from({ length: 170 }, () => [rnd(), rnd(), rnd(), 0.09 + rnd() ** 3 * 0.17, rnd(), 1.0, 0.5 + rnd() * 0.2, 0.12, 1]), spark);
  const mists: number[][] = [];
  for (let x = -100; x < 100; x += 5) for (let k = 0; k < 2; k++) mists.push([x + rnd() * 5, 0.35 + rnd() * 0.5, bankZ(x) - 5 - k * 9 - rnd() * 4, 7 + rnd() * 5, rnd(), 0.72, 0.45, 0.45, 0.16]);
  const mistMesh = quadMesh(scene, "mist", mists, mist);
  let halos: Mesh | null = null, t = 0;
  scene.onBeforeRenderObservable.add(() => {
    t += scene.getEngine().getDeltaTime() / 1000;
    for (const m of [halo, petal, mist, spark]) { m.setFloat("uTime", t); m.setVector3("uCam", camera.globalPosition); m.setMatrix("view", camera.getViewMatrix()); }
  });
  return {
    meshes: [petals, mistMesh],
    /** The halos again, from the lamps the field's light found (after FieldLight.refresh). */
    refresh() {
      halos?.dispose();
      const lit = light.lamps.filter((l) => l.b > l.r * 0.075);
      halos = quadMesh(scene, "halos", lit.map((l) => [l.x, l.y, l.z, 1.0 + l.k * 0.9, rnd(), l.r * 0.38, l.g * 0.25, l.b * 0.14, Math.min(1, l.k)]), halo);
      halos.setVerticesData("aThing", lit.flatMap((l) => [l.thing, l.thing, l.thing, l.thing]), false, 1);
    },
  };
}
