// The studio's light: a clear morning. The sun comes through the open casement in the back wall (studio.glb has a real
// hole there, so the bars and curtains cast their own shadows, softer the further they fall: softShadow.ts), a photographed
// morning sky (studioSky.ts) and the pale walls fill the rest. The sun shows in the air too (sunBeams.ts), and the finished
// picture is graded like film (filmLook.ts). No glow layer, no bloom: bright things stay their own colour.

import { polishFloor } from "./studioFloor";
import type { Scene } from "@babylonjs/core/scene";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { Constants } from "@babylonjs/core/Engines/constants";
import "@babylonjs/core/Engines/Extensions/engine.rawTexture";
import "@babylonjs/core/Materials/Textures/baseTexture.polynomial";
import { RawCubeTexture } from "@babylonjs/core/Materials/Textures/rawCubeTexture";
import { HDRFiltering } from "@babylonjs/core/Materials/Textures/Filtering/hdrFiltering";
import "@babylonjs/core/Engines/Extensions/engine.renderTargetCube";
import { CubeMapToSphericalPolynomialTools } from "@babylonjs/core/Misc/HighDynamicRange/cubemapToSphericalPolynomial";
import { DirectionalLight } from "@babylonjs/core/Lights/directionalLight";
import { PointLight } from "@babylonjs/core/Lights/pointLight";
import { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { SSAO2RenderingPipeline } from "@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/ssao2RenderingPipeline";
import { DefaultRenderingPipeline } from "@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/defaultRenderingPipeline";
import { ImageProcessingConfiguration } from "@babylonjs/core/Materials/imageProcessingConfiguration";
import { HighlightLayer } from "@babylonjs/core/Layers/highlightLayer";
import { ToHalfFloat } from "@babylonjs/core/Misc/textureTools";
import { showSky, type Sky } from "./studioSky";
import { softenShadows } from "./softShadow";
import { studioGrain } from "./studioGrain";
import { sunBeams, type Window } from "./sunBeams";
import { filmLook } from "./filmLook";

export const STUDIO = {
  // where the sunlight travels: in by the window, behind the monitor, down to the plant and the floor on the left
  sunDir: new Vector3(-0.78, -0.43, 0.30).normalize(), sun: 9.2, sunColor: new Color3(1, 0.84, 0.59),
  shadow: 2048, phoneShadow: 1024, frustum: 11, bias: 0.0012, normalBias: 0.008,
  soft: 0.048,   // metres a shadow's edge blurs per metre it falls: a hazy morning's sun
  // the room around: linear radiance, multiplied by environment; daylight: how much of the sky's own the windows let in
  cube: 64, phoneCube: 32, environment: 1.03, daylight: 0.86,
  walls: new Color3(0.43, 0.49, 0.59), floor: new Color3(0.28, 0.23, 0.19),
  ceiling: new Color3(0.52, 0.72, 0.98),
  // sun bouncing off the desk and the floor back into the room
  bounce: 2.85, bounceAt: new Vector3(-1.55, 2.55, -0.38), bounceColor: new Color3(1, 0.74, 0.5), bounceRange: 5,
  sideWindow: { z0: -1.96, z1: 0.66, y0: 1.25, y1: 3.65, bar: 2.49 },
  background: new Color3(0.76, 0.9, 1.04),
  emission: 0.35, exposure: 1.05, contrast: 1.03, stroke: 0.35,
  aoRadius: 0.4, aoStrength: 1.38, aoSamples: 12,
};

/** Seen by the shadow maps only: no camera has this layer. */
const SHADOW_ONLY = 0x10000000;

// The room as seen from its middle, in linear RGB: plain walls, floor and ceiling, and the sky itself where a window is.
// Each mip blurred to the roughness that reads it (plain halved mips would put the bright window on cloth as jagged
// streaks), SH for diffuse bounce.
async function roomCube(scene: Scene, size: number, sky: Sky, windows: Window[]) {
  const { walls, floor, ceiling, daylight } = STUDIO, eye = new Vector3(0, 1.2, 0), SUB = 3;
  const ray = new Vector3(), c = new Color3(), seen = new Color3();
  const outside = windows.map((w) => (d: Vector3) => {
    const t = (w.at - eye[w.axis]) / d[w.axis];
    if (!(t > 0 && t < 1e3)) return false;
    const side = w.axis === "x" ? "z" : "x", s = eye[side] + t * d[side], y = eye.y + t * d.y;
    return s > w.from[side] && s < w.to[side] && y > w.from.y && y < w.to.y;
  });
  const faces = Array.from({ length: 6 }, (_, face) => {
    const pixels = new Float32Array(size * size * 4);
    for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
      c.set(0, 0, 0);
      for (let k = 0; k < SUB * SUB; k++) {
        const u = (2 * (i + (k % SUB + 0.5) / SUB)) / size - 1, v = (2 * (j + (Math.floor(k / SUB) + 0.5) / SUB)) / size - 1;
        const [x, y, z] = [[1,-v,-u], [-1,-v,u], [u,1,v], [u,-1,-v], [u,-v,1], [-u,-v,-1]][face];
        ray.set(x, y, z).normalize();
        if (outside.some((o) => o(ray))) sky.look(ray, seen).scaleToRef(daylight, seen);
        else Color3.LerpToRef(walls, y > 0 ? ceiling : floor, Math.abs(ray.y), seen);
        c.addToRef(seen, c);
      }
      pixels.set([c.r / SUB ** 2, c.g / SUB ** 2, c.b / SUB ** 2, 1], (j * size + i) * 4);
    }
    return pixels;
  });
  const format = Constants.TEXTUREFORMAT_RGBA, half = faces.map((f) => Uint16Array.from(f, (x) => ToHalfFloat(x)));
  const cube = new RawCubeTexture(scene, half, size, format, Constants.TEXTURETYPE_HALF_FLOAT, true, false, Constants.TEXTURE_TRILINEAR_SAMPLINGMODE);
  cube.gammaSpace = false;
  const [right, left, up, down, front, back] = faces;
  cube.sphericalPolynomial = CubeMapToSphericalPolynomialTools.ConvertCubeMapToSphericalPolynomial({
    right, left, up, down, front, back, size, format, type: Constants.TEXTURETYPE_FLOAT, gammaSpace: false,
  });
  const { sphericalPolynomial } = cube;
  await new HDRFiltering(scene.getEngine(), { hdrScale: 1, quality: Constants.TEXTURE_FILTERING_QUALITY_MEDIUM }).prefilter(cube);
  cube.sphericalPolynomial = sphericalPolynomial;   // the filtered picture is a new one, without them
  return cube;
}

/** Quads as one mesh, corners in order. */
function quads(name: string, scene: Scene, list: Vector3[][]) {
  const vd = new VertexData();
  vd.positions = list.flatMap((q) => q.flatMap((p) => p.asArray()));
  vd.indices = list.flatMap((_, k) => [0, 1, 2, 0, 2, 3].map((i) => i + k * 4));
  const mesh = new Mesh(name, scene);
  vd.applyToMesh(mesh);
  mesh.isPickable = false;
  return mesh;
}

// The room has no ceiling and its right wall is cut away for the viewer: these stand in for them, so that the sun only
// gets in by windows, the one in the back wall and one in the missing piece of the right wall.
function house(scene: Scene) {
  const back = (x0: number, x1: number, y0: number, y1: number) =>
    [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => new Vector3(x, y, -2.05));
  const right = (z0: number, z1: number, y0: number, y1: number) =>
    [[z0, y0], [z1, y0], [z1, y1], [z0, y1]].map(([z, y]) => new Vector3(3.62, y, z));
  const w = STUDIO.sideWindow, bar = 0.035, midZ = (w.z0 + w.z1) / 2, midY = w.bar;
  const mesh = quads("house_shade", scene, [
    back(-6, 3.62, 3.1, 9),
    right(-2.05, w.z0, -0.3, 9), right(w.z1, 8, -0.3, 9), right(w.z0, w.z1, -0.3, w.y0), right(w.z0, w.z1, w.y1, 9),
    right(midZ - bar, midZ + bar, w.y0, w.y1), right(w.z0, w.z1, midY - bar, midY + bar),
  ]);
  mesh.layerMask = SHADOW_ONLY;
  const mat = new StandardMaterial("house_shade", scene);
  mat.backFaceCulling = false;
  mesh.material = mat;
  return mesh;
}

export async function studioLights(scene: Scene, mobile: boolean, sky: Sky) {
  const s = STUDIO, cameras = [scene.activeCamera!];
  const pane = scene.getMeshByName("window_glass");
  if (!pane) throw new Error("studio.glb has no window_glass: the sun does not know where to come in");
  pane.computeWorldMatrix(true);
  const { minimumWorld: from, maximumWorld: to } = pane.getBoundingInfo().boundingBox, w = s.sideWindow;
  const windows: { back: Window; side: Window } = {
    back: { axis: "z", at: from.z, from, to },
    side: { axis: "x", at: 3.62, from: new Vector3(3.62, w.y0, w.z0), to: new Vector3(3.62, w.y1, w.z1) },
  };
  scene.clearColor = Color4.FromColor3(s.background, 1);
  scene.environmentTexture = await roomCube(scene, mobile ? s.phoneCube : s.cube, sky, [windows.back, windows.side]);
  scene.environmentIntensity = s.environment;

  const sun = new DirectionalLight("sun", s.sunDir, scene);
  sun.diffuse = s.sunColor; sun.intensity = s.sun;
  sun.position = s.sunDir.scale(-11);   // far enough out for the shade over the roof line to be in the shadow map
  sun.autoUpdateExtends = false; sun.shadowFrustumSize = s.frustum;
  sun.shadowMinZ = 0.5; sun.shadowMaxZ = 18;
  const shadows = new ShadowGenerator(mobile ? s.phoneShadow : s.shadow, sun);
  softenShadows(shadows, sun, s.soft, mobile);
  shadows.bias = s.bias; shadows.normalBias = s.normalBias;

  const bounce = new PointLight("bounce", s.bounceAt, scene);
  bounce.diffuse = s.bounceColor; bounce.specular = Color3.Black();
  bounce.intensity = s.bounce; bounce.range = s.bounceRange;

  for (const mat of scene.materials) {
    if (mat instanceof PBRMaterial && !mat.unlit && mat.emissiveColor.toLuminance() > 0.01) mat.emissiveIntensity = s.emission;
  }
  for (const m of scene.meshes) {
    if (!m.getTotalVertices() || !m.isEnabled() || m === pane) continue;   // the view is painted on the pane: the sun passes it
    shadows.addShadowCaster(m, false);
    m.receiveShadows = true;
  }
  shadows.addShadowCaster(house(scene), false);
  showSky(scene, sky, pane, s.sunDir, s.background);
  polishFloor(scene, mobile);
  const beams = sunBeams(scene, shadows, s.sunDir, s.sunColor, windows, w.bar, studioGrain(scene), s.soft, s.frustum);

  // depth first, then colour: a soft shadow is too dear to work out for a leaf that another leaf then hides (on a retina
  // screen this takes a third off the frame)
  for (const m of scene.meshes) if (m.material && !m.material.needAlphaBlendingForMesh(m) && !m.material.disableDepthWrite) m.material.needDepthPrePass = true;

  if (!mobile && SSAO2RenderingPipeline.IsSupported) {
    const scale = scene.getEngine().getRenderWidth() > 2200 ? 0.5 : 1;
    const ao = new SSAO2RenderingPipeline("contacts", scene, { ssaoRatio: 0.5 * scale, blurRatio: scale }, cameras, true);
    ao.base = 0; ao.radius = s.aoRadius; ao.totalStrength = s.aoStrength; ao.samples = s.aoSamples;
    scene.geometryBufferRenderer!.renderTransparentMeshes = false;   // the beams are light, not things in the corner of others
  }
  const pipe = new DefaultRenderingPipeline("studio", true, scene, cameras);
  pipe.fxaaEnabled = true;
  const image = pipe.imageProcessing;
  image.toneMappingEnabled = true;
  image.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_KHR_PBR_NEUTRAL;   // keeps wood and cloth their own colour in full sun
  image.exposure = s.exposure; image.contrast = s.contrast;
  filmLook(scene.activeCamera!);
  const outline = new HighlightLayer("hl", scene, {
    isStroke: true, blurHorizontalSize: s.stroke, blurVerticalSize: s.stroke, mainTextureRatio: mobile ? 0.5 : 1,
  });
  outline.innerGlow = false;
  // the outline is kept off its thing by a stencil; a beam crossing in front would wipe that, and the thing be painted over
  for (const b of beams) outline.addExcludedMesh(b);
  return outline;
}
