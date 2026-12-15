// Mouse look on the field: the pointer is locked to the canvas (Pointer Lock API), so moving the mouse turns the camera
// without dragging. The turning itself is Babylon's: the ArcRotateCamera's pointer input reads movementX/Y while
// engine.isPointerLock, with the camera's own angularSensibility and beta limits (the same feel as a drag); the wheel
// still zooms. Esc lets go of the lock (the browser does that itself and keeps the key) and opens the menu.
//
// Only on the field, only with a mouse (never on touch screens), never while something on screen needs the cursor (a
// dialog, the menu or another panel): the lock is let go when one opens, and the next click on the canvas takes it again.
// Browsers grant the lock only inside a user gesture, so it is asked for in click handlers: entering the field from a
// menu button or the studio's window (game.js), a click on the canvas, closing the menu with its ✕.

export type LookState = "off" | "free" | "locked";

/** An activity that takes the mouse for itself (A13, the first-person sky on the hill): while it holds the capture the
 *  lock is kept (or asked for) even with its own dialog open, the mouse's movement goes to move() (with the lock, or
 *  dragged without it), and the browser letting go of the lock (Esc) is its escape(), not the menu. */
export interface LookCapture { move(dx: number, dy: number): void; escape(): void }

interface LockTarget extends EventTarget { requestPointerLock(): unknown }
interface LockDoc extends EventTarget { readonly pointerLockElement: unknown; exitPointerLock(): void }
interface Moved { movementX?: number; movementY?: number; buttons?: number }

export interface LookLockOpts {
  canvas: LockTarget;
  doc: LockDoc;
  /** Where Esc is listened for (capture phase: register before the festival's own Esc handler). */
  win: EventTarget;
  /** false on touch screens: never lock (Esc still opens the menu). */
  enabled: boolean;
  /** The field is the room on show (not loading, not leaving). */
  active(): boolean;
  /** Something on screen needs the cursor: a dialog, the menu or another panel. */
  blocked(): boolean;
  /** Esc belongs to someone else here (the festival's run to cancel). */
  takesEsc(): boolean;
  /** The player let go of the lock (Esc), or pressed Esc with nothing else to close: open the menu. */
  onEscape(): void;
  /** For the hint: off (not on the field, or a panel is open), free (click to look) or locked. */
  onState?(s: LookState): void;
  /** Per-frame scheduler for the watch (requestAnimationFrame); tests call update() themselves. */
  raf?: ((cb: () => void) => unknown) | null;
  now?: () => number;
}

/** After the browser lets go of the lock on Esc, a late Esc keydown (some browsers deliver it) must not close the menu. */
const ESC_GRACE_MS = 150;

export function createLookLock(o: LookLockOpts) {
  const now = o.now ?? (() => performance.now());
  const raf = o.raf === undefined ? (globalThis.requestAnimationFrame?.bind(globalThis) ?? null) : o.raf;
  let ours = false;            // the next unlock is ours (a panel opened, the room changes): no menu
  let held = false;            // the lock as last seen in pointerlockchange
  let escAt = -Infinity;
  let state: LookState | null = null;
  let stopped = false;
  let cap: LookCapture | null = null;

  const locked = () => o.doc.pointerLockElement === o.canvas;

  /** Ask for the lock (call inside a user gesture). Nothing on touch screens or while a panel needs the cursor. */
  function lock(): boolean {
    if (!o.enabled || locked() || (o.blocked() && !cap)) return false;
    try {
      const p = o.canvas.requestPointerLock() as Promise<void> | undefined;
      // refused (no gesture, too soon after Esc, headless): the next canvas click asks again
      if (p && typeof p.catch === "function") p.catch(() => {});
    } catch { return false; }
    return true;
  }
  /** Let go of the lock without opening the menu (a panel opens, the room changes). */
  function release() {
    if (!locked()) return;
    ours = true;
    o.doc.exitPointerLock();
  }

  function update() {
    if (locked() && o.blocked() && !cap) release();
    const s: LookState = !o.enabled || !o.active() || o.blocked() || cap ? "off" : locked() ? "locked" : "free";
    if (s !== state) { state = s; o.onState?.(s); }
  }

  const onChange = () => {
    const now_ = locked();
    if (held && !now_) {
      const mine = ours;
      ours = false;
      // lost on Esc (or the window losing focus): the capturing activity's escape, else the menu, as a game's pause
      if (!mine && cap) { escAt = now(); cap.escape(); }
      else if (!mine && o.active() && !o.blocked()) { escAt = now(); o.onEscape(); }
    }
    if (now_) ours = false;
    held = now_;
    update();
  };
  /** Look around again (a click on the canvas, the menu closed with its ✕): only on the field. */
  const resume = () => (o.active() ? lock() : false);
  const onClick = (e: Event) => {
    if ((e as PointerEvent).pointerType === "touch") return;
    resume();
  };
  const onKey = (e: Event) => {
    const k = e as KeyboardEvent;
    if (k.key !== "Escape" && k.code !== "Escape") return;
    const swallow = () => { k.preventDefault(); k.stopImmediatePropagation(); };
    // the browser's own Esc: it let go of the lock and the menu is (being) opened
    if (now() - escAt < ESC_GRACE_MS) { swallow(); return; }
    // an Esc keydown that reaches the page with the lock still held (some browsers, automation): the capturing
    // activity's escape, once; otherwise as the browser's
    if (locked() && cap) { swallow(); const c = cap; escAt = now(); release(); c.escape(); return; }
    if (locked()) { swallow(); return; }
    // Esc that closes something (a dialog, the menu, a festival panel) or cancels a festival run stays theirs
    if (!o.active() || o.blocked() || o.takesEsc()) return;
    swallow();
    o.onEscape();
  };

  const onMove = (e: Event) => {
    const m = e as Moved;
    if (cap && (locked() || (m.buttons ?? 0) & 1)) cap.move(m.movementX ?? 0, m.movementY ?? 0);
  };
  o.doc.addEventListener("pointerlockchange", onChange);
  o.doc.addEventListener("mousemove", onMove);
  o.canvas.addEventListener("click", onClick);
  o.win.addEventListener("keydown", onKey, true);
  const loop = () => { if (stopped) return; update(); raf!(loop); };
  if (raf) raf(loop);

  return {
    lock, release, resume, update,
    /** Take the mouse for an activity (asks for the lock: call inside a user gesture), or give it back (null). */
    capture(c: LookCapture | null) { cap = c; if (c) lock(); update(); },
    get captured() { return !!cap; },
    get locked() { return locked(); },
    get state() { return state ?? "off"; },
    dispose() {
      stopped = true;
      release();
      o.doc.removeEventListener("pointerlockchange", onChange);
      o.doc.removeEventListener("mousemove", onMove);
      o.canvas.removeEventListener("click", onClick);
      o.win.removeEventListener("keydown", onKey, true);
    },
  };
}
export type LookLock = ReturnType<typeof createLookLock>;

const HINT_CSS = `
.look-hint{position:fixed;left:50%;bottom:calc(max(12px,env(safe-area-inset-bottom)) + 128px);transform:translateX(-50%);z-index:6;padding:4px 12px;border-radius:99px;background:rgba(11,13,18,.62);color:var(--muted,#9aa3b5);font-size:11.5px;pointer-events:none;white-space:nowrap;transition:opacity .4s,bottom .4s}
.look-hint b{color:var(--accent,#ffb547);font-weight:600}
.look-hint.locked{opacity:.7}
body:has(.walk-help:not(.gone)) .look-hint{bottom:calc(max(12px,env(safe-area-inset-bottom)) + 162px)}
@media (max-width:900px){.look-hint{bottom:calc(max(12px,env(safe-area-inset-bottom)) + 178px)}body:has(.walk-help:not(.gone)) .look-hint{bottom:calc(max(12px,env(safe-area-inset-bottom)) + 212px)}}
`;

/** A small line by the walking keys (above them while they show, in their place once they fade): how to look around
 *  and how to get the menu. Hidden off the field, on touch screens and while a panel or dialog is open. */
export function createLookHint(doc: Document = document) {
  const style = doc.createElement("style");
  style.textContent = HINT_CSS;
  doc.head.appendChild(style);
  const el = doc.createElement("div");
  el.className = "look-hint";
  el.setAttribute("aria-hidden", "true");
  el.hidden = true;
  doc.body.appendChild(el);
  return {
    el,
    set(s: LookState) {
      el.hidden = s === "off";
      el.classList.toggle("locked", s === "locked");
      if (s === "locked") el.innerHTML = "Mouse to look around · <b>Esc</b> back to studio";
      else if (s === "free") el.innerHTML = "<b>Click</b> to look around · <b>Esc</b> back to studio";
    },
  };
}
