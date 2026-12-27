// Tết fair mini games, played in a dialog over the field (the booths are in src/world/fair.ts):
//   darts (ném phi tiêu: a spinning board), rings (ném vòng), fishing (câu cá), pot (đập niêu, blindfolded), sack (nhảy bao bố).
// Each game draws on one 2D canvas in a fixed 420 × 420 space and takes mouse, touch and the keyboard (Space / Enter to
// act, arrows to move). Beat a game's target and you get a red envelope (lì xì) with a New Year wish. Best scores stay
// in localStorage.
import { sfx } from "./sound.js";
import { DUSK, backdrop, bottle, gauge, hoop, note, varnish, words } from "./dusk.ts";
import { paint, pen, scrap, stamp } from "./inkwork.ts";
import { blindfolded, onlookers, pot as clayPot, potBeam, potBroken, whiff } from "./potFigures.ts";
import { createDartBoard } from "../festival/dartBoard.ts";
import { createSackRace } from "./sackRace.ts";
import { createFishing } from "./fishing.ts";

const S = 420;
const BEST_KEY = "ttd.fair.best";
const META = {
  darts: { title: "Ném phi tiêu · Darts", how: "Tap (or Space) to throw a dart into the spinning board. Don't hit a dart already in it! Fill a board to get a faster one; coins on the rim are bonus points.", target: 100 },
  rings: { title: "Ném vòng · Ring toss", how: "Five rings. Tap once to aim, tap again to set the throw's strength. Far bottles score more.", target: 40 },
  fishing: { title: "Câu cá · Fishing", how: "Hold (or Space) to charge the cast, let go to cast. When the float dips and shows “!”, tap fast to hook. Then hold to lift the green bar and keep the fish inside it until the gauge fills. Five casts.", target: 50 },
  pot: { title: "Đập niêu · Smash the pot", how: "You are blindfolded. Move (drag, mouse or ← →) and listen to the crowd, then tap (or Space) to swing. Three swings.", target: 70 },
  sack: { title: "Nhảy bao bố · Sack race", how: "Tap (or Space) when the needle is in the green to hop far. Red makes you stumble. Beat the other two kids!", target: 100 },
};
const WISHES = [
  ["An khang thịnh vượng", "Peace, health and prosperity"],
  ["Vạn sự như ý", "May everything go as you wish"],
  ["Tấn tài tấn lộc", "More fortune, more luck"],
  ["Sức khỏe dồi dào", "Health in abundance"],
  ["Năm mới phát tài", "A prosperous new year"],
  ["Code chạy mượt, không bug", "Smooth builds and no bugs"],
  ["Tiền vào như nước", "Money flowing in like water"],
];
const LUCKY = ["10.000₫", "20.000₫", "50.000₫", "100.000₫", "200.000₫"];

let dlg = null, cv = null, g = null, raf = 0, last = 0, cur = null, id = null, over = null;
const parts = [];

/** Each game's best score so far (the field's minimap greys the booths already played). */
export const loadBest = () => { try { return JSON.parse(localStorage.getItem(BEST_KEY) || "{}"); } catch { return {}; } };
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function ensure() {
  if (dlg) return;
  dlg = document.createElement("dialog");
  dlg.id = "minigame";
  dlg.setAttribute("aria-labelledby", "mg-title");
  dlg.innerHTML = `
    <button class="close" aria-label="Close">✕</button>
    <div class="mg-head"><h3 id="mg-title"></h3><p class="mg-how"></p></div>
    <div class="mg-stage">
      <canvas width="${S}" height="${S}" tabindex="0" aria-label="Mini game: tap, click or press Space to play"></canvas>
      <div class="mg-over" hidden></div>
    </div>
    <div class="mg-bar"><span class="mg-score" aria-live="polite"></span><span class="mg-left"></span><span class="mg-best"></span></div>`;
  document.body.appendChild(dlg);
  cv = dlg.querySelector("canvas");
  over = dlg.querySelector(".mg-over");
  dlg.querySelector(".close").addEventListener("click", () => dlg.close());
  dlg.addEventListener("close", stop);
  // pointer: the game sees positions in its 420 × 420 space
  const at = (e) => { const r = cv.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * S, ((e.clientY - r.top) / r.height) * S]; };
  let downAt = null;
  cv.addEventListener("pointerdown", (e) => { e.preventDefault(); cv.setPointerCapture(e.pointerId); downAt = at(e); cur?.down?.(...downAt); });
  cv.addEventListener("pointermove", (e) => { cur?.move?.(...at(e), !!downAt); });
  cv.addEventListener("pointerup", (e) => {
    const p = at(e), tap = downAt && Math.hypot(p[0] - downAt[0], p[1] - downAt[1]) < 12;
    downAt = null;
    cur?.up?.(...p, tap);
  });
  cv.addEventListener("pointercancel", () => { downAt = null; });
  dlg.addEventListener("keydown", (e) => {
    if (!cur || !over.hidden) return;
    if (cur.hold && (e.code === "Space" || e.code === "Enter" || e.code === "ArrowUp")) { e.preventDefault(); if (!e.repeat) cur.hold(true); }   // games played by holding (fishing)
    else if (e.code === "Space" || e.code === "Enter") { e.preventDefault(); cur.act?.(); }
    else if (e.code === "ArrowLeft" || e.code === "ArrowRight") { e.preventDefault(); cur.key?.(e.code, true); }
  });
  dlg.addEventListener("keyup", (e) => { if (e.code === "ArrowLeft" || e.code === "ArrowRight") cur?.key?.(e.code, false); });
  dlg.addEventListener("keyup", (e) => { if (e.code === "Space" || e.code === "Enter" || e.code === "ArrowUp") cur?.hold?.(false); });
}

export function openMiniGame(gameId) {
  ensure();
  id = gameId;
  const m = META[id];
  dlg.querySelector("#mg-title").textContent = m.title;
  dlg.querySelector(".mg-how").textContent = m.how;
  if (!dlg.open) dlg.showModal();
  cv.focus?.();
  start();
}
export function closeMiniGame() { if (dlg?.open) dlg.close(); }

function start() {
  const dpr = Math.min(devicePixelRatio || 1, 2);
  cv.width = cv.height = S * dpr;
  g = cv.getContext("2d");
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  over.hidden = true;
  parts.length = 0;
  let score = 0, ended = false;
  const api = {
    add(n, x, y, quiet = false) { score += n; if (n > 0 && !quiet) float(`+${n}`, x, y); bar(); },   // quiet: the game shows its own
    get score() { return score; },
    left(t) { dlg.querySelector(".mg-left").textContent = t; },
    end() { if (ended) return; ended = true; setTimeout(() => finish(score), 650); },
    get ended() { return ended; },
  };
  const bar = () => {
    dlg.querySelector(".mg-score").textContent = `Score ${score}`;
    const b = loadBest()[id];
    dlg.querySelector(".mg-best").textContent = b ? `Best ${b}` : `Target ${META[id].target}`;
  };
  cur = GAMES[id](api);
  if (import.meta.env.DEV) window.__mg = cur;   // for tests
  bar();
  cancelAnimationFrame(raf);
  last = performance.now();
  const loop = (now) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    cur.update(dt);
    tickParts(dt);
    cur.draw(g);
    varnish(g, S, S);
    drawParts(g);
    raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);
}

function stop() { cancelAnimationFrame(raf); raf = 0; cur = null; }

function finish(score) {
  const best = loadBest();
  const prev = best[id] || 0;
  if (score > prev) { best[id] = score; try { localStorage.setItem(BEST_KEY, JSON.stringify(best)); } catch { /* private mode */ } }
  const won = score >= META[id].target;
  sfx(won ? "success" : "deny");
  const [vi, en] = WISHES[Math.floor(Math.random() * WISHES.length)];
  over.innerHTML = `
    <div class="mg-card">
      <p class="mg-final">${score}<small> points${score > prev && prev ? " · new best!" : ""}</small></p>
      ${won ? `<div class="mg-lixi" aria-label="Red envelope"><b>Lì xì ${LUCKY[Math.min(LUCKY.length - 1, Math.floor(score / META[id].target) + Math.floor(Math.random() * 2))]}</b><span class="vi">${vi}</span><span>${en}</span></div>`
            : `<p class="mg-miss">Reach ${META[id].target} for a lì xì. Try again?</p>`}
      <div class="mg-actions"><button class="btn mg-again">Play again</button><button class="btn ghost mg-done">Back to the fair</button></div>
    </div>`;
  over.hidden = false;
  over.querySelector(".mg-again").addEventListener("click", () => { sfx("click"); start(); });
  over.querySelector(".mg-done").addEventListener("click", () => dlg.close());
  over.querySelector(".mg-again").focus();
  dlg.querySelector(".mg-best").textContent = `Best ${Math.max(prev, score)}`;
}

// ------------------------------------------------------------ shared drawing: particles, floating points, decor
function burst(x, y, colors, n = 16, speed = 140) {
  for (let k = 0; k < n; k++) {
    const a = Math.random() * Math.PI * 2, v = speed * (0.4 + Math.random());
    parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40, life: 0.7 + Math.random() * 0.4, t: 0, c: colors[k % colors.length], r: 2 + Math.random() * 3 });
  }
}
function float(text, x = S / 2, y = S / 2) { parts.push({ x, y, vx: 0, vy: -50, life: 0.9, t: 0, text }); }
function tickParts(dt) {
  for (let k = parts.length - 1; k >= 0; k--) {
    const p = parts[k];
    p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt;
    if (!p.text) p.vy += 320 * dt;
    if (p.t > p.life) parts.splice(k, 1);
  }
}
function drawParts(c) {
  for (const p of parts) {
    const a = 1 - p.t / p.life;
    c.globalAlpha = Math.max(0, a);
    if (p.text) words(c, p.text, p.x, p.y, 24, DUSK.gold);
    else scrap(c, p.x, p.y, p.r * 1.1, p.t * 8 + p.r * 3, p.c);
  }
  c.globalAlpha = 1;
}
const HOOPS = [DUSK.ochre, DUSK.son, DUSK.indigo];   // the rattan rings, bare and dyed
const GLAZE = [DUSK.indigo, DUSK.leaf, DUSK.clay];   // the bottles, far row to near

// ------------------------------------------------------------ the games
const GAMES = {
  // Ném phi tiêu: the spinning board (src/festival/dartBoard.ts, the same game as the festival's darts)
  darts(api) {
    const SOUND = { throw: "click", stick: "cac", coin: "pickup", clash: "deny", clear: "success" };
    const game = createDartBoard({
      onPoints: (n, x, y) => api.add(n, x, y, true),
      onLeft: (left, board) => api.left(`Board ${board} · Darts ${left}`),
      onOver: () => api.end(),
      sound: (n) => sfx(SOUND[n]),
    });
    const throwIt = () => { if (!api.ended) game.throw(); };
    return {
      get safe() { return game.safe; },   // for tests
      update: (dt) => game.update(dt),
      draw: (c) => game.draw(c),
      down: throwIt,
      act: throwIt,
    };
  },

  // Ném vòng: lock the aim (a marker sweeping left and right), then the strength (a bar going up and down)
  rings(api) {
    const bottles = [];
    for (let r = 0; r < 3; r++) {
      const s = 0.72 + r * 0.16, y = 150 + r * 62, n = 4;
      for (let k = 0; k < n; k++) bottles.push({ x: 210 + (k - (n - 1) / 2) * 78 * s, y, s, row: r, ring: null });
    }
    let rings = 5, t = 0, phase = "aim", ax = 210, pw = 0, fly = null;
    const landed = [];
    api.left(`Rings ${rings}`);
    const act = () => {
      if (fly || rings <= 0 || api.ended) return;
      if (phase === "aim") { phase = "power"; t = 0; sfx("click"); return; }
      // throw: the strength sets how far (near rows low on the screen, far ones higher)
      rings--; api.left(`Rings ${rings}`);
      const ty = 300 - pw * 190;
      fly = { x: ax, y0: 400, ty, t: 0 };
      phase = "aim"; t = 0;
      sfx("whoosh");
    };
    return {
      update(dt) {
        t += dt;
        if (phase === "aim" && !fly) ax = 210 + Math.sin(t * 2.1) * 165;
        if (phase === "power") pw = (1 - Math.cos(t * 3.4)) / 2;
        if (fly) {
          fly.t += dt / 0.6;
          if (fly.t >= 1) {
            const hit = bottles.find((b) => !b.ring && Math.abs(b.x - fly.x) < 15 * b.s && Math.abs(b.y - 34 * b.s - fly.ty) < 20 * b.s);
            if (hit) { hit.ring = HOOPS[rings % 3]; api.add([30, 20, 10][hit.row], hit.x, hit.y - 60 * hit.s); burst(hit.x, hit.y - 40 * hit.s, [DUSK.gold, DUSK.cream], 12, 90); sfx("pickup"); }
            else { landed.push({ x: fly.x, y: Math.min(330, fly.ty + 18), s: 0.7 + (fly.ty - 110) / 400 }); sfx("deny"); }
            fly = null;
            if (rings === 0) api.end();
          }
        }
      },
      draw(c) {
        backdrop(c, "rings", S, S);
        for (const l of landed) hoop(c, l.x, l.y, 16 * l.s, 6 * l.s, 3.2, DUSK.ochre);
        for (const b of bottles) {
          const s = b.s;
          if (b.ring) hoop(c, b.x, b.y - 38 * s, 16 * s, 6 * s, 4 * s, b.ring, "back");
          bottle(c, b.x, b.y + 4 * s, s, GLAZE[b.row]);
          if (b.ring) hoop(c, b.x, b.y - 38 * s, 16 * s, 6 * s, 4 * s, b.ring, "front");
          words(c, String([30, 20, 10][b.row]), b.x, b.y - 13 * s, 11 * s + 2, DUSK.cream);
        }
        if (fly) {
          const k = fly.t, y = fly.y0 + (fly.ty - fly.y0) * k - Math.sin(k * Math.PI) * 90, s = 1.2 - 0.6 * k;
          hoop(c, fly.x, y, 18 * s, 7 * s + 4 * (1 - k), 4 * s, HOOPS[rings % 3]);
        }
        // the aim (a chalk line to a little arrow) and the strength
        if (!api.ended) {
          c.save(); c.globalAlpha = phase === "aim" ? 0.95 : 0.5; c.translate(ax, 0);
          stamp(c, "aimLine", -12, 116, 24, 292, (q) => {
            for (let y = 122, i = 0; y < 384; y += 13, i++) pen(q, [[Math.sin(i * 2.1) * 0.5, y], [0.4, y + 3], [Math.sin(i * 1.3) * 0.6, y + 6.5]], 2.8, DUSK.cream, i);
            paint(q, [[0, 384], [0, 384], [-4, 393], [-9.6, 403], [-9.6, 403], [0, 398.4], [9.6, 403], [9.6, 403], [4, 393]], DUSK.cream, { w: 1.1, shade: 2, rim: 0 });
          });
          c.restore();
          gauge(c, 390, 120, 16, 220, phase === "power" ? pw : 0, pw > 0.8 ? DUSK.son : DUSK.gold);
          note(c, phase === "aim" ? "Chạm để ngắm · Tap to aim" : "Chạm để ném · Tap to throw", 210, 366, 14);
        }
        for (let k = 0; k < rings; k++) hoop(c, 26 + k * 24, 400, 9, 4, 3, HOOPS[k % 3]);
      },
      up(x, y, tap) { if (tap) act(); },
      act,
    };
  },

  // Câu cá: drawn in src/game/fishing.ts (cast, wait for the bite, the reel meter, the catch flying into your hand)
  fishing(api) { return createFishing(api, burst); },

  // Đập niêu: blindfolded; the crowd shouts hot or cold as you walk under the pot, three swings of the stick
  pot(api) {
    const potX = rand(70, 350);
    let px = potX < 210 ? rand(250, 360) : rand(60, 170);   // start well away from it
    let want = px, swings = 3, t = 0, swing = 0, smashed = false, missed = [], hitAt = null, faced = px < 210 ? 1 : -1, time = 30, keys = 0, shout = "", shoutT = 0;
    api.left(`Swings ${swings}`);
    const swingIt = () => {
      if (swing > 0 || swings <= 0 || api.ended) return;
      swings--; swing = 0.001; api.left(`Swings ${swings}`);
      sfx("whoosh");
    };
    return {
      update(dt) {
        t += dt;
        if (!api.ended) { time = Math.max(0, time - dt); if (time <= 0) { swings = 0; api.end(); } }
        if (keys) want = clamp(want + keys * 140 * dt, 30, 390);
        const step = clamp(want - px, -150 * dt, 150 * dt);   // a blindfolded walk: not faster than this
        px += step;
        if (swing > 0) {
          swing += dt / 0.35;
          if (swing >= 0.5 && swing - dt / 0.35 < 0.5) {
            if (Math.abs(px - potX) < 24) {
              smashed = true;
              api.add([40, 70, 100][swings], potX, 120);
              burst(potX, 150, [DUSK.clay, DUSK.clayDk, DUSK.gold, DUSK.son], 30, 180);
              sfx("success");
              api.end();
            } else { missed.push(px); sfx("deny"); if (swings === 0) api.end(); }
          }
          if (swing >= 1) swing = 0;
        }
        // the crowd: hot, warm or cold
        const d = Math.abs(px - potX);
        const s = d < 26 ? "Nóng quá! Hot!" : d < 70 ? "Ấm rồi… Warm" : d < 140 ? "Lạnh! Cold" : "Lạnh lắm! Freezing";
        if (s !== shout) { shout = s; shoutT = 0; }
        shoutT += dt;
      },
      draw(c) {
        backdrop(c, "pot", S, S);
        const reveal = api.ended, going = want - px;
        if (smashed && hitAt === null) hitAt = t;
        if (Math.abs(going) > 1 && !swing) faced = going > 0 ? 1 : -1;
        potBeam(c);
        // the pot on its cord (seen only once the game is over)
        if (reveal) { if (smashed) potBroken(c, potX, 142, t - hitAt); else clayPot(c, potX, 142, t); }
        for (const m of missed) whiff(c, m);
        // the blindfold: the evening closes in, but for what is near you
        const vg = c.createRadialGradient(px, 320, 30, px, 320, 240);
        vg.addColorStop(0, "rgba(30,22,48,0)"); vg.addColorStop(1, reveal ? "rgba(30,22,48,.18)" : "rgba(26,19,42,.9)");
        c.fillStyle = vg; c.fillRect(0, 0, S, S);
        blindfolded(c, { x: px, dir: faced, walking: Math.abs(going) > 0.5 && !reveal, stick: swing > 0 ? -0.83 + Math.sin(swing * Math.PI) * 2.2 : -0.83 + Math.sin(t * 2) * 0.05, swing, t, mood: !reveal ? "listen" : smashed ? "joy" : "sad" });
        onlookers(c, t, smashed ? 1 : 0);
        if (!reveal) {
          words(c, shout, 210, 210, 25, shout.startsWith("Nóng") ? "#ee8a5c" : shout.startsWith("Ấm") ? DUSK.gold : "#a9c3cf", "center", Math.min(1, shoutT * 4));
          note(c, `${Math.ceil(time)} s`, 384, 34, 15, DUSK.gold);
        } else note(c, smashed ? "Bể niêu! Smashed!" : "Hụt rồi! The pot was here", 210, 212, 20, smashed ? DUSK.gold : DUSK.cream);
      },
      move(x, y, held) { if (held || matchMedia("(pointer: fine)").matches) want = clamp(x, 30, 390); },
      down(x) { if (!matchMedia("(pointer: fine)").matches) want = clamp(x, 30, 390); },
      up(x, y, tap) { if (tap) swingIt(); },
      key(code, on) { keys = on ? (code === "ArrowLeft" ? -1 : 1) : 0; },
      act: swingIt,
    };
  },

  // Nhảy bao bố: tap in time with the needle to hop; two kids race you to the finish line
  // Nhảy bao bố: drawn in src/game/sackRace.ts (the village night, the crowd, the kids in their rice sacks, the meter)
  sack(api) { return createSackRace(api, burst); },
};
