// The festival's people drawn on the GPU, as the riverside's crowd is: each character's clips are baked once into a
// texture of bone matrices (rig.ts bakeClips / packBakes), and every person is a thin instance of its character's mesh,
// skinned in the vertex shader of a StandardMaterial (CrowdPlugin), so they are lit like the rest of the field. Per
// person, set each frame (set): its place, turn and size, and two clip samples with the weight between them (a walk
// fading into an idle, an idle into serving). One draw call per character, no CPU skinning: the stalls' keepers
// (keepers.ts) and the strollers (strollers.ts) share one crowd.
import type { Scene } from "@babylonjs/core/scene";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Matrix, Vector3, Vector4 } from "@babylonjs/core/Maths/math.vector";
import { Frustum } from "@babylonjs/core/Maths/math.frustum";
import type { Plane } from "@babylonjs/core/Maths/math.plane";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import "@babylonjs/core/Meshes/thinInstanceMesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { MaterialPluginBase } from "@babylonjs/core/Materials/materialPluginBase";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";
import type { Material } from "@babylonjs/core/Materials/material";
import type { UniformBuffer } from "@babylonjs/core/Materials/uniformBuffer";
import type { BaseTexture } from "@babylonjs/core/Materials/Textures/baseTexture";
import { bakeClips, packBakes, type Baked, type RigAsset } from "../world/rig.ts";
import { addBlobSource, ADULT, BLOB_R } from "../world/blobShadow.ts";

/** Skins a StandardMaterial's vertices from a texture of baked bone matrices (rig.ts packBakes), per thin instance. */
class CrowdPlugin extends MaterialPluginBase {
  constructor(material: Material, readonly bones: BaseTexture, readonly tex: Vector4) {
    super(material, "Crowd", 210, {});
    this._enable(true);
  }
  getClassName() { return "CrowdPlugin"; }
  isCompatible(lang: ShaderLanguage) { return lang === ShaderLanguage.GLSL; }
  getAttributes(attributes: string[]) { attributes.push("aBoneI", "aBoneW", "aCrowdA", "aCrowdB"); }
  getSamplers(samplers: string[]) { samplers.push("uCrowdBones"); }
  getUniforms() { return { ubo: [{ name: "uCrowdTex", size: 4, type: "vec4" }], vertex: "uniform vec4 uCrowdTex;" }; }
  bindForSubMesh(ubo: UniformBuffer) {
    ubo.updateVector4("uCrowdTex", this.tex);
    ubo.setTexture("uCrowdBones", this.bones);
  }
  getCustomCode(shaderType: string) {
    if (shaderType !== "vertex") return null;
    return {
      CUSTOM_VERTEX_DEFINITIONS: `
attribute vec4 aBoneI; attribute vec4 aBoneW; attribute vec4 aCrowdA; attribute vec4 aCrowdB;
uniform sampler2D uCrowdBones;
// uCrowdTex: (width, height, frames a row, bones); a frame's bones side by side, 4 texels each
mat4 crowdBone(float b, float frame) {
  float row = floor(frame / uCrowdTex.z), col = frame - row * uCrowdTex.z;
  float u = (col * uCrowdTex.w * 4.0 + b * 4.0 + 0.5) / uCrowdTex.x, du = 1.0 / uCrowdTex.x, v = (row + 0.5) / uCrowdTex.y;
  return mat4(texture2D(uCrowdBones, vec2(u, v)), texture2D(uCrowdBones, vec2(u + du, v)), texture2D(uCrowdBones, vec2(u + 2.0 * du, v)), texture2D(uCrowdBones, vec2(u + 3.0 * du, v)));
}
mat4 crowdSkin(float f) {
  return crowdBone(aBoneI.x, f) * aBoneW.x + crowdBone(aBoneI.y, f) * aBoneW.y + crowdBone(aBoneI.z, f) * aBoneW.z + crowdBone(aBoneI.w, f) * aBoneW.w;
}
mat4 crowdPair(vec4 f) { return f.z < 0.001 ? crowdSkin(f.x) : crowdSkin(f.x) * (1.0 - f.z) + crowdSkin(f.y) * f.z; }
`,
      // aCrowdA: clip A (frame, next frame, between them, weight of B); aCrowdB: clip B (frame, next frame, between)
      CUSTOM_VERTEX_UPDATE_POSITION: `
  mat4 crowdM = aCrowdA.w > 0.999 ? crowdPair(aCrowdB) : aCrowdA.w < 0.001 ? crowdPair(aCrowdA) : crowdPair(aCrowdA) * (1.0 - aCrowdA.w) + crowdPair(aCrowdB) * aCrowdA.w;
  positionUpdated = (crowdM * vec4(positionUpdated, 1.0)).xyz;
`,
      CUSTOM_VERTEX_UPDATE_NORMAL: `
  normalUpdated = mat3(crowdM) * normalUpdated;
`,
    };
  }
}

/** A clip at a time (seconds into it; loops wrap). */
export type Sample = { clip: string; t: number };
type Who = { model: number; inst: number };

/** Beyond this (m from the camera) nobody is drawn (the fog has them), unless the crowd is given its own distance; beyond NEAR, one clip frame each (no blends). */
const FAR = 55, NEAR = 24;

export class Crowd {
  private readonly models: string[] = [];
  private readonly clips: Set<string>[] = [];
  private readonly who: Who[] = [];
  private bakes: Baked[] = [];
  /** Per character: everyone's pose as set (mat, a, b), and what is drawn (gpu: those in view, packed at the front). */
  private buf: { mat: Float32Array; a: Float32Array; b: Float32Array; gpu: { mat: Float32Array; a: Float32Array; b: Float32Array; still: Float32Array }; n: number; h: number; mesh: Mesh }[] = [];
  private readonly owned: { dispose(): void }[] = [];
  private readonly planes: Plane[] = Frustum.GetPlanes(Matrix.Identity());
  private readonly c = new Vector3();
  /** How many people were drawn last frame (of how many), for the dev console. */
  readonly drawn = { near: 0, far: 0, of: 0 };
  /** Off: everyone drawn in full, wherever they are (to measure what the culling saves). */
  cull = true;
  /** Each frame, before drawing: only the people in view go to the GPU (out of the frustum or past FAR: skipped, so the
   *  vertex shader never runs for them); the far ones as one frame of one clip (a quarter of the skinning). */
  private readonly flush = () => {
    const cam = this.scene.activeCamera;
    if (!cam) return;
    Frustum.GetPlanesToRef(cam.getTransformationMatrix(), this.planes);
    const eye = cam.globalPosition, P = this.planes, c = this.c;
    this.drawn.near = this.drawn.far = 0; this.drawn.of = 0;
    for (const B of this.buf) {
      let k = 0;
      for (let i = 0; i < B.n; i++) {
        const m = i * 16, sc = Math.hypot(B.mat[m + 4], B.mat[m + 5], B.mat[m + 6]);
        c.set(B.mat[m + 12], B.mat[m + 13] + 0.9 * sc, B.mat[m + 14]);
        const d = Math.hypot(c.x - eye.x, c.y - eye.y, c.z - eye.z);
        if (d > this.far && this.cull) continue;
        let inside = true;
        for (let p = 0; p < 6 && inside; p++) inside = P[p].dotCoordinate(c) > -1.5 * sc;
        if (!inside && this.cull) continue;
        B.gpu.mat.set(B.mat.subarray(m, m + 16), k * 16);
        B.gpu.still[k] = B.a[i * 4 + 3];   // (for its blob shadow: standing, or walking)
        if (d < NEAR || !this.cull) { B.gpu.a.set(B.a.subarray(i * 4, i * 4 + 4), k * 4); B.gpu.b.set(B.b.subarray(i * 4, i * 4 + 4), k * 4); this.drawn.near++; }
        else {
          // the clip that weighs more, at its nearer baked frame
          const o = B.a[i * 4 + 3] > 0.5 ? B.b : B.a, f = o[i * 4 + 2] < 0.5 ? o[i * 4] : o[i * 4 + 1];
          B.gpu.a[k * 4] = f; B.gpu.a[k * 4 + 1] = f; B.gpu.a[k * 4 + 2] = 0; B.gpu.a[k * 4 + 3] = 0;
          this.drawn.far++;
        }
        k++;
      }
      this.drawn.of += B.n;
      B.mesh.thinInstanceCount = k;
      B.mesh.isVisible = k > 0;
      if (!k) continue;
      B.mesh.thinInstanceBufferUpdated("matrix"); B.mesh.thinInstanceBufferUpdated("aCrowdA"); B.mesh.thinInstanceBufferUpdated("aCrowdB");
    }
  };
  readonly meshes: Mesh[] = [];

  constructor(readonly scene: Scene, readonly rigs: ReadonlyMap<string, RigAsset>, readonly name: string, private readonly far = FAR) {}

  /** A person of rig `model` who will play `clips` (those it has); its id, or -1 if there is no such rig or no Idle. */
  add(model: string, clips: string[]) {
    const rig = this.rigs.get(model);
    if (!rig?.clips.has("Idle")) return -1;
    let k = this.models.indexOf(model);
    if (k < 0) { k = this.models.push(model) - 1; this.clips.push(new Set(["Idle"])); }
    for (const c of clips) if (rig.clips.has(c)) this.clips[k].add(c);
    return this.who.push({ model: k, inst: this.who.filter((w) => w.model === k).length }) - 1;
  }
  has(id: number, clip: string) { return id >= 0 && this.clips[this.who[id].model].has(clip); }
  meta(id: number) { return this.rigs.get(this.models[this.who[id].model])!.meta; }

  /** Bakes the characters added and makes their meshes (after the last add, before the first set). */
  build() {
    if (!this.models.length) return;
    this.bakes = this.models.map((m, k) => bakeClips(this.rigs.get(m)!, [...this.clips[k]], Matrix.Identity()));
    const packed = packBakes(this.bakes, this.scene);
    this.owned.push(packed.texture);
    const mat = new StandardMaterial(this.name, this.scene);
    mat.diffuseColor = Color3.White(); mat.specularColor = Color3.Black(); mat.emissiveColor = new Color3(0.15, 0.16, 0.2);   // as the keepers' Actors were
    new CrowdPlugin(mat, packed.texture, new Vector4(packed.width, packed.height, packed.perRow, packed.bones));
    this.owned.push(mat);
    const glow = this.scene.effectLayers.find((l) => l.getClassName() === "GlowLayer") as { addExcludedMesh(m: Mesh): void } | undefined;
    this.buf = this.models.map((model, k) => {
      const n = this.who.filter((w) => w.model === k).length, b = this.bakes[k];
      const mesh = new Mesh(`${this.name}_${model}`, this.scene);
      const vd = new VertexData();
      vd.positions = b.positions; vd.normals = b.normals; vd.colors = b.colors; vd.indices = b.indices;
      vd.applyToMesh(mesh, false);
      mesh.setVerticesData("aBoneI", b.joints, false, 4);
      mesh.setVerticesData("aBoneW", b.weights, false, 4);
      mesh.material = mat; mesh.isPickable = false;
      mesh.alwaysSelectAsActiveMesh = true;   // its people stand all over the field: no culling by one bind pose's bounds
      const gpu = { mat: new Float32Array(n * 16), a: new Float32Array(n * 4), b: new Float32Array(n * 4), still: new Float32Array(n) };
      const h = this.rigs.get(model)!.meta.height ?? ADULT;
      const B = { mat: new Float32Array(n * 16), a: new Float32Array(n * 4), b: new Float32Array(n * 4), gpu, n, h, mesh };
      mesh.thinInstanceSetBuffer("matrix", gpu.mat, 16, false);
      mesh.thinInstanceSetBuffer("aCrowdA", gpu.a, 4, false);
      mesh.thinInstanceSetBuffer("aCrowdB", gpu.b, 4, false);
      glow?.addExcludedMesh(mesh);   // the glow pass would draw them unskinned
      this.meshes.push(mesh);
      this.owned.push(mesh);
      return B;
    });
    this.scene.onBeforeRenderObservable.add(this.flush);   // after the keepers' and strollers' ticks (added before)
    // a blob shadow under each one drawn (blobShadow.ts), stretched along the way it faces while it walks
    this.unblob = addBlobSource(this.scene, { emit: (add) => {
      for (const B of this.buf) {
        if (!B.mesh.isVisible) continue;
        const M = B.gpu.mat;
        for (let k = 0; k < B.mesh.thinInstanceCount; k++) {
          const o = k * 16, sc = Math.hypot(M[o], M[o + 2]) || 1, walk = 1 - B.gpu.still[k];
          add(M[o + 12], M[o + 13], M[o + 14], BLOB_R * Math.min(1.15, (B.h * sc) / ADULT),
            walk > 0.3 ? M[o + 8] / sc : 0, walk > 0.3 ? M[o + 10] / sc : 0, 1 + 0.15 * walk);
        }
      }
    } });
  }

  /** The baked frames of a sample: (frame, next frame, between). */
  private frames(k: number, s: Sample): [number, number, number] {
    const clip = this.bakes[k].rows.has(s.clip) ? s.clip : "Idle", row = this.bakes[k].rows.get(clip)!;
    const fps = this.rigs.get(this.models[k])!.meta.clips[clip]?.fps ?? 30;   // baked at the clip's own rate
    const f = ((s.t * fps) % row.count + row.count) % row.count, f0 = Math.floor(f);
    return [row.start + f0, row.start + ((f0 + 1) % row.count), f - f0];
  }
  /** Person id stands at (x, y, z) turned by yaw (its front, +z, to (sin yaw, cos yaw)), scaled, posed as sample a
   *  blended toward b by w. */
  set(id: number, x: number, y: number, z: number, yaw: number, scale: number, a: Sample, b: Sample | null, w: number) {
    if (id < 0 || !this.buf.length) return;
    const { model: k, inst: i } = this.who[id], B = this.buf[k];
    const ca = Math.cos(yaw) * scale, sa = Math.sin(yaw) * scale;
    B.mat.set([ca, 0, -sa, 0, 0, scale, 0, 0, sa, 0, ca, 0, x, y, z, 1], i * 16);   // Babylon's RotationY, scaled, then the place
    const fa = this.frames(k, a), fb = b ? this.frames(k, b) : fa;
    B.a.set([fa[0], fa[1], fa[2], b ? w : 0], i * 4);
    B.b.set(fb, i * 4);
  }

  private unblob: () => void = () => {};
  dispose() {
    this.unblob();
    this.scene.onBeforeRenderObservable.removeCallback(this.flush);
    for (const o of this.owned) o.dispose();
  }
}
