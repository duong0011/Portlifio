// Tết fair mini games, played in a dialog over the field (the booths are in src/world/fair.ts):
//   darts (ném phi tiêu: a spinning board), rings (ném vòng), fishing (câu cá), pot (đập niêu, blindfolded), sack (nhảy bao bố).
// Each game draws on one 2D canvas in a fixed 420 × 420 space and takes mouse, touch and the keyboard (Space / Enter to
// act, arrows to move). Beat a game's target and you get a red envelope (lì xì) with a New Year wish. Best scores stay
// in localStorage.
import { sfx } from "./sound.js";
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
    if (p.text) { c.fillStyle = "#FFE08A"; c.font = "800 24px 'Baloo 2', system-ui, sans-serif"; c.textAlign = "center"; c.fillText(p.text, p.x, p.y); }
    else { c.fillStyle = p.c; c.beginPath(); c.arc(p.x, p.y, p.r, 0, Math.PI * 2); c.fill(); }
  }
  c.globalAlpha = 1;
}
function sky(c, top = "#1B1530", bottom = "#3A1F2A") {
  const gr = c.createLinearGradient(0, 0, 0, S);
  gr.addColorStop(0, top); gr.addColorStop(1, bottom);
  c.fillStyle = gr; c.fillRect(0, 0, S, S);
}
function lanterns(c, t, y = 26) {
  c.strokeStyle = "rgba(255,210,140,.35)"; c.lineWidth = 1.5;
  c.beginPath(); c.moveTo(0, y - 14); c.quadraticCurveTo(S / 2, y + 10, S, y - 14); c.stroke();
  for (let k = 0; k < 6; k++) {
    const x = 35 + k * 70, yy = y + Math.sin(k * 1.7) * 3 + Math.sin(t * 1.5 + k) * 1.5;
    const gl = c.createRadialGradient(x, yy, 2, x, yy, 26);
    gl.addColorStop(0, "rgba(255,120,80,.45)"); gl.addColorStop(1, "rgba(255,120,80,0)");
    c.fillStyle = gl; c.beginPath(); c.arc(x, yy, 26, 0, Math.PI * 2); c.fill();
    c.fillStyle = "#D8342A"; c.beginPath(); c.ellipse(x, yy, 10, 12, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = "#F2C14E"; c.fillRect(x - 5, yy - 14, 10, 3); c.fillRect(x - 5, yy + 11, 10, 3);
  }
}
function text(c, s, x, y, size = 16, color = "#FBF6E8", align = "center", weight = 700) {
  c.font = `${weight} ${size}px Inter, sans-serif`; c.textAlign = align; c.textBaseline = "middle";
  c.fillStyle = "rgba(0,0,0,.45)"; c.fillText(s, x + 1, y + 2);
  c.fillStyle = color; c.fillText(s, x, y);
}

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
            if (hit) { hit.ring = ["#F2C14E", "#E23B3B", "#3BA5E2"][rings % 3]; api.add([30, 20, 10][hit.row], hit.x, hit.y - 60 * hit.s); burst(hit.x, hit.y - 40 * hit.s, ["#F2C14E", "#fff"], 12, 90); sfx("pickup"); }
            else { landed.push({ x: fly.x, y: Math.min(330, fly.ty + 18), s: 0.7 + (fly.ty - 110) / 400 }); sfx("deny"); }
            fly = null;
            if (rings === 0) api.end();
          }
        }
      },
      draw(c) {
        sky(c); lanterns(c, t);
        // table in perspective
        c.fillStyle = "#7A1E1A"; c.beginPath(); c.moveTo(70, 110); c.lineTo(350, 110); c.lineTo(410, 340); c.lineTo(10, 340); c.closePath(); c.fill();
        c.strokeStyle = "#E8B64A"; c.lineWidth = 3; c.stroke();
        for (const l of landed) { c.strokeStyle = "rgba(242,193,78,.7)"; c.lineWidth = 3; c.beginPath(); c.ellipse(l.x, l.y, 16 * l.s, 6 * l.s, 0, 0, Math.PI * 2); c.stroke(); }
        for (const b of bottles) {
          const s = b.s;
          c.fillStyle = "#2E8F55"; c.beginPath(); c.roundRect(b.x - 11 * s, b.y - 34 * s, 22 * s, 38 * s, 5 * s); c.fill();
          c.fillRect(b.x - 4 * s, b.y - 52 * s, 8 * s, 20 * s);
          c.fillStyle = "rgba(255,255,255,.25)"; c.fillRect(b.x - 7 * s, b.y - 30 * s, 3 * s, 26 * s);
          if (b.ring) { c.strokeStyle = b.ring; c.lineWidth = 4 * s; c.beginPath(); c.ellipse(b.x, b.y - 34 * s, 16 * s, 6 * s, 0, 0, Math.PI * 2); c.stroke(); }
          text(c, String([30, 20, 10][b.row]), b.x, b.y + 12 * s, 10 * s + 2, "#FFE08A");
        }
        if (fly) {
          const k = fly.t, y = fly.y0 + (fly.ty - fly.y0) * k - Math.sin(k * Math.PI) * 90, s = 1.2 - 0.6 * k;
          c.strokeStyle = "#F2C14E"; c.lineWidth = 4 * s; c.beginPath(); c.ellipse(fly.x, y, 18 * s, 7 * s + 4 * (1 - k), 0, 0, Math.PI * 2); c.stroke();
        }
        // aim marker and strength bar
        c.fillStyle = "#B8322A"; c.fillRect(0, 352, S, 68); c.fillStyle = "#E8B64A"; c.fillRect(0, 348, S, 5);
        if (!api.ended) {
          c.strokeStyle = phase === "aim" ? "#FFF6C8" : "rgba(255,246,200,.5)"; c.lineWidth = 3;
          c.beginPath(); c.moveTo(ax, 390); c.lineTo(ax - 10, 405); c.lineTo(ax + 10, 405); c.closePath(); c.stroke();
          c.setLineDash([4, 6]); c.beginPath(); c.moveTo(ax, 385); c.lineTo(ax, 120); c.stroke(); c.setLineDash([]);
          c.fillStyle = "rgba(0,0,0,.4)"; c.fillRect(392, 120, 14, 220);
          if (phase === "power") {
            const gr = c.createLinearGradient(0, 340, 0, 120); gr.addColorStop(0, "#5FD06A"); gr.addColorStop(1, "#E23B3B");
            c.fillStyle = gr; c.fillRect(392, 340 - pw * 220, 14, pw * 220);
          }
          text(c, phase === "aim" ? "Tap to aim" : "Tap to throw", 210, 372, 14, "#FFE08A");
        }
        for (let k = 0; k < rings; k++) { c.strokeStyle = ["#F2C14E", "#E23B3B", "#3BA5E2"][k % 3]; c.lineWidth = 3; c.beginPath(); c.ellipse(26 + k * 22, 400, 9, 4, 0, 0, Math.PI * 2); c.stroke(); }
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
    let want = px, swings = 3, t = 0, swing = 0, smashed = false, missed = [], time = 30, keys = 0, shout = "", shoutT = 0;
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
              burst(potX, 150, ["#9A5530", "#C47A45", "#F2C14E", "#E23B3B"], 30, 180);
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
        sky(c, "#140F1E", "#2A1A22");
        const reveal = api.ended;
        // the pole and the pot (seen only once the game is over)
        c.fillStyle = "#C8B56A"; c.fillRect(0, 70, S, 7);
        if (reveal) {
          c.strokeStyle = "#D8CFA8"; c.lineWidth = 1.5; c.beginPath(); c.moveTo(potX, 77); c.lineTo(potX, 110); c.stroke();
          if (!smashed) { c.fillStyle = "#9A5530"; c.beginPath(); c.ellipse(potX, 140, 30, 27, 0, 0, Math.PI * 2); c.fill(); c.fillStyle = "#7E4426"; c.fillRect(potX - 12, 108, 24, 8); }
        }
        // the blindfold: everything dark but a dim glow around you
        const vg = c.createRadialGradient(px, 330, 20, px, 330, 230);
        vg.addColorStop(0, "rgba(0,0,0,0)"); vg.addColorStop(1, reveal ? "rgba(0,0,0,.2)" : "rgba(0,0,0,.88)");
        c.fillStyle = vg; c.fillRect(0, 0, S, S);
        // crowd silhouettes along the bottom
        c.fillStyle = "#0B0910";
        for (let k = 0; k < 9; k++) { const x = 20 + k * 48; c.beginPath(); c.arc(x, 392 + Math.sin(t * 3 + k) * 2, 16, 0, Math.PI * 2); c.fill(); c.fillRect(x - 18, 400, 36, 30); }
        for (const m of missed) { c.fillStyle = "rgba(255,255,255,.18)"; c.fillRect(m - 1, 90, 2, 40); }
        // you, with the stick
        c.save(); c.translate(px, 300);
        c.fillStyle = "#FFB547"; c.fillRect(-12, -30, 24, 40);
        c.fillStyle = "#E2B48C"; c.beginPath(); c.arc(0, -42, 12, 0, Math.PI * 2); c.fill();
        c.fillStyle = "#D83A2A"; c.fillRect(-13, -47, 26, 7);   // the blindfold
        const ang = swing > 0 ? -2.4 + Math.sin(swing * Math.PI) * 2.2 : -2.4 + Math.sin(t * 2) * 0.05;
        c.rotate(ang + Math.PI / 2); c.fillStyle = "#C8B56A"; c.fillRect(-3, -110, 6, 100);
        c.restore();
        if (!reveal) {
          const a = Math.min(1, shoutT * 4);
          c.globalAlpha = a; text(c, shout, 210, 210, 22, shout.startsWith("Nóng") ? "#FF6B4A" : shout.startsWith("Ấm") ? "#FFC14E" : "#9AD7F0", "center", 800); c.globalAlpha = 1;
          text(c, `${Math.ceil(time)} s`, 392, 40, 13, "#FFE08A", "right");
        } else text(c, smashed ? "Bể niêu! Smashed!" : "Missed! The pot was here", 210, 210, 20, smashed ? "#FFE08A" : "#FBF6E8");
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
