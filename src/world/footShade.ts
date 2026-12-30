// The dark line where Duong's shoes stand on the rug. The sun's shadow map cannot give it: only patches of the rug are in
// the sun, and elsewhere his shoes would seem to hover. Under each foot lies a small sheet, darkest at the sole's edge and
// gone a hand's breadth out; it follows the foot's bones and thins as the foot is lifted.
import type { Scene } from "@babylonjs/core/scene";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { Constants } from "@babylonjs/core/Engines/constants";

const SHADE = { dark: 0.62, fall: 0.032, reach: 0.13, lift: 0.1 };   // at the edge; metres it falls off over; its end; metres up at which it is gone
/** The rug's top, and the toe joint's height with the sole flat on it (world, m). */
const RUG = 0.068, TOE = 0.12;
/** The sole round its bones (m): from the ankle to the middles of its round heel and round toe, and half its width. */
const SOLE = { heel: -0.002, toe: 0.146, half: 0.106 };

const VERTEX = `precision highp float;
attribute vec3 position; uniform mat4 viewProjection; uniform vec4 uFoot; varying vec2 vP;   // uFoot: the ankle's x and z, then the way the foot points
void main() {
  vec2 along = uFoot.zw, across = vec2(-along.y, along.x);
  vP = vec2(position.x > 0.0 ? ${(SOLE.toe + SOLE.half + SHADE.reach).toFixed(3)} : ${(SOLE.heel - SOLE.half - SHADE.reach).toFixed(3)}, position.z * ${(SOLE.half + SHADE.reach).toFixed(3)});
  vec2 at = uFoot.xy + along * vP.x + across * vP.y;
  gl_Position = viewProjection * vec4(at.x, ${(RUG + 0.0015).toFixed(4)}, at.y, 1.0);
}`;
const FRAGMENT = `precision highp float;
varying vec2 vP; uniform float uDown;
void main() {
  float d = max(distance(vP, vec2(clamp(vP.x, ${SOLE.heel.toFixed(3)}, ${SOLE.toe.toFixed(3)}), 0.0)) - ${SOLE.half.toFixed(3)}, 0.0);
  gl_FragColor = vec4(0.05, 0.035, 0.03, uDown * ${SHADE.dark.toFixed(3)} * exp(-d / ${SHADE.fall.toFixed(3)}) * smoothstep(${SHADE.reach.toFixed(3)}, ${(SHADE.reach * 0.5).toFixed(3)}, d));
}`;

/** @returns the sheets' meshes: keep them out of the outline layer */
export function footShade(scene: Scene, bones: Map<string, TransformNode>): Mesh[] {
  return ["L", "R"].map((side) => {
    const ankle = bones.get(`foot.${side}`), toe = bones.get(`toe.${side}`);
    if (!ankle || !toe) throw new Error(`footShade: no foot.${side} or toe.${side} bone in duong_studio.glb`);
    const mesh = new Mesh(`foot_shade_${side}`, scene), data = new VertexData();
    data.positions = [-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1]; data.indices = [0, 1, 2, 0, 2, 3];
    data.applyToMesh(mesh);
    mesh.isPickable = false; mesh.alwaysSelectAsActiveMesh = true;   // placed in its shader
    const mat = new ShaderMaterial(mesh.name, scene, { vertexSource: VERTEX, fragmentSource: FRAGMENT },
      { attributes: ["position"], uniforms: ["viewProjection", "uFoot", "uDown"], needAlphaBlending: true });
    mat.alphaMode = Constants.ALPHA_COMBINE; mat.backFaceCulling = false; mat.disableDepthWrite = true; mat.zOffset = -1;
    mat.onBindObservable.add(() => {
      const a = ankle.getAbsolutePosition(), t = toe.getAbsolutePosition(), x = t.x - a.x, z = t.z - a.z, l = Math.hypot(x, z) || 1;
      const e = mat.getEffect();
      e.setFloat4("uFoot", a.x, a.z, x / l, z / l);
      e.setFloat("uDown", Math.max(0, 1 - Math.max(0, t.y - TOE) / SHADE.lift));
    });
    mesh.material = mat;
    return mesh;
  });
}
