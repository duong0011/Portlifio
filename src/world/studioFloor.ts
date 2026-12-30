import type { Scene } from "@babylonjs/core/scene";
import { MirrorTexture } from "@babylonjs/core/Materials/Textures/mirrorTexture";
import { Plane } from "@babylonjs/core/Maths/math.plane";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";

// Reflect only solid furniture and the view. The long blur follows the polish.
export function polishFloor(scene: Scene, mobile: boolean) {
  const oak = scene.getMaterialByName("Oak floor");
  if (!(oak instanceof PBRMaterial)) return;
  const mirror = new MirrorTexture("oak varnish", mobile ? 128 : 320, scene, false);
  mirror.mirrorPlane = new Plane(0, -1, 0, 0.0115);
  mirror.renderList = scene.meshes.filter(m => m.material && m.material !== oak &&
    m.getTotalVertices() && !m.material.disableDepthWrite && !m.material.needAlphaBlendingForMesh(m) &&
    (m.layerMask & scene.activeCamera!.layerMask) !== 0);
  mirror.blurKernelX = mobile ? 3 : 5;
  mirror.blurKernelY = mobile ? 7 : 21;
  mirror.level = 2.3;
  // The planar map supplies specular only. Return the diffuse sky fill to the boards.
  oak.emissiveTexture = oak.albedoTexture;
  oak.emissiveColor.set(0.24, 0.30, 0.39);
  oak.reflectionTexture = mirror;
}
