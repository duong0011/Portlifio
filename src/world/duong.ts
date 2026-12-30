// Duong says hello: click him and his office chair swivels round to the camera, he stands up, waves with his right
// hand, then puts both hands on his hips; when the close-up ends he sits back down and the chair turns back to his desk.
// His body is modelled, rigged and keyframed in Blender (blender-rig/S2: rig/duong_studio.glb, in hs_duong's space): Type at the
// desk, Sit, StandUp, Wave, HandsOnHips, SitDown. studio.glb's own meshes of him are hidden (and the metal bits of his
// shoes, which sit in the chair's steel mesh, cut out of it); the chair swivels here, carrying him round with it.

import type { Scene } from "@babylonjs/core/scene";
import { Vector3, Quaternion } from "@babylonjs/core/Maths/math.vector";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import type { Material } from "@babylonjs/core/Materials/material";
import { Actor, Mixer, type RigAsset } from "./rig";

const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const V = (x: number, y: number, z: number) => new Vector3(x, y, z);

/** Chair gas spring: the swivel axis (hs_duong's space). */
const SWIVEL = V(-0.08, 0, 0.075);
/** His materials in studio.glb (the rest under hs_duong, but his head, is the chair). */
const BODY = /^Geo_hs_duong_(Hoodie|Pants|Skin_soft|White_soft)$/;
/** Between the keyboard and his lap the forearms rise this much (radians, halfway), clear of the desk's edge. */
const DESK_LIFT = 0.62;
/** A blink: seconds to shut, stay shut and open again; the wait between two (from, to); how often a second follows. */
const BLINK = { shut: 0.09, hold: 0.04, open: 0.19, wait: [2, 5], twice: 0.12 };
/** Seconds the right hand takes from hip to wave and back: it turns over on the way, so a shorter fade snaps the wrist. */
const ARM = 0.75;
/** His shoes on the floor (hs_duong's space, x and z): the steel islands there are theirs, not the chair's. */
const SHOES = [V(0.345, 0, -0.387), V(0.512, 0, -0.133)];

export type DuongRig = ReturnType<typeof rigDuong>;

/**
 * @param body    the hs_duong node
 * @param meshes  its meshes (his rigged ones are added so they stay clickable and outlined)
 * @param faceDir horizontal direction (world) he turns to face: where the zoom-in camera comes from
 * @param rig     duong_studio.glb's duong
 */
export function rigDuong(scene: Scene, body: TransformNode, meshes: AbstractMesh[], faceDir: Vector3, rig: RigAsset) {
  for (const n of ["Type", "Sit", "StandUp", "Wave", "HandsOnHips", "SitDown"]) if (!rig.clips.has(n)) throw new Error(`rigDuong: no ${n} clip in duong_studio.glb`);
  // hs_duong → swivel (chair axis) → the chair's meshes and him
  const swivel = new TransformNode("duong_swivel", scene);
  swivel.parent = body; swivel.position.copyFrom(SWIVEL); swivel.rotationQuaternion = Quaternion.Identity();
  const head = scene.getTransformNodeByName("duong_head");
  const old: AbstractMesh[] = [];
  for (const child of body.getChildren().slice()) {
    if (child === swivel || !(child instanceof TransformNode)) continue;
    if (child === head || BODY.test(child.name)) { old.push(...(child instanceof Mesh ? [child] : []), ...child.getChildMeshes()); child.setEnabled(false); continue; }
    child.parent = swivel;
    child.position.subtractInPlace(SWIVEL);
  }
  // the shoes' steel: out of the chair (the rig has them)
  const steel = scene.getMeshByName("Geo_hs_duong_Steel_soft");
  if (steel instanceof Mesh) for (const piece of cutIslands(steel, (c) => c.y < -0.84 && SHOES.some((s) => Math.hypot(c.x - s.x, c.z - s.z) < 0.1) ? "shoe" : null).values()) piece.dispose();
  else console.error("rigDuong: no Geo_hs_duong_Steel_soft (studio.glb changed?); his shoes show twice");

  // him: the rigged body in hs_duong's space, on its own DS_* materials (a PF_* one would take studio.glb's)
  const actor = new Actor(rig, scene, "duong_rig", { parent: swivel, material: "keep" });
  actor.root.position.copyFrom(SWIVEL.scale(-1));
  const byName = new Map<string, Material>();
  for (const m of old) if (m.material) byName.set(m.material.name, m.material);
  const template = old[0];
  const shadows = scene.lights.map((l) => l.getShadowGenerator()).filter((g): g is ShadowGenerator => g instanceof ShadowGenerator);
  for (const m of actor.meshes) {
    const mat = m.material && byName.get(m.material.name);
    if (mat) m.material = mat;
    m.isPickable = true;
    m.metadata = template?.metadata;   // { hs: "duong" }: clickable, outlined
    m.receiveShadows = template?.receiveShadows ?? true;
    for (const g of shadows) g.addShadowCaster(m, false);
    meshes.push(m);
  }
  for (const m of old) { const i = meshes.indexOf(m); if (i >= 0) meshes.splice(i, 1); }

  // the chair's turn to the camera: from where he faces at the desk (rig/duong_studio.json facing_hs) to faceDir
  const f = (rig.meta.facing_hs as number[] | undefined) ?? [0.836, 0.549];
  const yaw = (x: number, z: number) => Math.atan2(x, z);
  let turn = yaw(faceDir.x, faceDir.z) - yaw(f[0], -f[1]);
  turn = Math.atan2(Math.sin(turn), Math.cos(turn));

  // Hold one frame of each pose. Advancing a looping clip by ten seconds still moves it.
  if (reduced) {
    const hello = (on: boolean) => {
      actor.apply([{ clip: on ? "HandsOnHips" : "Type", t: 0, w: 1 }]);
      Quaternion.RotationAxisToRef(Vector3.Up(), on ? turn : 0, swivel.rotationQuaternion!);
    };
    hello(false);
    return { bones: actor.bones, hello };
  }

  const forearms = ["forearm.L", "forearm.R"].map((n) => {
    const b = actor.bones.get(n);
    if (!b) throw new Error(`rigDuong: no ${n} bone in duong_studio.glb`);
    return b;
  });
  const lift = new Quaternion();
  // his eyelids (duong_lids) are shape keys lid1..lid3, a third, two thirds and all the way down, so they follow the
  // eyeball's curve; he blinks on his own clock, whatever clip plays
  const lids = actor.meshes.flatMap((m) => m.morphTargetManager ? [m.morphTargetManager] : []);
  if (!lids.length || lids.some((l) => l.numTargets !== 3)) throw new Error("rigDuong: no eyelid shape keys in duong_studio.glb");
  for (const l of lids) l.optimizeInfluencers = false;   // or each change in how many keys are on recompiles the shader mid-blink
  const BLINK_END = BLINK.shut + BLINK.hold + BLINK.open;
  let blink = -1;   // seconds into the blink; below 0: until the next
  const blinkBy = (dt: number) => {
    blink += dt;
    if (blink >= BLINK_END) blink = Math.random() < BLINK.twice ? -0.1 : -(BLINK.wait[0] + Math.random() * (BLINK.wait[1] - BLINK.wait[0]));
    const down = blink <= 0 ? 0 : smooth(Math.min(1, blink / BLINK.shut, (BLINK_END - blink) / BLINK.open)) * 3;
    for (const l of lids) for (let i = 0; i < 3; i++) l.getTarget(i).influence = Math.max(0, 1 - Math.abs(down - i - 1));
  };
  const mixer = new Mixer();
  mixer.play("Type", 0);
  // the hello, and the way back: what plays when (seconds since it began)
  const STAND = rig.clips.get("StandUp")!.duration, SIT = rig.clips.get("SitDown")!.duration, WAVE = rig.clips.get("Wave")!.duration;
  const HELLO: [number, string, number][] = [[0, "Sit", 0.35], [0.7, "StandUp", 0.2], [0.7 + STAND, "Wave", ARM], [0.7 + STAND + ARM / 2 + WAVE, "HandsOnHips", ARM]];
  let mode: "desk" | "hello" | "back" = "desk", e = 0, spin = 0, standing = false, back: [number, string, number][] = [];

  scene.onBeforeRenderObservable.add(() => {
    const dt = Math.min(0.05, scene.getEngine().getDeltaTime() / 1000);
    const was = e;
    e += dt;
    const due = (at: number) => was <= at && e > at || (at === 0 && was === 0);
    if (mode === "hello") {
      for (const [at, clip, fade] of HELLO) if (due(at)) { mixer.play(clip, fade); if (clip === "StandUp") standing = true; }
      spin = Math.min(1, spin + dt / 0.8);
    } else if (mode === "back") {
      for (const [at, clip, fade] of back) if (due(at)) { mixer.play(clip, fade); if (clip === "SitDown") standing = false; }
      const turnFrom = back[back.length - 1][0] - 0.6;
      if (e > turnFrom) spin = Math.max(0, spin - dt / 0.8);
      if (spin === 0 && e > back[back.length - 1][0]) mode = "desk";
    }
    mixer.update(dt);
    const layers = mixer.layers();
    actor.apply(layers);
    blinkBy(dt);
    // hands leaving or reaching the keyboard: a straight blend would take them through the desk's edge
    const weight = (clip: string) => layers.reduce((w, l) => l.clip === clip ? w + l.w : w, 0);
    const between = weight("Type") * weight("Sit");
    if (between > 0) {
      Quaternion.RotationAxisToRef(Vector3.Right(), DESK_LIFT * 4 * between, lift);
      for (const b of forearms) b.rotationQuaternion!.multiplyInPlace(lift);
    }
    Quaternion.RotationAxisToRef(Vector3.Up(), turn * smooth(spin), swivel.rotationQuaternion!);
  });

  return {
    bones: actor.bones,
    /** Turn round, stand up and say hello (true), or sit back down at the desk (false). */
    hello(on: boolean) {
      // a clip that is moving him between the chair and his feet plays out first: a crossfade out of it would fling him
      const left = (clip: string, length: number) => mixer.current === clip ? Math.max(0, length - mixer.time) : 0;
      if (on && mode !== "hello") { mode = "hello"; e = standing ? 0.7 + STAND - left("StandUp", STAND) : -left("SitDown", SIT); }
      if (!on && mode === "hello") {
        mode = "back"; e = 0;
        // standing: up all the way, hands to the hips (if waving), sit down, then the chair turns back and he types again
        const up = left("StandUp", STAND), arm = Math.max(0.3, mixer.current === "Wave" ? ARM : left("HandsOnHips", ARM));
        const down = standing ? up + arm : left("SitDown", SIT);
        back = standing ? [[up, "HandsOnHips", arm], [down, "SitDown", 0.2]] : [];
        back.push([down + (standing ? SIT : 0), "Sit", 0.2], [down + (standing ? SIT : 0) + 0.9, "Type", 0.5]);
      }
    },
  };
}

const smooth = (t: number) => t * t * (3 - 2 * t);

/**
 * Splits mesh islands (connected triangles, vertices welded by position) off a mesh. `pick` gets each island's
 * bounding-box centre and names the piece it goes to, or null to leave it. Returns one new mesh per name; the
 * original keeps only the triangles not taken.
 */
function cutIslands<K extends string>(mesh: Mesh, pick: (center: Vector3) => K | null) {
  const out = new Map<K, Mesh>();
  const pos = mesh.getVerticesData("position");
  const idx = mesh.getIndices();
  if (!pos || !idx) return out;
  const n = pos.length / 3;
  const parent = new Int32Array(n).map((_, i) => i);
  const find = (i: number): number => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
  const join = (a: number, b: number) => { a = find(a); b = find(b); if (a !== b) parent[a] = b; };
  const weld = new Map<string, number>();
  for (let i = 0; i < n; i++) {
    const k = `${pos[i * 3].toFixed(4)},${pos[i * 3 + 1].toFixed(4)},${pos[i * 3 + 2].toFixed(4)}`;
    const w = weld.get(k);
    if (w === undefined) weld.set(k, i); else join(i, w);
  }
  for (let t = 0; t < idx.length; t += 3) { join(idx[t], idx[t + 1]); join(idx[t], idx[t + 2]); }

  const box = new Map<number, { min: Vector3; max: Vector3 }>();
  for (let i = 0; i < n; i++) {
    const r = find(i), v = new Vector3(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
    const b = box.get(r);
    if (!b) box.set(r, { min: v.clone(), max: v.clone() }); else { b.min.minimizeInPlace(v); b.max.maximizeInPlace(v); }
  }
  const owner = new Map<number, K>();
  const count = new Map<K, number>();
  for (const [r, b] of box) {
    const key = pick(Vector3.Center(b.min, b.max));
    if (key) { owner.set(r, key); count.set(key, (count.get(key) ?? 0) + 1); }
  }
  if (!owner.size) return out;

  const kinds = mesh.getVerticesDataKinds();
  const keep: number[] = [];
  const tris = new Map<K, number[]>();
  for (let t = 0; t < idx.length; t += 3) {
    const key = owner.get(find(idx[t]));
    if (!key) { keep.push(idx[t], idx[t + 1], idx[t + 2]); continue; }
    if (!tris.has(key)) tris.set(key, []);
    tris.get(key)!.push(idx[t], idx[t + 1], idx[t + 2]);
  }
  for (const [key, list] of tris) {
    const remap = new Map<number, number>();
    for (const i of list) if (!remap.has(i)) remap.set(i, remap.size);
    const vd = new VertexData();
    for (const kind of kinds) {
      const src = mesh.getVerticesData(kind);
      const size = mesh.getVertexBuffer(kind)?.getSize();
      if (!src || !size) continue;
      const dst = new Float32Array(remap.size * size);
      for (const [from, to] of remap) for (let c = 0; c < size; c++) dst[to * size + c] = src[from * size + c];
      vd.set(dst, kind);
    }
    vd.indices = list.map((i) => remap.get(i)!);
    const piece = new Mesh(`${mesh.name}_${key}`, mesh.getScene());
    vd.applyToMesh(piece);
    piece.material = mesh.material;
    piece.metadata = { islands: count.get(key) };
    out.set(key, piece);
  }
  mesh.setIndices(keep);
  return out;
}
