// Ném phi tiêu as a spinning-board throwing game, drawn on a 420 × 420 canvas: a round board turns over the counter and
// each tap throws a dart straight up into it. A dart that lands on one already in the board bounces off and the run is
// over. Fill a board (all its darts in) and it breaks: the next one is faster and turns its own way (steady, surging,
// stop-and-go, swinging back and forth); every fifth is the festival drum. Old coins on the rim are bonus points.
// Used by the festival's A03 dialog (darts.ts) and the fair's mini game (src/game/minigames.js).

import { DUSK, backdrop, note, words } from "../game/dusk.ts";
import { type C2, type P, dab, dry, nib, oval, paint, pen, scrap, smooth, stamp, trace } from "../game/inkwork.ts";

export const DART_POINTS = { dart: 5, coin: 15, board: 20, drum: 40 };

export interface DartBoardHooks {
  /** Points scored (and where, for the floating "+n"). */
  onPoints?(n: number, x: number, y: number): void;
  /** The darts left on this board and the board's number changed. */
  onLeft?(left: number, board: number): void;
  /** A dart hit another: the run is over (after the bounce plays out). */
  onOver?(): void;
  sound?(name: "throw" | "stick" | "coin" | "clash" | "clear"): void;
}

const S = 420, C = { x: 210, y: 168 }, HAND = 326, SPEED = 1500, GAP = 0.19;   // board centre, the dart in hand, px/s, rad
const WOOD = [DUSK.woodHi, DUSK.wood, "#cda06c"];
const rand = (a: number, b: number) => a + Math.random() * (b - a);
const angDiff = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
type Kind = "steady" | "surge" | "stopgo" | "swing" | "drum";
interface Board { r: number; need: number; kind: Kind; boss: boolean; stuck: { a: number }[]; coins: { a: number; alive: boolean }[]; dir: number; speed: number }
interface Piece { x: number; y: number; vx: number; vy: number; a: number; va: number; s: number; c?: string; dart?: boolean; life?: number; text?: string }

export function createDartBoard(hooks: DartBoardHooks, opts: { assist?: boolean } = {}) {
  const pace = opts.assist ? 0.7 : 1;   // the assist turns the boards slower
  let stage = 0, board!: Board, rot = 0, t = 0, st = 0, left = 0, breakT = 0, shake = 0, over = false;
  let flying: { y: number } | null = null, falling: Piece | null = null;
  const pieces: Piece[] = [], sparks: Piece[] = [];
  const points = (n: number, x: number, y: number) => { hooks.onPoints?.(n, x, y); sparks.push({ x, y, vx: 0, vy: -50, a: 0, va: 0, s: 0, life: 0.9, text: `+${n}` }); };
  const burst = (x: number, y: number, colors: string[], n: number, speed: number) => {
    for (let k = 0; k < n; k++) { const a = rand(0, Math.PI * 2), v = speed * rand(0.4, 1.4); sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40, a: 0, va: 0, s: rand(2, 5), c: colors[k % colors.length], life: rand(0.6, 1) }); }
  };
  // the board's spin (rad/s) at its own time s
  const spin = (s: number) => {
    const w = board.speed;
    switch (board.kind) {
      case "steady": return w * board.dir;
      case "surge": return w * board.dir * (0.35 + 0.95 * (0.5 + 0.5 * Math.sin(s * 1.6)));
      case "stopgo": return w * board.dir * 1.6 * Math.max(0, Math.sin(s * 2.1)) ** 0.7;
      case "swing": return w * 1.5 * Math.sin(s * 1.05);
      default: return w * (Math.sin(s * 0.9) * 1.3 + 0.45 * Math.sin(s * 2.7));   // the drum: erratic, both ways
    }
  };
  function newBoard() {
    stage++;
    const boss = stage % 5 === 0, kind: Kind = boss ? "drum" : (["steady", "surge", "stopgo", "swing"] as const)[((stage - 1) % 5) % 4];
    const stuck: Board["stuck"] = [], coins: Board["coins"] = [];
    // darts already in it from the third board on, spaced out
    const pre = boss ? 3 : Math.min(3, Math.floor((stage - 1) / 2));
    for (let k = 0; k < pre; k++) stuck.push({ a: (k / pre) * Math.PI * 2 + rand(-0.3, 0.3) });
    const nCoins = boss ? 3 : 1 + (stage % 3 === 0 ? 1 : 0);
    for (let k = 0; k < nCoins; k++) {
      let a = 0, tries = 0;
      do { a = rand(0, Math.PI * 2); tries++; } while (tries < 40 && [...stuck, ...coins].some((s) => angDiff(s.a, a) < GAP * 2));
      coins.push({ a, alive: true });
    }
    board = { r: boss ? 104 : 94, need: boss ? 10 : Math.min(9, 5 + Math.ceil(stage / 2)), kind, boss, stuck, coins,
      dir: Math.random() < 0.5 ? -1 : 1, speed: Math.min(4.2, 1.5 + 0.22 * stage) * pace };
    left = board.need; st = 0; rot = rand(0, Math.PI * 2);
    hooks.onLeft?.(left, stage);
  }
  newBoard();
  const flightTime = () => (HAND - (C.y + board.r)) / SPEED;
  const landing = (r = rot) => Math.PI / 2 - r;   // the board's angle at its bottom, where a dart from below meets it
  const clash = (a: number) => board.stuck.find((s) => angDiff(s.a, a) < GAP);
  function throwIt() {
    if (flying || falling || breakT > 0 || over || left <= 0) return false;
    flying = { y: HAND };
    hooks.sound?.("throw");
    return true;
  }
  function breakBoard() {
    for (let k = 0; k < 14; k++) {
      const a = rand(0, Math.PI * 2), v = rand(120, 300);
      pieces.push({ x: C.x + Math.cos(a) * board.r * 0.5, y: C.y + Math.sin(a) * board.r * 0.5, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 120, a: rand(0, 6), va: rand(-8, 8), s: rand(14, 30), c: WOOD[k % 3] });
    }
    for (const s of board.stuck) {
      const a = s.a + rot;
      pieces.push({ x: C.x + Math.cos(a) * board.r, y: C.y + Math.sin(a) * board.r, vx: Math.cos(a) * 220, vy: Math.sin(a) * 220 - 100, a: a - Math.PI / 2, va: rand(-10, 10), s: 0, dart: true });
    }
    burst(C.x, C.y, ["#e3ae4b", "#a93a2c", "#f6ead0"], 26, 200);
    hooks.sound?.("clear");
    points(board.boss ? DART_POINTS.drum : DART_POINTS.board, C.x, C.y - 30);
    breakT = 0.9;
  }

  function update(dt: number) {
    t += dt;
    shake = Math.max(0, shake - dt * 6);
    for (const list of [pieces, sparks]) for (let k = list.length - 1; k >= 0; k--) {
      const p = list[k];
      p.x += p.vx * dt; p.y += p.vy * dt; p.a += p.va * dt;
      if (!p.text) p.vy += (list === pieces ? 700 : 320) * dt;
      if (p.life !== undefined) { p.life -= dt; if (p.life <= 0) list.splice(k, 1); }
      else if (p.y > S + 60) list.splice(k, 1);
    }
    if (falling) { falling.x += falling.vx * dt; falling.y += falling.vy * dt; falling.vy += 900 * dt; falling.a += falling.va * dt; }
    if (breakT > 0) { breakT -= dt; if (breakT <= 0) newBoard(); return; }
    st += dt;
    rot += spin(st) * dt;
    if (!flying) return;
    flying.y -= SPEED * dt;
    if (flying.y > C.y + board.r) return;
    flying = null;
    const a = landing();
    if (clash(a)) {
      // it bounces off the dart already there
      falling = { x: C.x, y: C.y + board.r + 6, vx: rand(-160, 160), vy: -260, a: 0, va: rand(-14, 14), s: 0 };
      shake = 1; over = true;
      burst(C.x, C.y + board.r, ["#f6ead0", "#a39a94"], 12, 160);
      hooks.sound?.("clash");
      setTimeout(() => hooks.onOver?.(), 650);
      return;
    }
    board.stuck.push({ a });
    left--; shake = 0.6;
    points(DART_POINTS.dart, C.x + 34, C.y + board.r + 10);
    hooks.sound?.("stick");
    const coin = board.coins.find((k) => k.alive && angDiff(k.a, a) < GAP);
    if (coin) { coin.alive = false; points(DART_POINTS.coin, C.x - 30, C.y + board.r + 18); burst(C.x, C.y + board.r + 14, ["#e3ae4b", "#f0cf86"], 14, 120); hooks.sound?.("coin"); }
    hooks.onLeft?.(left, stage);
    if (left === 0) breakBoard();
  }

  // ------------------------------------------------------------ drawing
  function draw(g: CanvasRenderingContext2D) {
    backdrop(g, "darts", S, S);
    // the boards so far and to come, five to a row (every fifth the drum), on the counter
    for (let k = 0; k < 5; k++) {
      const n = Math.floor((stage - 1) / 5) * 5 + k + 1, look = n < stage ? "won" : n === stage ? "now" : "next", drum = n % 5 === 0;
      g.save(); g.translate(316 + k * 20, 404);
      stamp(g, `pip-${look}-${drum}`, -9, -9, 18, 18, (q) => {
        const fill = look === "won" ? DUSK.gold : look === "now" ? DUSK.cream : "#4d3a3c", big = look === "now" ? 6 : 4.8;
        paint(q, drum ? [[-6, -5], [0, -6], [6, -5], [6.6, 0], [5.4, 5.4], [0, 6.2], [-5.4, 5.4], [-6.6, 0]] : oval(0, 0, big, big, 9), fill, { w: 1, shade: 1.6, rim: 0.7 });
        if (drum) pen(q, [[-5.6, -2.6], [0, -1.6], [5.6, -2.6]], 0.8, DUSK.son);
      });
      g.restore();
    }
    words(g, `Bia ${stage}`, 300, 404, 14, DUSK.cream, "right");
    if (breakT <= 0) {
      const b = board, sx = shake ? Math.sin(t * 90) * 3 * shake : 0, sy = shake ? -4 * shake : 0, R = b.r + 7;
      g.save();
      g.translate(C.x + sx, C.y + sy);
      // its shadow on the wall, thrown right and down by the low sun
      dab(g, 9, 10, R, R * 0.985, "rgba(40,28,54,.34)");
      g.save();
      g.rotate(rot);
      // the darts in it, out from the rim (drawn first: the board's face covers their tips)
      for (const s of b.stuck) { g.save(); g.rotate(s.a - Math.PI / 2); g.translate(0, b.r - 10); dart(g); g.restore(); }
      for (const k of b.coins) if (k.alive) { g.save(); g.translate(Math.cos(k.a) * (b.r + 13), Math.sin(k.a) * (b.r + 13)); g.rotate(k.a); coin(g); g.restore(); }
      stamp(g, `board-${b.boss}`, -R - 3, -R - 3, 2 * R + 6, 2 * R + 6, (q) => (b.boss ? drumFace : logFace)(q, b.r));
      g.restore();
      // the light on it stays put while it turns
      stamp(g, `boardLight-${b.boss}`, -R - 3, -R - 3, 2 * R + 6, 2 * R + 6, (q) => paint(q, oval(0, 0, b.r + 5, b.r + 5, 28), "rgba(0,0,0,0)", { w: 0, shade: 15, rim: 2.2 }));
      g.restore();
    }
    for (const p of pieces) {
      g.save(); g.translate(p.x, p.y); g.rotate(p.a);
      if (p.dart) { g.scale(0.9, 0.9); dart(g); }
      else {   // a splinter: split along the grain
        const n = WOOD.indexOf(p.c!), k = p.s / 24;
        g.scale(k, k);
        stamp(g, `splinter${n}`, -17, -10, 34, 20, (q) => paint(q, [[-15, -2 + n], [-15, -2 + n], [-7, -5.4], [6, -4.6 - n], [15, 0], [15, 0], [7, 2], [9, 5], [9, 5], [-4, 5.6], [-10, 3.4]], WOOD[n], { w: 1.1, shade: 2.4, rim: 1, inside: (z) => { for (const v of [-2.6, 0.4, 3]) pen(z, [[-13, v], [0, v + 0.6], [13, v - 0.8]], 0.7, "rgba(70,42,28,.55)", v); } }));
      }
      g.restore();
    }
    // the darts still to throw, small and upright along the counter's left; the one in hand
    for (let k = 0; k < Math.min(10, left - (flying ? 0 : 1)); k++) { g.save(); g.translate(18 + k * 13, 352); g.scale(0.5, 0.5); dart(g); g.restore(); }
    if (flying) {
      for (const [dx, L] of [[-4, 40], [0, 58], [4, 34]]) pen(g, [[C.x + dx, flying.y + 66], [C.x + dx * 1.2, flying.y + 66 + L * 0.5], [C.x + dx, flying.y + 66 + L]], 1.6, "rgba(246,234,208,.4)", dx);
      g.save(); g.translate(C.x, flying.y); dart(g); g.restore();
    } else if (!falling && breakT <= 0 && left > 0 && !over) { g.save(); g.translate(C.x, HAND - Math.sin(t * 4) * 2); dart(g); g.restore(); }
    if (falling) { g.save(); g.translate(falling.x, falling.y); g.rotate(falling.a); dart(g); g.restore(); }
    if (board.boss && breakT <= 0 && st < 1.4) note(g, "Trống hội!", 210, 30, 20, DUSK.gold);
    else if (stage === 1 && st < 2.5 && board.stuck.length === 0) note(g, "Chạm để ném · Tap to throw", 210, 30, 15);
    for (const p of sparks) {
      g.globalAlpha = Math.max(0, Math.min(1, p.life!));
      if (p.text) words(g, p.text, p.x, p.y, 24, DUSK.gold);
      else scrap(g, p.x, p.y, p.s, p.life! * 9 + p.vx, p.c!);
    }
    g.globalAlpha = 1;
  }

  return {
    update, draw, throw: throwIt,
    get board() { return stage; },
    get left() { return left; },
    get over() { return over; },
    /** For tests: whether a dart thrown now would land clear of the others. */
    get safe() { return !flying && !falling && breakT <= 0 && !over && !clash(landing(rot + spin(st) * flightTime())); },
  };
}

// ------------------------------------------------------------ the still pictures, each painted once
/** A dart, the tip at (0, 0), pointing up: an iron tip, a bamboo shaft, feathers bound on with red thread. */
function dart(g: CanvasRenderingContext2D) {
  stamp(g, "dart", -12, -4, 24, 76, (q) => {
    for (const s of [-1, 1]) paint(q, [[0, 42], [0, 42], [s * 5, 46], [s * 8, 53], [s * 8.6, 62], [s * 8.6, 62], [s * 4.4, 58.6], [0, 60]], s < 0 ? DUSK.son : "#8c2f24", { w: 1, shade: 0, rim: 0.8, inside: (z) => { for (const v of [45, 49, 53, 57]) pen(z, [[0, v], [s * 5, v + 2.6], [s * 9, v + 6]], 0.55, "rgba(255,206,160,.5)", v); } });
    paint(q, [[-1.7, 8], [1.7, 8], [2, 34], [1.6, 63], [-1.6, 63], [-2, 34]], "#b8935a", { w: 0.95, shade: 1.5, rim: 0.7 });
    for (const v of [22, 36]) pen(q, [[-2, v], [0, v + 0.7], [2, v]], 0.9, DUSK.woodDk);
    paint(q, [[0, -1], [0, -1], [1.5, 5], [2, 10], [-2, 10], [-1.5, 5]], "#8d8a8c", { w: 0.9, shade: 1.2, rim: 0.7 });
    for (const v of [10.4, 12.2, 14, 42, 43.8]) pen(q, [[-2.4, v], [0, v + 0.8], [2.4, v]], 1.3, DUSK.son, v);
  });
}
/** An old cash coin with a square hole. */
function coin(g: CanvasRenderingContext2D) {
  stamp(g, "cash", -13, -13, 26, 26, (q) => {
    paint(q, oval(0, 0, 10.6, 10.6, 11), "#c18f3f", { w: 1.2, shade: 2.6, rim: 1.1, inside: (z) => { nib(z, smooth(oval(0, 0, 8, 8, 10)), 1, "rgba(92,56,28,.75)", 2, true); dry(z, -9, -8, 16, 14, 3, 4, "rgba(255,232,176,.6)", 0.3); } });
    paint(q, [[-3, -2.8], [2.9, -3], [3, 2.9], [-2.8, 3]], "#3b2722", { raw: true, w: 0.9, shade: 0, rim: 0 });
    for (const [x, y] of [[0, -5.6], [5.6, 0.2], [0.2, 5.7], [-5.6, 0]]) dab(q, x, y, 1, 0.8, "rgba(92,56,28,.7)");
  });
}
const ringOf = (r: number, wave: number, seed: number, n = 30): P[] => Array.from({ length: n }, (_, i) => { const a = i / n * Math.PI * 2, rr = r + Math.sin(a * 3 + seed) * wave + Math.sin(a * 7 + seed * 2) * wave * 0.5; return [Math.cos(a) * rr, Math.sin(a) * rr] as P; });
/** A round sawn from a log: bark, growth rings off centre, drying cracks, two painted red rings worn thin and a bull. */
function logFace(q: C2, r: number) {
  paint(q, ringOf(r + 5, 1.1, 2, 40), "#4b3226", { w: 1.4, shade: 0, rim: 0, inside: (z) => { for (let i = 0; i < 46; i++) { const a = i / 46 * Math.PI * 2; pen(z, [[Math.cos(a) * (r - 2), Math.sin(a) * (r - 2)], [Math.cos(a + 0.03) * (r + 3), Math.sin(a + 0.03) * (r + 3)], [Math.cos(a) * (r + 8), Math.sin(a) * (r + 8)]], 1.4, i % 3 ? "rgba(24,16,16,.6)" : "rgba(170,124,86,.6)", i); } } });
  paint(q, ringOf(r - 0.5, 0.9, 5, 40), "#c0925c", { w: 1, shade: 0, rim: 0, inside: (z) => {
    dry(z, -r, -r, 2 * r, 2 * r, 6, 30, "rgba(255,226,174,.4)", 0.12);
    const band = (from: number, to: number, color: string) => { z.fillStyle = color; const p = trace(smooth(ringOf(to, 0.8, to, 24))); p.addPath(trace(smooth(ringOf(from, 0.8, from, 24)))); z.fill(p, "evenodd"); };
    band(r * 0.66, r * 0.8, "rgba(160,52,40,.88)"); band(r * 0.29, r * 0.44, "rgba(160,52,40,.92)");
    z.save(); z.translate(3, -2);
    for (let k = 1; k < 15; k++) nib(z, smooth(ringOf(r * k / 15, 1.5, k * 0.31 + 4, 18)), k % 4 ? 0.7 : 1.3, "rgba(84,50,32,.5)", k, true);
    z.restore();
    for (const [a, from, to] of [[0.5, 0.36, 0.97], [2.2, 0.55, 0.98], [3.7, 0.24, 0.86], [5.1, 0.62, 0.98]]) pen(z, [[Math.cos(a) * r * from, Math.sin(a) * r * from], [Math.cos(a + 0.04) * r * (from + to) / 2, Math.sin(a + 0.04) * r * (from + to) / 2], [Math.cos(a - 0.01) * r * to, Math.sin(a - 0.01) * r * to]], 2.1, "rgba(48,28,24,.8)", a);
    for (let i = 0; i < 30; i++) { const a = i * 2.4, d = r * (0.3 + 0.64 * ((i * 0.618) % 1)); pen(z, [[Math.cos(a) * d, Math.sin(a) * d], [Math.cos(a) * d + 1.6, Math.sin(a) * d + 1.4], [Math.cos(a) * d + 3.4, Math.sin(a) * d + 1.8]], 1.1, "rgba(48,28,24,.65)", i); }   // where darts have been
  } });
  paint(q, ringOf(r * 0.12, 0.5, 3, 12), DUSK.son, { w: 1, shade: 0, rim: 0 });
  pen(q, [[-0.6, -r + 5], [0.8, -r + 10], [0, -r + 17]], 4.4, DUSK.gold, 2);   // a dab of gold, so the turn shows on an empty board
}
/** The festival drum: a lacquered red rim with brass nails round a worn hide, a bronze-drum star painted in the middle. */
function drumFace(q: C2, r: number) {
  paint(q, ringOf(r + 5.5, 0.6, 2, 40), "#7d2a22", { w: 1.5, shade: 0, rim: 0, inside: (z) => dry(z, -r - 6, -r - 6, 2 * r + 12, 2 * r + 12, 9, 26, "rgba(236,130,92,.4)", 0.4) });
  paint(q, ringOf(r - 2, 0.7, 7, 40), "#d6bd8b", { w: 1.2, shade: 0, rim: 0, inside: (z) => {
    dab(z, 2, 3, r * 0.62, r * 0.58, "rgba(140,92,58,.2)"); dab(z, -4, 2, r * 0.34, r * 0.36, "rgba(120,74,48,.2)");
    dry(z, -r, -r, 2 * r, 2 * r, 4, 34, "rgba(255,244,214,.5)", 0.2); dry(z, -r, -r, 2 * r, 2 * r, 15, 18, "rgba(120,76,48,.35)", -0.3);
    for (const [k, w] of [[0.84, 1.5], [0.78, 0.9], [0.56, 1.6]]) nib(z, smooth(ringOf(r * k, 0.8, k * 9, 24)), w * 1.4, "rgba(150,44,34,.9)", k * 5, true);
    for (let i = 0; i < 28; i++) { const a = i / 28 * Math.PI * 2; pen(z, [[Math.cos(a) * r * 0.6, Math.sin(a) * r * 0.6], [Math.cos(a + 0.09) * r * 0.67, Math.sin(a + 0.09) * r * 0.67], [Math.cos(a) * r * 0.74, Math.sin(a) * r * 0.74]], 1.7, "rgba(150,44,34,.85)", i); }
  } });
  paint(q, Array.from({ length: 28 }, (_, k) => { const a = k / 28 * Math.PI * 2, d = k % 2 ? r * 0.17 : r * 0.46; return [Math.cos(a) * d, Math.sin(a) * d] as P; }), "#a23a2b", { raw: true, w: 0.9, shade: 0, rim: 0 });
  paint(q, ringOf(r * 0.1, 0.3, 1, 10), DUSK.gold, { w: 0.9, shade: 0, rim: 0 });
  for (let k = 0; k < 18; k++) { const a = k / 18 * Math.PI * 2, x = Math.cos(a) * (r + 1.6), y = Math.sin(a) * (r + 1.6); dab(q, x, y, 2.5, 2.4, "#c99a48"); nib(q, smooth(oval(x, y, 2.5, 2.4, 6)), 0.8, DUSK.ink, k, true); }
}
