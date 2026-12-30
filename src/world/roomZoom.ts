// Zoom in a room whose camera only orbits a little (the studio): the wheel, a trackpad pinch or two fingers bring the
// view closer to whatever is under them, and pulling back always ends at the room's own framing.
// No Babylon at run time here, so tests/roomZoom.test.ts runs without a browser.
import type { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import type { ArcRotateCameraPointersInput } from "@babylonjs/core/Cameras/Inputs/arcRotateCameraPointersInput";
import type { Scene } from "@babylonjs/core/scene";

type V3 = [number, number, number];
export interface ZoomGoal { radius: number; target: V3 }
/** Which way the camera looks from (alpha, beta) and how wide it sees (tangents of the half angles). */
export interface ZoomView { alpha: number; beta: number; tanH: number; tanV: number }

/** How near and how far, as parts of the room's own distance. */
export const ZOOM = { near: 0.4, far: 1.2, wheel: 0.0015, pinchWheel: 0.01, line: 33, speed: 12 };

/** One zoom step (factor < 1: closer) that keeps the point at (nx, ny) (-1…1, y up) where it is on screen. */
export function zoomAt(g: ZoomGoal, home: ZoomGoal, view: ZoomView, factor: number, nx: number, ny: number): ZoomGoal {
  const radius = Math.min(home.radius * ZOOM.far, Math.max(home.radius * ZOOM.near, g.radius * factor));
  const { alpha: a, beta: b } = view, x = nx * view.tanH, y = ny * view.tanV, moved = g.radius - radius;
  // the screen's right and up in the world, for a camera on the (alpha, beta) side of its target (right-handed scene)
  const right: V3 = [Math.sin(a), 0, -Math.cos(a)];
  const up: V3 = [-Math.cos(a) * Math.cos(b), Math.sin(b), -Math.sin(a) * Math.cos(b)];
  const off = g.target.map((v, i) => v + (right[i] * x + up[i] * y) * moved - home.target[i]) as V3;
  // no further off centre than zooming straight into the edge of the room's view would go; none at its own distance
  const len = Math.hypot(...off), most = Math.max(0, home.radius - radius) * Math.hypot(view.tanH, view.tanV);
  const k = len > most ? most / len : 1;
  return { radius, target: home.target.map((v, i) => v + off[i] * k) as V3 };
}

/** inRoom: the plain room view is on (no close-up, no travel), so the camera is free to move. */
export function roomZoom(scene: Scene, cam: ArcRotateCamera, canvas: HTMLCanvasElement, inRoom: () => boolean, reduced: boolean) {
  const home: ZoomGoal = { radius: cam.radius, target: cam.target.asArray() as V3 };
  let goal = home, moving = false;
  (cam.inputs.attached.pointers as ArcRotateCameraPointersInput).pinchZoom = false;   // two fingers are handled below
  cam.lowerRadiusLimit = home.radius * ZOOM.near; cam.upperRadiusLimit = home.radius * ZOOM.far;
  const ac = new AbortController(), signal = ac.signal;
  scene.onDisposeObservable.addOnce(() => ac.abort());

  const zoom = (factor: number, clientX: number, clientY: number) => {
    const r = canvas.getBoundingClientRect(), p = cam.getProjectionMatrix().m;
    goal = zoomAt(goal, home, { alpha: cam.alpha, beta: cam.beta, tanH: 1 / p[0], tanV: 1 / p[5] }, factor,
      ((clientX - r.left) / r.width) * 2 - 1, 1 - ((clientY - r.top) / r.height) * 2);
    moving = true;
  };

  // the labels lie over the canvas: a wheel or a finger on one still zooms the room
  const onRoom = (e: Event) => e.target === canvas || !!(e.target as Element).closest?.("#labels");
  addEventListener("wheel", (e) => {
    if (!inRoom() || !onRoom(e)) return;
    e.preventDefault();   // a trackpad pinch comes as ctrl + wheel, and would zoom the page
    const step = e.deltaY * (e.deltaMode === 1 ? ZOOM.line : 1) * (e.ctrlKey ? ZOOM.pinchWheel : ZOOM.wheel);
    zoom(Math.exp(Math.max(-0.5, Math.min(0.5, step))), e.clientX, e.clientY);
  }, { passive: false, signal });

  const fingers = new Map<number, { x: number; y: number }>();
  const gap = () => { const [a, b] = [...fingers.values()]; return Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)); };
  let held = { alpha: cam.alpha, beta: cam.beta };   // the angle a pinch started at
  addEventListener("pointerdown", (e) => {
    if (e.pointerType !== "touch" || !onRoom(e)) return;
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    held = { alpha: cam.alpha, beta: cam.beta };
  }, { signal });
  addEventListener("pointermove", (e) => {
    const f = fingers.get(e.pointerId);
    if (!f) return;
    const before = fingers.size === 2 ? gap() : 0;
    f.x = e.clientX; f.y = e.clientY;
    if (!before || !inRoom()) return;
    const [a, b] = [...fingers.values()];
    zoom(before / gap(), (a.x + b.x) / 2, (a.y + b.y) / 2);
  }, { signal });
  for (const end of ["pointerup", "pointercancel"] as const) addEventListener(end, (e) => { fingers.delete(e.pointerId); }, { signal });

  scene.onBeforeRenderObservable.add(() => {
    if (!inRoom()) return;
    // with one of the two fingers on a label, Babylon takes the other for a drag: a pinch does not turn the view
    if (fingers.size > 1) { cam.alpha = held.alpha; cam.beta = held.beta; }
    if (!moving) return;
    const [x, y, z] = goal.target, t = cam.target;
    const left = Math.abs(goal.radius - cam.radius) + Math.hypot(x - t.x, y - t.y, z - t.z);
    const k = reduced || left < 0.002 ? 1 : 1 - Math.exp(-ZOOM.speed * Math.min(0.05, scene.getEngine().getDeltaTime() / 1000));
    cam.radius += (goal.radius - cam.radius) * k;
    t.set(t.x + (x - t.x) * k, t.y + (y - t.y) * k, t.z + (z - t.z) * k);
    moving = k < 1;
  });
}
