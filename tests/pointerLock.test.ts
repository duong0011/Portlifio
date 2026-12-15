// Mouse look on the field (src/world/pointerLock.ts): when the lock is asked for and let go, and Esc → menu.
// The Pointer Lock API is mocked: requestPointerLock / exitPointerLock flip doc.pointerLockElement and fire pointerlockchange.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createLookLock, type LookLockOpts, type LookState } from "../src/world/pointerLock.ts";

class Key extends Event {
  key: string; code: string;
  constructor(key: string) { super("keydown", { cancelable: true }); this.key = key; this.code = key; }
}
class Click extends Event {
  pointerType: string;
  constructor(pointerType = "mouse") { super("click"); this.pointerType = pointerType; }
}

function rig(over: Partial<LookLockOpts> = {}) {
  const env = { active: true, blocked: false, takesEsc: false, grant: true, menus: 0, requests: 0, exits: 0, states: [] as LookState[], t: 0 };
  const doc = Object.assign(new EventTarget(), {
    pointerLockElement: null as unknown,
    exitPointerLock() { env.exits++; doc.pointerLockElement = null; doc.dispatchEvent(new Event("pointerlockchange")); },
  });
  const canvas = Object.assign(new EventTarget(), {
    requestPointerLock() {
      env.requests++;
      if (!env.grant) return Promise.reject(new Error("refused"));
      doc.pointerLockElement = canvas; doc.dispatchEvent(new Event("pointerlockchange"));
      return Promise.resolve();
    },
  });
  const win = new EventTarget();
  const look = createLookLock({
    canvas, doc, win, enabled: true, raf: null, now: () => env.t,
    active: () => env.active, blocked: () => env.blocked, takesEsc: () => env.takesEsc,
    onEscape: () => { env.menus++; env.blocked = true; },   // the menu opens: it needs the cursor
    onState: (s) => env.states.push(s),
    ...over,
  });
  /** The browser lets go of the lock on Esc (the key itself is kept). */
  const browserEsc = () => { doc.pointerLockElement = null; doc.dispatchEvent(new Event("pointerlockchange")); };
  /** An Esc keydown that reaches the page; true if someone after the lock's handler would see it. */
  const press = (key = "Escape") => { let reached = false; const after = () => { reached = true; }; win.addEventListener("keydown", after); const e = new Key(key); win.dispatchEvent(e); win.removeEventListener("keydown", after); return reached; };
  return { env, doc, canvas, win, look, browserEsc, press };
}

test("a click on the canvas locks on the field, not elsewhere, not on touch, not under a panel", () => {
  const r = rig();
  r.env.active = false; r.canvas.dispatchEvent(new Click());
  assert.equal(r.env.requests, 0, "studio / arcade: no lock");
  r.env.active = true; r.canvas.dispatchEvent(new Click("touch"));
  assert.equal(r.env.requests, 0, "touch: no lock");
  r.env.blocked = true; r.canvas.dispatchEvent(new Click());
  assert.equal(r.env.requests, 0, "a dialog or panel open: no lock");
  r.env.blocked = false; r.canvas.dispatchEvent(new Click());
  assert.equal(r.env.requests, 1); assert.ok(r.look.locked);
  r.canvas.dispatchEvent(new Click());
  assert.equal(r.env.requests, 1, "already locked: not asked again");
  r.look.update(); assert.equal(r.look.state, "locked");
});

test("disabled (touch screen): never locks, Esc still opens the menu", () => {
  const r = rig({ enabled: false });
  r.canvas.dispatchEvent(new Click()); assert.equal(r.env.requests, 0);
  assert.equal(r.look.lock(), false);
  r.look.update(); assert.equal(r.look.state, "off");
  assert.equal(r.press(), false); assert.equal(r.env.menus, 1);
});

test("refused lock (no gesture / headless): no throw, the next click asks again", async () => {
  const r = rig();
  r.env.grant = false;
  r.canvas.dispatchEvent(new Click());
  await new Promise((res) => setTimeout(res, 0));   // the rejected promise is caught
  assert.equal(r.look.locked, false);
  r.look.update(); assert.equal(r.look.state, "free");
  r.env.grant = true; r.canvas.dispatchEvent(new Click());
  assert.equal(r.env.requests, 2); assert.ok(r.look.locked);
});

test("Esc while locked: the browser lets go, the menu opens once; a late Esc keydown does not close it", () => {
  const r = rig();
  r.canvas.dispatchEvent(new Click());
  r.browserEsc();
  assert.equal(r.env.menus, 1);
  r.env.t += 50;
  assert.equal(r.press(), false, "the late keydown is swallowed (game.js would close the menu)");
  assert.equal(r.env.menus, 1);
  r.env.t += 1000;
  assert.equal(r.press(), true, "later Esc with the menu open goes on to game.js, which closes it");
});

test("Esc keydown while still locked (browsers that deliver it) is swallowed; the unlock opens the menu", () => {
  const r = rig();
  r.canvas.dispatchEvent(new Click());
  assert.equal(r.press(), false);
  assert.equal(r.env.menus, 0);
  r.browserEsc();
  assert.equal(r.env.menus, 1);
});

test("a panel or dialog opening lets go of the lock without opening the menu; a click after it closes locks again", () => {
  const r = rig();
  r.canvas.dispatchEvent(new Click());
  r.env.blocked = true; r.look.update();
  assert.equal(r.look.locked, false); assert.equal(r.env.exits, 1); assert.equal(r.env.menus, 0);
  assert.equal(r.look.state, "off");
  r.env.blocked = false; r.look.update(); assert.equal(r.look.state, "free");
  r.canvas.dispatchEvent(new Click()); assert.ok(r.look.locked);
});

test("leaving the field (release) does not open the menu; losing the lock off the field neither", () => {
  const r = rig();
  r.canvas.dispatchEvent(new Click());
  r.look.release();
  assert.equal(r.env.menus, 0); assert.equal(r.look.locked, false);
  // the lock taken in the click that goes to the field, lost on Esc while it loads
  r.env.active = false; r.look.lock(); assert.ok(r.look.locked);
  r.browserEsc(); assert.equal(r.env.menus, 0);
});

test("Esc unlocked: opens the menu only when nothing else takes it", () => {
  const r = rig();
  assert.equal(r.press(), false); assert.equal(r.env.menus, 1, "nothing open: the menu");
  r.env.t += 1000;
  assert.equal(r.press(), true, "the menu open: game.js closes it"); assert.equal(r.env.menus, 1);
  r.env.blocked = false; r.env.takesEsc = true;
  assert.equal(r.press(), true, "a festival run / panel: the festival's Esc"); assert.equal(r.env.menus, 1);
  r.env.takesEsc = false; r.env.active = false;
  assert.equal(r.press(), true, "studio / arcade: unchanged"); assert.equal(r.env.menus, 1);
  r.env.active = true;
  assert.equal(r.press("KeyE"), true, "other keys pass");
});

test("resume (the menu's ✕) locks only on the field; state goes off / free / locked for the hint", () => {
  const r = rig();
  r.env.active = false; assert.equal(r.look.resume(), false); r.look.update();
  r.env.active = true; r.look.update();
  assert.equal(r.look.resume(), true); r.look.update();
  assert.deepEqual(r.env.states, ["off", "free", "locked"]);
  r.look.dispose();
  assert.equal(r.look.locked, false); assert.equal(r.env.menus, 0, "dispose lets go quietly");
});

test("an activity's capture (A13's first-person sky): the lock stays under its dialog, it gets the mouse, Esc is its own", () => {
  const r = rig();
  const got = { moves: [] as [number, number][], escapes: 0 };
  class Move extends Event {
    movementX: number; movementY: number; buttons: number;
    constructor(dx: number, dy: number, buttons = 0) { super("mousemove"); this.movementX = dx; this.movementY = dy; this.buttons = buttons; }
  }
  const cap = { move: (dx: number, dy: number) => got.moves.push([dx, dy]), escape: () => { got.escapes++; } };
  r.env.blocked = true;                       // its dialog is open
  r.look.capture(cap);
  assert.ok(r.look.locked, "asked for and held despite the dialog"); r.look.update();
  assert.ok(r.look.locked); assert.equal(r.look.state, "off", "no field hint over the activity");
  r.doc.dispatchEvent(new Move(12, -3));
  assert.deepEqual(got.moves, [[12, -3]]);
  r.browserEsc();
  assert.equal(got.escapes, 1); assert.equal(r.env.menus, 0, "Esc ends the activity, not the field");
  assert.equal(r.press(), false, "the late Esc keydown is swallowed");
  r.doc.dispatchEvent(new Move(5, 5));          // unlocked: only a drag turns the view
  r.doc.dispatchEvent(new Move(4, 1, 1));
  assert.deepEqual(got.moves, [[12, -3], [4, 1]]);
  r.look.capture(null); r.env.blocked = false;
  r.doc.dispatchEvent(new Move(9, 9, 1));
  assert.equal(got.moves.length, 2, "given back: no more moves");
  r.canvas.dispatchEvent(new Click()); assert.ok(r.look.locked, "the field's own look again");
});

test("capture: an Esc keydown that arrives with the lock still held ends the activity once, not the field", () => {
  const r = rig();
  let escapes = 0;
  r.look.capture({ move() {}, escape: () => { escapes++; } });
  assert.ok(r.look.locked);
  assert.equal(r.press(), false, "swallowed");
  assert.equal(escapes, 1); assert.equal(r.env.menus, 0); assert.equal(r.look.locked, false);
  assert.equal(r.press(), false, "a repeat within the grace: swallowed, nothing more");
  assert.equal(escapes, 1);
});
