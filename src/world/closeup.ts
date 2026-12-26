// Close-ups in a room, all on the one ArcRotateCamera of the room:
//  - inspect(id): Item Inspection for things you can pick up. The object flies off its spot to a point in front of
//    the camera, the room dims behind it, drag turns it, the wheel brings it closer; putting it back flies it home.
//  - focus(id):   zoom-in for things that stay put (furniture, people, cabinets). The camera glides to frame them.
//  - flyInto / pushForward / arrive: going from room to room, through the studio's window (grass field) or door
//    (arcade) and the arcade's exit.
//  - hover motion: the hovered object lifts and wiggles (pick-ups) or breathes (furniture, doors);
//    people stay put, their outline is enough.

import type { Scene } from "@babylonjs/core/scene";
import type { Observer } from "@babylonjs/core/Misc/observable";
import { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import { Camera } from "@babylonjs/core/Cameras/camera";
import { Vector3, Quaternion, Matrix } from "@babylonjs/core/Maths/math.vector";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { PointLight } from "@babylonjs/core/Lights/pointLight";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import type { GlowLayer } from "@babylonjs/core/Layers/glowLayer";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import type { Node } from "@babylonjs/core/node";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";

export type Mode = "room" | "inspect" | "focus" | "travel";
/** pick: Item Inspection · zoom: camera close-up · person: zoom, still on hover · portal: door or window */
export type Kind = "pick" | "zoom" | "person" | "portal";
export interface Hotspot { node: TransformNode; meshes: AbstractMesh[] }
/** Part of the screen not covered by HUD or panels, CSS px. Close-ups centre the object in it. */
export interface FreeRect { left: number; top: number; width: number; height: number }

const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);
const easeIn = (t: number) => t * t * t;
const UP = Vector3.Up();

interface Pose { alpha: number; beta: number; radius: number; target: Vector3 }
interface Limits { la: number | null; ua: number | null; lb: number | null; ub: number | null; lr: number | null; ur: number | null }
interface Base { pos: Vector3; rot: Quaternion; scl: Vector3 }

/** One running animation; a new one on the same channel stops the old (the new one starts from where it left off). */
class Tween {
  private obs: Observer<Scene> | null = null;
  private done: (() => void) | null = null;
  constructor(private scene: Scene) {}
  get busy() { return this.obs !== null; }
  run(ms: number, step: (k: number) => void, ease = easeInOut): Promise<void> {
    this.stop();
    if (reduced || ms <= 0) { step(1); return Promise.resolve(); }
    return new Promise((resolve) => {
      const t0 = performance.now();
      this.done = resolve;
      this.obs = this.scene.onBeforeRenderObservable.add(() => {
        const t = Math.min(1, (performance.now() - t0) / ms);
        step(ease(t));
        if (t >= 1) this.stop();
      });
    });
  }
  stop() {
    if (this.obs) { this.scene.onBeforeRenderObservable.remove(this.obs); this.obs = null; }
    const d = this.done; this.done = null; d?.();
  }
}

/** ArcRotateCamera pose that puts the camera at `pos` looking at `target`. */
function poseAt(pos: Vector3, target: Vector3): Pose {
  const o = pos.subtract(target);
  const radius = o.length();
  let alpha = Math.acos(o.x / Math.max(1e-6, Math.hypot(o.x, o.z)));
  if (o.z < 0) alpha = 2 * Math.PI - alpha;
  return { alpha, beta: Math.acos(Math.min(1, Math.max(-1, o.y / radius))), radius, target: target.clone() };
}
/** Where an ArcRotateCamera pose puts the camera. */
function posOf(p: Pose): Vector3 {
  const sb = Math.sin(p.beta);
  return p.target.add(new Vector3(Math.cos(p.alpha) * sb, Math.cos(p.beta), Math.sin(p.alpha) * sb).scaleInPlace(p.radius));
}

export class CloseUp {
  mode: Mode = "room";
  /** id of the object being inspected or focused */
  current: string | null = null;

  private home: Pose | null = null;
  private limits: Limits | null = null;
  private camTween: Tween;
  private itemTween: Tween;
  private item: {
    id: string; node: TransformNode; meshes: AbstractMesh[]; pivot: TransformNode; homeCenter: Vector3;
    parent: Node | null; base: Base; spot: Vector3; zoom: number;
  } | null = null;
  private dim: Mesh;
  private dimMat: StandardMaterial;
  private light: PointLight | null = null;
  private lightPower = 0;
  private glowBase: number | null = null;
  private hoverW = new Map<string, number>();
  private bases = new Map<string, Base>();
  private hovered: string | null = null;
  private t0 = performance.now();

  constructor(
    private scene: Scene,
    private cam: ArcRotateCamera,
    private canvas: HTMLCanvasElement,
    private hotspots: Map<string, Hotspot>,
    private kindOf: (id: string) => Kind,
    private hooks: { freeRect(): FreeRect; onMode(mode: Mode): void; viewOf(id: string): Vector3 | null },
  ) {
    this.camTween = new Tween(scene);
    this.itemTween = new Tween(scene);

    // the dimmer: drawn after the room (rendering group 1), the inspected item after it (group 2)
    this.dim = CreatePlane("inspect_dim", { size: 1, sideOrientation: Mesh.DOUBLESIDE }, scene);
    this.dim.isPickable = false;
    this.dim.renderingGroupId = 1;
    this.dim.billboardMode = Mesh.BILLBOARDMODE_ALL;
    this.dimMat = new StandardMaterial("inspect_dim", scene);
    this.dimMat.disableLighting = true;
    this.dimMat.emissiveColor = new Color3(0.02, 0.025, 0.04);
    this.dimMat.alpha = 0;
    this.dim.material = this.dimMat;
    this.dim.setEnabled(false);

    // a key light that follows the camera and only touches the things you can pick up: near the camera they are
    // out of reach of the room lights. Made now (intensity 0) so the shaders compile with the room, not mid-pick.
    const pickMeshes = [...hotspots].filter(([id]) => kindOf(id) === "pick").flatMap(([, h]) => h.meshes);
    if (pickMeshes.length) {
      this.light = new PointLight("inspect_key", cam.position.clone(), scene);
      this.light.diffuse = new Color3(1, 0.92, 0.82);
      this.light.specular = new Color3(0.6, 0.6, 0.6);
      this.light.intensity = 0;
      this.light.range = 6;
      this.light.includedOnlyMeshes = pickMeshes;
      // the room already has 5 lights; let these materials take the key light as well
      for (const m of pickMeshes) {
        const mat = m.material;
        if (mat instanceof PBRMaterial || mat instanceof StandardMaterial) mat.maxSimultaneousLights = Math.max(mat.maxSimultaneousLights, 8);
      }
    }

    for (const [id, h] of hotspots) this.bases.set(id, snapshot(h.node));

    scene.onBeforeRenderObservable.add(() => this.frame());
    this.setupDrag();
  }

  // ---------------------------------------------------------------- public
  setHovered(id: string | null) { this.hovered = id; }

  /** Pick something up and hold it in front of the camera. */
  async inspect(id: string) {
    const hs = this.hotspots.get(id);
    if (!hs || this.item?.id === id) return;
    if (this.settling) await this.settling;
    if (this.item) await this.release(false);
    if (this.mode === "focus") await this.unfocus(false);
    this.resetHover(id);

    const node = hs.node;
    const { center, radius } = bounds(hs.meshes);
    const pivot = new TransformNode("inspect_pivot", this.scene);
    pivot.position.copyFrom(center);
    pivot.rotationQuaternion = Quaternion.Identity();
    const parent = node.parent;
    const base = snapshot(node);
    node.setParent(pivot);
    for (const m of hs.meshes) m.renderingGroupId = 2;

    const spot = this.spotFor(radius, 0.62);
    this.item = { id, node, meshes: hs.meshes, pivot, homeCenter: center.clone(), parent, base, spot, zoom: 1 };
    this.current = id;
    this.setMode("inspect");
    this.cam.detachControl();

    // turn it to face the camera, with a three-quarter twist so it reads as an object, not a sticker
    const v = this.view();
    const face = Quaternion.RotationQuaternionFromAxis(v.right, v.up, v.fwd.scale(-1));
    const twist = Quaternion.RotationAxis(v.up, -0.42).multiply(Quaternion.RotationAxis(v.right, 0.18));
    const endRot = twist.multiply(face);
    const startPos = center.clone(), startRot = Quaternion.Identity();
    const arc = v.up.scale(radius * 1.2);
    this.dim.setEnabled(true);
    await this.itemTween.run(620, (k) => {
      Vector3.LerpToRef(startPos, spot, k, pivot.position);
      pivot.position.addInPlace(arc.scale(Math.sin(k * Math.PI)));
      Quaternion.SlerpToRef(startRot, endRot, k, pivot.rotationQuaternion!);
      this.dimMat.alpha = 0.66 * k;
      this.lightPower = k;
    }, easeOut);
  }

  /** Glide the camera to frame something that stays in place. */
  async focus(id: string) {
    const hs = this.hotspots.get(id);
    if (!hs) return;
    if (this.settling) await this.settling;
    if (this.item) await this.release(false);
    this.resetHover(id);
    this.saveHome();
    this.current = id;
    this.setMode("focus");
    const { center, radius } = bounds(hs.meshes);
    await this.glide(this.poseFor(center, radius, 0.82, 0.55, this.hooks.freeRect(), this.hooks.viewOf(id)), 800, easeInOut);
  }

  /** Back to the room: put the item back, or bring the camera home. */
  settle(): Promise<void> {
    if (this.settling) return this.settling;   // closing the panel and clicking away both ask: one trip back
    if (!this.item && this.mode !== "focus") return Promise.resolve();
    this.settling = (this.item ? this.release(true) : this.unfocus(true)).finally(() => { this.settling = null; });
    return this.settling;
  }
  private settling: Promise<void> | null = null;

  /** Room change, leg 1 by a window or door: fly up to it until it fills the screen (head-on along viewDir if given). */
  async flyInto(id: string, viewDir: Vector3 | null = null) {
    const hs = this.hotspots.get(id);
    if (!hs) return;
    await this.settle();
    this.saveHome();
    this.current = id;
    this.setMode("travel");
    const { center, radius } = bounds(hs.meshes);
    await this.glideStraight(this.poseFor(center, radius, 3.2, 0.25, this.fullRect(), viewDir), 950, easeIn);
  }

  /** Room change, leg 1 in the field (no door): push forward into the grass. */
  async pushForward() {
    await this.settle();
    this.saveHome();
    this.setMode("travel");
    const p = this.pose();
    await this.glide({ ...p, radius: p.radius * 0.35, beta: Math.min(p.beta + 0.18, 1.5) }, 750, easeIn);
  }

  /** Room change, leg 2: start up close (at the window or door you came through, low in the grass in the field) and pull back. */
  async arrive(from: { id?: string; viewDir?: Vector3 | null }) {
    this.saveHome();
    const home = this.home!;
    let start: Pose;
    const hs = from.id ? this.hotspots.get(from.id) : null;
    if (hs) {
      const { center, radius } = bounds(hs.meshes);
      start = this.poseFor(center, radius, 3.2, 0.25, this.fullRect(), from.viewDir ?? null);
    } else {
      start = { ...home, radius: home.radius * 0.35, beta: Math.min(home.beta + 0.18, 1.5) };
    }
    this.setMode("travel");
    this.applyPose(start);
    await this.glideStraight(home, 1300, easeOut);
    this.restoreRoom();
  }

  /** In a close-up, does a click at (x, y) land on the item you are holding? */
  hitsItem(x: number, y: number) {
    const it = this.item;
    if (!it) return false;
    return !!this.scene.pick(x, y, (m) => it.meshes.includes(m))?.hit;
  }

  // ---------------------------------------------------------------- inspect internals
  private async release(animate: boolean) {
    const it = this.item;
    if (!it) return;
    const { pivot } = it;
    const fromPos = pivot.position.clone(), fromRot = pivot.rotationQuaternion!.clone(), fromDim = this.dimMat.alpha, fromLight = this.lightPower;
    const arc = this.view().up.scale(0.12);
    await this.itemTween.run(animate ? 520 : 0, (k) => {
      Vector3.LerpToRef(fromPos, it.homeCenter, k, pivot.position);
      pivot.position.addInPlace(arc.scale(Math.sin(k * Math.PI)));
      Quaternion.SlerpToRef(fromRot, Quaternion.Identity(), k, pivot.rotationQuaternion!);
      this.dimMat.alpha = fromDim * (1 - k);
      this.lightPower = fromLight * (1 - k);
    }, easeInOut);
    if (this.item !== it) return;   // a newer inspect took over while flying back
    it.node.parent = it.parent;
    restore(it.node, it.base);
    for (const m of it.meshes) m.renderingGroupId = 0;
    pivot.dispose();
    this.item = null;
    this.dim.setEnabled(false);
    this.dimMat.alpha = 0;
    this.lightPower = 0;
    if (animate) this.restoreRoom();
  }

  /** A point in front of the camera, centred in the free part of the screen, where an object of this radius fills `fill` of it. */
  private spotFor(radius: number, fill: number) {
    const v = this.view();
    const r = this.hooks.freeRect();
    const H = this.canvas.clientHeight || 1, W = this.canvas.clientWidth || 1;
    const px = fill * Math.min(r.width, r.height);
    const d = Math.max(this.cam.minZ * 6 + radius, (radius * H) / (v.tanV * Math.max(80, px)));
    const nx = ((r.left + r.width / 2) / W) * 2 - 1, ny = 1 - ((r.top + r.height / 2) / H) * 2;
    return v.pos.add(v.fwd.scale(d)).addInPlace(v.right.scale(nx * v.tanH * d)).addInPlace(v.up.scale(ny * v.tanV * d));
  }

  private setupDrag() {
    // listeners live as long as the room's scene
    const ac = new AbortController(), signal = ac.signal;
    this.scene.onDisposeObservable.addOnce(() => { ac.abort(); this.camTween.stop(); this.itemTween.stop(); });
    let drag: { x: number; y: number; id: number } | null = null;
    this.canvas.addEventListener("pointerdown", (e) => {
      if (this.mode === "inspect" && this.item) drag = { x: e.clientX, y: e.clientY, id: e.pointerId };
    }, { signal });
    addEventListener("pointermove", (e) => {
      const it = this.item;
      if (!drag || e.pointerId !== drag.id || !it || this.mode !== "inspect") return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      drag.x = e.clientX; drag.y = e.clientY;
      this.itemTween.stop();   // grabbing it mid-flight lands it where it is
      const v = this.view();
      const q = Quaternion.RotationAxis(v.up, dx * 0.012).multiply(Quaternion.RotationAxis(v.right, dy * 0.012));
      it.pivot.rotationQuaternion = q.multiply(it.pivot.rotationQuaternion!);
    }, { signal });
    const end = (e: PointerEvent) => { if (drag && e.pointerId === drag.id) drag = null; };
    addEventListener("pointerup", end, { signal });
    addEventListener("pointercancel", end, { signal });
    this.canvas.addEventListener("wheel", (e) => {
      const it = this.item;
      if (!it || this.mode !== "inspect") return;
      e.preventDefault();
      it.zoom = Math.min(1.9, Math.max(0.7, it.zoom * (1 - e.deltaY * 0.0012)));
    }, { passive: false, signal });
  }

  // ---------------------------------------------------------------- camera internals
  private view() {
    const cam = this.cam;
    cam.getViewMatrix(true);   // brings the orbit camera's position up to date with α/β/r/target
    const pos = cam.position.clone();
    const fwd = cam.getTarget().subtract(pos).normalize();
    const right = Vector3.Cross(fwd, UP).normalize();
    const up = Vector3.Cross(right, fwd).normalize();
    const aspect = this.scene.getEngine().getAspectRatio(cam);
    const tan = Math.tan(cam.fov / 2);
    const tanV = cam.fovMode === Camera.FOVMODE_VERTICAL_FIXED ? tan : tan / aspect;
    return { pos, fwd, right, up, tanV, tanH: tanV * aspect };
  }

  private pose(): Pose {
    const c = this.cam;
    return { alpha: c.alpha, beta: c.beta, radius: c.radius, target: c.target.clone() };
  }
  private applyPose(p: Pose) {
    const c = this.cam;
    c.setTarget(p.target.clone(), false, true, true);   // keep α/β/r: they are set right after
    c.alpha = p.alpha; c.beta = p.beta; c.radius = p.radius;
    c.inertialAlphaOffset = c.inertialBetaOffset = c.inertialRadiusOffset = 0;
  }

  /**
   * Camera pose framing a sphere (centre, radius): seen from between the current view and the room's front (+Z),
   * so the object fills `fill` of the free rect and sits at its centre.
   */
  private poseFor(center: Vector3, radius: number, fill: number, frontBias: number, rect: FreeRect, viewDir: Vector3 | null = null): Pose {
    const v = this.view();
    const fromCam = v.pos.subtract(center).normalize();
    // a per-object view direction wins (Duong faces his desk, the printer stands in front of the bookshelf)
    const dir = viewDir ? viewDir.normalizeToNew() : Vector3.Lerp(fromCam, new Vector3(0, 0.25, 1).normalize(), frontBias).normalize();
    const H = this.canvas.clientHeight || 1, W = this.canvas.clientWidth || 1;
    const px = fill * Math.min(rect.width, rect.height);
    const d = Math.max(this.cam.minZ * 4 + radius * 0.2, (radius * H) / (v.tanV * Math.max(80, px)));
    const pos = center.add(dir.scale(d));
    const fwd = dir.scale(-1);
    const right = Vector3.Cross(fwd, UP).normalize(), up = Vector3.Cross(right, fwd).normalize();
    const nx = ((rect.left + rect.width / 2) / W) * 2 - 1, ny = 1 - ((rect.top + rect.height / 2) / H) * 2;
    const target = center.subtract(right.scale(nx * v.tanH * d)).subtractInPlace(up.scale(ny * v.tanV * d));
    return poseAt(pos, target);
  }

  private glide(to: Pose, ms: number, ease: (t: number) => number) {
    const from = this.pose();
    // shortest way round
    let da = to.alpha - from.alpha;
    da = ((da + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
    const target = new Vector3();
    return this.camTween.run(ms, (k) => {
      Vector3.LerpToRef(from.target, to.target, k, target);
      this.applyPose({
        alpha: from.alpha + da * k,
        beta: from.beta + (to.beta - from.beta) * k,
        radius: Math.exp(Math.log(from.radius) + (Math.log(to.radius) - Math.log(from.radius)) * k),
        target,
      });
    }, ease);
  }

  /**
   * Like glide, but the camera moves along a straight line between the two positions: an orbit round a moving target
   * swings wide on long trips (to the studio door it would sweep through Duong's head at his desk).
   */
  private glideStraight(to: Pose, ms: number, ease: (t: number) => number) {
    const from = this.pose();
    const p0 = posOf(from), p1 = posOf(to);
    const pos = new Vector3(), target = new Vector3();
    return this.camTween.run(ms, (k) => {
      if (k >= 1) return this.applyPose(to);   // land on the exact pose: poseAt's α can be 2π off the room's orbit limits
      Vector3.LerpToRef(p0, p1, k, pos);
      Vector3.LerpToRef(from.target, to.target, k, target);
      this.applyPose(poseAt(pos, target));
    }, ease);
  }

  /** First step away from the room view: remember it, free the orbit limits, take the controls. */
  private saveHome() {
    if (this.mode !== "room") return;
    const c = this.cam;
    this.home = this.pose();
    this.limits = { la: c.lowerAlphaLimit, ua: c.upperAlphaLimit, lb: c.lowerBetaLimit, ub: c.upperBetaLimit, lr: c.lowerRadiusLimit, ur: c.upperRadiusLimit };
    c.lowerAlphaLimit = c.upperAlphaLimit = null;
    c.lowerBetaLimit = 0.01; c.upperBetaLimit = Math.PI - 0.01;
    c.lowerRadiusLimit = c.upperRadiusLimit = null;
    c.detachControl();
  }

  private async unfocus(animate: boolean) {
    if (!this.home) return;
    await this.glide(this.home, animate ? 700 : 0, easeInOut);
    this.restoreRoom();
  }

  private restoreRoom() {
    const c = this.cam;
    if (this.limits) {
      const l = this.limits;
      c.lowerAlphaLimit = l.la; c.upperAlphaLimit = l.ua; c.lowerBetaLimit = l.lb; c.upperBetaLimit = l.ub;
      c.lowerRadiusLimit = l.lr; c.upperRadiusLimit = l.ur;
      this.limits = null;
    }
    this.home = null;
    this.current = null;
    c.attachControl(this.canvas, true);
    this.setMode("room");
  }

  private fullRect(): FreeRect {
    return { left: 0, top: 0, width: this.canvas.clientWidth, height: this.canvas.clientHeight };
  }

  private setMode(m: Mode) {
    if (m === this.mode) return;
    this.mode = m;
    if (m !== "room") this.hovered = null;
    this.hooks.onMode(m);
  }

  // ---------------------------------------------------------------- every frame
  private frame() {
    const t = (performance.now() - this.t0) / 1000;
    const dt = Math.min(0.05, this.scene.getEngine().getDeltaTime() / 1000);
    const it = this.item;

    // held item: idle float, wheel zoom, key light at the camera, dimmer in front of the lens
    if (it) {
      const v = this.view();
      if (this.mode === "inspect" && !this.itemTween.busy) {
        const goal = v.pos.add(it.spot.subtract(v.pos).scale(1 / it.zoom)).addInPlace(v.up.scale(reduced ? 0 : Math.sin(t * 1.6) * 0.006));
        Vector3.LerpToRef(it.pivot.position, goal, Math.min(1, dt * 10), it.pivot.position);
      }
      const near = 0.3;
      this.dim.position.copyFrom(v.pos.add(v.fwd.scale(near)));
      this.dim.scaling.setAll(near * Math.max(v.tanH, v.tanV) * 4);
      if (this.light) {
        this.light.position.copyFrom(v.pos.add(v.up.scale(0.6)).addInPlace(v.right.scale(-0.5)));
        this.light.intensity = 2.2 * this.lightPower;
      }
    } else if (this.light) this.light.intensity = 0;

    // keep the room's glow from shining through the dimmer
    const glow = this.scene.effectLayers.find((l) => l.getClassName() === "GlowLayer") as GlowLayer | undefined;
    if (glow) {
      if (this.glowBase === null) this.glowBase = glow.intensity;
      glow.intensity = this.glowBase * (1 - this.dimMat.alpha);
    }

    this.hoverMotion(t, dt);
  }

  // ---------------------------------------------------------------- hover motion
  private resetHover(id: string) {
    const h = this.hotspots.get(id), b = this.bases.get(id);
    if (h && b && (this.hoverW.get(id) ?? 0) > 0) restore(h.node, b);
    this.hoverW.set(id, 0);
  }

  private hoverMotion(t: number, dt: number) {
    for (const [id, h] of this.hotspots) {
      const kind = this.kindOf(id);
      // a person stays put: the node holds the chair too, so moving it lifts both off the floor
      if (this.item?.id === id || kind === "person") continue;
      const goal = id === this.hovered && this.mode === "room" ? 1 : 0;
      const prev = this.hoverW.get(id) ?? 0;
      if (prev === 0 && goal === 0) continue;
      let w = prev + (goal - prev) * Math.min(1, dt * (goal ? 10 : 7));
      if (w < 0.002 && goal === 0) w = 0;
      this.hoverW.set(id, w);
      const b = this.bases.get(id)!;
      const n = h.node;
      if (reduced || w === 0) { restore(n, b); continue; }
      const lift = new Vector3();
      let s = 1, rot = b.rot;
      if (kind === "pick") {
        // lifts off its spot and wiggles, like something asking to be picked up
        lift.y = 0.035 * w + Math.sin(t * 3) * 0.006 * w;
        rot = Quaternion.RotationAxis(new Vector3(0, 0, 1), Math.sin(t * 7) * 0.07 * w)
          .multiply(Quaternion.RotationAxis(UP, Math.sin(t * 2.3) * 0.12 * w)).multiply(b.rot);
      } else {
        // furniture, cabinets, doors: a slow breath
        s = 1 + w * (0.022 + 0.012 * Math.sin(t * 4.5));
      }
      const parent = n.parent as TransformNode | null;
      if (parent && (lift.x || lift.y || lift.z)) {
        const inv = Matrix.Invert(parent.computeWorldMatrix(true));
        Vector3.TransformNormalToRef(lift, inv, lift);
      }
      n.position.copyFrom(b.pos).addInPlace(lift);
      n.rotationQuaternion = rot.clone();
      n.scaling.copyFrom(b.scl).scaleInPlace(s);
    }
  }
}

// ---------------------------------------------------------------- helpers
function bounds(meshes: AbstractMesh[]) {
  const min = new Vector3(Infinity, Infinity, Infinity), max = new Vector3(-Infinity, -Infinity, -Infinity);
  for (const m of meshes) {
    m.computeWorldMatrix(true);
    const bb = m.getBoundingInfo().boundingBox;
    min.minimizeInPlace(bb.minimumWorld); max.maximizeInPlace(bb.maximumWorld);
  }
  if (!isFinite(min.x)) return { center: Vector3.Zero(), radius: 0.2 };
  return { center: Vector3.Center(min, max), radius: Math.max(0.05, Vector3.Distance(min, max) / 2) };
}
function snapshot(n: TransformNode): Base {
  if (!n.rotationQuaternion) n.rotationQuaternion = Quaternion.FromEulerVector(n.rotation);
  return { pos: n.position.clone(), rot: n.rotationQuaternion.clone(), scl: n.scaling.clone() };
}
function restore(n: TransformNode, b: Base) {
  n.position.copyFrom(b.pos);
  n.rotationQuaternion = b.rot.clone();
  n.scaling.copyFrom(b.scl);
}
