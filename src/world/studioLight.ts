// The studio's light: a clear morning. The sun comes through the open casement in the back wall (studio.glb has a real
// hole there, so the bars and curtains cast their own shadows), the sky and the pale walls fill the rest. No glow layer,
// no bloom: bright things stay their own colour.

import type { Scene } from "@babylonjs/core/scene";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { Constants } from "@babylonjs/core/Engines/constants";
import "@babylonjs/core/Engines/Extensions/engine.rawTexture";
import "@babylonjs/core/Materials/Textures/baseTexture.polynomial";
import { RawCubeTexture } from "@babylonjs/core/Materials/Textures/rawCubeTexture";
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

export const STUDIO = {
  // where the sunlight travels: in by the window, behind the monitor, down to the plant and the floor on the left
  sunDir: new Vector3(-0.73, -0.5, 0.37).normalize(), sun: 7.6, sunColor: new Color3(1, 0.87, 0.7),
  shadow: 2048, phoneShadow: 1024, frustum: 11, bias: 0.0012, normalBias: 0.008,
  // the room around: linear radiance (kept under 1), multiplied by environment
  cube: 32, phoneCube: 16, environment: 1.72,
  walls: new Color3(0.6, 0.53, 0.44), floor: new Color3(0.34, 0.24, 0.16),
  ceiling: new Color3(0.62, 0.68, 0.78), sky: new Color3(0.9, 0.95, 1),
  // sun bouncing off the desk and the floor back into the room
  bounce: 1.6, bounceAt: new Vector3(-1.4, 1.5, 1.0), bounceColor: new Color3(1, 0.74, 0.5), bounceRange: 5,
  sideWindow: { z0: -1.3, z1: 0.4, y0: 1.25, y1: 3.25 },
  background: new Color3(0.66, 0.75, 0.82),
  emission: 0.35, exposure: 1.05, contrast: 1.08, stroke: 0.35,
  aoRadius: 0.4, aoStrength: 1.15, aoSamples: 12,
};

/** Seen by the shadow maps only: no camera has this layer. */
const SHADOW_ONLY = 0x10000000;

// One low-frequency room panorama in linear RGB. Mips for glossy surfaces, SH for diffuse bounce.
function roomCube(scene: Scene, size: number, windowDir: Vector3) {
  const { walls, floor, ceiling, sky } = STUDIO;
  const faces = Array.from({ length: 6 }, (_, face) => {
    const pixels = new Uint8Array(size * size * 4);
    for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
      const u = (2 * i + 1) / size - 1, v = (2 * j + 1) / size - 1;
      const [x, y, z] = [[1,-v,-u], [-1,-v,u], [u,1,v], [u,-1,-v], [u,-v,1], [-u,-v,-1]][face];
      const ray = new Vector3(x, y, z).normalize();
      const bounce = Color3.Lerp(walls, y > 0 ? ceiling : floor, Math.abs(ray.y));
      const c = Color3.Lerp(bounce, sky, Math.pow(Math.max(0, Vector3.Dot(ray, windowDir)), 8));
      pixels.set([255 * c.r, 255 * c.g, 255 * c.b, 255], (j * size + i) * 4);
    }
    return pixels;
  });
  const format = Constants.TEXTUREFORMAT_RGBA, type = Constants.TEXTURETYPE_UNSIGNED_BYTE;
  const cube = new RawCubeTexture(scene, faces, size, format, type, true, false, Constants.TEXTURE_TRILINEAR_SAMPLINGMODE);
  cube.gammaSpace = false;
  const [right, left, up, down, front, back] = faces;
  cube.sphericalPolynomial = CubeMapToSphericalPolynomialTools.ConvertCubeMapToSphericalPolynomial({
    right, left, up, down, front, back, size, format, type, gammaSpace: false,
  });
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
  const w = STUDIO.sideWindow, bar = 0.035, midZ = (w.z0 + w.z1) / 2, midY = w.y0 + (w.y1 - w.y0) * 0.62;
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

export function studioLights(scene: Scene, mobile: boolean) {
  const s = STUDIO, cameras = [scene.activeCamera!];
  const pane = scene.getMeshByName("window_glass");
  if (!pane) throw new Error("studio.glb has no window_glass: the sun does not know where to come in");
  pane.computeWorldMatrix(true);
  const at = pane.getAbsolutePosition().clone();
  scene.clearColor = Color4.FromColor3(s.background, 1);
  scene.environmentTexture = roomCube(scene, mobile ? s.phoneCube : s.cube, at.subtract(new Vector3(0, 1, 0)).normalize());
  scene.environmentIntensity = s.environment;

  const sun = new DirectionalLight("sun", s.sunDir, scene);
  sun.diffuse = s.sunColor; sun.intensity = s.sun;
  sun.position = s.sunDir.scale(-11);   // far enough out for the shade over the roof line to be in the shadow map
  sun.autoUpdateExtends = false; sun.shadowFrustumSize = s.frustum;
  sun.shadowMinZ = 0.5; sun.shadowMaxZ = 18;
  const shadows = new ShadowGenerator(mobile ? s.phoneShadow : s.shadow, sun);
  shadows.usePercentageCloserFiltering = true;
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

  if (!mobile && SSAO2RenderingPipeline.IsSupported) {
    const ao = new SSAO2RenderingPipeline("contacts", scene, { ssaoRatio: 0.5, blurRatio: 1 }, cameras, true);
    ao.base = 0; ao.radius = s.aoRadius; ao.totalStrength = s.aoStrength; ao.samples = s.aoSamples;
  }
  const pipe = new DefaultRenderingPipeline("studio", true, scene, cameras);
  pipe.fxaaEnabled = true;
  const image = pipe.imageProcessing;
  image.toneMappingEnabled = true;
  image.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_KHR_PBR_NEUTRAL;   // keeps wood and cloth their own colour in full sun
  image.exposure = s.exposure; image.contrast = s.contrast;
  const outline = new HighlightLayer("hl", scene, {
    isStroke: true, blurHorizontalSize: s.stroke, blurVerticalSize: s.stroke, mainTextureRatio: mobile ? 0.5 : 1,
  });
  outline.innerGlow = false;
  return outline;
}
