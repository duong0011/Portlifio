// Rigged characters made in Blender (blender-rig/ next to the site): rig/<file>.glb holds one or more skinned
// characters (a root char_<id> or duong with the shared skeleton: hips, spine, chest, neck, head, shoulder/upper_arm/
// forearm/hand, thigh/shin/foot/toe .L/.R) and their keyframed clips, named "<id>|<Clip>"; rig/<file>.json says per
// character its hip height and, per clip, its frames, whether it loops and, for Walk / Run, the speed at which the feet
// do not slide (stride per cycle).
//
// Nothing here plays Babylon animation groups: clips are sampled by hand and mixed (crossfades, a masked layer on top),
// so a gait can follow the body's speed, and the crowd can be baked into a bone texture for its instanced shader.
import type { Scene } from "@babylonjs/core/scene";
import type { Node } from "@babylonjs/core/node";
import type { Animation } from "@babylonjs/core/Animations/animation";
import type { AssetContainer } from "@babylonjs/core/assetContainer";
import type { Skeleton } from "@babylonjs/core/Bones/skeleton";
import type { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import type { Material } from "@babylonjs/core/Materials/material";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { RawTexture } from "@babylonjs/core/Materials/Textures/rawTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Constants } from "@babylonjs/core/Engines/constants";
import { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { LoadAssetContainerAsync } from "@babylonjs/core/Loading/sceneLoader";
import "@babylonjs/loaders/glTF/2.0";

export type ClipMeta = { frames: number; fps: number; loop: boolean; speed?: number; stride?: number };
export type RigMeta = { hipHeight?: number; height?: number; seatHeight?: number; seatBack?: number; clips: Record<string, ClipMeta>; [k: string]: unknown };
type Track = { bone: string; rot?: Animation; pos?: Animation; scl?: Animation };   // scl: blinks, a mouth opening (Minh's eyes, mouth)
export interface Clip { name: string; meta: ClipMeta; duration: number; tracks: Track[] }
export interface RigAsset {
  id: string;
  container: AssetContainer;
  node: TransformNode;          // char_<id> (or duong) in the container
  skeleton: Skeleton;
  meshes: Mesh[];               // its skinned primitives
  clips: Map<string, Clip>;
  meta: RigMeta;
}
export type Rigs = Map<string, RigAsset>;

const descendants = (n: Node) => [n, ...n.getDescendants(false)];

/** Loads rig GLBs (and their JSON); a missing file only leaves its characters out. */
export async function loadRigs(urls: string[], scene: Scene): Promise<Rigs> {
  const all: Rigs = new Map();
  await Promise.all(urls.map(async (url) => {
    try {
      const [box, meta] = await Promise.all([
        LoadAssetContainerAsync(url, scene),
        fetch(url.replace(/\.glb(?=\?|$)/, ".json")).then((r) => r.json() as Promise<Record<string, RigMeta>>),
      ]);
      for (const g of box.animationGroups) g.stop();
      for (const [id, m] of Object.entries(meta)) {
        const name = id === "duong" ? "duong" : "char_" + id;
        const node = box.transformNodes.find((n) => n.name === name) ?? (box.meshes.find((n) => n.name === name) as unknown as TransformNode | undefined);
        const skeleton = box.skeletons.find((s) => s.name === name);
        if (!node || !skeleton) { console.warn(`rig ${url}: no ${name}`); continue; }
        const meshes = box.meshes.filter((x) => x.skeleton === skeleton) as Mesh[];
        const clips = new Map<string, Clip>();
        for (const g of box.animationGroups) {
          const [owner, clip] = g.name.split("|");
          if (owner !== id || !clip || !m.clips[clip]) continue;
          const byBone = new Map<string, Track>();
          for (const ta of g.targetedAnimations) {
            const bone = (ta.target as Node).name, t = byBone.get(bone) ?? { bone };
            if (ta.animation.targetProperty === "rotationQuaternion") t.rot = ta.animation;
            else if (ta.animation.targetProperty === "position") t.pos = ta.animation;
            else if (ta.animation.targetProperty === "scaling") t.scl = ta.animation;
            byBone.set(bone, t);
          }
          const cm = m.clips[clip];
          clips.set(clip, { name: clip, meta: cm, duration: (cm.loop ? cm.frames : cm.frames - 1) / cm.fps, tracks: [...byBone.values()] });
        }
        all.set(id, { id, container: box, node, skeleton, meshes, clips, meta: m });
      }
    } catch (e) { console.warn(`rig ${url}:`, e); }
  }));
  return all;
}

// ------------------------------------------------------------------------------------------------ sampling + mixing
/** A pose: per bone, its local rotation, position and (for the bones a clip scales) scale. */
export class Pose {
  q = new Map<string, Quaternion>();
  p = new Map<string, Vector3>();
  s = new Map<string, Vector3>();
  w = new Map<string, number>();
  clear() { this.w.clear(); }
}

/** Time into a clip (seconds; a loop wraps, a one-shot holds its ends) → the animations' frame. */
const frameOf = (clip: Clip, a: Animation, t: number) => {
  const d = clip.duration;
  const u = clip.meta.loop ? ((t % d) + d) % d : Math.min(d, Math.max(0, t));
  return u * a.framePerSecond;
};

/** Adds clip at time t with weight w into pose (a running weighted average per bone); mask: only these bones. */
export function accumulate(pose: Pose, clip: Clip, t: number, w: number, mask?: Set<string>) {
  if (w <= 1e-4) return;
  for (const tr of clip.tracks) {
    if (mask && !mask.has(tr.bone)) continue;
    const w0 = pose.w.get(tr.bone) ?? 0, k = w / (w0 + w);
    if (tr.rot) {
      const v = tr.rot.evaluate(frameOf(clip, tr.rot, t)) as Quaternion;
      const q = pose.q.get(tr.bone);
      if (!q || w0 === 0) pose.q.set(tr.bone, q ? q.copyFrom(v) : v.clone());
      else Quaternion.SlerpToRef(q, v, k, q);
    }
    if (tr.pos) {
      const v = tr.pos.evaluate(frameOf(clip, tr.pos, t)) as Vector3;
      const p = pose.p.get(tr.bone);
      if (!p || w0 === 0) pose.p.set(tr.bone, p ? p.copyFrom(v) : v.clone());
      else Vector3.LerpToRef(p, v, k, p);
    }
    if (tr.scl) {
      const v = tr.scl.evaluate(frameOf(clip, tr.scl, t)) as Vector3;
      const s = pose.s.get(tr.bone);
      if (!s || w0 === 0) pose.s.set(tr.bone, s ? s.copyFrom(v) : v.clone());
      else Vector3.LerpToRef(s, v, k, s);
    }
    pose.w.set(tr.bone, w0 + w);
  }
}

/** Lays clip over what pose has (weight w: 0 leaves it, 1 replaces it) for the masked bones. */
export function overlay(pose: Pose, clip: Clip, t: number, w: number, mask: Set<string>) {
  if (w <= 1e-4) return;
  for (const tr of clip.tracks) {
    if (!mask.has(tr.bone)) continue;
    if (tr.scl) {   // a masked mouth opening for the bite (Minh's Eat)
      const v = tr.scl.evaluate(frameOf(clip, tr.scl, t)) as Vector3, s = pose.s.get(tr.bone);
      if (!s) pose.s.set(tr.bone, v.clone()); else Vector3.LerpToRef(s, v, w, s);
      if (!pose.w.get(tr.bone)) pose.w.set(tr.bone, 1);
    }
    if (!tr.rot) continue;
    const v = tr.rot.evaluate(frameOf(clip, tr.rot, t)) as Quaternion;
    const q = pose.q.get(tr.bone);
    if (!q) { pose.q.set(tr.bone, v.clone()); pose.w.set(tr.bone, 1); continue; }
    Quaternion.SlerpToRef(q, v, w, q);
  }
}

// ------------------------------------------------------------------------------------------------ actors
export type Layer = { clip: string; t: number; w: number };
/** A rigged character in the scene, skinned by Babylon, posed by mixing its clips. */
export class Actor {
  /** Every Actor not yet disposed (blobShadow.ts puts a shadow under each). */
  static readonly all = new Set<Actor>();
  readonly root: TransformNode;
  readonly bones = new Map<string, TransformNode>();
  readonly meshes: Mesh[] = [];
  /** each skinned primitive's material name as made in Blender (kept when a material override replaces it) */
  readonly materialOf = new Map<Mesh, string>();
  readonly pose = new Pose();
  constructor(readonly asset: RigAsset, scene: Scene, name: string, opts: { material?: Material | "keep"; parent?: TransformNode } = {}) {
    const { container, node, skeleton } = asset;
    const allowed = new Set<number>();
    for (const n of descendants(node)) allowed.add(n.uniqueId);
    for (const m of asset.meshes) for (let x: Node | null = m; x; x = x.parent) allowed.add(x.uniqueId);
    for (let x: Node | null = node.parent; x; x = x.parent) allowed.add(x.uniqueId);
    const made = container.instantiateModelsToScene((n) => `${name}_${n}`, false, {
      doNotInstantiate: true,
      predicate: (e) => ("uniqueId" in e && "getDescendants" in e) ? allowed.has((e as Node).uniqueId) : e === skeleton,
    });
    for (const g of made.animationGroups) g.dispose();
    this.root = new TransformNode(name, scene);
    if (opts.parent) this.root.parent = opts.parent;
    for (const r of made.rootNodes) r.parent = this.root;
    const prefix = `${name}_`;
    // a batch GLB (char_<id>, several to a file) stands its characters side by side, 1.2 m apart along x: bring this
    // one back over the root, or every character but the first stands that far off its spot (a fair keeper beside its
    // booth). Duong's own file places him in hs_duong's space on purpose: his stays.
    const own = made.rootNodes.flatMap((r) => [r, ...descendants(r)]).find((n) => n.name === `${prefix}${node.name}`);
    if (node.name.startsWith("char_") && own instanceof TransformNode) { own.position.x = 0; own.position.z = 0; }
    for (const r of made.rootNodes) for (const n of descendants(r)) {
      const bare = n.name.startsWith(prefix) ? n.name.slice(prefix.length) : n.name;
      if (n instanceof Mesh && n.skeleton) this.meshes.push(n);
      else if (n instanceof TransformNode && !(n instanceof Mesh)) this.bones.set(bare, n);
    }
    for (const m of this.meshes) {
      m.isPickable = false;
      m.alwaysSelectAsActiveMesh = true;   // skinned: its bounds do not follow the pose
      this.materialOf.set(m, m.material?.name ?? "");
      if (opts.material && opts.material !== "keep") {
        // its own geometry (the container's stays as loaded, for other copies and the crowd's bake), in vertex colours,
        // the triangles turned to Babylon's default front face as kit.ts does: a StandardMaterial lights the glTF
        // winding in this right-handed scene from behind
        m.makeGeometryUnique();
        bakeColors(m);
        const I = m.getIndices()!, J = new Uint32Array(I.length);
        for (let k = 0; k < I.length; k += 3) { J[k] = I[k]; J[k + 1] = I[k + 2]; J[k + 2] = I[k + 1]; }
        m.setIndices(J);
        m.sideOrientation = 0;   // clockwise: Babylon's default (kit.ts's Geo meshes)
        m.material = opts.material;
      }
    }
    for (const b of this.bones.values()) b.rotationQuaternion ??= Quaternion.FromEulerVector(b.rotation);
    Actor.all.add(this);
    this.root.onDisposeObservable.addOnce(() => Actor.all.delete(this));
  }
  clip(name: string) { return this.asset.clips.get(name); }
  /** Poses the skeleton: the layers mixed by weight, then each overlay laid on its masked bones. */
  apply(layers: Layer[], overlays: (Layer & { mask: Set<string> })[] = []) {
    const pose = this.pose;
    pose.clear();
    for (const l of layers) { const c = this.clip(l.clip); if (c) accumulate(pose, c, l.t, l.w); }
    for (const o of overlays) { const c = this.clip(o.clip); if (c) overlay(pose, c, o.t, o.w, o.mask); }
    for (const [b, w] of pose.w) {
      if (w <= 0) continue;
      const n = this.bones.get(b);
      if (!n) continue;
      const q = pose.q.get(b), p = pose.p.get(b), s = pose.s.get(b);
      if (q) n.rotationQuaternion!.copyFrom(q);
      if (p) n.position.copyFrom(p);
      if (s) n.scaling.copyFrom(s);
    }
  }
  dispose() { Actor.all.delete(this); this.root.dispose(false, false); }
}

/** A skinned primitive's material colour baked into vertex colours (for one shared flat material). */
function bakeColors(m: Mesh) {
  const n = m.getTotalVertices(), mat = m.material as PBRMaterial | null, c = mat?.albedoColor ?? { r: 1, g: 1, b: 1 };
  // glTF COLOR_0 may be VEC3 or VEC4: read it by its own size
  const old = m.getVerticesData(VertexBuffer.ColorKind), cs = m.getVertexBuffer(VertexBuffer.ColorKind)?.getSize() ?? 4;
  const out = new Float32Array(n * 4);
  for (let k = 0; k < n; k++) {
    out[k * 4] = c.r * (old ? old[k * cs] : 1); out[k * 4 + 1] = c.g * (old ? old[k * cs + 1] : 1); out[k * 4 + 2] = c.b * (old ? old[k * cs + 2] : 1); out[k * 4 + 3] = 1;
  }
  m.setVerticesData(VertexBuffer.ColorKind, out, false, 4);
  m.useVertexColors = true;
  // The baked alpha is always 1, but an RGBA COLOR_0 makes Babylon flag vertex alpha and draw the body in the
  // transparent pass, where its own inner faces show through (the "see-through" player): keep it opaque.
  m.hasVertexAlpha = false;
}

// ------------------------------------------------------------------------------------------------ crowd bake
export type Baked = {
  /** Its skinned geometry as bound (the bone matrices take it to the model's frame), flat colours, joints, weights. */
  positions: Float32Array; normals: Float32Array; colors: Float32Array; joints: Float32Array; weights: Float32Array; indices: number[];
  bones: number;
  /** Per frame, each bone's skinning matrix: the bind pose to the posed model's frame (origin on its floor, turned by `frame`). */
  frames: Float32Array[];
  /** Each clip's first frame (in frames) and its length; set by packBakes: its row in the shared texture. */
  rows: Map<string, { start: number; count: number; stride?: number }>;
};

/** Brings a node's chain of world matrices up to date (from the top: the parents are not in the scene). */
function worldChain(n: Node) {
  const chain: Node[] = [];
  for (let x: Node | null = n; x; x = x.parent) chain.unshift(x);
  for (const x of chain) (x as TransformNode).computeWorldMatrix?.(true);
  return (n as TransformNode).getWorldMatrix();
}

/**
 * Samples clips (at their own fps, a loop without its closing frame) into skinning matrices in the model's frame (its
 * floor's origin, then `frame`), and gathers its geometry with each primitive's colour: a crowd's shader can then skin
 * thousands of vertices per instance with no CPU work.
 */
export function bakeClips(asset: RigAsset, clips: string[], frame: Matrix): Baked {
  const { node, skeleton } = asset;
  const bones = new Map<string, TransformNode>();
  for (const n of descendants(node)) if (n instanceof TransformNode && !(n instanceof Mesh)) bones.set(n.name, n);
  const mesh0 = asset.meshes[0], nB = skeleton.bones.length;
  const origin = worldChain(node).getTranslation();
  const toModel = Matrix.Translation(-origin.x, -origin.y, -origin.z).multiply(frame);
  const rest = new Map<string, { q: Quaternion; p: Vector3 }>();
  for (const [b, n] of bones) { n.rotationQuaternion ??= Quaternion.FromEulerVector(n.rotation); rest.set(b, { q: n.rotationQuaternion.clone(), p: n.position.clone() }); }
  const setPose = (pose: Pose | null) => {
    for (const [b, n] of bones) {
      const r = rest.get(b)!, q = pose?.q.get(b), p = pose?.p.get(b);
      n.rotationQuaternion!.copyFrom(q ?? r.q);
      n.position.copyFrom(p ?? r.p);
    }
  };
  const inf = new Matrix(), tmp = new Matrix();
  const frames: Float32Array[] = [], rows: Baked["rows"] = new Map(), pose = new Pose();
  for (const name of clips) {
    const clip = asset.clips.get(name);
    if (!clip || rows.has(name)) continue;
    const count = clip.meta.frames;
    rows.set(name, { start: frames.length, count, stride: clip.meta.stride });
    for (let f = 0; f < count; f++) {
      pose.clear();
      accumulate(pose, clip, f / clip.meta.fps, 1);
      setPose(pose);
      for (const b of bones.values()) b.computeWorldMatrix(true);
      skeleton.prepare(true);
      const mats = skeleton.getTransformMatrices(mesh0), W = worldChain(mesh0).multiply(toModel);
      const out = new Float32Array(nB * 16);
      for (let b = 0; b < nB; b++) {
        Matrix.FromArrayToRef(mats, b * 16, inf);
        inf.multiplyToRef(W, tmp);
        tmp.copyToArray(out, b * 16);
      }
      frames.push(out);
    }
  }
  setPose(null);
  skeleton.prepare(true);
  // the geometry as bound, each primitive in its material's colour; triangles turned for Babylon's front face in this
  // right-handed scene (as kit.ts does), unless the frame mirrors them already
  const P: number[] = [], N: number[] = [], C: number[] = [], J: number[] = [], Wt: number[] = [], I: number[] = [];
  const flip = worldChain(mesh0).multiply(toModel).determinant() > 0;
  for (const m of asset.meshes) {
    const pos = m.getVerticesData(VertexBuffer.PositionKind)!, nor = m.getVerticesData(VertexBuffer.NormalKind)!;
    const ji = m.getVerticesData(VertexBuffer.MatricesIndicesKind)!, jw = m.getVerticesData(VertexBuffer.MatricesWeightsKind)!;
    const col = (m.material as PBRMaterial | null)?.albedoColor ?? { r: 1, g: 1, b: 1 };
    const vc = m.getVerticesData(VertexBuffer.ColorKind), cs = m.getVertexBuffer(VertexBuffer.ColorKind)?.getSize() ?? 4;   // VEC3 or VEC4
    const base = P.length / 3, n = pos.length / 3;
    for (let k = 0; k < n; k++) {
      P.push(pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2]); N.push(nor[k * 3], nor[k * 3 + 1], nor[k * 3 + 2]);
      C.push(col.r * (vc ? vc[k * cs] : 1), col.g * (vc ? vc[k * cs + 1] : 1), col.b * (vc ? vc[k * cs + 2] : 1), 1);
      for (let j = 0; j < 4; j++) { J.push(ji[k * 4 + j]); Wt.push(jw[k * 4 + j]); }
    }
    const idx = m.getIndices()!;
    for (let k = 0; k < idx.length; k += 3) {
      if (flip) I.push(base + idx[k], base + idx[k + 2], base + idx[k + 1]);
      else I.push(base + idx[k], base + idx[k + 1], base + idx[k + 2]);
    }
  }
  return { positions: new Float32Array(P), normals: new Float32Array(N), colors: new Float32Array(C), joints: new Float32Array(J), weights: new Float32Array(Wt), indices: I, bones: nB, frames, rows };
}

/**
 * Packs bakes (all with the same number of bones) into one float texture: `perRow` frames side by side on each row of
 * texels (4 texels a bone). Each bake's rows are moved to their place in it (start: the frame's index in the texture).
 */
export function packBakes(bakes: Baked[], scene: Scene, perRow = 8) {
  const nB = bakes[0]?.bones ?? 0;
  if (bakes.some((b) => b.bones !== nB)) throw new Error("packBakes: the rigs' bone counts differ");
  const total = bakes.reduce((n, b) => n + b.frames.length, 0);
  const width = nB * 4 * perRow, height = Math.max(1, Math.ceil(total / perRow));
  const data = new Float32Array(width * height * 4);
  let at = 0;
  for (const b of bakes) {
    for (const r of b.rows.values()) r.start += at;
    for (const f of b.frames) { data.set(f, at * nB * 16); at++; }
  }
  const texture = RawTexture.CreateRGBATexture(data, width, height, scene, false, false, Texture.NEAREST_SAMPLINGMODE, Constants.TEXTURETYPE_FLOAT);
  texture.wrapU = texture.wrapV = Texture.CLAMP_ADDRESSMODE;
  return { texture, width, height, perRow, bones: nB };
}

// ------------------------------------------------------------------------------------------------ a clip player
/** Plays one clip after another, each fading in over the last (fade seconds); layers() is what Actor.apply mixes. */
export class Mixer {
  private ls: { clip: string; t: number; w: number; to: number; rate: number }[] = [];
  /** The clip playing (the last one asked for). */
  get current() { return this.ls[this.ls.length - 1]?.clip ?? null; }
  /** Seconds into the current clip. */
  get time() { return this.ls[this.ls.length - 1]?.t ?? 0; }
  play(clip: string, fade = 0.25) {
    if (this.current === clip) return;
    const rate = 1 / Math.max(fade, 1e-3);
    for (const l of this.ls) { l.to = 0; l.rate = rate; }
    this.ls.push({ clip, t: 0, w: fade > 0 && this.ls.length ? 0 : 1, to: 1, rate });
  }
  update(dt: number) {
    for (const l of this.ls) {
      l.t += dt;
      l.w = l.to > l.w ? Math.min(l.to, l.w + dt * l.rate) : Math.max(l.to, l.w - dt * l.rate);
    }
    this.ls = this.ls.filter((l, i) => l.w > 0 || i === this.ls.length - 1);
  }
  layers(): Layer[] { return this.ls.map((l) => ({ clip: l.clip, t: l.t, w: l.w * l.w * (3 - 2 * l.w) })); }
}
