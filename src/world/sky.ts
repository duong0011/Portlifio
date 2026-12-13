// Night sky over the field: a faint star field plus two constellations, Taurus (left of the bridge tower) and Virgo
// (right of it). The camera only sees a thin band of sky above the tree line, so both figures keep their real star
// positions (right ascension / declination, gnomonic-ish flat projection) but are scaled down to fit that band.
import type { Scene } from "@babylonjs/core/scene";
import type { Camera } from "@babylonjs/core/Cameras/camera";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { CreateLineSystem } from "@babylonjs/core/Meshes/Builders/linesBuilder";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { Constants } from "@babylonjs/core/Engines/constants";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { GlowLayer } from "@babylonjs/core/Layers/glowLayer";

type Star = [name: string, raDeg: number, decDeg: number, mag: number];
interface Constellation { stars: Star[]; lines: [string, string][]; tint?: Record<string, [number, number, number]> }

const h = (hh: number, mm: number) => (hh + mm / 60) * 15;   // right ascension h:m → degrees

const TAURUS: Constellation = {
  stars: [
    ["aldebaran", h(4, 35.9), 16.51, 0.85], ["elnath", h(5, 26.3), 28.61, 1.65], ["zeta", h(5, 37.6), 21.14, 3.0],
    ["theta2", h(4, 28.7), 15.87, 3.4], ["gamma", h(4, 19.8), 15.63, 3.65], ["delta1", h(4, 22.9), 17.54, 3.76],
    ["epsilon", h(4, 28.6), 19.18, 3.5], ["lambda", h(4, 0.7), 12.49, 3.4], ["omicron", h(3, 24.8), 9.03, 3.6],
    ["xi", h(3, 27.2), 9.73, 3.7],
    // the Pleiades: a tight knot of blue stars
    ["alcyone", 56.87, 24.11, 2.9], ["atlas", 57.29, 24.05, 3.6], ["electra", 56.22, 24.11, 3.7], ["maia", 56.46, 24.37, 3.9],
    ["merope", 56.58, 23.95, 4.2], ["taygeta", 56.30, 24.47, 4.3], ["pleione", 57.30, 24.14, 5.0],
  ],
  lines: [["elnath", "epsilon"], ["epsilon", "delta1"], ["delta1", "gamma"], ["zeta", "aldebaran"], ["aldebaran", "theta2"],
    ["theta2", "gamma"], ["gamma", "lambda"], ["lambda", "omicron"], ["omicron", "xi"]],
  tint: { aldebaran: [1, 0.72, 0.45], alcyone: [0.7, 0.82, 1], atlas: [0.7, 0.82, 1], electra: [0.7, 0.82, 1], maia: [0.7, 0.82, 1],
    merope: [0.7, 0.82, 1], taygeta: [0.7, 0.82, 1], pleione: [0.7, 0.82, 1] },
};

const VIRGO: Constellation = {
  stars: [
    ["spica", h(13, 25.2), -11.16, 0.97], ["porrima", h(12, 41.7), -1.45, 2.7], ["vindemiatrix", h(13, 2.2), 10.96, 2.8],
    ["heze", h(13, 34.7), -0.6, 3.4], ["delta", h(12, 55.6), 3.4, 3.4], ["zavijava", h(11, 50.7), 1.76, 3.6],
    ["zaniah", h(12, 19.9), -0.67, 3.9], ["syrma", h(14, 16.0), -6.0, 4.1], ["mu", h(14, 43.1), -5.66, 3.9],
    ["109", h(14, 46.3), 1.89, 3.7], ["tau", h(14, 1.6), 1.54, 4.2], ["omicron", h(12, 5.2), 8.73, 4.1], ["nu", h(11, 45.9), 6.53, 4.0],
  ],
  lines: [["nu", "zavijava"], ["nu", "omicron"], ["zavijava", "zaniah"], ["zaniah", "porrima"], ["porrima", "delta"],
    ["delta", "vindemiatrix"], ["porrima", "spica"], ["delta", "heze"], ["heze", "spica"], ["heze", "tau"], ["tau", "109"],
    ["heze", "syrma"], ["syrma", "mu"]],
  tint: { spica: [0.72, 0.84, 1] },
};

const RADIUS = 250;          // metres from the camera target: past the trees and bridge, inside the camera's far plane
const SCALE = 0.2;           // sky degrees on screen per real degree, so ~22° of Virgo fits the ~5° band between the HUD and the trees
const EL_CENTER = 2.7;       // elevation of each figure's centre, degrees above the horizon

const vertex = `
precision highp float;
attribute vec3 position;
attribute vec2 uv;
attribute vec4 color;            // rgb tint × brightness, a = twinkle phase
uniform mat4 viewProjection;
varying vec2 vUV;
varying vec4 vColor;
void main() { vUV = uv * 2.0 - 1.0; vColor = color; gl_Position = viewProjection * vec4(position, 1.0); }`;
const fragment = `
precision highp float;
uniform float uTime;
varying vec2 vUV;
varying vec4 vColor;
void main() {
  float r2 = dot(vUV, vUV);
  float core = exp(-r2 * 18.0), halo = exp(-r2 * 4.0) * 0.35;
  float twinkle = 0.82 + 0.18 * sin(uTime * (1.3 + fract(vColor.a * 7.3)) + vColor.a * 6.2831853);
  gl_FragColor = vec4(vColor.rgb * (core + halo) * twinkle, 1.0);
}`;

/** Unit direction for azimuth (degrees from −z toward +x) and elevation (degrees above the horizon). */
function dir(az: number, el: number) {
  const a = (az * Math.PI) / 180, e = (el * Math.PI) / 180;
  return new Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e));
}

export function createSky(scene: Scene, camera: Camera & { target?: Vector3 }) {
  const origin = camera.target?.clone() ?? Vector3.Zero();
  const aspect = scene.getEngine().getAspectRatio(camera);
  const halfH = (Math.atan(Math.tan(camera.fov / 2) * aspect) * 180) / Math.PI;   // horizontal half field of view
  const spread = Math.min(halfH * 0.5, 22);   // each figure sits halfway out from the bridge tower, closer on a phone

  const positions: number[] = [], uvs: number[] = [], colors: number[] = [], indices: number[] = [];
  const addStar = (az: number, el: number, size: number, rgb: [number, number, number], phase: number) => {
    const c = origin.add(dir(az, el).scale(RADIUS));
    const n = c.subtract(origin).normalize();
    const right = Vector3.Cross(Vector3.Up(), n).normalize(), up = Vector3.Cross(n, right);
    const s = (size * Math.PI / 180) * RADIUS;
    const base = positions.length / 3;
    for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
      const p = c.add(right.scale((u - 0.5) * s)).add(up.scale((v - 0.5) * s));
      positions.push(p.x, p.y, p.z); uvs.push(u, v); colors.push(rgb[0], rgb[1], rgb[2], phase);
    }
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };

  // background: dim scattered stars, denser and fainter toward the horizon haze
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 520; i++) {
    const az = -80 + rand() * 160, el = 0.5 + Math.pow(rand(), 1.6) * 40;
    const b = (0.12 + rand() * 0.3) * Math.min(1, 0.35 + el / 6);
    const warm = rand();
    addStar(az, el, 0.22 + rand() * 0.18, [b * (0.85 + 0.15 * warm), b * 0.92, b * (1.05 - 0.15 * warm)], rand());
  }

  const lineSets: Vector3[][] = [];
  const place = (con: Constellation, azCenter: number) => {
    const ras = con.stars.map((s) => s[1]), decs = con.stars.map((s) => s[2]);
    const ra0 = (Math.min(...ras) + Math.max(...ras)) / 2, dec0 = (Math.min(...decs) + Math.max(...decs)) / 2;
    const cos0 = Math.cos((dec0 * Math.PI) / 180);
    const at = new Map<string, [number, number]>();
    for (const [name, ra, dec, mag] of con.stars) {
      // seen from the ground facing the sky, east (higher right ascension) is on the left
      const az = azCenter - (ra - ra0) * cos0 * SCALE, el = EL_CENTER + (dec - dec0) * SCALE;
      at.set(name, [az, el]);
      const bright = Math.min(1.6, 0.45 + (4.5 - mag) * 0.3);
      const tint = con.tint?.[name] ?? [0.92, 0.94, 1];
      addStar(az, el, 0.5 + (4.5 - mag) * 0.17, [tint[0] * bright, tint[1] * bright, tint[2] * bright], (ra * 13.7) % 1);
    }
    for (const [a, b] of con.lines) {
      const [az1, el1] = at.get(a)!, [az2, el2] = at.get(b)!;
      // stop the line short of each star so the stars stay round points
      const gap = 0.32, len = Math.hypot(az2 - az1, el2 - el1), t = Math.min(0.45, gap / len);
      lineSets.push([origin.add(dir(az1 + (az2 - az1) * t, el1 + (el2 - el1) * t).scale(RADIUS - 1)),
        origin.add(dir(az2 - (az2 - az1) * t, el2 - (el2 - el1) * t).scale(RADIUS - 1))]);
    }
  };
  place(TAURUS, -spread);
  place(VIRGO, spread);

  const stars = new Mesh("sky_stars", scene);
  const vd = new VertexData();
  vd.positions = positions; vd.uvs = uvs; vd.colors = colors; vd.indices = indices;
  vd.applyToMesh(stars);
  const mat = new ShaderMaterial("skyStars", scene, { vertexSource: vertex, fragmentSource: fragment }, {
    attributes: ["position", "uv", "color"], uniforms: ["viewProjection", "uTime"], needAlphaBlending: true,
  });
  mat.alphaMode = Constants.ALPHA_ADD;
  mat.disableDepthWrite = true;
  mat.backFaceCulling = false;
  stars.material = mat;
  stars.isPickable = false;
  stars.applyFog = false;
  stars.alwaysSelectAsActiveMesh = true;

  const lines = CreateLineSystem("sky_lines", { lines: lineSets, useVertexAlpha: true,
    colors: lineSets.map(() => [new Color4(0.62, 0.72, 0.95, 0.28), new Color4(0.62, 0.72, 0.95, 0.28)]) }, scene);
  lines.color = new Color3(1, 1, 1);
  lines.isPickable = false;
  lines.applyFog = false;
  lines.alwaysSelectAsActiveMesh = true;

  for (const layer of scene.effectLayers) if (layer instanceof GlowLayer) { layer.addExcludedMesh(stars); layer.addExcludedMesh(lines); }

  let time = 0;
  const tick = scene.onBeforeRenderObservable.add(() => { time += scene.getEngine().getDeltaTime() / 1000; mat.setFloat("uTime", time); });
  return { dispose() { scene.onBeforeRenderObservable.remove(tick); stars.dispose(); lines.dispose(); mat.dispose(); } };
}
