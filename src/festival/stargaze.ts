// A13 stargazing on the hill, in first person: the player sits on the hill's stone bench, the camera comes in to their
// eyes (player.lookUp) facing where the fireworks burst over the river, and the mouse (or a drag on touch screens) looks
// round the sky (the field's pointer lock, captured for this: world/pointerLock.ts). Nothing to do but look: Esc, or a
// move key (W A S D / arrows), stands the player up and they walk on.
//
// The view from the bench is laid out once the player has sat, from their eyes: the skyline across the river is
// measured (the city's tops, per degree of azimuth), and everything goes in the empty sky above it. The owner's own
// sky (sky.ts) comes up into it while the camera comes in, and goes home on the way out: Taurus and Virgo, side by
// side, upper-middle and 2.7 times as big; the heart firework under them, twice as big; the moon up and to the side
// where the city is lower. sky.ts's other shells stop going up while seated (they burst low, behind the city); the
// stargazer's own (skyshow.ts) burst round the figures, over the skyline and clear of the moon, and the portrait shell
// draws beside them, alone.
import type { Scene } from "@babylonjs/core/scene";
import type { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Player } from "../world/player";
import type { Sky } from "../world/sky";
import type { LookCapture } from "../world/pointerLock";
import type { GameHooks } from "./games.ts";
import { PICTURE, createSkyShow, loadArt } from "./skyshow.ts";
import type { SparkArt } from "./sparkArt.ts";

/** The field's pointer lock, as the stargazing uses it (game.js passes createLookLock's). */
export interface StarLook { capture(c: LookCapture | null): void; readonly locked: boolean }

const DEG = Math.PI / 180;
/** The view: yaw ±70° about the fireworks, pitch 5–75° up; radians per pixel of mouse. */
const VIEW = { yaw: 70 * DEG, pitchMin: 5 * DEG, pitchMax: 75 * DEG, sens: 0.0024 };
/** Seconds of looking up before it counts as done (the stamp and Ánh sao bạc). */
const GAZE_DONE = 4;
const MOVE_KEYS = new Set(["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]);
/** The layout of the sky from the bench (degrees): the skyline is what stands over `near` metres away; the stars keep
 *  `starsOver` above it, the heart `heartOver` (its foot), the picture `pictureOver`; a shell's middle `shellsOver`,
 *  its whole sphere `shellClear` and its falling stars (skyshow's DROOP) `sparksOver` over the skyline under it;
 *  the moon goes `moon.side` to the side of the heading where the city is lower, `moon.el` up; nothing comes within
 *  `moonGap` of its disc. Taurus and Virgo `k` times their home size, `gap` apart, `bright` times as bright; the heart
 *  `heartK` times. The portrait no smaller than `pictureMin`. The skyline is measured `sliceMs` a frame. */
const LAYOUT = { near: 25, starsOver: 7, heartOver: 4, shellsOver: 7, shellClear: 3, sparksOver: 1.5, pictureOver: 3, moon: { side: 42, el: 44 }, moonGap: 8,
  starGap: 3, k: 2.7, gap: 6, bright: 1.35, heartK: 2, heartGap: 3, pictureMin: 16, sliceMs: 6 };

const css = `
dialog.fest-stargaze{position:fixed;inset:0;width:100vw;height:100vh;max-width:none;max-height:none;margin:0;padding:0;border:0;background:transparent;color:#f4ead2;font:13px Inter,sans-serif;pointer-events:none;z-index:20;overflow:hidden}
dialog.fest-stargaze[open]{display:block}
.fest-stargaze .bottom{position:absolute;left:0;right:0;bottom:0;padding:40px 16px 16px;text-align:center;background:linear-gradient(to top,rgba(4,6,16,.5),rgba(4,6,16,0));transition:opacity .6s}
.fest-stargaze.wait .bottom{opacity:0}
.fest-stargaze p{margin:0 auto;max-width:min(640px,92vw);color:#e6dcc0;text-shadow:0 1px 3px #000,0 0 10px rgba(0,0,0,.9)}
`;

/** Directions as the player's: yaw from +z toward +x (π faces −z, the river), elevation up. */
const dirOf = (yaw: number, el: number) => new Vector3(Math.sin(yaw) * Math.cos(el), Math.sin(el), Math.cos(yaw) * Math.cos(el));
const yawOf = (d: Vector3) => Math.atan2(d.x, d.z);
const elOf = (d: Vector3) => Math.atan2(d.y, Math.hypot(d.x, d.z));
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const angle = (a: Vector3, b: Vector3) => Math.acos(Math.max(-1, Math.min(1, Vector3.Dot(a, b) / (a.length() * b.length()))));
/** sky.ts's azimuth (degrees from −z toward +x) of a yaw, and back. */
const azOf = (yaw: number) => wrap(Math.PI - yaw) / DEG;
const yawOfAz = (az: number) => wrap(Math.PI - az * DEG);

/** The skyline seen from `eye`: per whole degree of yaw (index yaw° + 180), the highest elevation (rad) of anything
 *  standing over `near` metres away (the city, the bridge, its pylons and stay cables, the stage's poles), from its
 *  vertices and from points along its edges a degree apart (a long cable or roof edge rises between its corners). */
export function measureSkyline(scene: Scene, eye: Vector3, near = LAYOUT.near) {
  const it = skylineSteps(scene, eye, near);
  for (;;) { const r = it.next(); if (r.done) return r.value; }
}
export type Skyline = { bins: Float32Array; top: (yaw: number, half?: number) => number; verts: number; ms: number };
/** measureSkyline a little at a time: it yields every few thousand vertices or edges, so a caller can spread it over
 *  frames; `ms` is the time it worked. */
export function* skylineSteps(scene: Scene, eye: Vector3, near = LAYOUT.near): Generator<void, Skyline> {
  const bins = new Float32Array(361).fill(-Math.PI / 2);
  let busy = 0, t0 = performance.now(), work = 0;
  /** A yield every so much work (the time worked so far is counted, not the time waited). */
  function* pause(n: number) {
    work += n;
    if (work < 20000) return;
    work = 0; busy += performance.now() - t0;
    yield;
    t0 = performance.now();
  }
  let verts = 0;
  for (const m of scene.meshes) {
    if (!m.isEnabled() || !m.isVisible || /^(sky_|skyshow|stargaze|fest_marker)/.test(m.name)) continue;
    const pos = m.getVerticesData("position");
    if (!pos) continue;
    m.computeWorldMatrix(true);
    const bb = m.getBoundingInfo().boundingBox;
    if (bb.maximumWorld.y <= eye.y) continue;   // all of it under the eye: never over the skyline
    const thin = m instanceof Mesh && m.thinInstanceCount > 0 ? m.thinInstanceGetWorldMatrices() : null;
    const mats = thin ? thin.map((t) => t.multiply(m.getWorldMatrix())) : [m.getWorldMatrix()];
    if (mats.length > 400) continue;
    const idx = m.getIndices(), n = pos.length / 3;
    const X = new Float32Array(n), Y = new Float32Array(n), Z = new Float32Array(n), A = new Float32Array(n);
    const mark = (x: number, y: number, z: number) => {
      if (y <= 0) return;
      const h = Math.hypot(x, z);
      if (h < near) return;
      const k = Math.round(Math.atan2(x, z) / DEG) + 180, el = Math.atan2(y, h);
      if (el > bins[k]) bins[k] = el;
    };
    for (const M of mats) {
      const W = M.m;
      for (let v = 0, i = 0; v < n; v++, i += 3) {
        const x = pos[i], y = pos[i + 1], z = pos[i + 2];
        X[v] = W[0] * x + W[4] * y + W[8] * z + W[12] - eye.x;
        Y[v] = W[1] * x + W[5] * y + W[9] * z + W[13] - eye.y;
        Z[v] = W[2] * x + W[6] * y + W[10] * z + W[14] - eye.z;
        A[v] = Math.atan2(X[v], Z[v]);
        if (Y[v] > 0) { verts++; mark(X[v], Y[v], Z[v]); }
        if ((v & 4095) === 4095) yield* pause(4096);
      }
      if (!idx) continue;
      for (let t = 0; t + 2 < idx.length; t += 3) for (let e = 0; e < 3; e++) {
        if (e === 0 && (t & 8191) === 8190) yield* pause(4096);
        const a = idx[t + e], b = idx[t + ((e + 1) % 3)];
        if (Y[a] <= 0 && Y[b] <= 0) continue;
        let dA = A[b] - A[a];
        if (dA > Math.PI) dA -= 2 * Math.PI; else if (dA < -Math.PI) dA += 2 * Math.PI;
        if (Math.abs(dA) <= DEG) continue;
        const steps = Math.ceil(Math.abs(dA) / DEG);
        // nothing along it can rise over atan(its top / its nearest reach): skip it if the skyline there is higher already
        const dx = X[b] - X[a], dz = Z[b] - Z[a], f0 = Math.max(0, Math.min(1, -(X[a] * dx + Z[a] * dz) / (dx * dx + dz * dz)));
        const ub = Math.atan2(Math.max(Y[a], Y[b]), Math.hypot(X[a] + dx * f0, Z[a] + dz * f0));
        let low = Math.PI;
        for (let s = 0; s <= steps && low >= ub; s++) low = Math.min(low, bins[((Math.round((A[a] + (dA * s) / steps) / DEG) + 540) % 360)]);
        if (low >= ub) continue;
        for (let s = 1; s < steps; s++) {
          const f = s / steps;
          mark(X[a] + (X[b] - X[a]) * f, Y[a] + (Y[b] - Y[a]) * f, Z[a] + (Z[b] - Z[a]) * f);
        }
      }
    }
  }
  /** The skyline's top over yaw ± half (rad). */
  const top = (yaw: number, half = 0) => {
    let mx = -Math.PI / 2;
    const a = Math.round((yaw - half) / DEG), b = Math.round((yaw + half) / DEG);
    for (let k = a; k <= b; k++) mx = Math.max(mx, bins[((((k + 180) % 360) + 360) % 360)]);
    return Math.max(0, mx);
  };
  return { bins, top, verts, ms: busy + performance.now() - t0 };
}

export function openStargaze(scene: Scene, player: Player, hooks: GameHooks,
  opts: { sky: Sky; look: StarLook | null }) {
  const sky = opts.sky;
  const engine = scene.getEngine();
  const camera = scene.activeCamera as ArcRotateCamera;
  // first toward the fireworks; the pitch is set once the sky is laid out (below)
  const fw = sky.fireworks;
  const fwYaw = Math.atan2(fw.at.x, fw.at.z);
  /** The view the player looks along (player.lookUp reads it every frame). */
  const view = { yaw: fwYaw, pitch: 24 * DEG };
  const turnBy = (dyaw: number, dpitch: number) => {
    view.yaw = fwYaw + Math.max(-VIEW.yaw, Math.min(VIEW.yaw, wrap(view.yaw - fwYaw) + dyaw));
    view.pitch = Math.max(VIEW.pitchMin, Math.min(VIEW.pitchMax, view.pitch + dpitch));
  };
  turnBy(0, 0);

  // one line of help at the bottom, faded in once the player has sat and looked up
  const style = document.createElement("style"); style.textContent = css; document.head.appendChild(style);
  const dlg = document.createElement("dialog"); dlg.id = "fest-stars"; dlg.className = "fest-stargaze wait";
  const bottom = document.createElement("div"); bottom.className = "bottom";
  const help = document.createElement("p"); help.textContent = "Move the mouse to look around the stars · W A S D or Esc to stand up";
  bottom.appendChild(help); dlg.appendChild(bottom);
  document.body.appendChild(dlg);
  dlg.show();   // not modal: the canvas keeps the pointer lock and its mouse

  // ------------------------------------------------------------ the sky from the bench, laid out once sat
  type Pose = { az: number; el: number; k: number };
  type Layout = {
    eye: Vector3; skyline: Skyline; moon: { yaw: number; el: number; dir: Vector3; r: number };
    cons: Pose[]; stars: Vector3[]; heart: Pose & { dir: Vector3; r: number }; picture: Vector3; pictureTall: number; pitch: number; ms: number;
  };
  let lay: Layout | null = null;
  // the drawing's box on the picture, once sparkArt has made it: the picture is fitted by it (again, if laid out first)
  let artBox: SparkArt["box"] | null = null;
  loadArt().then((art) => {
    if (!art) return;
    artBox = art.box;
    if (lay) Object.assign(lay, fitPicture(lay.skyline, lay.moon, lay.stars, lay.pitch));
  });
  let measuring: Generator<void, Skyline> | null = null, measuringEye = Vector3.Zero();
  const D = (az: number, el: number) => dirOf(yawOfAz(az), el * DEG);
  /** The portrait: as big as it fits (PICTURE.tall down to pictureMin) whole in the first view, nearest its middle;
   *  the drawing's box on it (sparkArt's, once made; the whole square till then), with starGap round it, clear of every
   *  star, its foot over the skyline, moonGap from the moon. It plays alone, the heart hushed, so it may take the
   *  heart's place. */
  function fitPicture(line: Skyline, moon: Layout["moon"], stars: Vector3[], pitch: number) {
    const P = camera.getProjectionMatrix().m, tanV = 1 / P[5], tanH = 1 / P[0];
    const b = artBox ?? { x0: -0.5, x1: 0.5, y0: -0.5, y1: 0.5 };
    const f = dirOf(fwYaw, pitch), up = new Vector3(0, 1, 0), pad = Math.tan(LAYOUT.starGap * DEG);
    const basis = (c: Vector3) => { const r = Vector3.Cross(c, up).normalize(); return { r, u: Vector3.Cross(r, c).normalize() }; };
    const onPlane = (c: Vector3, d: Vector3) => { const { r, u } = basis(c), z = Vector3.Dot(d, c); return { x: Vector3.Dot(d, r) / z, y: Vector3.Dot(d, u) / z, z }; };
    let picture = dirOf(fwYaw, pitch), pictureTall = LAYOUT.pictureMin;
    for (let tall = PICTURE.tall, found = false; !found; tall -= 1) {
      const last = tall <= LAYOUT.pictureMin, W = 2 * Math.tan((tall / 2) * DEG);
      const bx0 = b.x0 * W, bx1 = b.x1 * W, by0 = b.y0 * W, by1 = b.y1 * W, reach = Math.atan(Math.max(Math.hypot(bx0, by0), Math.hypot(bx1, by0), Math.hypot(bx0, by1), Math.hypot(bx1, by1)));
      let best = Infinity;
      for (let dy = -40; dy <= 40; dy += 1) for (let de = -25; de <= 30; de += 1) {
        const c = dirOf(fwYaw + dy * DEG, pitch + de * DEG), el = elOf(c);
        const foot = Math.atan2(c.y + by0 * Math.cos(el), Math.hypot(c.x, c.z) - by0 * Math.sin(el));   // the drawing's lowest point
        if (foot < line.top(yawOf(c), Math.atan(Math.max(-bx0, bx1)) / Math.cos(el)) + LAYOUT.pictureOver * DEG) continue;
        if (angle(c, moon.dir) - reach - moon.r < LAYOUT.moonGap * DEG) continue;
        if (stars.some((d) => { const q = onPlane(c, d); return q.z > 0 && q.x > bx0 - pad && q.x < bx1 + pad && q.y > by0 - pad && q.y < by1 + pad; })) continue;
        // its corners in the first view's frame (the last size tried: as little out of it as can be)
        const { r, u } = basis(c);
        let out = 0;
        for (const [x, y] of [[bx0, by0], [bx1, by0], [bx1, by1], [bx0, by1]]) {
          const q = onPlane(f, c.add(r.scale(x)).add(u.scale(y)));
          out += Math.max(0, Math.abs(q.x) - tanH * 0.98) + Math.max(0, Math.abs(q.y) - tanV * 0.98) + (q.z <= 0 ? 10 : 0);
        }
        if (out > 0 && !last) continue;
        const cost = out * 10 + angle(c, f);
        if (cost < best) { best = cost; picture = c; pictureTall = tall; found = true; }
      }
      if (last) break;
    }
    return { picture, pictureTall };
  }
  function layOut(eye: Vector3, line: Skyline): Layout {
    const t0 = performance.now();
    const top = (az: number, half: number) => line.top(yawOfAz(az), half * DEG) / DEG;   // the skyline, degrees
    const hAz = azOf(fwYaw);
    // the moon: up and to the side where the city is lower
    const side = (sg: number) => top(hAz + sg * LAYOUT.moon.side, 12.5);
    const sg = side(1) <= side(-1) ? 1 : -1;   // +1: to the right (a larger azimuth)
    const mAz = hAz + sg * LAYOUT.moon.side, mEl = LAYOUT.moon.el;
    const moon = { yaw: yawOfAz(mAz), el: mEl * DEG, dir: D(mAz, mEl), r: (sky.moon.size / 2) * DEG };
    // Taurus and Virgo side by side (Taurus on the left, as at home), k times as big: widths in degrees of sky
    const home = sky.constellations.home, k = LAYOUT.k;
    const wT = home[0].span[0] * k, wV = home[1].span[0] * k, hT = home[0].span[1] * k, hV = home[1].span[1] * k;
    // the heart under the middle of them: its foot heartOver above the skyline there
    const hk = LAYOUT.heartK, hw = sky.show.heart.home.width * hk;
    let heartEl = top(hAz, hw / 2 + 2) + LAYOUT.heartOver + hw * 0.55;
    let shift = 0, foot = 0, cons: Pose[] = [], stars: Vector3[] = [];
    const place = () => {
      foot = Math.max(heartEl + hw * 0.5 + LAYOUT.heartGap, top(hAz + shift, (wT + wV) / 2 + 4) + LAYOUT.starsOver);
      const elT = foot + hT / 2, elV = foot + hV / 2, total = wT + LAYOUT.gap + wV;
      const left = -total / 2 + shift;
      cons = [{ az: hAz + (left + wT / 2) / Math.cos(elT * DEG), el: elT, k }, { az: hAz + (left + wT + LAYOUT.gap + wV / 2) / Math.cos(elV * DEG), el: elV, k }];
      stars = sky.constellations.stars(cons.map((c) => ({ ...c, bright: LAYOUT.bright }))).flat().map(([az, el]) => D(az, el));
    };
    place();
    // clear of the moon's disc by moonGap: the figures step away from it
    for (let i = 0; i < 40 && Math.min(...stars.map((d) => angle(d, moon.dir))) - moon.r < LAYOUT.moonGap * DEG; i++) { shift -= sg; place(); }
    const heart = { az: hAz + shift / Math.cos(heartEl * DEG), el: heartEl, k: hk, dir: D(hAz + shift, heartEl), r: (hw / 2 + 1) * DEG };
    heart.dir = D(heart.az, heart.el);
    const hi = Math.max(...stars.map(elOf));
    // the view: everything from the heart's foot to the figures' top in the frame, the skyline low in it
    const P = camera.getProjectionMatrix().m, tanV = 1 / P[5], tanH = 1 / P[0], vfov = 2 * Math.atan(tanV);
    const pitch = Math.min(((heartEl - hw / 2) * DEG + Math.max(hi, moon.el)) / 2, line.top(fwYaw, 30 * DEG) + vfov / 2 - 3 * DEG);
    const { picture, pictureTall } = fitPicture(line, moon, stars, pitch);
    return { eye: eye.clone(), skyline: line, moon, cons, stars, heart, picture, pictureTall, pitch, ms: line.ms + performance.now() - t0 };
  }

  // ------------------------------------------------------------ the stargazer's fireworks
  let othersFrom = 0;   // the sky clock when its other shells stopped going up
  let heartHush: number | null = null;   // ... and the heart (for the portrait)
  const show = createSkyShow(scene, view, {
    shellOk(d, R, droop, pic) {
      if (!lay) return false;
      const el = elOf(d), y = yawOf(d), top = lay.skyline.top(y, R / Math.max(0.2, Math.cos(el)) + DEG);
      if (el - R < top + LAYOUT.shellClear * DEG || el - R - droop < top + LAYOUT.sparksOver * DEG) return false;   // all of it over the city
      if (el < lay.skyline.top(y, 2 * DEG) + LAYOUT.shellsOver * DEG) return false;
      if (angle(d, lay.moon.dir) - R - lay.moon.r < LAYOUT.moonGap * DEG) return false;
      if (lay.stars.some((s) => angle(d, s) < R + LAYOUT.starGap * DEG)) return false;
      if (angle(d, lay.heart.dir) < R + lay.heart.r + LAYOUT.starGap * DEG) return false;
      if (pic && angle(d, pic) < R + (lay.pictureTall / 2) * 1.3 * DEG) return false;
      return true;
    },
    picture: () => ({ dir: lay!.picture, tall: lay!.pictureTall }),
    hushSky() {
      const now = sky.show.clock;
      heartHush = now; sky.show.hush("heart", now);
      return Math.max(sky.show.clearAt("heart", now), sky.show.clearAt("others", othersFrom)) - now;
    },
    unhushSky() { if (heartHush !== null) { sky.show.hush("heart", heartHush, sky.show.clock); heartHush = null; } },
    skyActive: () => sky.show.active("heart", sky.show.clock) + sky.show.active("others", sky.show.clock),
  });

  // ------------------------------------------------------------ the mouse, touch, keys
  let finished = false, closed = false, gazed = 0, pitchTo: number | null = null, turned = false;
  const ready = () => player.gaze > 0.9;
  const turn = (dx: number, dy: number) => { if (ready()) { turned = true; turnBy(-dx * VIEW.sens, -dy * VIEW.sens); } };   // right turns right, up looks up
  const look = opts.look;
  look?.capture({ move: turn, escape: () => close() });   // Esc (the browser letting go of the lock): up from the bench
  // touch screens: a drag turns the view
  let touchAt: [number, number] | null = null;
  const onPointer = (e: PointerEvent) => {
    if (e.pointerType !== "touch") return;
    if (e.type === "pointerdown") touchAt = [e.clientX, e.clientY];
    else if (e.type === "pointerup" || e.type === "pointercancel") touchAt = null;
    else if (touchAt) { turn((e.clientX - touchAt[0]) * 1.6, (e.clientY - touchAt[1]) * 1.6); touchAt = [e.clientX, e.clientY]; }
  };
  for (const k of ["pointerdown", "pointermove", "pointerup", "pointercancel"] as const) addEventListener(k, onPointer);
  const onKey = (e: KeyboardEvent) => {
    if (e.code === "Escape" || (MOVE_KEYS.has(e.code) && ready())) { e.preventDefault(); e.stopImmediatePropagation(); close(); }
  };
  addEventListener("keydown", onKey, true);

  // ------------------------------------------------------------ per frame
  const moonHome = sky.moon.home, conHome = sky.constellations.home;
  let lastW = -1;
  /** The owner's sky across: home while the camera is out, at its place over the bench's view once in (the moon faded
   *  out and back in, the figures and the heart moving and growing); home again on the way out. */
  const skyTick = () => {
    const w = player.gaze;
    if (lay && w !== lastW) {
      lastW = w;
      if (w < 0.5) sky.moon.set(moonHome.az, moonHome.el, 1 - 2 * w);
      else sky.moon.set(azOf(lay.moon.yaw), lay.moon.el / DEG, 2 * w - 1);
      const m = w * w * (3 - 2 * w), lerp = (a: number, b: number) => a + (b - a) * m;
      sky.constellations.set(w <= 0 ? [null, null] : lay.cons.map((c, i) => ({ az: lerp(conHome[i].az, c.az), el: lerp(conHome[i].el, c.el), k: lerp(1, c.k), bright: lerp(1, LAYOUT.bright) })));
      sky.show.heart.set(m, lay.heart.az, lay.heart.el, lay.heart.k);
    }
    if (closed && !player.lookingUp) {   // out and home: everything back as it was
      sky.moon.setHome();
      sky.constellations.set([null, null]);
      sky.show.heart.set(0);
      const now = sky.show.clock;
      sky.show.hush("others", othersFrom, now);
      if (heartHush !== null) sky.show.hush("heart", heartHush, now);
      scene.onBeforeRenderObservable.removeCallback(skyTick);
    }
  };
  const tick = () => {
    const on = ready(), dt = Math.min(0.05, engine.getDeltaTime() / 1000);
    // sat and the camera starting in: measure the skyline from the eyes, a few ms a frame, then lay the sky out
    if (!lay && !measuring && player.gaze > 0 && player.eye) { measuringEye = player.eye.clone(); measuring = skylineSteps(scene, measuringEye); }
    let line: Skyline | null = null;
    for (const t0 = performance.now(); measuring && !line && performance.now() - t0 < LAYOUT.sliceMs;) {
      const r = measuring.next();
      if (r.done) { line = r.value; measuring = null; }
    }
    if (line) {
      lay = layOut(measuringEye, line);
      pitchTo = lay.pitch;
      othersFrom = sky.show.clock; sky.show.hush("others", othersFrom);   // sky.ts's low shells rest while seated
    }
    // the view eases to the laid-out pitch (unless the player has already turned it)
    if (pitchTo !== null && !turned) {
      const d = pitchTo - view.pitch;
      if (Math.abs(d) < 0.0005) { view.pitch = pitchTo; pitchTo = null; } else turnBy(0, d * Math.min(1, dt * 4));
    }
    dlg.classList.toggle("wait", !on);
    show.update(on && !!lay);
    if (on && !finished && (gazed += dt) >= GAZE_DONE) {
      finished = true;
      hooks.onFinish({ score: 100 });
    }
  };
  scene.onBeforeRenderObservable.add(tick);
  scene.onBeforeRenderObservable.add(skyTick);

  function close() {
    if (closed) return;
    closed = true;
    look?.capture(null);
    scene.onBeforeRenderObservable.removeCallback(tick);
    show.dispose();
    removeEventListener("keydown", onKey, true);
    for (const k of ["pointerdown", "pointermove", "pointerup", "pointercancel"] as const) removeEventListener(k, onPointer);
    dlg.close(); dlg.remove(); style.remove();
    hooks.onClose(finished);
  }

  return {
    close, view,
    /** For tests: the fireworks' direction, the limits, whether it has counted, the lock, the sky's layout (angles in
     *  degrees, yaw as the player's), the fireworks show. */
    get probe() {
      const D = 1 / DEG, l = lay;
      return {
        fwYaw: fwYaw * D, finished, limits: { yaw: VIEW.yaw * D, pitch: [VIEW.pitchMin * D, VIEW.pitchMax * D] }, locked: opts.look?.locked ?? false,
        view: [view.yaw * D, view.pitch * D],
        layout: l && {
          ms: l.ms, skylineMs: l.skyline.ms, verts: l.skyline.verts, eye: [l.eye.x, l.eye.y, l.eye.z],
          skylineTop: l.skyline.top(fwYaw, 45 * DEG) * D,
          moon: { yaw: l.moon.yaw * D, az: azOf(l.moon.yaw), el: l.moon.el * D, r: l.moon.r * D, home: sky.moon.home, now: { ...sky.moon.pose } },
          stars: l.stars.map((d) => ({ yaw: yawOf(d) * D, el: elOf(d) * D, overSkyline: (elOf(d) - l.skyline.top(yawOf(d), 1.5 * DEG)) * D, fromMoonDisc: (angle(d, l.moon.dir) - l.moon.r) * D, dir: [d.x, d.y, d.z] })),
          picture: { tall: l.pictureTall, box: artBox, figureTall: artBox ? 2 * Math.atan(Math.tan((l.pictureTall / 2) * DEG) * (artBox.y1 - artBox.y0)) * D : null, yaw: yawOf(l.picture) * D, el: elOf(l.picture) * D, fromMoonDisc: (angle(l.picture, l.moon.dir) - l.moon.r) * D - (l.pictureTall / 2) * Math.SQRT2, fromStars: Math.min(...l.stars.map((s) => angle(s, l.picture))) * D, dir: [l.picture.x, l.picture.y, l.picture.z] },
          pitch: l.pitch * D,
          constellations: sky.constellations.home.map((h, i) => ({ name: ["taurus", "virgo"][i], home: { az: h.az, el: h.el, span: h.span }, now: { az: l.cons[i].az, el: l.cons[i].el, k: l.cons[i].k, span: [h.span[0] * l.cons[i].k, h.span[1] * l.cons[i].k] } })),
          heart: { home: sky.show.heart.home, now: { az: l.heart.az, el: l.heart.el, k: l.heart.k, width: sky.show.heart.home.width * l.heart.k }, dir: [l.heart.dir.x, l.heart.dir.y, l.heart.dir.z], r: l.heart.r * D },
          othersHushedFrom: othersFrom, heartHush,
          profile: Array.from({ length: 31 }, (_, i) => { const y = fwYaw + (i - 15) * 4 * DEG; return [+(wrap(y - fwYaw) * D).toFixed(0), +(l.skyline.top(y, 2 * DEG) * D).toFixed(1)]; }),
        },
        show: show.probe,
      };
    },
    /** For tests: turn the view by mouse pixels, as the captured lock would. */
    testTurn(dx: number, dy: number) { turn(dx, dy); },
    /** For tests: the show (launch the picture, freeze its timeline). */
    show,
    /** For tests: angles of a direction against the layout. */
    sky: () => lay && { top: (yaw: number, half: number) => lay!.skyline.top(yaw * DEG, half * DEG) / DEG },
  };
}
