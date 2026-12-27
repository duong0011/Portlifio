// The dialogs of the activities after the slice (GDD v2 phases 3–4), on one shell: a modal <dialog> with a title, a line
// of help, a canvas (or a panel), a status bar and an end row (Chơi lại / Xong). ✕ or Esc before the end cancels the run.
// The dialog blocks the player's keys (player.ts skips input while a dialog is open). A11's lion drum is the exception to the
// shell: a slim non-modal strip over the live field (openDrum). Every game can be played with the
// pointer and with the keyboard; the drag games trace themselves while Space is held (an alternative to dragging).
// A04 ring toss · A11 lion drum · A08 bánh chưng · A09 the scholar's word · A06 lô tô · A15 flowers (A13's stars are in 3D: stargaze.ts),
// and the 14/14 postcard. Rules live in rules.ts and kits.ts.
import { dragKit, throwKit, type P2 } from "./kits.ts";
import { sfx } from "../game/sound.js";
import { DISPLAY, DUSK, backdrop, blossom, bottle, gauge, hoop, note, plate, varnish, words } from "../game/dusk.ts";
import { paint, pen, smooth, typeReady } from "../game/inkwork.ts";
import { branch, bud, chalkGuide, drawLantern2D, flowerBasket, inkstone, letterSlip, strokes, vase, wrapFolds, wrapLayer, wrapMat, wrapParcel, writingBrush, writtenWord } from "./crafts.ts";
import {
  BRANCH_SPOTS, FLOWERS, LOTO, RING_PEGS, RINGS, WORDS, WRAP_NAME, WRAP_ORDER, WRAP_SQUARE, WRAP_TIES, brushGuide,
  ARROWS, DRUM, comboScore, danceDone, danceKey, danceRow, danceState, danceStrike, danceUpdate, drumBeat, drumMeasureLen,
  DANCE_WINDOW, lotoCall, lotoKinh, lotoMark, lotoRound, lotoScore, lotoState, placeBlossom, ringLanding, ringScoreAt,
  ringWobble, wrapAdd, wrapNext, wrapState, type Arrow, type DanceJudge, type WrapItem,
} from "./rules.ts";
import type { LanternState } from "./save.ts";

export interface GameResult { score?: number; choice?: string }
export interface GameHooks { onFinish(r: GameResult): void; onReplay?(): void; onClose(finished: boolean): void }
export interface GameOpts {
  assist?: boolean; best?: number | null; goldAt?: number;
  /** A11: each judged move (the lion can answer it). */ onMove?(j: DanceJudge): void;
  /** A11: each strike of the drum with its judgement (null: not in a window), each arrow key, each beat of the
   *  metronome (from 0, the count-in's first). */
  onStrike?(j: DanceJudge | null): void; onKey?(a: Arrow): void; onBeat?(n: number): void;
  /** A11: the song waits (the strip up, "Sticks up…") until begin() is called (the player has the sticks in hand). */
  hold?: boolean;
}

// the layout; the look (the framed board, the title's name plate, the chunky buttons, the lô tô tiles) is the game's UI kit
// (src/game/ui.css)
const css = `
dialog.fest-game{width:min(480px,94vw)}
.fest-game canvas{display:block;width:100%;height:auto;touch-action:none;outline:none;background:#2b2f40}
.fest-game .bar{display:flex;justify-content:space-between;gap:8px;min-height:18px}
.fest-game .row{display:flex;flex-wrap:wrap;justify-content:center}
.fest-game .row[hidden],.fest-game .bar[hidden]{display:none}
.fest-game .card{display:grid;grid-template-columns:repeat(5,1fr)}
.fest-game .card button.shake{animation:festShake .25s}
@keyframes festShake{25%{transform:translateX(-3px)}75%{transform:translateX(3px)}}
.fest-game .caller{display:flex;align-items:center;justify-content:center;gap:12px;margin:4px 0}
.fest-game .caller b{min-width:70px;text-align:center}
.fest-game .caller .line{max-width:260px}
`;
let styleRefs = 0, styleEl: HTMLStyleElement | null = null;

/** The shell every game sits in. */
function shell(id: string, title: string, help: string, hooks: GameHooks, canvas: { w: number; h: number } | null, still = false) {
  if (!styleRefs++) { styleEl = document.createElement("style"); styleEl.textContent = css; document.head.appendChild(styleEl); }
  const dlg = document.createElement("dialog"); dlg.id = id; dlg.className = "fest-game";
  const x = document.createElement("button"); x.className = "x"; x.type = "button"; x.setAttribute("aria-label", "Close"); x.textContent = "✕";
  const h = document.createElement("h3"); h.textContent = title;
  const p = document.createElement("p"); p.className = "help"; p.textContent = help;
  const body = document.createElement("div");
  dlg.append(x, h, p, body);
  let cv: HTMLCanvasElement | null = null;
  if (canvas) { cv = document.createElement("canvas"); const dpr = Math.min(devicePixelRatio || 1, 2); cv.width = canvas.w * dpr; cv.height = canvas.h * dpr; cv.getContext("2d")!.scale(dpr, dpr); cv.tabIndex = 0; cv.style.aspectRatio = `${canvas.w}/${canvas.h}`; body.appendChild(cv); }
  const bar = document.createElement("div"); bar.className = "bar";
  const status = [0, 1, 2].map(() => bar.appendChild(document.createElement("span")));
  const end = document.createElement("div"); end.className = "row"; end.hidden = true;
  dlg.append(bar, end);
  document.body.appendChild(dlg);
  let finished = false, raf = 0, last = performance.now(), frame: ((dt: number) => void) | null = null;
  const button = (parent: HTMLElement, text: string, fn: () => void, cls = "b") => { const b = document.createElement("button"); b.type = "button"; b.className = cls; b.textContent = text; b.onclick = fn; parent.appendChild(b); return b; };
  const replay = { fn: null as null | (() => void) };
  button(end, "Play again", () => { end.hidden = true; finished = false; hooks.onReplay?.(); replay.fn?.(); });
  button(end, "Done", () => dlg.close());
  x.onclick = () => dlg.close();
  dlg.addEventListener("close", () => {
    cancelAnimationFrame(raf); hooks.onClose(finished); dlg.remove();
    if (!--styleRefs) styleEl?.remove();
  });
  const loop = () => { const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000); last = now; frame?.(dt); bar.hidden = status.every((s) => !s.textContent); if (canvas && !still) varnish(cv!.getContext("2d")!, canvas.w, canvas.h); raf = requestAnimationFrame(loop); };
  return {
    dlg, body, cv, g: cv?.getContext("2d") ?? null, status, button,
    get finished() { return finished; },
    /** The game's result: recorded once; shows the end row (replay only when the game can be replayed). */
    finish(r: GameResult, canReplay = true) {
      if (finished) return;
      finished = true; hooks.onFinish(r);
      (end.firstElementChild as HTMLElement).hidden = !canReplay || !hooks.onReplay;
      end.hidden = false;
    },
    onReplay(fn: () => void) { replay.fn = fn; },
    start(fn: (dt: number) => void) { frame = fn; dlg.showModal(); (cv ?? dlg).focus(); loop(); },
    close() { dlg.close(); },
    /** Pointer position in the canvas, as fractions (0..1) of its width and height. */
    unit(e: PointerEvent): P2 { const r = cv!.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]; },
  };
}
type Shell = ReturnType<typeof shell>;

const GOLD = DUSK.gold, CREAM = DUSK.cream;
/**
 * A drag (trace) step on a canvas: pointer strokes feed the kit; holding Space traces along the guide by itself.
 * Returns the kit and the ink (stroke points) to draw.
 */
function traceInput(sh: Shell, guide: () => P2[], opts: { tol: number; assist?: boolean; need?: number }, onDone: () => void) {
  let kit = dragKit(guide(), { tol: opts.tol, assist: opts.assist, need: opts.need ?? 0.85 });
  let ink: P2[][] = [], auto = -1, active = true;
  const cv = sh.cv!;
  const check = () => { if (active && kit.complete) { active = false; kit.end(); onDone(); } };
  cv.addEventListener("pointerdown", (e) => { if (!active) return; e.preventDefault(); cv.setPointerCapture(e.pointerId); const p = sh.unit(e); ink.push([p]); kit.start(p); });
  cv.addEventListener("pointermove", (e) => { if (!active || !kit.down) return; const p = sh.unit(e); ink[ink.length - 1].push(p); kit.move(p); check(); });
  cv.addEventListener("pointerup", () => { kit.end(); check(); });
  sh.dlg.addEventListener("keydown", (e) => { if (e.code === "Space" && !e.repeat && active) { e.preventDefault(); auto = Math.max(0, auto); ink.push([]); kit.start(guide()[0]); } });
  sh.dlg.addEventListener("keyup", (e) => { if (e.code === "Space") { auto = auto >= 0 ? -2 - auto : auto; kit.end(); } });
  return {
    get kit() { return kit; }, get ink() { return ink; }, get active() { return active; },
    reset(newGuide?: boolean) { kit = dragKit(guide(), { tol: opts.tol, assist: opts.assist, need: opts.need ?? 0.85 }); ink = []; auto = -1; active = true; void newGuide; },
    /** Each frame: while Space is held the brush moves along the guide at a steady pace. */
    update(dt: number) {
      if (auto < 0 || !active) return;
      const gd = guide(), lens = [0];
      for (let i = 1; i < gd.length; i++) lens.push(lens[i - 1] + Math.hypot(gd[i][0] - gd[i - 1][0], gd[i][1] - gd[i - 1][1]));
      auto += dt * 0.45;
      const d = Math.min(auto, lens[lens.length - 1]);
      let i = 1; while (i < lens.length - 1 && lens[i] < d) i++;
      const u = (d - lens[i - 1]) / (lens[i] - lens[i - 1] || 1), p: P2 = [gd[i - 1][0] + (gd[i][0] - gd[i - 1][0]) * u, gd[i - 1][1] + (gd[i][1] - gd[i - 1][1]) * u];
      ink[ink.length - 1]?.push(p); kit.move(p); check();
    },
    /** For tests: trace the whole guide at once. */
    traceAll() { const gd = guide(); kit.start(gd[0]); for (let i = 1; i < gd.length; i++) for (let s = 1; s <= 12; s++) { const u = s / 12; kit.move([gd[i - 1][0] + (gd[i][0] - gd[i - 1][0]) * u, gd[i - 1][1] + (gd[i][1] - gd[i - 1][1]) * u]); } kit.end(); check(); },
  };
}

// ============================================================ A04 Ném vòng
export function openRings(hooks: GameHooks, opts: GameOpts) {
  const W = 420, H = 380;
  const sh = shell("fest-rings", "Ring Toss", `${matchMedia("(pointer: coarse)").matches ? "Hold your finger on the picture to build power and slide it to aim, then let go to throw" : "Move the mouse (or press ←/→) to aim. Hold the mouse button (or Space) to build power, then let go to throw"}: the more power, the farther the ring flies. ${RINGS.count} rings; bottles farther away score more. Score ${opts.goldAt ?? 90} or more for a gold rim.`, hooks, { w: W, h: H });
  const g = sh.g!, cv = sh.cv!;
  let kit = throwKit({ period: RINGS.period, assist: opts.assist }), aimX = 0, t = 0;
  let throws: { x: number; d: number; pts: number; ringer: boolean; t0: number }[] = [];
  const total = () => throws.reduce((s, r) => s + r.pts, 0);
  // the table in perspective: d 0 at the throwing line (bottom), 1 at the back
  const proj = (x: number, d: number) => { const k = 1 - 0.5 * d; return { x: W / 2 + x * 160 * k, y: H - 60 - d * 240, k }; };
  const release = () => {
    if (sh.finished || !kit.charging) return;
    const shot = kit.release()!, land = ringLanding(aimX, shot.power, ringWobble(t, opts.assist), opts.assist), s = ringScoreAt(land, opts.assist);
    throws.push({ ...land, pts: s.pts, ringer: s.ringer, t0: t });
    if (throws.length >= RINGS.count) setTimeout(() => sh.finish({ score: total() }), 600);
  };
  cv.addEventListener("pointermove", (e) => { aimX = Math.max(-1, Math.min(1, (sh.unit(e)[0] - 0.5) * 2.4)); });
  cv.addEventListener("pointerdown", (e) => { e.preventDefault(); cv.setPointerCapture(e.pointerId); aimX = Math.max(-1, Math.min(1, (sh.unit(e)[0] - 0.5) * 2.4)); if (!sh.finished && throws.length < RINGS.count) kit.press(); });
  cv.addEventListener("pointerup", release);
  sh.dlg.addEventListener("keydown", (e) => {
    if (e.code === "Space" && !e.repeat) { e.preventDefault(); if (!sh.finished && throws.length < RINGS.count) kit.press(); }
    else if (e.code === "ArrowLeft") aimX = Math.max(-1, aimX - 0.05);
    else if (e.code === "ArrowRight") aimX = Math.min(1, aimX + 0.05);
  });
  sh.dlg.addEventListener("keyup", (e) => { if (e.code === "Space") { e.preventDefault(); release(); } });
  sh.onReplay(() => { kit = throwKit({ period: RINGS.period, assist: opts.assist }); throws = []; });
  sh.start((dt) => {
    t += dt; kit.update(dt);
    backdrop(g, "rings_table", W, H);
    // bottles, back to front; a ring over one goes behind its neck and round in front
    for (const [i, p] of [...RING_PEGS.entries()].sort((u, v) => v[1].d - u[1].d)) {
      const q = proj(p.x, p.d), s = q.k, on = throws.some((r) => r.ringer && ringScoreAt(r, opts.assist).peg === i && t - r.t0 > 0.45);
      if (on) hoop(g, q.x, q.y - 20 * s, 18 * s, 7 * s, 4 * s, DUSK.ochre, "back");
      bottle(g, q.x, q.y - 4 * s, s * 1.08, [DUSK.leaf, DUSK.indigo, DUSK.son][Math.round((p.pts - 10) / 10)]);
      if (on) hoop(g, q.x, q.y - 20 * s, 18 * s, 7 * s, 4 * s, DUSK.ochre, "front");
      words(g, String(p.pts), q.x, q.y - 25 * s, Math.round(12 * s + 2), CREAM);
    }
    // rings on the table (and the one in the air)
    for (const r of throws) {
      const u = Math.min(1, (t - r.t0) / 0.45), q = proj(r.x * u, r.d * u), lift = Math.sin(Math.PI * u) * 70;
      if (r.ringer && u >= 1) continue;
      hoop(g, q.x, q.y - lift - 4, 16 * q.k, 6 * q.k, 3.6 * q.k, r.pts || u < 1 ? DUSK.ochre : DUSK.woodHi);
    }
    if (!sh.finished && throws.length < RINGS.count) {
      // aim: a chalk line from the hand
      const from = proj(aimX * 0.3, -0.12), to = proj(aimX, 0.9);
      for (let i = 0; i < 17; i++) { const u = i / 17, v = u + 0.028, x = (k: number) => from.x + (to.x - from.x) * k, y = (k: number) => from.y + (to.y - from.y) * k; pen(g, [[x(u), y(u)], [x((u + v) / 2) + 0.4, y((u + v) / 2)], [x(v), y(v)]], 3.4 * (1 - u * 0.45), CREAM, i); }
      paint(g, smooth([[from.x, from.y - 3], [from.x + 5, from.y + 3], [from.x, from.y + 7], [from.x - 5, from.y + 3]]), CREAM, { raw: true, w: 1, shade: 1.4, rim: 0 });
      note(g, kit.charging ? "Let go to throw: more power, longer flight" : "Hold to build power", W / 2, H - 42, 13);
      gauge(g, 60, H - 25, W - 120, 13, kit.power, kit.power > 0.8 ? DUSK.son : GOLD);
    } else if (sh.finished) {
      note(g, `${total()} points`, W / 2, H / 2 - 16, 32, GOLD);
      note(g, total() >= (opts.goldAt ?? 90) ? "Gold rim for the Carp frame!" : "You got the Carp frame for your lantern.", W / 2, H / 2 + 28, 15);
    }
    sh.status[0].textContent = `Score: ${total()}`; sh.status[1].textContent = `Rings: ${RINGS.count - throws.length}`;
    sh.status[2].textContent = opts.best != null ? `Best: ${Math.max(opts.best, sh.finished ? total() : 0)}` : "";
  });
  return { dialog: sh.dlg, close: sh.close, get score() { return total(); },
    testThrow(x: number, d: number) { const s = ringScoreAt({ x, d }, opts.assist); throws.push({ x, d, pts: s.pts, ringer: s.ringer, t0: t - 1 }); if (throws.length >= RINGS.count) sh.finish({ score: total() }); } };
}

// ============================================================ A11 Trống múa lân
// a brushed arrow (up; the CSS turns it): the ink, a little heavier here and there, the fill, a dry stroke of light
const ARROW_SVG = `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path class="k" d="M12.1.9C15 4 18.9 8.1 23 12.6 20.9 13.9 18.4 13.3 16.9 13.5 16.6 16.2 17.2 19.2 16.5 22.4 13.4 23 10.3 22.1 7.2 22.7 6.9 19.3 7.6 16.3 7.3 13.4 5.2 13.2 3.2 13.8.9 12.5 4.3 8.8 8.5 5.2 12.1.9Z"/><path class="f" d="M12.3 2.7C14.6 5.2 17.9 8.6 21.1 12.1 19.4 12.7 17.3 12.1 15.7 12.4 15.4 15.3 16 18.3 15.4 21.1 13.1 21.7 10.7 21 8.4 21.5 8.1 18.5 8.8 15.4 8.4 12.3 6.5 12 4.5 12.6 2.8 11.9 5.9 8.9 9.3 6.1 12.3 2.7Z"/><path class="d" d="M6.6 10.3C8.3 8.5 10 7 11.8 5.2M10.2 13.5C10.4 15.5 10 17.3 10.2 19.2"/></svg>`;
const ARROW_NAME: Record<Arrow, string> = { left: "left", up: "up", right: "right", down: "down" };
const KEY_ARROW: Record<string, Arrow> = { ArrowLeft: "left", ArrowUp: "up", ArrowRight: "right", ArrowDown: "down", KeyA: "left", KeyW: "up", KeyD: "right", KeyS: "down" };
const JUDGE_TEXT: Record<DanceJudge, string> = { perfect: "Perfect", great: "Great", cool: "Cool", bad: "Bad", miss: "Miss" };
/**
 * A11 Trống múa lân: a dance on the drum's beat (rules.ts drumMeasures). Each measure shows a row of arrows to type
 * (arrows or WASD; a wrong key empties the row), then the drum is struck (Space or the Tùng! button) as the
 * metronome's cursor crosses the gold zone on the 4th beat. Perfect / Great / Cool / Bad / Miss by the strike's timing;
 * Perfect and Great chains build the combo. No fail state: the song plays to its end (about 40 s).
 *
 * Played over the field itself, as a rhythm game's stage: no modal and no 2D stage, only a slim strip along the bottom
 * edge (the row, the beat bar, the pad, the judgement, combo, score and measure) while the festival frames the player
 * at the drum and the lion beside it in 3D (festival.ts: opts.onStrike / onKey / onBeat / onMove drive them). The strip
 * is a non-modal <dialog>: dialog[open] still blocks the player's walking keys and hides the field's bottom HUD; the
 * game's own keys are taken on the window (capture) while it is open. The result is a small card in the middle.
 */
export function openDrum(hooks: GameHooks, opts: GameOpts & { seed?: number }) {
  const touch = matchMedia("(pointer: coarse)").matches;   // a phone has the on-screen pad, not keys
  const mk = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent: HTMLElement) => { const e = document.createElement(tag); e.className = cls; parent.appendChild(e); return e; };
  const dlg = document.createElement("dialog"); dlg.id = "fest-drum"; dlg.className = "fest-drumhud dance";
  dlg.setAttribute("aria-label", "Lion Dance Drum");
  // ---------------------------------------------------------------- the strip
  const strip = mk("div", "dh-strip", dlg); strip.tabIndex = -1;
  const x = mk("button", "btn-x dh-x", strip); x.type = "button"; x.setAttribute("aria-label", "Close"); x.textContent = "✕";
  const pop = mk("div", "dance-pop", strip); pop.setAttribute("aria-live", "polite");
  mk("b", "name-tab dh-title", strip).textContent = "Lion Dance Drum";
  const head = mk("div", "dh-head", strip);
  mk("span", "dh-help", head).textContent = touch
    ? "Tap the arrows, then Boom! in the gold"
    : "Press the arrow keys (or WASD) in order · Space when the needle is on gold · Esc to leave";
  const stats = mk("span", "dh-stats", head);
  const scoreEl = mk("b", "dh-score", stats), comboEl = mk("b", "dance-combo", stats), measureEl = mk("span", "dh-measure", stats), bestEl = mk("span", "dh-best", stats);
  const main = mk("div", "dh-main", strip);
  const lane = mk("div", "dh-lane", main);
  const rowEl = mk("div", "dance-row", lane); rowEl.setAttribute("aria-label", "Row of arrows");
  const track = mk("div", "dance-track", lane); track.setAttribute("aria-hidden", "true");
  const zone = mk("i", "zone", track);
  for (let b = 0; b < DRUM.beats; b++) mk("i", "beat", track).style.left = `${(b / DRUM.beats) * 100}%`;
  const cursor = mk("b", "cursor", track);
  const pad = mk("div", "dance-pad", main);
  const keyBtns = new Map<Arrow, HTMLButtonElement>();
  const arrows = mk("div", "dh-arrows", pad);
  for (const a of ARROWS) {
    const b = mk("button", `dance-key a-${a}`, arrows); b.type = "button"; b.innerHTML = ARROW_SVG; b.setAttribute("aria-label", `Arrow ${ARROW_NAME[a]}`);
    b.addEventListener("pointerdown", (e) => { e.preventDefault(); key(a); });
    keyBtns.set(a, b);
  }
  const drumBtn = mk("button", "dance-drum", pad); drumBtn.type = "button"; drumBtn.textContent = "Boom!"; drumBtn.setAttribute("aria-label", "Hit the drum (Space)");
  drumBtn.addEventListener("pointerdown", (e) => { e.preventDefault(); strike(); });
  // ---------------------------------------------------------------- the end card
  const end = mk("div", "dialog-box framed dh-end", dlg); end.hidden = true; end.setAttribute("role", "status");
  mk("h3", "name-tab", end).textContent = "Lion Dance Drum";
  const endScore = mk("p", "dh-final", end), endLine = mk("p", "dh-reward", end), endBest = mk("p", "dh-best", end);
  const endRow = mk("div", "row", end);
  const button = (text: string, fn: () => void) => { const b = mk("button", "btn-chunky", endRow); b.type = "button"; b.textContent = text; b.onclick = fn; return b; };
  const again = button("Play again", () => { hooks.onReplay?.(); replay(); });
  button("Done", () => dlg.close());
  x.onclick = () => dlg.close();
  document.body.appendChild(dlg);

  // the hit zone: Cool's window wide, Perfect's a brighter core
  const mLen = drumMeasureLen(), beat = drumBeat(), hitAt = DRUM.hitBeat / DRUM.beats;
  const k = opts.assist ? 1.5 : 1;
  zone.style.left = `${(hitAt - (DANCE_WINDOW.cool * k) / 1000 / mLen) * 100}%`; zone.style.width = `${((2 * DANCE_WINDOW.cool * k) / 1000 / mLen) * 100}%`;
  zone.style.setProperty("--core", `${(DANCE_WINDOW.perfect / DANCE_WINDOW.cool) * 100}%`);

  let s = danceState(opts.seed ?? Math.floor(Math.random() * 1e9), opts.assist), t0 = performance.now(), lastBeat = -1;
  let rowKey = "", finished = false, raf = 0, cover = 0.25, counted = 0, held = !!opts.hold;
  const now = () => (performance.now() - t0) / 1000;
  const lastHit = () => s.measures[s.measures.length - 1].hit;
  function setPop(text: string, cls: string) {
    pop.textContent = text; pop.className = `dance-pop ${cls}`;
    void pop.offsetWidth; pop.classList.add("on");
  }
  function key(a: Arrow, t = now()) {
    if (finished || held) return;
    const r = danceKey(s, t, a);
    keyBtns.get(a)!.classList.remove("hit"); void keyBtns.get(a)!.offsetWidth; keyBtns.get(a)!.classList.add("hit");
    if (r === "wrong") { rowEl.classList.remove("wrong"); void rowEl.offsetWidth; rowEl.classList.add("wrong"); sfx("deny"); }
    else if (r) sfx("click");
    opts.onKey?.(a);
  }
  function judged(j: DanceJudge) {
    const c = comboScore(s.judges);
    setPop(j === "perfect" && c.perfects > 1 ? `Perfect ×${c.perfects}` : JUDGE_TEXT[j], j);
    opts.onMove?.(j);
  }
  function strike(t = now()) {
    if (finished || held) return;
    sfx("drum");   // at the press: the stick meets the skin 30 ms later (drummer.ts), within a frame or two
    const j = danceStrike(s, t);
    opts.onStrike?.(j);
    if (j) judged(j);
  }
  function finish() {
    if (finished) return;
    finished = true;
    const c = comboScore(s.judges);
    hooks.onFinish({ score: c.score });
    endScore.textContent = `${c.score} points`;
    endLine.textContent = `Best combo ${c.best} · You got the Lion Head frame`;
    endBest.textContent = opts.best != null ? `Best: ${Math.max(opts.best, c.score)}` : "";
    again.hidden = !hooks.onReplay;
    strip.hidden = true; end.hidden = false;
    (again.hidden ? endRow.lastElementChild as HTMLElement : again).focus();
  }
  function replay() {
    s = danceState(Math.floor(Math.random() * 1e9), opts.assist); t0 = performance.now(); lastBeat = -1; rowKey = ""; finished = false; counted = 0;
    pop.className = "dance-pop"; end.hidden = true; strip.hidden = false; strip.focus();
  }
  // the keys, on the window while the strip is up (nothing else on the page takes them meanwhile: the player is held by
  // dialog[open], the festival's E and the field's Esc are stopped here)
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const take = () => { e.preventDefault(); e.stopImmediatePropagation(); };
    if (e.code === "Escape") { take(); dlg.close(); return; }
    if (finished) return;   // the card's buttons keep Space / Enter
    const a = KEY_ARROW[e.code];
    if (a) { take(); if (!e.repeat) key(a); }
    else if (e.code === "Space" || e.code === "Enter") { take(); if (!e.repeat) strike(); }
    else if (e.code === "KeyE") take();
  };
  // Space's click on a focused button comes on keyup: not while playing (the ✕ would close the game)
  const onKeyUp = (e: KeyboardEvent) => { if (!finished && (e.code === "Space" || e.code === "Enter")) e.preventDefault(); };
  addEventListener("keydown", onKeyDown, true);
  addEventListener("keyup", onKeyUp, true);
  dlg.addEventListener("close", () => {
    cancelAnimationFrame(raf);
    removeEventListener("keydown", onKeyDown, true);
    removeEventListener("keyup", onKeyUp, true);
    hooks.onClose(finished); dlg.remove();
  });

  function paintRow(t: number) {
    const live = danceRow(s, t), i = live ? s.m : s.m - 1, m = s.measures[Math.max(0, i)];
    const state = finished ? "past" : !live ? (i >= 0 ? "past" : "wait") : s.typed >= m.arrows.length ? "ready" : "typing";
    const key_ = `${i}:${live ? s.typed : -1}:${state}`;
    if (key_ === rowKey) return;
    rowKey = key_;
    rowEl.dataset.state = state;
    if (state === "wait") { rowEl.replaceChildren(); return; }
    const lit = live ? s.typed : m.arrows.length;
    rowEl.replaceChildren(...m.arrows.map((a, n) => {
      const sp = document.createElement("span"); sp.className = `dance-arrow a-${a}${n < lit ? " lit" : ""}${n === lit && state === "typing" ? " next" : ""}`;
      sp.innerHTML = ARROW_SVG; return sp;
    }));
  }
  const frame = () => {
    if (held) {
      if (counted !== -1) { counted = -1; setPop("Sticks up…", "ready"); rowEl.replaceChildren(); rowEl.dataset.state = "wait"; cursor.style.left = "0%"; }
      raf = requestAnimationFrame(frame);
      return;
    }
    const t = now();
    if (!finished) {
      const missed = danceUpdate(s, t);
      if (missed) judged("miss");
      const b = Math.floor(t / beat);
      if (b !== lastBeat && b >= 0) { lastBeat = b; sfx(b % DRUM.beats === DRUM.hitBeat ? "cac" : "tick"); opts.onBeat?.(b); }
      if (danceDone(s) && t > lastHit() + 0.8) finish();
    }
    // the count-in measure: "Ready… 1 2 3 4" over the strip, where the judgements pop
    const count = !finished && t < DRUM.countIn * mLen ? Math.min(DRUM.beats, Math.floor(t / beat) + 1) : 0;
    if (count !== counted) { counted = count; if (count) setPop(`Ready… ${count}`, "ready"); else if (pop.classList.contains("ready")) pop.className = "dance-pop"; }
    paintRow(t);
    cursor.style.left = `${finished ? hitAt * 100 : ((t % mLen) / mLen) * 100}%`;
    const c = comboScore(s.judges);
    comboEl.textContent = c.combo >= 2 ? `Combo ${c.combo}` : "";
    scoreEl.textContent = `Score ${c.score}`;
    measureEl.textContent = `Bar ${Math.min(s.measures.length, s.m + 1)}/${s.measures.length}`;
    bestEl.textContent = opts.best != null ? `Best ${Math.max(opts.best, finished ? c.score : 0)}` : "";
    raf = requestAnimationFrame(frame);
  };
  dlg.show();   // not modal: the field stays in view and live round the strip
  strip.focus();
  frame();
  return { dialog: dlg, close: () => dlg.close(), get score() { return comboScore(s.judges).score; },
    /** The song starts (opts.hold: once the player has the sticks up). */
    begin() { if (!held) return; held = false; t0 = performance.now(); lastBeat = -1; rowKey = ""; counted = 0; },
    /** How much of the window's height the strip covers from the bottom (0..1; the result card takes its place). */
    get cover() { if (!strip.hidden) { const r = strip.getBoundingClientRect(); cover = Math.max(0, Math.min(1, (innerHeight - r.top) / innerHeight)); } return cover; },
    /** For tests: the judgements so far, the song, and the clock moved to t (s from the start; the song goes on from there). */
    get judges() { return [...s.judges]; }, get measures() { return s.measures; }, get typed() { return s.typed; }, get clock() { return now(); },
    testJump(t: number) { t0 = performance.now() - t * 1000; },
    /** For tests: the whole song at once, each row typed then struck at its beat + errs[i] ms (null: no strike). */
    testRun(errs: (number | null)[]) {
      s.measures.forEach((m, i) => {
        const at = Math.max(m.open, m.hit - 1.2);
        m.arrows.forEach((a, n) => key(a, at + n * 0.05));
        const e = errs[i] ?? null;
        if (e !== null) strike(m.hit + e / 1000);
        if (danceUpdate(s, m.hit + 0.35)) judged("miss");
      });
      t0 = performance.now() - (lastHit() + 1) * 1000;
    } };
}

// ============================================================ A08 Gói bánh chưng
export function openWrap(hooks: GameHooks, opts: GameOpts) {
  const W = 360, H = 360;
  const sh = shell("fest-wrap", "Wrap a Rice Cake", "Lay the fillings on the leaf in the order Granny Tu tells you, then trace the lines to fold the leaves and tie the strings. Hold Space to have your hand follow the line. The cake then goes into the pot; come back for it in 30 minutes.", hooks, { w: W, h: H });
  const g = sh.g!;
  const tray = document.createElement("div"); tray.className = "row"; sh.body.appendChild(tray);
  const s = wrapState();
  let shake = 0;
  const items: WrapItem[] = ["la", "gao", "dau", "thit"];
  const btns = items.map((it) => sh.button(tray, WRAP_NAME[it], () => { if (!wrapAdd(s, it)) shake = 0.3; else if (s.stage === "fold") tr.reset(); refresh(); }, "b alt"));
  const guide = () => (s.stage === "fold" ? WRAP_SQUARE : WRAP_TIES[Math.min(s.tie, WRAP_TIES.length - 1)]);
  const tr = traceInput(sh, guide, { tol: 0.05, assist: opts.assist }, () => { wrapNext(s); if (s.stage === "done") sh.finish({}, false); else tr.reset(); refresh(); });
  function refresh() { tray.hidden = s.stage !== "fill"; for (const b of btns) b.disabled = s.stage !== "fill"; }
  // keyboard for the tray: 1–4
  sh.dlg.addEventListener("keydown", (e) => { const i = ["Digit1", "Digit2", "Digit3", "Digit4"].indexOf(e.code); if (i >= 0 && s.stage === "fill") btns[i].click(); });
  refresh();
  sh.start((dt) => {
    tr.update(dt); shake = Math.max(0, shake - dt);
    backdrop(g, "table", W, H);
    // the ties, the dong leaves and what is on them, layer by layer; then the folded parcel
    g.save(); g.translate(Math.sin(shake * 60) * shake * 12, 0);
    const filling = s.stage === "fill" || s.stage === "fold";
    if (filling) { wrapMat(g); WRAP_ORDER.slice(0, s.filled).forEach((it, i) => wrapLayer(g, it, i)); if (s.stage === "fold") wrapFolds(g, tr.kit.coverage / 0.85); }
    else wrapParcel(g, s.stage === "done" ? 2 : Math.min(1, s.tie));
    g.restore();
    if (s.stage === "fill") {
      const next = WRAP_ORDER[s.filled];
      note(g, `Next: ${WRAP_NAME[next]} (${s.filled + 1}/${WRAP_ORDER.length})`, W / 2, 22, 15, GOLD);
    } else if (s.stage !== "done") {
      chalkGuide(g, guide(), W, H, DUSK.ink, 8); chalkGuide(g, guide(), W, H, CREAM, 5);
      strokes(g, tr.ink, W, H, DUSK.ink, 9.5); strokes(g, tr.ink, W, H, "#d9c58c", 6.5);
      note(g, s.stage === "fold" ? "Fold the leaves: trace the square" : `Tie the string ${s.tie + 1}/2: trace the line`, W / 2, 22, 15, GOLD);
      gauge(g, 40, H - 20, W - 80, 11, tr.kit.coverage / 0.85);
    } else {
      note(g, "The cake is in the pot! Ready in 30 minutes.", W / 2, 22, 15, GOLD);
    }
    sh.status[0].textContent = s.stage === "fill" ? "Filling" : s.stage === "fold" ? "Folding" : s.stage === "tie" ? "Tying" : "Done";
    sh.status[1].textContent = s.mistakes ? `Reminders from Granny Tu: ${s.mistakes}` : "";
    sh.status[2].textContent = "";
  });
  return { dialog: sh.dlg, close: sh.close,
    testWrap() { for (const it of WRAP_ORDER) wrapAdd(s, it); tr.reset(); refresh(); for (let k = 0; k < 5 && s.stage !== "done"; k++) tr.traceAll(); return s.stage; } };
}

// ============================================================ A09 Xin chữ ông đồ
export function openWord(hooks: GameHooks, opts: GameOpts) {
  const W = 420, H = 320;
  const sh = shell("fest-word", "Calligraphy Master", "Choose a word. The master writes it, and you draw the brush stroke under it along the dotted line (hold Space to have your hand follow it). The word goes on your lantern.", hooks, { w: W, h: H });
  const g = sh.g!;
  const pick = document.createElement("div"); pick.className = "row"; sh.body.prepend(pick);
  let word: (typeof WORDS)[number] | null = null, reveal = 0;
  const btns = WORDS.map((w) => sh.button(pick, `${w.text} · ${w.meaning}`, () => { if (sh.finished) return; word = w; tr.reset(); reveal = 0; for (const b of btns) b.classList.toggle("on", b === bw(w)); sh.cv!.focus(); }, "b alt"));
  const bw = (w: (typeof WORDS)[number]) => btns[WORDS.indexOf(w)];
  const tr = traceInput(sh, () => brushGuide(word?.part ?? WORDS[0].part), { tol: 0.045, assist: opts.assist }, () => {
    sh.finish({ score: tr.kit.score(), choice: word!.part }, false);
  });
  sh.cv!.addEventListener("pointerdown", (e) => { if (!word) { e.stopImmediatePropagation(); } }, true);
  sh.dlg.addEventListener("keydown", (e) => { if (!word && e.code === "Space") e.stopImmediatePropagation(); }, true);
  sh.start((dt) => {
    if (word) tr.update(dt);
    reveal += ((word ? 1 : 0) - reveal) * Math.min(1, dt * 3);
    backdrop(g, "word_paper", W, H, "#b8432f");   // red paper
    inkstone(g, W - 42, 34);
    if (!word) words(g, "Choose a word above", W / 2, H / 2, 20, CREAM);
    else {
      g.save(); g.globalAlpha = reveal; writtenWord(g, word.text, W / 2, H * 0.36); g.restore();
      chalkGuide(g, brushGuide(word.part), W, H, CREAM, 4);
      strokes(g, tr.ink, W, H, "rgba(28,20,19,.4)", 16); strokes(g, tr.ink, W, H, "#1c1413", 12);
      gauge(g, 40, H - 26, W - 80, 11, tr.kit.coverage / 0.85);
      // the brush: at the end of the last stroke, or waiting where the first begins
      const last = tr.ink[tr.ink.length - 1], [bx, by] = last?.[last.length - 1] ?? brushGuide(word.part)[0];
      if (!sh.finished) writingBrush(g, bx * W, by * H, last ? Math.sin(bx * 9) * 0.08 : 0);
    }
    sh.status[0].textContent = word ? `Word: ${word.text}` : "";
    sh.status[1].textContent = sh.finished ? `Brushwork: ${tr.kit.score()} points` : "";
    sh.status[2].textContent = sh.finished ? "The word is on your lantern" : "";
  });
  return { dialog: sh.dlg, close: sh.close,
    testWrite(part: string) { const w = WORDS.find((q) => q.part === part)!; btns[WORDS.indexOf(w)].click(); tr.traceAll(); } };
}

// ============================================================ A06 Lô tô
const LOTO_LINES = ["What number comes out, what number will it be…", "Bingo time, everybody!", "Full row? Shout it out!", "Check your cards, everybody!", "Here it comes, here it comes!"];
export function openLoto(hooks: GameHooks, opts: GameOpts & { seed: number }) {
  const sh = shell("fest-loto", "Bingo", "The caller calls the numbers. If one is on your ticket, press it before the next is called. A full row is a bingo!", hooks, null);
  const caller = document.createElement("div"); caller.className = "caller";
  const num = document.createElement("b"); const line = document.createElement("span"); line.className = "line";
  // the look (game/dusk-loto.css): a timber table, the caller's bag, the printed ticket round the card and the winner's seal on it
  const deco = (cls: string, text = "") => { const e = document.createElement("span"); e.className = cls; e.setAttribute("aria-hidden", "true"); e.textContent = text; return e; };
  caller.append(deco("bag"), num, line);
  const timer = document.createElement("div"); timer.className = "timer"; const ti = document.createElement("i"); timer.appendChild(ti);
  const card = document.createElement("div"); card.className = "card";
  const ticket = document.createElement("div"); ticket.className = "ticket";
  const head = deco("tk-head"), seal = deco("tk-seal"), kinh = document.createElement("i"); kinh.textContent = "Bingo!"; seal.append(kinh);
  head.append(deco("tk-band", "Bingo Ticket"), seal); ticket.append(head, card);
  sh.body.className = "loto-table"; sh.body.append(caller, timer, ticket);
  const gap = opts.assist ? LOTO.assistGap : LOTO.gap;
  let st = lotoState(lotoRound(opts.seed)), wait = 1.2, current: number | null = null, kinhShown = false;
  const cells = new Map<number, HTMLButtonElement>();
  function build() {
    card.replaceChildren(); cells.clear();
    for (const row of st.round.card) for (const n of row) {
      const b = document.createElement("button"); b.type = "button"; b.textContent = String(n);
      b.onclick = () => { if (sh.finished) return; const r = lotoMark(st, n); if (r === "ok") { b.classList.add("on"); rows(); } else { b.classList.remove("shake"); void b.offsetWidth; b.classList.add("shake"); } };
      card.appendChild(b); cells.set(n, b);
    }
    card.append(...st.round.card.map(() => deco("rowmark"))); rows();
  }
  /** Shows the full rows, and the seal once there is one. */
  function rows() {
    st.round.card.forEach((row, i) => {
      const full = row.every((n) => st.marked.has(n));
      card.querySelectorAll(".rowmark")[i].classList.toggle("full", full);
      for (const n of row) cells.get(n)!.classList.toggle("full", full);
    });
    ticket.classList.toggle("kinh", lotoKinh(st));
  }
  build();
  sh.dlg.addEventListener("keydown", (e) => { if ((e.code === "Space" || e.code === "Enter") && current !== null && cells.has(current) && document.activeElement === sh.dlg) { e.preventDefault(); cells.get(current)!.click(); } });
  sh.onReplay(() => { st = lotoState(lotoRound(opts.seed + 1 + Math.floor(Math.random() * 1000))); build(); wait = 1.2; current = null; kinhShown = false; });
  sh.start((dt) => {
    if (sh.finished) return;
    wait -= dt;
    if (wait <= 0) {
      const n = lotoCall(st);
      if (n === null) { sh.finish({ score: lotoScore(st) }); num.textContent = "End"; caller.classList.add("over"); line.textContent = lotoKinh(st) ? "You got a bingo!" : "Round over. Thank you, everybody!"; ti.style.width = "0"; return; }
      current = n; num.textContent = String(n); line.textContent = LOTO_LINES[st.called % LOTO_LINES.length]; wait = gap;
      caller.classList.remove("over", "drawn"); void num.offsetWidth; caller.classList.add("drawn");
    }
    ti.style.width = `${Math.max(0, (wait / gap) * 100)}%`;
    if (!kinhShown && lotoKinh(st)) { kinhShown = true; line.textContent = "BINGO! A full row."; }
    sh.status[0].textContent = `Called: ${st.called}/${LOTO.calls}`; sh.status[1].textContent = `Marked: ${st.marked.size}`; sh.status[2].textContent = lotoKinh(st) ? "Bingo!" : "";
  });
  return { dialog: sh.dlg, close: sh.close,
    testPlay() { let n: number | null; while ((n = lotoCall(st)) !== null) { current = n; if (cells.has(n)) cells.get(n)!.click(); } sh.finish({ score: lotoScore(st) }); return lotoScore(st); } };
}

// ============================================================ A15 Chợ hoa
const BLOOM: Record<keyof typeof FLOWERS, string> = { mai: "#e2b13f", dao: "#d98a94" };   // the dusk paint of the two
export function openFlowers(hooks: GameHooks, opts: GameOpts) {
  const W = 420, H = 340;
  const sh = shell("fest-flowers", "Flower Market", "Choose apricot or peach, then drag each blossom from the basket onto the buds on the branch (Space: place the next one).", hooks, { w: W, h: H });
  const g = sh.g!, cv = sh.cv!;
  const pick = document.createElement("div"); pick.className = "row"; sh.body.prepend(pick);
  let kind: keyof typeof FLOWERS | null = null, filled = BRANCH_SPOTS.map(() => false), drag: P2 | null = null;
  const basket: P2 = [0.84, 0.82];
  const kinds = (Object.keys(FLOWERS) as (keyof typeof FLOWERS)[]).map((k) => sh.button(pick, FLOWERS[k].name, () => { if (sh.finished) return; kind = k; filled = BRANCH_SPOTS.map(() => false); kinds.forEach((b, i) => b.classList.toggle("on", Object.keys(FLOWERS)[i] === k)); cv.focus(); }, "b alt"));
  const done = () => { if (kind && filled.every(Boolean)) sh.finish({ choice: FLOWERS[kind].part }, false); };
  cv.addEventListener("pointerdown", (e) => { if (!kind || sh.finished) return; const p = sh.unit(e); if (Math.hypot(p[0] - basket[0], p[1] - basket[1]) < 0.14) { drag = p; cv.setPointerCapture(e.pointerId); } });
  cv.addEventListener("pointermove", (e) => { if (drag) drag = sh.unit(e); });
  cv.addEventListener("pointerup", () => { if (drag) { placeBlossom(filled, drag, opts.assist); drag = null; done(); } });
  sh.dlg.addEventListener("keydown", (e) => { if (e.code === "Space" && kind && !sh.finished) { e.preventDefault(); const i = filled.indexOf(false); if (i >= 0) placeBlossom(filled, BRANCH_SPOTS[i], opts.assist); done(); } });
  sh.start(() => {
    backdrop(g, "flowers", W, H);
    branch(g); vase(g);
    const col = kind ? BLOOM[kind] : DUSK.paperDk;
    BRANCH_SPOTS.forEach(([x, y], i) => { if (filled[i]) blossom(g, x * W, y * H, 17, col, i % 4); else bud(g, x * W, y * H); });
    flowerBasket(g, basket[0] * W, basket[1] * H, kind ? [col] : [BLOOM.mai, BLOOM.dao]);
    if (drag) blossom(g, drag[0] * W, drag[1] * H, 17, col, 0);
    if (!kind) note(g, "Choose an apricot or a peach branch", W / 2, 24, 15);
    else if (sh.finished) note(g, `${FLOWERS[kind].name}: ready as an offering`, W / 2, 24, 15, GOLD);
    sh.status[0].textContent = kind ? FLOWERS[kind].name : ""; sh.status[1].textContent = kind ? `${filled.filter(Boolean).length}/${BRANCH_SPOTS.length} blossoms` : ""; sh.status[2].textContent = "";
  });
  return { dialog: sh.dlg, close: sh.close,
    testArrange(k: keyof typeof FLOWERS) { kinds[Object.keys(FLOWERS).indexOf(k)].click(); for (const s of BRANCH_SPOTS) placeBlossom(filled, s); done(); } };
}

// ============================================================ the postcard (14/14): the lantern, the wish, the night
export function openPostcard(hooks: GameHooks, p: { lantern: LanternState; wish: string | null; night: number; gold: string[]; stamps: number }) {
  const W = 600, H = 380;
  const sh = shell("fest-postcard", "Tết Bên Sông Postcard", "Your postcard, with your latest lantern. Press Download to save the picture.", hooks, { w: W, h: H }, true);
  const g = sh.g!;
  const draw = () => {
    backdrop(g, "postcard", W, H);
    drawLantern2D(g, p.lantern, W * 0.36, H * 0.56, 86, p.gold);
    words(g, "Happy New Year", W * 0.36, 50, 40, GOLD);
    // the letter: a slip of dó paper
    letterSlip(g, W * 0.7, 66, W * 0.265, H - 104);
    const line = (s: string, y: number, size: number, color: string, italic = false) => { g.font = `${italic ? "italic " : ""}${italic ? 600 : 800} ${size}px ${DISPLAY}`; g.fillStyle = color; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(s, W * 0.832, y); };
    line(`New Year's Eve no. ${p.night}`, 100, 16, DUSK.ink);
    line(`${p.stamps}/14 journal stamps`, 122, 14, DUSK.sonDk);
    const wish = (p.wish ?? "A peaceful new year.").split(/\s+/), lines: string[] = []; let cur = "";
    g.font = `italic 600 16px ${DISPLAY}`;
    for (const w of wish) { const t = cur ? `${cur} ${w}` : w; if (g.measureText(t).width > W * 0.22) { lines.push(cur); cur = w; } else cur = t; }
    if (cur) lines.push(cur);
    const slip = lines.slice(0, 9), step = slip.length > 7 ? 17 : 20;   // in the middle of the slip's lower part
    slip.forEach((ln, i) => line(ln, Math.max(152, 219 - (slip.length - 1) * step / 2) + i * step, 16, DUSK.ink, true));
  };
  const row = document.createElement("div"); row.className = "row"; sh.body.appendChild(row);
  sh.button(row, "Download", () => { const a = document.createElement("a"); a.download = `tet-ben-song-night-${p.night}.png`; a.href = sh.cv!.toDataURL("image/png"); a.click(); });
  let shown = "";   // drawn again once the plate and the type have loaded
  sh.start(() => { const now = `${!!plate("postcard")}${typeReady()}`; if (now !== shown) { shown = now; draw(); varnish(g, W, H); } });
  return { dialog: sh.dlg, close: sh.close };
}
