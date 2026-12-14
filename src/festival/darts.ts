// A03 Ném phi tiêu (GDD v2 phase 2): the Throw kit on a canvas in a dialog. Aim with the pointer (or arrows), hold to
// charge (or Space), let go to throw: a weak throw drops low, the hand sways a little. Five darts; any score completes,
// 180 or more gives the star frame's gold trim. The dialog blocks the player's keys (player.ts skips input while a
// dialog is open). Esc or ✕ before the fifth dart cancels the run.
import { throwKit } from "./kits.ts";
import { DARTS, DART_RINGS, dartLanding, dartScore, dartSway } from "./slice.ts";

const S = 420, C = { x: 210, y: 190 }, R = 150;
const css = `
dialog#fest-darts{padding:14px;border:1px solid rgba(232,182,74,.5);border-radius:14px;background:#15131c;color:#f4ead2;width:min(460px,94vw);font:13px Inter,sans-serif}
#fest-darts::backdrop{background:rgba(5,6,10,.55)}
#fest-darts h3{margin:0 30px 4px 0;font:700 17px "Space Grotesk",Inter,sans-serif;color:#ffd86b}
#fest-darts p{margin:0 0 8px;color:#cbbf9f;font-size:12.5px}
#fest-darts canvas{display:block;width:100%;height:auto;aspect-ratio:1;border-radius:10px;touch-action:none;cursor:crosshair;outline:none}
#fest-darts .x{position:absolute;right:10px;top:8px;border:1px solid #e8b64a;background:#6e1c18;color:#ffd86b;border-radius:99px;width:28px;height:28px;cursor:pointer}
#fest-darts .bar{display:flex;justify-content:space-between;margin-top:8px;font-weight:600}
#fest-darts .end{display:none;gap:8px;justify-content:center;margin-top:10px}
#fest-darts .end.on{display:flex}
#fest-darts .end button{font:600 13px Inter,sans-serif;padding:6px 14px;border-radius:99px;border:1px solid #e8b64a;background:#6e1c18;color:#ffd86b;cursor:pointer}
`;

export interface DartsHooks { onFinish(score: number): void; onReplay(): void; onClose(finished: boolean): void }

export function openDarts(hooks: DartsHooks, opts: { assist?: boolean; best?: number | null; goldAt: number }) {
  const style = document.createElement("style"); style.textContent = css; document.head.appendChild(style);
  const dlg = document.createElement("dialog"); dlg.id = "fest-darts";
  dlg.innerHTML = `<button class="x" aria-label="Đóng">✕</button><h3>Ném phi tiêu</h3>
    <p>Rê chuột để ngắm, giữ để nạp lực, thả ra để ném (bàn phím: mũi tên và Space). Ném yếu thì phi tiêu rơi thấp. 5 phi tiêu; từ ${opts.goldAt} điểm có viền vàng.</p>
    <canvas width="${S}" height="${S}" tabindex="0" aria-label="Bảng phi tiêu"></canvas>
    <div class="bar"><span class="score"></span><span class="left"></span><span class="best"></span></div>
    <div class="end"><button class="again">Ném lại</button><button class="done">Xong</button></div>`;
  document.body.appendChild(dlg);
  const cv = dlg.querySelector("canvas")!, g = cv.getContext("2d")!;
  const $ = (s: string) => dlg.querySelector(s) as HTMLElement;
  let kit = throwKit({ period: DARTS.period, assist: opts.assist });
  let hits: { x: number; y: number; pts: number }[] = [], finished = false, t = 0, raf = 0, last = performance.now();
  const aim = { x: 0, y: 0 };
  const board = (e: PointerEvent) => { const r = cv.getBoundingClientRect(); return { x: (((e.clientX - r.left) / r.width) * S - C.x) / R, y: (((e.clientY - r.top) / r.height) * S - C.y) / R }; };
  const setAim = (x: number, y: number) => { aim.x = Math.max(-1.3, Math.min(1.3, x)); aim.y = Math.max(-1.3, Math.min(1.3, y)); kit.setAim(aim.x, aim.y); };
  const score = () => hits.reduce((s, h) => s + h.pts, 0);
  function throwNow() {
    if (finished || !kit.charging) return;
    const shot = kit.release()!;
    const p = dartLanding(aim, shot.power, dartSway(t, opts.assist), opts.assist);
    hits.push({ ...p, pts: dartScore(p) });
    if (hits.length >= DARTS.count) { finished = true; hooks.onFinish(score()); $(".end").classList.add("on"); }
  }
  const press = () => { if (!finished) kit.press(); };
  cv.addEventListener("pointermove", (e) => { const b = board(e); setAim(b.x, b.y); });
  cv.addEventListener("pointerdown", (e) => { e.preventDefault(); cv.setPointerCapture(e.pointerId); const b = board(e); setAim(b.x, b.y); press(); });
  cv.addEventListener("pointerup", throwNow);
  dlg.addEventListener("keydown", (e) => {
    const step = 0.06;
    if (e.code === "Space" && !e.repeat) { e.preventDefault(); press(); }
    else if (e.code === "ArrowLeft") setAim(aim.x - step, aim.y);
    else if (e.code === "ArrowRight") setAim(aim.x + step, aim.y);
    else if (e.code === "ArrowUp") setAim(aim.x, aim.y - step);
    else if (e.code === "ArrowDown") setAim(aim.x, aim.y + step);
  });
  dlg.addEventListener("keyup", (e) => { if (e.code === "Space") { e.preventDefault(); throwNow(); } });
  $(".x").addEventListener("click", () => dlg.close());
  $(".done").addEventListener("click", () => dlg.close());
  $(".again").addEventListener("click", () => { hooks.onReplay(); restart(); });
  dlg.addEventListener("close", () => { cancelAnimationFrame(raf); hooks.onClose(finished); dlg.remove(); style.remove(); });

  function restart() { kit = throwKit({ period: DARTS.period, assist: opts.assist }); hits = []; finished = false; $(".end").classList.remove("on"); cv.focus(); }

  function draw() {
    const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000); last = now; t += dt; kit.update(dt);
    g.fillStyle = "#1d1a24"; g.fillRect(0, 0, S, S);
    // the board: rings from the outside in, red and cream, gold bull
    const cols = ["#e9e1cc", "#b5352b", "#e9e1cc", "#ffd86b"];
    for (let i = DART_RINGS.length - 1; i >= 0; i--) { g.beginPath(); g.arc(C.x, C.y, DART_RINGS[i][0] * R, 0, Math.PI * 2); g.fillStyle = cols[DART_RINGS.length - 1 - i]; g.fill(); }
    g.strokeStyle = "#3a2a20"; g.lineWidth = 6; g.beginPath(); g.arc(C.x, C.y, R + 3, 0, Math.PI * 2); g.stroke();
    g.fillStyle = "#3a2a20"; g.font = "600 12px Inter,sans-serif"; g.textAlign = "center";
    DART_RINGS.forEach(([r, p], i) => { if (i > 0) g.fillText(String(p), C.x, C.y - (DART_RINGS[i - 1][0] + r) / 2 * R + 4); });
    // darts in the board
    for (const h of hits) { const x = C.x + h.x * R, y = C.y + h.y * R; g.fillStyle = "#222"; g.beginPath(); g.arc(x, y, 5, 0, Math.PI * 2); g.fill(); g.fillStyle = "#5ad1ff"; g.fillRect(x - 1.5, y - 16, 3, 12); }
    if (!finished) {
      // the crosshair sways with the hand
      const sw = dartSway(t, opts.assist), k = opts.assist ? 0.5 : 1;
      const x = C.x + (aim.x + sw.x * k) * R, y = C.y + (aim.y + sw.y * k) * R;
      g.strokeStyle = "#5ad1ff"; g.lineWidth = 2; g.beginPath(); g.arc(x, y, 12, 0, Math.PI * 2); g.moveTo(x - 18, y); g.lineTo(x + 18, y); g.moveTo(x, y - 18); g.lineTo(x, y + 18); g.stroke();
      // the power meter
      const p = kit.power;
      g.fillStyle = "#3a2f22"; g.fillRect(60, S - 34, S - 120, 12);
      g.fillStyle = p > 0.85 ? "#7be07b" : "#ffd86b"; g.fillRect(60, S - 34, (S - 120) * p, 12);
      g.fillStyle = "#cbbf9f"; g.fillText(kit.charging ? "Thả để ném" : "Giữ để nạp lực", S / 2, S - 42);
    } else {
      g.fillStyle = "rgba(10,10,14,.6)"; g.fillRect(0, S / 2 - 40, S, 80);
      g.fillStyle = "#ffd86b"; g.font = "800 30px 'Space Grotesk',Inter,sans-serif"; g.fillText(`${score()} điểm`, S / 2, S / 2 + 4);
      g.font = "600 13px Inter,sans-serif"; g.fillStyle = "#f4ead2";
      g.fillText(score() >= opts.goldAt ? "Viền vàng cho khung Ngôi sao!" : "Được khung Ngôi sao cho hoa đăng.", S / 2, S / 2 + 26);
    }
    $(".score").textContent = `Điểm: ${score()}`;
    $(".left").textContent = `Phi tiêu: ${DARTS.count - hits.length}`;
    $(".best").textContent = opts.best != null ? `Kỷ lục: ${Math.max(opts.best, finished ? score() : 0)}` : "";
    raf = requestAnimationFrame(draw);
  }
  dlg.showModal(); cv.focus(); draw();
  return { dialog: dlg, close: () => dlg.close(), get score() { return score(); }, get finished() { return finished; },
    /** For tests: throw one dart at the aim with full power (no sway). */
    testThrow(x: number, y: number) { setAim(x, y); kit.press(); kit.update(DARTS.period); t = 0; throwNow(); } };
}
