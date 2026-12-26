import type { Scene } from "@babylonjs/core/scene";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Constants } from "@babylonjs/core/Engines/constants";
import "@babylonjs/core/Engines/Extensions/engine.rawTexture";
import "@babylonjs/core/Materials/Textures/baseTexture.polynomial";
import { RawCubeTexture } from "@babylonjs/core/Materials/Textures/rawCubeTexture";
import { CubeMapToSphericalPolynomialTools } from "@babylonjs/core/Misc/HighDynamicRange/cubemapToSphericalPolynomial";
import { Light } from "@babylonjs/core/Lights/light";
import { SpotLight } from "@babylonjs/core/Lights/spotLight";
import { PointLight } from "@babylonjs/core/Lights/pointLight";
import { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { SSAO2RenderingPipeline } from "@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/ssao2RenderingPipeline";
import { DefaultRenderingPipeline } from "@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/defaultRenderingPipeline";
import { ImageProcessingConfiguration } from "@babylonjs/core/Materials/imageProcessingConfiguration";
import { HighlightLayer } from "@babylonjs/core/Layers/highlightLayer";

export const STUDIO = {
  cube: 32, phoneCube: 16, environment: 1.18,
  walls: new Color3(0.32, 0.27, 0.24), floor: new Color3(0.25, 0.14, 0.085),
  ceiling: new Color3(0.48, 0.49, 0.56), sky: new Color3(0.44, 0.6, 0.98),
  window: 38, windowRange: 8, windowCone: 2.55, screen: 0.09, screenRange: 1.6,
  lamp: 6.7, lampRange: 4, amber: new Color3(1, 0.61, 0.29), cone: 1.95,
  shadow: 1024, phoneShadow: 512, bias: 0.001, normalBias: 0.006,
  skyOffset: new Vector3(0, 1.05, 0.35), skyRadius: 0.8, screenOffset: new Vector3(0, 0, 0.24),
  lampDirection: new Vector3(0.25, -1, 0.35).normalize(), screenRadius: 0.2,
  emission: 0.58, bulb: 2.4, exposure: 1.32, contrast: 1, stroke: 0.35, idleOutline: 0.48,
  aoRadius: 0.36, aoStrength: 1.32, aoSamples: 8,
};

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
      const c = Color3.Lerp(bounce, sky, Math.pow(Math.max(0, Vector3.Dot(ray, windowDir)), 12));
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

export function studioLights(scene: Scene, mobile: boolean) {
  const s = STUDIO, cameras = [scene.activeCamera!];
  const required = (name: string) => {
    const node = scene.getMeshByName(name) ?? scene.getTransformNodeByName(name);
    if (!node) console.error("studio.glb missing lighting node: " + name);
    node?.computeWorldMatrix(true);
    return node;
  };
  const at = required("lamp_light")?.getAbsolutePosition().clone() ?? new Vector3(-0.83, 1.76, -0.79);
  const bulb = required("lamp_bulb");
  const pane = required("window_glass")?.getAbsolutePosition() ?? new Vector3(1.6, 1.6, -2.5);
  const screen = required("monitor_screen")?.getAbsolutePosition();
  scene.environmentTexture = roomCube(scene, mobile ? s.phoneCube : s.cube, pane.subtract(new Vector3(0, 1, 0)).normalize());
  scene.environmentIntensity = s.environment;

  const source = pane.add(s.skyOffset);
  const daylight = new SpotLight("window", source, new Vector3(0, 0.5, 0).subtract(source).normalize(), s.windowCone, 1, scene);
  daylight.innerAngle = s.windowCone * 0.6;
  daylight.shadowMinZ = 0.2; daylight.shadowMaxZ = s.windowRange;
  // Keep just the desk shadow map on phones.
  const skyShadows = mobile ? null : new ShadowGenerator(s.shadow, daylight);
  if (skyShadows) {
    skyShadows.usePercentageCloserFiltering = true;
    skyShadows.bias = s.bias; skyShadows.normalBias = s.normalBias;
  }
  daylight.diffuse = s.sky; daylight.intensity = s.window; daylight.range = s.windowRange;
  daylight.radius = s.skyRadius;
  if (screen) {
    const monitor = new PointLight("monitor", screen.add(s.screenOffset), scene);
    monitor.diffuse = s.sky; monitor.intensity = s.screen; monitor.range = s.screenRange;
    monitor.radius = s.screenRadius;
  }
  const lamp = new SpotLight("lamp", at, s.lampDirection.clone(), s.cone, 2, scene);
  lamp.diffuse = s.amber; lamp.intensity = s.lamp; lamp.range = s.lampRange;
  lamp.falloffType = Light.FALLOFF_PHYSICAL;
  lamp.shadowMinZ = 0.1; lamp.shadowMaxZ = s.lampRange;
  const shadows = new ShadowGenerator(mobile ? s.phoneShadow : s.shadow, lamp);
  shadows.usePercentageCloserFiltering = true;
  shadows.bias = s.bias; shadows.normalBias = s.normalBias;
  for (const mat of scene.materials) {
    if (mat instanceof PBRMaterial && !mat.unlit && mat.emissiveColor.toLuminance() > 0.01) mat.emissiveIntensity = s.emission;
  }
  for (const m of scene.meshes) {
    if (!m.getTotalVertices() || !m.isEnabled()) continue;
    if (bulb && (m === bulb || m.isDescendantOf(bulb))) {
      if (m.material instanceof PBRMaterial) {
        const warm = m.material.clone("lit bulb");
        warm.emissiveColor = s.amber; warm.emissiveIntensity = s.bulb;
        m.material = warm;
      }
      lamp.excludedMeshes.push(m);
      continue;
    }
    skyShadows?.addShadowCaster(m, false);
    shadows.addShadowCaster(m, false);
    m.receiveShadows = true;
  }

  if (!mobile && SSAO2RenderingPipeline.IsSupported) {
    const ao = new SSAO2RenderingPipeline("contacts", scene, { ssaoRatio: 0.5, blurRatio: 1 }, cameras, true);
    ao.base = 0; ao.radius = s.aoRadius; ao.totalStrength = s.aoStrength; ao.samples = s.aoSamples;
  }
  const pipe = new DefaultRenderingPipeline("studio", true, scene, cameras);
  pipe.fxaaEnabled = true;
  const image = pipe.imageProcessing;
  image.toneMappingEnabled = true;
  image.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES;
  image.exposure = s.exposure; image.contrast = s.contrast;
  const outline = new HighlightLayer("hl", scene, {
    isStroke: true, blurHorizontalSize: s.stroke, blurVerticalSize: s.stroke, mainTextureRatio: mobile ? 0.5 : 1,
  });
  outline.innerGlow = false;
  return outline;
}
