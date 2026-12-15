// A13 stargazing on the hill, in first person: the player sits on the hill's stone bench, the camera comes in to their
// eyes (player.lookUp) facing where the fireworks burst over the river, and the mouse (or a drag on touch screens) looks
// round the sky (the field's pointer lock, captured for this: world/pointerLock.ts). Nothing to do but look: Esc, or a
// move key (W A S D / arrows), stands the player up and they walk on.
import type { Scene } from "@babylonjs/core/scene";
import type { Player } from "../world/player";
import type { Sky } from "../world/sky";
import type { LookCapture } from "../world/pointerLock";
import type { GameHooks } from "./games.ts";

/** The field's pointer lock, as the stargazing uses it (game.js passes createLookLock's). */
export interface StarLook { capture(c: LookCapture | null): void; readonly locked: boolean }

const DEG = Math.PI / 180;
/** The view: yaw ±70° about the fireworks, pitch 5–75° up; radians per pixel of mouse. */
const VIEW = { yaw: 70 * DEG, pitchMin: 5 * DEG, pitchMax: 75 * DEG, sens: 0.0024 };
/** Seconds of looking up before it counts as done (the stamp and Ánh sao bạc). */
const GAZE_DONE = 4;
const MOVE_KEYS = new Set(["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]);

const css = `
dialog.fest-stargaze{position:fixed;inset:0;width:100vw;height:100vh;max-width:none;max-height:none;margin:0;padding:0;border:0;background:transparent;color:#f4ead2;font:13px Inter,sans-serif;pointer-events:none;z-index:20;overflow:hidden}
dialog.fest-stargaze[open]{display:block}
.fest-stargaze .bottom{position:absolute;left:0;right:0;bottom:0;padding:40px 16px 16px;text-align:center;background:linear-gradient(to top,rgba(4,6,16,.5),rgba(4,6,16,0));transition:opacity .6s}
.fest-stargaze.wait .bottom{opacity:0}
.fest-stargaze p{margin:0 auto;max-width:min(640px,92vw);color:#e6dcc0;text-shadow:0 1px 3px #000,0 0 10px rgba(0,0,0,.9)}
`;

export function openStargaze(scene: Scene, player: Player, hooks: GameHooks,
  opts: { fireworks: Sky["fireworks"]; look: StarLook | null }) {
  const engine = scene.getEngine();
  // first toward the fireworks, tilted up between the bursts and the high sky
  const fw = opts.fireworks, top = fw.at.add(fw.up.scale(fw.top));
  const fwYaw = Math.atan2(fw.at.x, fw.at.z), topEl = Math.atan2(top.y, Math.hypot(top.x, top.z));
  const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
  /** The view the player looks along (player.lookUp reads it every frame). */
  const view = { yaw: fwYaw, pitch: topEl + 8 * DEG };
  const turnBy = (dyaw: number, dpitch: number) => {
    view.yaw = fwYaw + Math.max(-VIEW.yaw, Math.min(VIEW.yaw, wrap(view.yaw - fwYaw) + dyaw));
    view.pitch = Math.max(VIEW.pitchMin, Math.min(VIEW.pitchMax, view.pitch + dpitch));
  };
  turnBy(0, 0);

  // one line of help at the bottom, faded in once the player has sat and looked up
  const style = document.createElement("style"); style.textContent = css; document.head.appendChild(style);
  const dlg = document.createElement("dialog"); dlg.id = "fest-stars"; dlg.className = "fest-stargaze wait";
  const bottom = document.createElement("div"); bottom.className = "bottom";
  const help = document.createElement("p"); help.textContent = "Rê chuột để nhìn quanh trời sao · W A S D hoặc Esc để đứng dậy";
  bottom.appendChild(help); dlg.appendChild(bottom);
  document.body.appendChild(dlg);
  dlg.show();   // not modal: the canvas keeps the pointer lock and its mouse

  let finished = false, closed = false, gazed = 0;
  const ready = () => player.gaze > 0.9;
  const turn = (dx: number, dy: number) => { if (ready()) turnBy(-dx * VIEW.sens, -dy * VIEW.sens); };   // right turns right, up looks up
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

  const tick = () => {
    const on = ready();
    dlg.classList.toggle("wait", !on);
    if (on && !finished && (gazed += Math.min(0.05, engine.getDeltaTime() / 1000)) >= GAZE_DONE) {
      finished = true;
      hooks.onFinish({ score: 100 });
    }
  };
  scene.onBeforeRenderObservable.add(tick);

  function close() {
    if (closed) return;
    closed = true;
    look?.capture(null);
    scene.onBeforeRenderObservable.removeCallback(tick);
    removeEventListener("keydown", onKey, true);
    for (const k of ["pointerdown", "pointermove", "pointerup", "pointercancel"] as const) removeEventListener(k, onPointer);
    dlg.close(); dlg.remove(); style.remove();
    hooks.onClose(finished);
  }

  return {
    close, view,
    /** For tests: the fireworks' direction, the limits, whether it has counted, the lock. */
    get probe() {
      return { fwYaw, topEl, finished, limits: { yaw: VIEW.yaw, pitch: [VIEW.pitchMin, VIEW.pitchMax] }, locked: opts.look?.locked ?? false };
    },
    /** For tests: turn the view by mouse pixels, as the captured lock would. */
    testTurn(dx: number, dy: number) { turn(dx, dy); },
  };
}
