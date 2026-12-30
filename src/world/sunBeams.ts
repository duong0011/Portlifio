// The sun made visible in the studio's air: the light that comes in by the windows, seen from the side on the dust it
// crosses. Each beam is a few sheets of light hung in it, one behind another, every one following the sunlight from its
// window down to the floor. They are lit only where the sun's own shadow map says it gets to, so the window's bars and
// the curtains cut the beams as they cut the patch on the floor; the depth buffer hides them behind the furniture.
import type { Scene } from "@babylonjs/core/scene";
import type { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";
import type { BaseTexture } from "@babylonjs/core/Materials/Textures/baseTexture";
import type { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3, Vector4 } from "@babylonjs/core/Maths/math.vector";
import { Constants } from "@babylonjs/core/Engines/constants";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";

export const BEAMS = {
  // light: linear light a metre of beam adds, looking through it; grow: metres over which it gathers, so that it does not
  // lie as a veil on what stands by its window; sheets: how many hang in it
  side: { light: 0.17, grow: 2.2, sheets: 9 },    // the unseen side window: the broad one, down to the patch on the rug
  back: { light: 0.23, grow: 0.8, sheets: 9 },    // the window in view: the curtains leave it only a few thin blades
  // only this stretch of the side window's depth lights the air: through all of it the shafts would be seen so slantwise
  // that they ran together into one haze
  sideFrom: -0.41, sideTo: 0.3,
  gap: 0.16,         // the dark in the air behind the side window's crossbar (half of it): two shafts
  fade: 0.05,        // how fast a beam thins with each metre from its window
  rays: 0.75,        // how much of a beam is drawn as single rays along the sunlight (leaves outside, folds of a curtain)
  edge: 0.014,       // metres its edges blur with each metre from the window
  near: [1, 3.5],    // metres from the camera over which it comes in: no veil over a close-up
  dust: 0.3,         // how uneven the air is (0: clear glass … 1: smoke)
};

/** A window the sun comes in by: a rectangle on the plane x or z = at. */
export type Window = { axis: "x" | "z"; at: number; from: Vector3; to: Vector3 };

const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;

const VERTEX = `precision highp float;
attribute vec3 position; attribute vec4 beam; attribute vec4 edge;
uniform mat4 viewProjection;
varying vec3 vW; varying vec4 vBeam; varying vec4 vEdge;
void main() { vW = position; vBeam = beam; vEdge = edge; gl_Position = viewProjection * vec4(position, 1.0); }`;
const FRAGMENT = `precision highp float;
varying vec3 vW;
varying vec4 vBeam;   // height the light came in at, metres since, light a metre, metres it grows over
varying vec4 vEdge;   // the window's sill and top, its crossbar's height, metres from this sheet to the next
uniform mat4 viewProjection; uniform highp sampler2DShadow uShadow; uniform sampler2D uDust; uniform mat4 uToSun;
uniform vec3 uEye; uniform vec3 uSun; uniform vec3 uAcross; uniform vec3 uColor; uniform vec4 uLook; uniform vec4 uRays;   // uLook: shadows' blur a metre, fade, dust, half the crossbar's dark. uRays: rays, edges' blur a metre, near
uniform vec2 uStep;   // time, 1 / the shadow map's metres
float hash(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
void main() {
  float y = vBeam.x, way = vBeam.y, b = 0.02 + way * uRays.y;
  float light = vBeam.z * smoothstep(0.0, vBeam.w, way) * exp(-way * uLook.y) * smoothstep(0.0, 0.12, vW.y);
  light *= smoothstep(vEdge.x, vEdge.x + 2.0 * b, y) * smoothstep(vEdge.y, vEdge.y - 2.0 * b, y) * smoothstep(uLook.w - b, uLook.w + b, abs(y - vEdge.z));
  // single rays: the same all the way down from the height they came in at, slowly changing
  float s = dot(vW - uSun * way, uAcross), ray = texture2D(uDust, vec2(y * 2.1 + uStep.x * 0.003, s * 0.12 + uStep.x * 0.002)).r;
  light *= mix(1.0, 1.5 * smoothstep(0.4, 0.58, ray), uRays.x);
  // the sun's shadow map, blurred, and looked at on the way to the next sheet too
  vec3 at = (uToSun * vec4(vW, 1.0)).xyz * 0.5 + 0.5, on = mat3(uToSun) * uAcross * vEdge.w * 0.5;
  float r = (0.03 + way * uLook.x) * uStep.y, sun = 0.0;
  for (int k = 0; k < 4; k++) {
    float f = (float(k) + 0.5) * 0.25, t = float(k) * 2.4;
    sun += texture2D(uShadow, at + on * (f - 0.5) + vec3(cos(t), sin(t), 0.0) * r * sqrt(f));
  }
  light *= sun * 0.25;
  // dust drifting through
  float d = texture2D(uDust, vW.xy * 0.31 + vec2(uStep.x * 0.006, -uStep.x * 0.004)).r + texture2D(uDust, vW.zy * 0.27 - vec2(uStep.x * 0.005, uStep.x * 0.003)).r - 1.0;
  light *= max(1.0 + d * 1.6 * uLook.z, 0.0);
  // how far one looks through the beam from this sheet to the next; and dust throws light on ahead more than back, so a
  // beam shows best looking toward its window
  light *= smoothstep(uRays.z, uRays.w, distance(vW, uEye));
  vec3 look = normalize(vW - uEye), n = normalize(cross(uSun, vec3(0.0, 1.0, 0.0)));
  float through = vEdge.w * abs(dot(n, uAcross)) / max(abs(dot(n, look)), 0.3), c = max(-dot(look, uSun), 0.0);
  gl_FragColor = vec4(uColor * light * through * (0.7 + 0.9 * c * c), 1.0);
  // where a sheet meets the furniture each pixel takes it a little nearer or further: no line shows
  vec4 q = viewProjection * vec4(vW + look * through * (hash(gl_FragCoord.xy) - 0.5), 1.0);
  gl_FragDepth = clamp(q.z / q.w * 0.5 + 0.5, 0.0, 1.0);
}`;

/**
 *  @param crossbar height of the bar across the side window
 *  @param blur metres a shadow's edge blurs per metre it falls (the soft shadows' own)
 *  @param mapWidth metres the shadow map covers
 *  @returns the beams' meshes */
export function sunBeams(scene: Scene, shadows: ShadowGenerator, sunDir: Vector3, color: Color3, windows: { back: Window; side: Window }, crossbar: number, dust: BaseTexture, blur: number, mapWidth: number): Mesh[] {
  const beams = [
    { ...BEAMS.side, window: windows.side, a: BEAMS.sideFrom, b: BEAMS.sideTo, bar: crossbar },
    { ...BEAMS.back, window: windows.back, a: windows.back.from.x, b: windows.back.to.x, bar: -9 },
  ];
  return beams.map(({ window: w, light, grow, sheets, a, b, bar }) => {
    const position: number[] = [], beam: number[] = [], edge: number[] = [], index: number[] = [], gap = (b - a) / sheets;
    for (let k = 0; k < sheets; k++) {
      const s = a + (k + 0.5) * gap, first = position.length / 3;
      // in at the window, and where that light meets the floor
      for (const [y, down] of [[w.from.y, 0], [w.to.y, 0], [w.to.y, 1], [w.from.y, 1]]) {
        const way = (down * y) / -sunDir.y, p = (w.axis === "x" ? new Vector3(w.at, y, s) : new Vector3(s, y, w.at)).add(sunDir.scale(way));
        position.push(p.x, p.y, p.z); beam.push(y, way, light, grow); edge.push(w.from.y, w.to.y, bar, gap);
      }
      index.push(...[0, 1, 2, 0, 2, 3].map((i) => i + first));
    }
    const mesh = new Mesh(`sun_beam_${w.axis}`, scene), engine = scene.getEngine();
    mesh.setVerticesData(VertexBuffer.PositionKind, position);
    mesh.setVerticesBuffer(new VertexBuffer(engine, beam, "beam", false, false, 4));
    mesh.setVerticesBuffer(new VertexBuffer(engine, edge, "edge", false, false, 4));
    mesh.setIndices(index);
    mesh.isPickable = false;

    const mat = new ShaderMaterial(mesh.name, scene, { vertexSource: VERTEX, fragmentSource: FRAGMENT }, {
      attributes: ["position", "beam", "edge"], needAlphaBlending: true, samplers: ["uShadow", "uDust"],
      uniforms: ["viewProjection", "uToSun", "uEye", "uSun", "uAcross", "uColor", "uLook", "uRays", "uStep"],
    });
    mat.alphaMode = Constants.ALPHA_ADD; mat.backFaceCulling = false; mat.disableDepthWrite = true;
    mat.setTexture("uDust", dust);
    mat.setVector3("uSun", sunDir); mat.setVector3("uAcross", w.axis === "x" ? Vector3.Forward() : Vector3.Right());
    mat.setColor3("uColor", color); mat.setVector4("uLook", new Vector4(blur, BEAMS.fade, BEAMS.dust, BEAMS.gap)); mat.setVector4("uRays", new Vector4(BEAMS.rays, BEAMS.edge, BEAMS.near[0], BEAMS.near[1]));
    let time = 0;
    mat.onBindObservable.add(() => {
      const e = mat.getEffect();
      if (!reduced) time += Math.min(0.05, engine.getDeltaTime() / 1000);
      e.setDepthStencilTexture("uShadow", shadows.getShadowMapForRendering()!);
      e.setMatrix("uToSun", shadows.getTransformMatrix());
      e.setVector3("uEye", scene.activeCamera!.globalPosition); e.setFloat2("uStep", time, 1 / mapWidth);
    });
    mesh.material = mat;
    return mesh;
  });
}
