// Fake shadows under the field's people: a soft dark disc on the ground under each one (the field has no shadow maps).
// One disc mesh drawn with thin instances (one draw call): unlit black, its alpha falling off from the middle, blended
// over the ground without writing depth, lifted a centimetre and tipped to the ground's slope (the hill, the bridges),
// sized to the person, stretched a little along the way it walks, smaller and fainter when it is lifted off the ground
// (sitting: the disc stays on the ground under the seat), gone past FADE_TO from the camera.
// Who stands where comes from sources (addBlobSource): every rig.ts Actor (the player, the fair's keepers and fishers)
// is one already; the festival's GPU crowd (crowd.ts) and the riverside's people (riverside.ts, placed in their shader:
// riverside computes the same places on the CPU for its culling) add their own, only the people they draw.
import type { Scene } from "@babylonjs/core/scene";
import type { Observer } from "@babylonjs/core/Misc/observable";
import type { Camera } from "@babylonjs/core/Cameras/camera";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import "@babylonjs/core/Meshes/thinInstanceMesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { Constants } from "@babylonjs/core/Engines/constants";
import { Actor } from "./rig";

/** One person's shadow: feet at (x, y, z) (y: where its feet are, the floor if standing), r its radius (m), the way it
 *  walks (dx, dz; zero when standing still) and how much to stretch along it (1 = round). */
export type BlobEmit = (x: number, y: number, z: number, r: number, dx: number, dz: number, stretch: number) => void;
export interface BlobSource { emit(add: BlobEmit): void }

const SOURCES = new WeakMap<Scene, Set<BlobSource>>();
/** Adds a source of people for the scene's blob shadows (whenever it is made); returns its removal. */
export function addBlobSource(scene: Scene, src: BlobSource) {
  let set = SOURCES.get(scene);
  if (!set) SOURCES.set(scene, set = new Set());
  set.add(src);
  return () => { set!.delete(src); };
}

/** An adult's radius (m), at a height of ADULT. */
export const BLOB_R = 0.55, ADULT = 1.75;
const ALPHA = 0.45, FADE_FROM = 32, FADE_TO = 40, LIFT = 0.012, MAX = 512;

const vertex = `precision highp float;
attribute vec3 position;
attribute vec4 world0; attribute vec4 world1; attribute vec4 world2; attribute vec4 world3;
uniform mat4 viewProjection;
varying vec2 vP; varying float vA;
void main() {
  // the instance's matrix (its w column unused: world0.w carries the shadow's strength)
  mat4 w = mat4(vec4(world0.xyz, 0.0), vec4(world1.xyz, 0.0), vec4(world2.xyz, 0.0), vec4(world3.xyz, 1.0));
  vP = position.xz; vA = world0.w;
  gl_Position = viewProjection * w * vec4(position, 1.0);
}`;
const fragment = `precision highp float;
varying vec2 vP; varying float vA;
void main() {
  float r = length(vP);
  float a = vA * pow(clamp(1.0 - r, 0.0, 1.0), 1.6) * smoothstep(1.0, 0.85, r);
  gl_FragColor = vec4(0.0, 0.0, 0.0, a);
}`;

/** A disc of radius 1 in the xz plane: a middle and three rings (the falloff is in the fragment shader). */
function disc() {
  const pos = [0, 0, 0], idx: number[] = [], seg = 20, rings = [0.4, 0.75, 1];
  rings.forEach((r) => { for (let i = 0; i < seg; i++) { const a = (i / seg) * Math.PI * 2; pos.push(Math.cos(a) * r, 0, Math.sin(a) * r); } });
  for (let i = 0; i < seg; i++) idx.push(0, 1 + ((i + 1) % seg), 1 + i);
  for (let k = 0; k + 1 < rings.length; k++) for (let i = 0; i < seg; i++) {
    const a = 1 + k * seg + i, b = 1 + k * seg + ((i + 1) % seg), c = a + seg, d = b + seg;
    idx.push(a, b, d, a, d, c);
  }
  const vd = new VertexData();
  vd.positions = pos; vd.indices = idx;
  return vd;
}

/** The blob shadows of a scene: floorAt is the ground's height where people walk (the player's: festival ground, the
 *  promenade's paving). Returns its stats (for the dev console) and dispose. */
export function createBlobShadows(scene: Scene, floorAt: (x: number, z: number) => number) {
  const mat = new ShaderMaterial("blobShadow", scene, { vertexSource: vertex, fragmentSource: fragment },
    { attributes: ["position", "world0", "world1", "world2", "world3"], uniforms: ["viewProjection"], needAlphaBlending: true });
  mat.alphaMode = Constants.ALPHA_COMBINE;
  mat.disableDepthWrite = true;
  mat.backFaceCulling = false;
  mat.zOffset = -1;
  const mesh = new Mesh("blob_shadows", scene);
  disc().applyToMesh(mesh, false);
  mesh.material = mat;
  mesh.isPickable = false;
  mesh.alwaysSelectAsActiveMesh = true;   // the discs are all over the field
  const buf = new Float32Array(MAX * 16);
  mesh.thinInstanceSetBuffer("matrix", buf, 16, false);
  mesh.thinInstanceCount = 0;
  const glow = scene.effectLayers.find((l) => l.getClassName() === "GlowLayer") as { addExcludedMesh(m: Mesh): void } | undefined;
  glow?.addExcludedMesh(mesh);

  // the rig Actors as a source: where their roots are, how tall, how fast they go (from the last frame)
  const last = new WeakMap<Actor, { x: number; z: number }>();
  let dt = 1 / 60;
  const actors: BlobSource = {
    emit(add) {
      for (const a of Actor.all) {
        if (a.root.isDisposed() || a.root.getScene() !== scene) continue;
        const p = a.root.getAbsolutePosition(), prev = last.get(a);
        last.set(a, { x: p.x, z: p.z });
        if (!a.root.isEnabled() || !a.meshes.some((m) => m.isVisible && m.isEnabled())) continue;   // hidden (first person)
        const h = a.asset.meta.height ?? ADULT, vx = prev ? (p.x - prev.x) / dt : 0, vz = prev ? (p.z - prev.z) / dt : 0, v = Math.hypot(vx, vz);
        const moving = v > 0.2 && v < 12;
        // sitting (the hips well down from standing, the root still on the floor): its shadow as of one lifted by as
        // much as the hips came down (the seat takes it), so smaller and fainter
        const hips = a.bones.get("hips"), stand = a.asset.meta.hipHeight ?? 0.53 * h;
        const down = hips ? Math.max(0, stand - (hips.getAbsolutePosition().y - p.y)) : 0;
        add(p.x, p.y + (down > 0.25 * stand ? down : 0), p.z, BLOB_R * Math.min(1.15, h / ADULT), moving ? vx / v : 0, moving ? vz / v : 0, 1 + Math.min(0.18, v * 0.12));
      }
    },
  };
  const own = addBlobSource(scene, actors);

  const stats = { blobs: 0, ms: 0 };
  let cam: Camera | null = null, frame = -1;
  const h = 0.25;
  const add: BlobEmit = (x, y, z, r, dx, dz, stretch) => {
    if (stats.blobs >= MAX || !cam) return;
    const e = cam.globalPosition, dist = Math.hypot(x - e.x, z - e.z);
    if (dist > FADE_TO) return;
    const g = floorAt(x, z), lift = Math.max(0, y - g);
    // the ground's slope here: the disc's up along its normal
    let nx = -(floorAt(x + h, z) - floorAt(x - h, z)) / (2 * h), nz = -(floorAt(x, z + h) - floorAt(x, z - h)) / (2 * h);
    if (Math.abs(nx) > 0.6 || Math.abs(nz) > 0.6) nx = nz = 0;   // a step (a kerb, a deck's edge), not a slope
    const nl = Math.hypot(nx, 1, nz), ny = 1 / nl; nx /= nl; nz /= nl;
    // in the ground's plane: u along the walk (or x), v across; the walk's axis stretched, both shrunk when lifted
    let ux = dx, uz = dz;
    if (!ux && !uz) { ux = 1; uz = 0; stretch = 1; }
    let uy = -(ux * nx + uz * nz) / ny;   // u's lift to lie in the plane
    const ul = Math.hypot(ux, uy, uz); ux /= ul; uy /= ul; uz /= ul;
    const vx = ny * uz - nz * uy, vy = nz * ux - nx * uz, vz = nx * uy - ny * ux;   // n × u
    const k = 1 - Math.min(0.35, lift * 0.7), su = r * k * stretch, sv = r * k;
    const a = ALPHA * (1 - Math.min(0.5, lift * 1.1)) * (1 - Math.min(1, Math.max(0, (dist - FADE_FROM) / (FADE_TO - FADE_FROM))));
    // the disc's local x along u, z along v, y the normal (lifted off the ground along it)
    const o = stats.blobs++ * 16;
    buf[o] = ux * su; buf[o + 1] = uy * su; buf[o + 2] = uz * su; buf[o + 3] = a;
    buf[o + 4] = nx; buf[o + 5] = ny; buf[o + 6] = nz; buf[o + 7] = 0;
    buf[o + 8] = vx * sv; buf[o + 9] = vy * sv; buf[o + 10] = vz * sv; buf[o + 11] = 0;
    buf[o + 12] = x + nx * LIFT; buf[o + 13] = g + ny * LIFT; buf[o + 14] = z + nz * LIFT; buf[o + 15] = 1;
  };
  // after everyone has moved (the crowds' own culling done in onBeforeRender), before the camera draws
  const obs: Observer<Camera> | null = scene.onBeforeCameraRenderObservable.add((c) => {
    const f = scene.getEngine().frameId;
    if (f === frame) return;
    frame = f;
    const t0 = performance.now();
    cam = scene.activeCamera ?? c;
    dt = Math.max(1e-3, scene.getEngine().getDeltaTime() / 1000);
    stats.blobs = 0;
    for (const s of SOURCES.get(scene) ?? []) s.emit(add);
    mesh.thinInstanceCount = stats.blobs;
    mesh.isVisible = stats.blobs > 0;
    if (stats.blobs) mesh.thinInstanceBufferUpdated("matrix");
    stats.ms = performance.now() - t0;
  });
  if (import.meta.env.DEV) (window as unknown as { __blobs: unknown }).__blobs = { mesh, stats, floorAt };
  return {
    mesh, stats,
    dispose() { scene.onBeforeCameraRenderObservable.remove(obs); own(); mesh.dispose(); mat.dispose(); },
  };
}
