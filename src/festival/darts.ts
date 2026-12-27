// A03 Ném phi tiêu (GDD v2 phase 2), played as a spinning board (dartBoard.ts): tap (or Space) to throw a dart up into
// the turning board; one that lands on a dart already in it ends the run. Fill a board for a faster one; every fifth is
// the drum; coins on the rim are bonus points. Any score completes, goldAt or more gives the star frame's gold trim.
// The dialog blocks the player's keys (player.ts skips input while a dialog is open). Esc or ✕ before the run ends
// cancels it.
import { DUSK, note, varnish } from "../game/dusk.ts";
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
  dlg.innerHTML = `<button class="x" aria-label="Close">✕</button><h3>Darts</h3>
    <p>Tap (or Space) to throw a dart into the spinning board. Hit a dart that's already there and you lose! Fill the board to get a faster one; coins on the rim are bonus points. Score ${opts.goldAt} or more for a gold rim.</p>
    <canvas width="${S}" height="${S}" tabindex="0" aria-label="Spinning dart board: tap to throw"></canvas>
    <div class="bar"><span class="score"></span><span class="left"></span><span class="best"></span></div>
    <div class="end"><button class="again">Play again</button><button class="done">Done</button></div>`;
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
      onLeft: (left, board) => { info = `Board ${board} · darts left: ${left}`; },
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
    varnish(g, S, S);
    if (finished) {
      note(g, `${score} points`, S / 2, S / 2 - 16, 34, DUSK.gold);
      note(g, score >= opts.goldAt ? "Gold rim for the Star frame!" : "You got the Star frame for your lantern.", S / 2, S / 2 + 32, 15);
    }
    $(".score").textContent = `Score: ${score}`;
    $(".left").textContent = info;
    $(".best").textContent = opts.best != null ? `Best: ${Math.max(opts.best, finished ? score : 0)}` : "";
    raf = requestAnimationFrame(draw);
  }
  dlg.showModal(); cv.focus(); draw();
  const handle = { dialog: dlg, close: () => dlg.close(), get score() { return score; }, get finished() { return finished; },
    /** For tests: whether a throw now lands clear, and throw. */
    get safe() { return game.safe; }, testThrow() { throwIt(); } };
  if (import.meta.env.DEV) (window as unknown as { __darts: typeof handle }).__darts = handle;   // for tests
  return handle;
}
