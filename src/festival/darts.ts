// A03 Ném phi tiêu (GDD v2 phase 2), played as a spinning board (dartBoard.ts): tap (or Space) to throw a dart up into
// the turning board; one that lands on a dart already in it ends the run. Fill a board for a faster one; every fifth is
// the drum; coins on the rim are bonus points. Any score completes, goldAt or more gives the star frame's gold trim.
// The dialog blocks the player's keys (player.ts skips input while a dialog is open). Esc or ✕ before the run ends
// cancels it.
import { createDartBoard } from "./dartBoard.ts";
import { sfx } from "../game/sound.js";

const S = 420;
// the layout; the look (the framed board, the title's name plate, the chunky buttons) is the game's UI kit (src/game/ui.css)
const css = `
dialog#fest-darts{width:min(460px,94vw)}
#fest-darts canvas{display:block;width:100%;height:auto;aspect-ratio:1;touch-action:none;cursor:pointer;outline:none}
#fest-darts .bar{display:flex;justify-content:space-between}
#fest-darts .end{display:none;gap:10px;justify-content:center;margin-top:12px}
#fest-darts .end.on{display:flex}
`;
const SOUND = { throw: "click", stick: "cac", coin: "pickup", clash: "deny", clear: "success" } as const;

export interface DartsHooks { onFinish(score: number): void; onReplay(): void; onClose(finished: boolean): void }

export function openDarts(hooks: DartsHooks, opts: { assist?: boolean; best?: number | null; goldAt: number }) {
  const style = document.createElement("style"); style.textContent = css; document.head.appendChild(style);
  const dlg = document.createElement("dialog"); dlg.id = "fest-darts";
  dlg.innerHTML = `<button class="x" aria-label="Đóng">✕</button><h3>Ném phi tiêu</h3>
    <p>Chạm (hoặc Space) để ném phi tiêu vào tấm bia đang xoay. Trúng phi tiêu đã cắm là thua! Cắm đủ để sang bia mới, xoay nhanh hơn; đồng xu trên vành là điểm thưởng. Từ ${opts.goldAt} điểm có viền vàng.</p>
    <canvas width="${S}" height="${S}" tabindex="0" aria-label="Bia phi tiêu đang xoay: chạm để ném"></canvas>
    <div class="bar"><span class="score"></span><span class="left"></span><span class="best"></span></div>
    <div class="end"><button class="again">Ném lại</button><button class="done">Xong</button></div>`;
  document.body.appendChild(dlg);
  const cv = dlg.querySelector("canvas")!, g = cv.getContext("2d")!;
  const dpr = Math.min(devicePixelRatio || 1, 2);
  cv.width = cv.height = S * dpr; g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const $ = (s: string) => dlg.querySelector(s) as HTMLElement;
  let score = 0, finished = false, raf = 0, last = performance.now(), info = "";
  let game = make();
  function make() {
    return createDartBoard({
      onPoints: (n) => { score += n; },
      onLeft: (left, board) => { info = `Bia ${board} · còn ${left} phi tiêu`; },
      onOver: () => { if (finished) return; finished = true; hooks.onFinish(score); $(".end").classList.add("on"); $(".again").focus(); },
      sound: (n) => sfx(SOUND[n]),
    }, { assist: opts.assist });
  }
  const throwIt = () => { if (!finished) game.throw(); };
  cv.addEventListener("pointerdown", (e) => { e.preventDefault(); throwIt(); });
  dlg.addEventListener("keydown", (e) => { if (e.code === "Space" && !e.repeat && document.activeElement === cv) { e.preventDefault(); throwIt(); } });
  $(".x").addEventListener("click", () => dlg.close());
  $(".done").addEventListener("click", () => dlg.close());
  $(".again").addEventListener("click", () => { hooks.onReplay(); restart(); });
  dlg.addEventListener("close", () => { cancelAnimationFrame(raf); hooks.onClose(finished); dlg.remove(); style.remove(); });

  function restart() { score = 0; finished = false; game = make(); $(".end").classList.remove("on"); cv.focus(); }

  function draw() {
    const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000); last = now;
    game.update(dt);
    game.draw(g);
    if (finished) {
      g.fillStyle = "rgba(10,10,14,.6)"; g.fillRect(0, S / 2 - 40, S, 80);
      g.fillStyle = "#ffd86b"; g.font = "800 32px 'Baloo 2',system-ui,sans-serif"; g.textAlign = "center"; g.textBaseline = "alphabetic";
      g.fillText(`${score} điểm`, S / 2, S / 2 + 4);
      g.font = "600 13px Inter,sans-serif"; g.fillStyle = "#f4ead2";
      g.fillText(score >= opts.goldAt ? "Viền vàng cho khung Ngôi sao!" : "Được khung Ngôi sao cho hoa đăng.", S / 2, S / 2 + 26);
    }
    $(".score").textContent = `Điểm: ${score}`;
    $(".left").textContent = info;
    $(".best").textContent = opts.best != null ? `Kỷ lục: ${Math.max(opts.best, finished ? score : 0)}` : "";
    raf = requestAnimationFrame(draw);
  }
  dlg.showModal(); cv.focus(); draw();
  const handle = { dialog: dlg, close: () => dlg.close(), get score() { return score; }, get finished() { return finished; },
    /** For tests: whether a throw now lands clear, and throw. */
    get safe() { return game.safe; }, testThrow() { throwIt(); } };
  if (import.meta.env.DEV) (window as unknown as { __darts: typeof handle }).__darts = handle;   // for tests
  return handle;
}
