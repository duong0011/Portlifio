// Ném phi tiêu as a spinning-board throwing game, drawn on a 420 × 420 canvas: a round board turns over the counter and
// each tap throws a dart straight up into it. A dart that lands on one already in the board bounces off and the run is
// over. Fill a board (all its darts in) and it breaks: the next one is faster and turns its own way (steady, surging,
// stop-and-go, swinging back and forth); every fifth is the festival drum. Old coins on the rim are bonus points.
// Used by the festival's A03 dialog (darts.ts) and the fair's mini game (src/game/minigames.js).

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
const WOOD = ["#C99A5B", "#B3834A", "#D8AE6E"];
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
    burst(C.x, C.y, ["#F2C14E", "#E23B3B", "#FFF6C8"], 26, 200);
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
      burst(C.x, C.y + board.r, ["#FFF6C8", "#9AA0A6"], 12, 160);
      hooks.sound?.("clash");
      setTimeout(() => hooks.onOver?.(), 650);
      return;
    }
    board.stuck.push({ a });
    left--; shake = 0.6;
    points(DART_POINTS.dart, C.x + 34, C.y + board.r + 10);
    hooks.sound?.("stick");
    const coin = board.coins.find((k) => k.alive && angDiff(k.a, a) < GAP);
    if (coin) { coin.alive = false; points(DART_POINTS.coin, C.x - 30, C.y + board.r + 18); burst(C.x, C.y + board.r + 14, ["#F2C14E", "#FFE08A"], 14, 120); hooks.sound?.("coin"); }
    hooks.onLeft?.(left, stage);
    if (left === 0) breakBoard();
  }

  // ------------------------------------------------------------ drawing
  function dart(g: CanvasRenderingContext2D, len = 58) {   // the tip at (0,0), pointing up; red flights at the tail
    g.fillStyle = "#D9D9DE"; g.beginPath(); g.moveTo(0, 0); g.lineTo(-2.5, 9); g.lineTo(2.5, 9); g.closePath(); g.fill();
    g.fillStyle = "#B88A55"; g.fillRect(-2, 9, 4, len - 22);   // a light wooden shaft: it reads on the night sky
    g.fillStyle = "rgba(60,35,15,.6)"; g.fillRect(1, 9, 1, len - 22);
    g.fillStyle = "#F2C14E"; g.fillRect(-3, 9 + len * 0.18, 6, 4);
    g.fillStyle = "#D8342A";
    g.beginPath(); g.moveTo(0, len - 16); g.lineTo(-8, len + 2); g.lineTo(-2, len - 2); g.lineTo(0, len + 4); g.lineTo(2, len - 2); g.lineTo(8, len + 2); g.closePath(); g.fill();
  }
  function label(g: CanvasRenderingContext2D, s: string, x: number, y: number, size: number, color: string) {
    g.font = `700 ${size}px Inter, sans-serif`; g.textAlign = "center"; g.textBaseline = "middle";
    g.fillStyle = "rgba(0,0,0,.45)"; g.fillText(s, x + 1, y + 2);
    g.fillStyle = color; g.fillText(s, x, y);
  }
  function draw(g: CanvasRenderingContext2D) {
    // a night sky over the fair, lanterns on a string
    const sky = g.createLinearGradient(0, 0, 0, S);
    sky.addColorStop(0, "#1A1430"); sky.addColorStop(1, "#3A1F2A");
    g.fillStyle = sky; g.fillRect(0, 0, S, S);
    g.fillStyle = "#B8322A"; g.fillRect(0, 392, S, 28); g.fillStyle = "#E8B64A"; g.fillRect(0, 388, S, 5);   // the counter
    const glow = g.createRadialGradient(C.x, C.y, 20, C.x, C.y, 190);
    glow.addColorStop(0, "rgba(255,170,90,.22)"); glow.addColorStop(1, "rgba(255,170,90,0)");
    g.fillStyle = glow; g.fillRect(0, 0, S, S);
    // the boards so far and to come, five to a row (every fifth the drum), on the counter
    for (let k = 0; k < 5; k++) {
      const n = Math.floor((stage - 1) / 5) * 5 + k + 1, x = 316 + k * 20, y = 404, cur = n === stage;
      g.fillStyle = n < stage ? "#F2C14E" : cur ? "#FFF6C8" : "rgba(255,255,255,.18)";
      if (n % 5 === 0) g.fillRect(x - 5, y - 5, 10, 10);
      else { g.beginPath(); g.arc(x, y, cur ? 5 : 4, 0, Math.PI * 2); g.fill(); }
    }
    g.fillStyle = "#FFE7B0"; g.font = "700 12px Inter, sans-serif"; g.textAlign = "right"; g.textBaseline = "middle"; g.fillText(`Bia ${stage}`, 300, 405);
    if (breakT <= 0) {
      const b = board, sx = shake ? Math.sin(t * 90) * 3 * shake : 0, sy = shake ? -4 * shake : 0;
      g.save();
      g.translate(C.x + sx, C.y + sy);
      g.rotate(rot);
      // the darts in it, out from the rim (drawn first: the board's face covers their tips)
      for (const s of b.stuck) { g.save(); g.rotate(s.a - Math.PI / 2); g.translate(0, b.r - 10); dart(g); g.restore(); }
      for (const k of b.coins) if (k.alive) {   // old coins with a square hole, sitting on the rim
        const x = Math.cos(k.a) * (b.r + 13), y = Math.sin(k.a) * (b.r + 13);
        g.fillStyle = "#B8862B"; g.beginPath(); g.arc(x, y, 11, 0, Math.PI * 2); g.fill();
        g.fillStyle = "#F2C14E"; g.beginPath(); g.arc(x, y, 9, 0, Math.PI * 2); g.fill();
        g.fillStyle = "#B8862B"; g.fillRect(x - 3, y - 3, 6, 6);
      }
      if (b.boss) {
        // the festival drum: a red rim with gold studs round a cream skin, a sun in the middle
        g.fillStyle = "#6E1C18"; g.beginPath(); g.arc(0, 0, b.r + 6, 0, Math.PI * 2); g.fill();
        g.fillStyle = "#E8D2A8"; g.beginPath(); g.arc(0, 0, b.r, 0, Math.PI * 2); g.fill();
        g.strokeStyle = "#B8322A"; g.lineWidth = 3; g.beginPath(); g.arc(0, 0, b.r * 0.62, 0, Math.PI * 2); g.stroke();
        for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2; g.fillStyle = "#F2C14E"; g.beginPath(); g.arc(Math.cos(a) * (b.r + 2), Math.sin(a) * (b.r + 2), 2.6, 0, Math.PI * 2); g.fill(); }
        g.fillStyle = "#B8322A"; g.beginPath();
        for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI * 2, rr = k % 2 ? b.r * 0.18 : b.r * 0.42; g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
        g.closePath(); g.fill();
      } else {
        // a round of wood with its growth rings, painted red rings and a bull
        g.fillStyle = "#7A4E26"; g.beginPath(); g.arc(0, 0, b.r + 4, 0, Math.PI * 2); g.fill();
        g.fillStyle = WOOD[0]; g.beginPath(); g.arc(0, 0, b.r, 0, Math.PI * 2); g.fill();
        g.strokeStyle = "rgba(90,55,25,.35)"; g.lineWidth = 1.5;
        for (let k = 1; k < 6; k++) { g.beginPath(); g.arc(3, -2, (b.r * k) / 6.2, 0, Math.PI * 2); g.stroke(); }
        g.fillStyle = "#D8342A"; g.beginPath(); g.arc(0, 0, b.r * 0.42, 0, Math.PI * 2); g.fill();
        g.fillStyle = WOOD[2]; g.beginPath(); g.arc(0, 0, b.r * 0.28, 0, Math.PI * 2); g.fill();
        g.fillStyle = "#D8342A"; g.beginPath(); g.arc(0, 0, b.r * 0.12, 0, Math.PI * 2); g.fill();
        g.fillStyle = "#F2C14E"; g.fillRect(-2, -b.r + 6, 4, 10);   // a notch, so the turn shows on an empty board
      }
      g.restore();
    }
    for (const p of pieces) {
      g.save(); g.translate(p.x, p.y); g.rotate(p.a);
      if (p.dart) { g.scale(0.9, 0.9); dart(g); }
      else { g.fillStyle = p.c!; g.beginPath(); g.moveTo(0, -p.s / 2); g.lineTo(p.s / 2, p.s / 3); g.lineTo(-p.s / 2, p.s / 3); g.closePath(); g.fill(); }
      g.restore();
    }
    // the darts still to throw, small and upright along the counter's left; the one in hand
    for (let k = 0; k < Math.min(10, left - (flying ? 0 : 1)); k++) { g.save(); g.translate(18 + k * 13, 352); g.scale(0.5, 0.5); dart(g); g.restore(); }
    if (flying) { g.save(); g.translate(C.x, flying.y); dart(g); g.restore(); }
    else if (!falling && breakT <= 0 && left > 0 && !over) { g.save(); g.translate(C.x, HAND - Math.sin(t * 4) * 2); dart(g); g.restore(); }
    if (falling) { g.save(); g.translate(falling.x, falling.y); g.rotate(falling.a); dart(g); g.restore(); }
    if (board.boss && breakT <= 0 && st < 1.4) label(g, "Trống hội!", 210, 30, 20, "#FFE08A");
    else if (stage === 1 && st < 2.5 && board.stuck.length === 0) label(g, "Chạm để ném · Tap to throw", 210, 30, 15, "#FFE08A");
    for (const p of sparks) {
      g.globalAlpha = Math.max(0, Math.min(1, p.life!));
      if (p.text) { g.fillStyle = "#FFE08A"; g.font = "800 24px 'Baloo 2', system-ui, sans-serif"; g.textAlign = "center"; g.fillText(p.text, p.x, p.y); }
      else { g.fillStyle = p.c!; g.beginPath(); g.arc(p.x, p.y, p.s, 0, Math.PI * 2); g.fill(); }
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
