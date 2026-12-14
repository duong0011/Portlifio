// The dialogs of the activities after the slice (GDD v2 phases 3–4), on one shell: a modal <dialog> with a title, a line
// of help, a canvas (or a panel), a status bar and an end row (Chơi lại / Xong). ✕ or Esc before the end cancels the run.
// The dialog blocks the player's keys (player.ts skips input while a dialog is open). Every game can be played with the
// pointer and with the keyboard; the drag games trace themselves while Space is held (an alternative to dragging).
// A04 ring toss · A11 lion drum · A08 bánh chưng · A09 the scholar's word · A13 stargazing · A06 lô tô · A15 flowers,
// and the 14/14 postcard. Rules live in rules.ts and kits.ts.
import { cueKit, dragKit, throwKit, type P2 } from "./kits.ts";
import {
  BRANCH_SPOTS, CONSTELLATIONS, FLOWERS, LOTO, RING_PEGS, RINGS, WORDS, WRAP_NAME, WRAP_ORDER, WRAP_SQUARE, WRAP_TIES, brushGuide,
  drumChart, lotoCall, lotoKinh, lotoMark, lotoRound, lotoScore, lotoState, partName, placeBlossom, ringLanding, ringScoreAt,
  ringWobble, skyStars, wrapAdd, wrapNext, wrapState, type WrapItem,
} from "./rules.ts";
import type { LanternState } from "./save.ts";

export interface GameResult { score?: number; choice?: string }
export interface GameHooks { onFinish(r: GameResult): void; onReplay?(): void; onClose(finished: boolean): void }
export interface GameOpts { assist?: boolean; best?: number | null; goldAt?: number }

const css = `
dialog.fest-game{padding:14px;border:1px solid rgba(232,182,74,.5);border-radius:14px;background:#15131c;color:#f4ead2;width:min(480px,94vw);font:13px Inter,sans-serif}
dialog.fest-game::backdrop{background:rgba(5,6,10,.55)}
.fest-game h3{margin:0 30px 4px 0;font:700 17px "Space Grotesk",Inter,sans-serif;color:#ffd86b}
.fest-game p.help{margin:0 0 8px;color:#cbbf9f;font-size:12.5px}
.fest-game canvas{display:block;width:100%;height:auto;border-radius:10px;touch-action:none;outline:none;background:#1d1a24}
.fest-game .x{position:absolute;right:10px;top:8px;border:1px solid #e8b64a;background:#6e1c18;color:#ffd86b;border-radius:99px;width:28px;height:28px;cursor:pointer}
.fest-game .bar{display:flex;justify-content:space-between;gap:8px;margin-top:8px;font-weight:600;min-height:18px}
.fest-game .row{display:flex;flex-wrap:wrap;gap:6px;justify-content:center;margin-top:8px}
.fest-game .row[hidden]{display:none}
.fest-game button.b{font:600 12.5px Inter,sans-serif;padding:6px 12px;border-radius:99px;border:1px solid #e8b64a;background:#6e1c18;color:#ffd86b;cursor:pointer}
.fest-game button.b.alt{background:#221d16;color:#f4ead2;border-color:#6b5a3a}
.fest-game button.b.on{background:#e8b64a;color:#1c1d22}
.fest-game button.b:disabled{opacity:.4;cursor:default}
.fest-game .card{display:grid;grid-template-columns:repeat(5,1fr);gap:4px;margin-top:6px}
.fest-game .card button{font:700 18px var(--mono,monospace);padding:10px 0;border-radius:8px;border:1px solid #6b5a3a;background:#f4ead2;color:#1c1d22;cursor:pointer}
.fest-game .card button.on{background:#b5352b;color:#ffd86b;border-color:#e8b64a}
.fest-game .card button.shake{animation:festShake .25s}
@keyframes festShake{25%{transform:translateX(-3px)}75%{transform:translateX(3px)}}
.fest-game .caller{display:flex;align-items:center;justify-content:center;gap:12px;margin:4px 0}
.fest-game .caller b{font:800 40px "Space Grotesk",Inter,sans-serif;color:#ffd86b;min-width:70px;text-align:center}
.fest-game .caller .line{color:#cbbf9f;font-style:italic;max-width:260px}
.fest-game .timer{height:5px;border-radius:3px;background:#3a2f22;overflow:hidden}.fest-game .timer i{display:block;height:100%;background:#ffd86b}
`;
let styleRefs = 0, styleEl: HTMLStyleElement | null = null;

/** The shell every game sits in. */
function shell(id: string, title: string, help: string, hooks: GameHooks, canvas: { w: number; h: number } | null) {
  if (!styleRefs++) { styleEl = document.createElement("style"); styleEl.textContent = css; document.head.appendChild(styleEl); }
  const dlg = document.createElement("dialog"); dlg.id = id; dlg.className = "fest-game";
  const x = document.createElement("button"); x.className = "x"; x.type = "button"; x.setAttribute("aria-label", "Đóng"); x.textContent = "✕";
  const h = document.createElement("h3"); h.textContent = title;
  const p = document.createElement("p"); p.className = "help"; p.textContent = help;
  const body = document.createElement("div");
  dlg.append(x, h, p, body);
  let cv: HTMLCanvasElement | null = null;
  if (canvas) { cv = document.createElement("canvas"); cv.width = canvas.w; cv.height = canvas.h; cv.tabIndex = 0; cv.style.aspectRatio = `${canvas.w}/${canvas.h}`; body.appendChild(cv); }
  const bar = document.createElement("div"); bar.className = "bar";
  const status = [0, 1, 2].map(() => bar.appendChild(document.createElement("span")));
  const end = document.createElement("div"); end.className = "row"; end.hidden = true;
  dlg.append(bar, end);
  document.body.appendChild(dlg);
  let finished = false, raf = 0, last = performance.now(), frame: ((dt: number) => void) | null = null;
  const button = (parent: HTMLElement, text: string, fn: () => void, cls = "b") => { const b = document.createElement("button"); b.type = "button"; b.className = cls; b.textContent = text; b.onclick = fn; parent.appendChild(b); return b; };
  const replay = { fn: null as null | (() => void) };
  button(end, "Chơi lại", () => { end.hidden = true; finished = false; hooks.onReplay?.(); replay.fn?.(); });
  button(end, "Xong", () => dlg.close());
  x.onclick = () => dlg.close();
  dlg.addEventListener("close", () => {
    cancelAnimationFrame(raf); hooks.onClose(finished); dlg.remove();
    if (!--styleRefs) styleEl?.remove();
  });
  const loop = () => { const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000); last = now; frame?.(dt); raf = requestAnimationFrame(loop); };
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

const GOLD = "#ffd86b", CREAM = "#f4ead2", MUTED = "#cbbf9f", RED = "#b5352b";
const text = (g: CanvasRenderingContext2D, s: string, x: number, y: number, font: string, color: string, align: CanvasTextAlign = "center") => {
  g.font = font; g.fillStyle = color; g.textAlign = align; g.textBaseline = "middle"; g.fillText(s, x, y);
};
const dashed = (g: CanvasRenderingContext2D, pts: P2[], W: number, H: number, color = "rgba(255,216,107,.55)", width = 3) => {
  g.save(); g.setLineDash([8, 8]); g.strokeStyle = color; g.lineWidth = width; g.lineCap = "round";
  g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x * W, y * H) : g.moveTo(x * W, y * H))); g.stroke(); g.restore();
};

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
const drawInk = (g: CanvasRenderingContext2D, ink: P2[][], W: number, H: number, color: string, width: number) => {
  g.save(); g.strokeStyle = color; g.lineWidth = width; g.lineCap = "round"; g.lineJoin = "round";
  for (const s of ink) { if (s.length < 2) continue; g.beginPath(); s.forEach(([x, y], i) => (i ? g.lineTo(x * W, y * H) : g.moveTo(x * W, y * H))); g.stroke(); }
  g.restore();
};

// ============================================================ A04 Ném vòng
export function openRings(hooks: GameHooks, opts: GameOpts) {
  const W = 420, H = 380;
  const sh = shell("fest-rings", "Ném vòng", `Rê chuột (hoặc ←/→) để chọn hướng, giữ để nạp lực (hoặc Space), thả để ném. Lực quyết định vòng bay xa tới đâu. ${RINGS.count} vòng; chai càng xa càng nhiều điểm; từ ${opts.goldAt ?? 90} điểm có viền vàng.`, hooks, { w: W, h: H });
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
    g.fillStyle = "#1d1a24"; g.fillRect(0, 0, W, H);
    // the table
    const a = proj(-1.15, 0), b = proj(1.15, 0), c = proj(1.15, 1.05), d = proj(-1.15, 1.05);
    g.fillStyle = "#5a3a22"; g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.lineTo(c.x, c.y); g.lineTo(d.x, d.y); g.fill();
    g.strokeStyle = "#e8b64a"; g.lineWidth = 2; g.stroke();
    // bottles, back to front
    for (const [i, p] of [...RING_PEGS.entries()].sort((u, v) => v[1].d - u[1].d)) {
      const q = proj(p.x, p.d), s = q.k;
      g.fillStyle = ["#2f8a5c", "#2f6f86", "#8e2820"][Math.round((p.pts - 10) / 10)];
      g.fillRect(q.x - 9 * s, q.y - 46 * s, 18 * s, 40 * s); g.fillRect(q.x - 3.5 * s, q.y - 62 * s, 7 * s, 18 * s);
      text(g, String(p.pts), q.x, q.y - 26 * s, `700 ${Math.round(11 * s + 2)}px Inter`, CREAM);
      for (const r of throws) if (r.ringer && ringScoreAt(r, opts.assist).peg === i && t - r.t0 > 0.45) {
        g.strokeStyle = GOLD; g.lineWidth = 4 * s; g.beginPath(); g.ellipse(q.x, q.y - 14 * s, 16 * s, 6 * s, 0, 0, Math.PI * 2); g.stroke();
      }
    }
    // rings on the table (and the one in the air)
    for (const r of throws) {
      const u = Math.min(1, (t - r.t0) / 0.45), q = proj(r.x * u + aimX * 0 * (1 - u), r.d * u), lift = Math.sin(Math.PI * u) * 70;
      if (r.ringer && u >= 1) continue;
      g.strokeStyle = r.pts ? GOLD : "#e88fa0"; g.lineWidth = 4 * q.k; g.beginPath(); g.ellipse(q.x, q.y - lift - 4, 16 * q.k, 6 * q.k, 0, 0, Math.PI * 2); g.stroke();
    }
    if (!sh.finished && throws.length < RINGS.count) {
      // aim: a dotted line from the hand
      const from = proj(aimX * 0.3, -0.12), to = proj(aimX, 0.9);
      g.save(); g.setLineDash([4, 6]); g.strokeStyle = "rgba(90,209,255,.8)"; g.lineWidth = 2; g.beginPath(); g.moveTo(from.x, from.y); g.lineTo(to.x, to.y); g.stroke(); g.restore();
      const p = kit.power; g.fillStyle = "#3a2f22"; g.fillRect(60, H - 26, W - 120, 10); g.fillStyle = GOLD; g.fillRect(60, H - 26, (W - 120) * p, 10);
      text(g, kit.charging ? "Thả để ném: lực càng mạnh vòng bay càng xa" : "Giữ để nạp lực", W / 2, H - 38, "600 12px Inter", MUTED);
    } else if (sh.finished) {
      g.fillStyle = "rgba(10,10,14,.6)"; g.fillRect(0, H / 2 - 36, W, 72);
      text(g, `${total()} điểm`, W / 2, H / 2 - 6, "800 28px 'Space Grotesk',Inter", GOLD);
      text(g, total() >= (opts.goldAt ?? 90) ? "Viền vàng cho khung Cá chép!" : "Được khung Cá chép cho hoa đăng.", W / 2, H / 2 + 22, "600 13px Inter", CREAM);
    }
    sh.status[0].textContent = `Điểm: ${total()}`; sh.status[1].textContent = `Vòng: ${RINGS.count - throws.length}`;
    sh.status[2].textContent = opts.best != null ? `Kỷ lục: ${Math.max(opts.best, sh.finished ? total() : 0)}` : "";
  });
  return { dialog: sh.dlg, close: sh.close, get score() { return total(); },
    testThrow(x: number, d: number) { const s = ringScoreAt({ x, d }, opts.assist); throws.push({ x, d, pts: s.pts, ringer: s.ringer, t0: t - 1 }); if (throws.length >= RINGS.count) sh.finish({ score: total() }); } };
}

// ============================================================ A11 Trống múa lân
export function openDrum(hooks: GameHooks, opts: GameOpts & { withLion?: boolean }) {
  const W = 420, H = 260;
  const sh = shell("fest-drum", "Trống múa lân", "Gõ trống khi nốt chạm vòng tròn: Space, Enter hoặc bấm vào trống. Lỡ nhịp không sao, lân vẫn múa.", hooks, { w: W, h: H });
  const g = sh.g!, cv = sh.cv!;
  const chart = drumChart(), HIT = 90, SPEED = 210;
  let kit = cueKit(chart, { assist: opts.assist }), t = -0.6, flash = 0, judge = "", judgeT = 0;
  const hit = () => {
    if (sh.finished || t < 0) return;
    const j = kit.press(t); flash = 1;
    if (j) { judge = j === "perfect" ? "Tùng!" : "Cắc"; judgeT = 0.5; }
  };
  cv.addEventListener("pointerdown", (e) => { e.preventDefault(); hit(); });
  sh.dlg.addEventListener("keydown", (e) => { if ((e.code === "Space" || e.code === "Enter") && !e.repeat) { e.preventDefault(); hit(); } });
  sh.onReplay(() => { kit = cueKit(chart, { assist: opts.assist }); t = -0.6; });
  sh.start((dt) => {
    if (!sh.finished) { t += dt; kit.update(t); if (t > chart[chart.length - 1] + 1.2) sh.finish({ score: kit.score() }); }
    flash = Math.max(0, flash - dt * 4); judgeT -= dt;
    g.fillStyle = "#1d1a24"; g.fillRect(0, 0, W, H);
    // the lane and the drum
    g.fillStyle = "#2a2230"; g.fillRect(0, 70, W, 60);
    g.fillStyle = flash > 0 ? `rgba(255,216,107,${0.3 + flash * 0.5})` : "#6e1c18"; g.beginPath(); g.arc(HIT, 100, 30, 0, Math.PI * 2); g.fill();
    g.strokeStyle = GOLD; g.lineWidth = 3; g.stroke();
    for (const c of kit.cues) {
      if (c.judge && c.judge !== "miss") continue;
      const x = HIT + (c.at - t) * SPEED; if (x < -20 || x > W + 20) continue;
      g.fillStyle = c.judge === "miss" ? "#5b4436" : RED; g.beginPath(); g.arc(x, 100, 14, 0, Math.PI * 2); g.fill();
      g.strokeStyle = GOLD; g.lineWidth = 2; g.stroke();
    }
    if (judgeT > 0) text(g, judge, HIT, 48, "800 20px 'Space Grotesk',Inter", GOLD);
    // the lion: its head bobs on each beat struck
    const bob = Math.sin(t * Math.PI * 2 * (104 / 60)) * 4 + flash * 10, lx = 300, ly = 200 - bob;
    g.fillStyle = "#c0392b"; g.beginPath(); g.ellipse(lx, ly, 46, 32, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = GOLD; g.beginPath(); g.ellipse(lx, ly - 26, 40, 10, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#fff"; for (const s of [-1, 1]) { g.beginPath(); g.arc(lx + s * 16, ly - 6, 8, 0, Math.PI * 2); g.fill(); }
    g.fillStyle = "#111"; for (const s of [-1, 1]) { g.beginPath(); g.arc(lx + s * 16, ly - 6, 4, 0, Math.PI * 2); g.fill(); }
    g.fillStyle = "#7be07b"; g.fillRect(lx - 30, ly + 14, 60, 6);
    text(g, t < 0 ? "Chuẩn bị…" : sh.finished ? `${kit.score()} điểm · combo ${kit.bestCombo}` : `Combo ${kit.combo}`, 110, 205, "700 16px Inter", CREAM);
    sh.status[0].textContent = `Tùng ${kit.tally.perfect} · Cắc ${kit.tally.good} · Lỡ ${kit.tally.miss}`;
    sh.status[1].textContent = sh.finished ? "Được khung Đầu lân" : "";
    sh.status[2].textContent = opts.best != null ? `Kỷ lục: ${opts.best}` : "";
  });
  return { dialog: sh.dlg, close: sh.close, get score() { return kit.score(); },
    testPlay() { for (const c of chart) kit.press(c); t = chart[chart.length - 1] + 2; sh.finish({ score: kit.score() }); } };
}

// ============================================================ A08 Gói bánh chưng
export function openWrap(hooks: GameHooks, opts: GameOpts) {
  const W = 360, H = 360;
  const sh = shell("fest-wrap", "Gói bánh chưng", "Xếp đồ lên lá theo thứ tự bà Tư dặn, rồi vẽ theo nét để gấp lá và buộc lạt. Giữ Space để tay tự đi theo nét. Gói xong bánh vào nồi, 30 phút sau quay lại lấy.", hooks, { w: W, h: H });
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
    g.fillStyle = "#1d1a24"; g.fillRect(0, 0, W, H);
    const ox = Math.sin(shake * 60) * shake * 12;
    // the leaves (a green square) and what is on them, layer by layer
    g.fillStyle = "#2f7a3c"; g.fillRect(W * 0.12 + ox, H * 0.12, W * 0.76, H * 0.76);
    const layers = WRAP_ORDER.slice(0, s.filled), col: Record<WrapItem, string> = { la: "#3f9a4c", gao: "#f2efe2", dau: "#e8c34a", thit: "#c46a5a" };
    layers.forEach((it, i) => { const inset = 0.16 + i * 0.035; g.fillStyle = col[it]; g.fillRect(W * inset + ox, H * inset, W * (1 - 2 * inset), H * (1 - 2 * inset)); });
    if (s.stage === "fill") {
      const next = WRAP_ORDER[s.filled];
      text(g, `Tiếp theo: ${WRAP_NAME[next]} (${s.filled + 1}/${WRAP_ORDER.length})`, W / 2, 22, "700 14px Inter", GOLD);
    } else if (s.stage !== "done") {
      dashed(g, guide(), W, H, "rgba(255,216,107,.8)", 4);
      drawInk(g, tr.ink, W, H, "#e9d9a8", 6);
      text(g, s.stage === "fold" ? "Gấp lá: vẽ theo khung vuông" : `Buộc lạt ${s.tie + 1}/2: vẽ theo đường kẻ`, W / 2, 22, "700 14px Inter", GOLD);
      g.fillStyle = "#3a2f22"; g.fillRect(40, H - 16, W - 80, 6); g.fillStyle = GOLD; g.fillRect(40, H - 16, (W - 80) * tr.kit.coverage / 0.85, 6);
    } else {
      g.strokeStyle = "#e9d9a8"; g.lineWidth = 5; g.strokeRect(W * 0.2, H * 0.2, W * 0.6, H * 0.6);
      g.beginPath(); g.moveTo(W / 2, H * 0.08); g.lineTo(W / 2, H * 0.92); g.moveTo(W * 0.08, H / 2); g.lineTo(W * 0.92, H / 2); g.stroke();
      text(g, "Bánh đã vào nồi! Chín sau 30 phút.", W / 2, 22, "700 14px Inter", GOLD);
    }
    sh.status[0].textContent = s.stage === "fill" ? "Xếp đồ" : s.stage === "fold" ? "Gấp lá" : s.stage === "tie" ? "Buộc lạt" : "Xong";
    sh.status[1].textContent = s.mistakes ? `Bà Tư nhắc: ${s.mistakes} lần` : "";
    sh.status[2].textContent = "";
  });
  return { dialog: sh.dlg, close: sh.close,
    testWrap() { for (const it of WRAP_ORDER) wrapAdd(s, it); tr.reset(); refresh(); for (let k = 0; k < 5 && s.stage !== "done"; k++) tr.traceAll(); return s.stage; } };
}

// ============================================================ A09 Xin chữ ông đồ
export function openWord(hooks: GameHooks, opts: GameOpts) {
  const W = 420, H = 320;
  const sh = shell("fest-word", "Xin chữ ông đồ", "Chọn một chữ. Ông đồ viết chữ, bạn vẽ nét bút dưới chữ theo đường chấm (giữ Space để tay tự đi theo nét). Chữ sẽ lên hoa đăng.", hooks, { w: W, h: H });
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
    g.fillStyle = "#c9302c"; g.fillRect(0, 0, W, H);                 // red paper
    g.strokeStyle = GOLD; g.lineWidth = 3; g.strokeRect(10, 10, W - 20, H - 20);
    if (!word) { text(g, "Chọn một chữ ở trên", W / 2, H / 2, "600 16px Inter", "#ffe9b0"); }
    else {
      g.globalAlpha = reveal; text(g, word.text, W / 2, H * 0.36, "italic 700 92px 'Brush Script MT','Segoe Script',Georgia,serif", "#141414"); g.globalAlpha = 1;
      dashed(g, brushGuide(word.part), W, H, "rgba(255,233,176,.85)", 3);
      drawInk(g, tr.ink, W, H, "#141414", 9);
      g.fillStyle = "rgba(0,0,0,.25)"; g.fillRect(40, H - 22, W - 80, 6); g.fillStyle = GOLD; g.fillRect(40, H - 22, (W - 80) * Math.min(1, tr.kit.coverage / 0.85), 6);
    }
    sh.status[0].textContent = word ? `Chữ ${word.text}` : "";
    sh.status[1].textContent = sh.finished ? `Nét bút: ${tr.kit.score()} điểm` : "";
    sh.status[2].textContent = sh.finished ? "Chữ đã lên hoa đăng" : "";
  });
  return { dialog: sh.dlg, close: sh.close,
    testWrite(part: string) { const w = WORDS.find((q) => q.part === part)!; btns[WORDS.indexOf(w)].click(); tr.traceAll(); } };
}

// ============================================================ A13 Ngắm sao
export function openStars(hooks: GameHooks, opts: GameOpts & { constellation: string }) {
  const W = 420, H = 360;
  const c = CONSTELLATIONS.find((q) => q.id === opts.constellation) ?? CONSTELLATIONS[0];
  const sh = shell("fest-stars", "Ngắm sao trên đồi", `Kéo một đường qua các sao sáng theo thứ tự số để nối thành ${c.name} (giữ Space để tự nối).`, hooks, { w: W, h: H });
  const g = sh.g!, faint = skyStars(c.id);
  let t = 0;
  const tr = traceInput(sh, () => c.stars, { tol: 0.04, assist: opts.assist, need: 0.85 }, () => sh.finish({ score: tr.kit.score(), choice: c.id }, false));
  sh.start((dt) => {
    t += dt; tr.update(dt);
    const sky = g.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, "#0b1030"); sky.addColorStop(1, "#1d1a34"); g.fillStyle = sky; g.fillRect(0, 0, W, H);
    for (const f of faint) { g.fillStyle = `rgba(230,235,255,${0.35 + 0.25 * Math.sin(t * 2 + f.p[0] * 40)})`; g.beginPath(); g.arc(f.p[0] * W, f.p[1] * H, f.r, 0, Math.PI * 2); g.fill(); }
    if (sh.finished) { g.strokeStyle = "rgba(207,227,255,.9)"; g.lineWidth = 2; g.beginPath(); c.stars.forEach(([x, y], i) => (i ? g.lineTo(x * W, y * H) : g.moveTo(x * W, y * H))); g.stroke(); }
    else drawInk(g, tr.ink, W, H, "rgba(207,227,255,.75)", 2.5);
    c.stars.forEach(([x, y], i) => {
      g.fillStyle = "#fff"; g.shadowColor = "#cfe3ff"; g.shadowBlur = 12; g.beginPath(); g.arc(x * W, y * H, 4.2, 0, Math.PI * 2); g.fill(); g.shadowBlur = 0;
      if (!sh.finished) text(g, String(i + 1), x * W + 11, y * H - 10, "600 11px Inter", "rgba(255,216,107,.85)");
    });
    // the hill's silhouette
    g.fillStyle = "#0e1a12"; g.beginPath(); g.moveTo(0, H); g.quadraticCurveTo(W * 0.5, H - 70, W, H - 20); g.lineTo(W, H); g.fill();
    if (sh.finished) { text(g, c.name, W / 2, 26, "800 20px 'Space Grotesk',Inter", GOLD); text(g, c.note, W / 2, H - 22, "500 12px Inter", CREAM); }
    sh.status[0].textContent = c.name; sh.status[1].textContent = sh.finished ? "Được Ánh sao bạc" : `${Math.round(Math.min(1, tr.kit.coverage / 0.85) * 100)}%`; sh.status[2].textContent = "";
  });
  return { dialog: sh.dlg, close: sh.close, testJoin() { tr.traceAll(); } };
}

// ============================================================ A06 Lô tô
const LOTO_LINES = ["Cờ ra con mấy, con mấy gì ra…", "Lô tô đây, bà con ơi!", "Ai kinh thì hô lên nghe!", "Số này tròn trịa, dễ thương!", "Ra rồi, ra rồi!"];
export function openLoto(hooks: GameHooks, opts: GameOpts & { seed: number }) {
  const sh = shell("fest-loto", "Lô tô", "Người hô gọi số. Số nào có trên vé thì bấm ngay, trước khi số tiếp theo được gọi. Đủ một hàng là kinh!", hooks, null);
  const caller = document.createElement("div"); caller.className = "caller";
  const num = document.createElement("b"); const line = document.createElement("span"); line.className = "line"; caller.append(num, line);
  const timer = document.createElement("div"); timer.className = "timer"; const ti = document.createElement("i"); timer.appendChild(ti);
  const card = document.createElement("div"); card.className = "card";
  sh.body.append(caller, timer, card);
  const gap = opts.assist ? LOTO.assistGap : LOTO.gap;
  let st = lotoState(lotoRound(opts.seed)), wait = 1.2, current: number | null = null, kinhShown = false;
  const cells = new Map<number, HTMLButtonElement>();
  function build() {
    card.replaceChildren(); cells.clear();
    for (const row of st.round.card) for (const n of row) {
      const b = document.createElement("button"); b.type = "button"; b.textContent = String(n);
      b.onclick = () => { if (sh.finished) return; const r = lotoMark(st, n); if (r === "ok") b.classList.add("on"); else { b.classList.remove("shake"); void b.offsetWidth; b.classList.add("shake"); } };
      card.appendChild(b); cells.set(n, b);
    }
  }
  build();
  sh.dlg.addEventListener("keydown", (e) => { if ((e.code === "Space" || e.code === "Enter") && current !== null && cells.has(current) && document.activeElement === sh.dlg) { e.preventDefault(); cells.get(current)!.click(); } });
  sh.onReplay(() => { st = lotoState(lotoRound(opts.seed + 1 + Math.floor(Math.random() * 1000))); build(); wait = 1.2; current = null; kinhShown = false; });
  sh.start((dt) => {
    if (sh.finished) return;
    wait -= dt;
    if (wait <= 0) {
      const n = lotoCall(st);
      if (n === null) { sh.finish({ score: lotoScore(st) }); num.textContent = "Hết"; line.textContent = lotoKinh(st) ? "Bạn đã kinh!" : "Hết suất. Cảm ơn bà con!"; ti.style.width = "0"; return; }
      current = n; num.textContent = String(n); line.textContent = LOTO_LINES[st.called % LOTO_LINES.length]; wait = gap;
    }
    ti.style.width = `${Math.max(0, (wait / gap) * 100)}%`;
    if (!kinhShown && lotoKinh(st)) { kinhShown = true; line.textContent = "KINH! Cả hàng đã đủ."; }
    sh.status[0].textContent = `Đã gọi: ${st.called}/${LOTO.calls}`; sh.status[1].textContent = `Đánh dấu: ${st.marked.size}`; sh.status[2].textContent = lotoKinh(st) ? "Kinh!" : "";
  });
  return { dialog: sh.dlg, close: sh.close,
    testPlay() { let n: number | null; while ((n = lotoCall(st)) !== null) { current = n; if (cells.has(n)) cells.get(n)!.click(); } sh.finish({ score: lotoScore(st) }); return lotoScore(st); } };
}

// ============================================================ A15 Chợ hoa
export function openFlowers(hooks: GameHooks, opts: GameOpts) {
  const W = 420, H = 340;
  const sh = shell("fest-flowers", "Chợ hoa", "Chọn mai hay đào, rồi kéo từng bông từ giỏ lên các nụ trên cành (Space: gắn bông tiếp theo).", hooks, { w: W, h: H });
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
  const blossom = (x: number, y: number, r: number, color: string) => {
    g.fillStyle = color; for (let k = 0; k < 5; k++) { const a = (k / 5) * Math.PI * 2; g.beginPath(); g.arc(x + Math.cos(a) * r * 0.6, y + Math.sin(a) * r * 0.6, r * 0.55, 0, Math.PI * 2); g.fill(); }
    g.fillStyle = "#b5352b"; g.beginPath(); g.arc(x, y, r * 0.3, 0, Math.PI * 2); g.fill();
  };
  sh.start(() => {
    g.fillStyle = "#1d1a24"; g.fillRect(0, 0, W, H);
    // the vase and the branch
    g.fillStyle = "#2f6f86"; g.fillRect(W * 0.12, H * 0.7, W * 0.16, H * 0.26);
    g.strokeStyle = "#5a3a22"; g.lineWidth = 7; g.lineCap = "round";
    g.beginPath(); g.moveTo(W * 0.2, H * 0.72); g.quadraticCurveTo(W * 0.3, H * 0.45, W * 0.47, H * 0.36); g.quadraticCurveTo(W * 0.62, H * 0.3, W * 0.78, H * 0.38); g.stroke();
    g.lineWidth = 4; g.beginPath(); g.moveTo(W * 0.47, H * 0.36); g.lineTo(W * 0.56, H * 0.48); g.moveTo(W * 0.6, H * 0.33); g.lineTo(W * 0.66, H * 0.3); g.stroke();
    const col = kind ? FLOWERS[kind].color : "#888";
    BRANCH_SPOTS.forEach(([x, y], i) => { if (filled[i]) blossom(x * W, y * H, 13, col); else { g.fillStyle = "#7be07b"; g.beginPath(); g.arc(x * W, y * H, 4, 0, Math.PI * 2); g.fill(); } });
    // the basket
    g.fillStyle = "#a8835c"; g.beginPath(); g.ellipse(basket[0] * W, basket[1] * H, 46, 22, 0, 0, Math.PI * 2); g.fill();
    if (kind) for (let k = 0; k < 4; k++) blossom(basket[0] * W - 24 + k * 16, basket[1] * H - 10, 8, col);
    if (drag) blossom(drag[0] * W, drag[1] * H, 13, col);
    if (!kind) text(g, "Chọn cành mai hoặc cành đào", W / 2, 24, "600 14px Inter", GOLD);
    else if (sh.finished) text(g, `${FLOWERS[kind].name} đã sẵn sàng làm lễ vật`, W / 2, 24, "700 14px Inter", GOLD);
    sh.status[0].textContent = kind ? FLOWERS[kind].name : ""; sh.status[1].textContent = kind ? `${filled.filter(Boolean).length}/${BRANCH_SPOTS.length} bông` : ""; sh.status[2].textContent = "";
  });
  return { dialog: sh.dlg, close: sh.close,
    testArrange(k: keyof typeof FLOWERS) { kinds[Object.keys(FLOWERS).indexOf(k)].click(); for (const s of BRANCH_SPOTS) placeBlossom(filled, s); done(); } };
}

// ============================================================ the postcard (14/14): the lantern, the wish, the night
const LIGHT_COLOR: Record<string, string> = { "light.candle": "#ffc860", "light.firefly": "#b6ff7a", "light.star": "#cfe3ff" };
/** Draws a lantern (2D) from its parts, centred at (x, y), about 2r wide. */
export function drawLantern2D(g: CanvasRenderingContext2D, l: LanternState, x: number, y: number, r: number, gold: string[] = []) {
  const flame = LIGHT_COLOR[l.light] ?? "#ffc860";
  const glow = g.createRadialGradient(x, y - r * 0.2, 2, x, y - r * 0.2, r * 1.6); glow.addColorStop(0, flame); glow.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = glow; g.globalAlpha = 0.55; g.beginPath(); g.arc(x, y - r * 0.2, r * 1.6, 0, Math.PI * 2); g.fill(); g.globalAlpha = 1;
  const edge = gold.includes(l.frame) ? GOLD : "#7a2a22";
  g.lineWidth = 3; g.strokeStyle = edge;
  const f = l.frame;
  if (f === "frame.star") { g.fillStyle = "#e9d27a"; g.beginPath(); for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + (k * Math.PI) / 5, rr = k % 2 ? r * 0.45 : r; g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr * 0.9); } g.closePath(); g.fill(); g.stroke(); }
  else if (f === "frame.carp") { g.fillStyle = "#f08a3c"; g.beginPath(); g.ellipse(x, y, r, r * 0.55, 0, 0, Math.PI * 2); g.fill(); g.stroke(); g.beginPath(); g.moveTo(x + r * 0.9, y); g.lineTo(x + r * 1.4, y - r * 0.4); g.lineTo(x + r * 1.4, y + r * 0.4); g.closePath(); g.fill(); g.stroke(); }
  else if (f === "frame.boat") { g.fillStyle = "#c98a4a"; g.beginPath(); g.moveTo(x - r * 1.1, y); g.lineTo(x + r * 1.1, y); g.lineTo(x + r * 0.7, y + r * 0.5); g.lineTo(x - r * 0.7, y + r * 0.5); g.closePath(); g.fill(); g.stroke(); g.fillStyle = "#f4ead2"; g.beginPath(); g.moveTo(x, y - r); g.lineTo(x, y - r * 0.05); g.lineTo(x + r * 0.6, y - r * 0.05); g.closePath(); g.fill(); }
  else if (f === "frame.lion") { g.fillStyle = "#c0392b"; g.beginPath(); g.ellipse(x, y, r, r * 0.75, 0, 0, Math.PI * 2); g.fill(); g.stroke(); g.fillStyle = GOLD; g.fillRect(x - r * 0.8, y - r * 0.85, r * 1.6, r * 0.25); g.fillStyle = "#fff"; for (const s of [-1, 1]) { g.beginPath(); g.arc(x + s * r * 0.35, y - r * 0.15, r * 0.15, 0, Math.PI * 2); g.fill(); } }
  else { g.fillStyle = "#f2a7b8"; for (let k = 0; k < 7; k++) { const a = Math.PI + (k / 6) * Math.PI; g.beginPath(); g.ellipse(x + Math.cos(a) * r * 0.55, y + Math.sin(a) * r * 0.3, r * 0.32, r * 0.62, a + Math.PI / 2, 0, Math.PI * 2); g.fill(); g.stroke(); } }
  // the flame
  g.fillStyle = flame; g.beginPath(); g.ellipse(x, y - r * 0.25, r * 0.12, r * 0.22, 0, 0, Math.PI * 2); g.fill();
  if (l.word) text(g, partName(l.word) ?? "", x, y + r * 0.95, `italic 700 ${Math.round(r * 0.42)}px Georgia,serif`, "#ffe9b0");
  if (l.offering) text(g, partName(l.offering) ?? "", x, y + r * 1.35, `600 ${Math.round(r * 0.22)}px Inter`, MUTED);
}
export function openPostcard(hooks: GameHooks, p: { lantern: LanternState; wish: string | null; night: number; gold: string[]; stamps: number }) {
  const W = 600, H = 380;
  const sh = shell("fest-postcard", "Bưu thiếp Tết Bên Sông", "Bưu thiếp của bạn, với chiếc hoa đăng gần nhất. Bấm Tải về để lưu ảnh.", hooks, { w: W, h: H });
  const g = sh.g!;
  const draw = () => {
    const sky = g.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, "#101633"); sky.addColorStop(0.6, "#2b1d3a"); sky.addColorStop(1, "#0d2430"); g.fillStyle = sky; g.fillRect(0, 0, W, H);
    const r = rngStars(); for (let k = 0; k < 90; k++) { g.fillStyle = `rgba(255,255,255,${0.3 + r() * 0.6})`; g.fillRect(r() * W, r() * H * 0.55, 1.6, 1.6); }
    g.fillStyle = "#0d2430"; g.fillRect(0, H * 0.68, W, H * 0.32);
    for (let k = 0; k < 8; k++) { g.fillStyle = "rgba(255,200,96,.18)"; g.fillRect(W * 0.38 + k * 4 - 16, H * 0.7 + k * 9, 64 - k * 6, 3); }
    drawLantern2D(g, p.lantern, W * 0.42, H * 0.6, 58, p.gold);
    text(g, "Chúc mừng năm mới", W * 0.42, 52, "800 34px 'Space Grotesk',Inter", GOLD);
    g.strokeStyle = "rgba(232,182,74,.6)"; g.lineWidth = 2; g.strokeRect(12, 12, W - 24, H - 24);
    g.fillStyle = "rgba(251,246,232,.92)"; g.fillRect(W * 0.7, 80, W * 0.26, H - 130);
    text(g, `Đêm giao thừa thứ ${p.night}`, W * 0.83, 104, "700 13px Inter", "#1c1d22");
    text(g, `${p.stamps}/14 dấu Sổ Tết`, W * 0.83, 126, "600 12px Inter", "#6e1c18");
    const words = (p.wish ?? "Năm mới bình an.").split(/\s+/), lines: string[] = []; let cur = "";
    g.font = "italic 13px Georgia,serif";
    for (const w of words) { const t = cur ? `${cur} ${w}` : w; if (g.measureText(t).width > W * 0.22) { lines.push(cur); cur = w; } else cur = t; }
    if (cur) lines.push(cur);
    lines.slice(0, 9).forEach((ln, i) => text(g, ln, W * 0.83, 162 + i * 19, "italic 13px Georgia,serif", "#1c1d22"));
  };
  const row = document.createElement("div"); row.className = "row"; sh.body.appendChild(row);
  sh.button(row, "Tải về", () => { const a = document.createElement("a"); a.download = `tet-ben-song-dem-${p.night}.png`; a.href = sh.cv!.toDataURL("image/png"); a.click(); });
  sh.start(() => {});
  draw();
  return { dialog: sh.dlg, close: sh.close };
}
const rngStars = () => { let a = 12345; return () => ((a = (a * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff); };
