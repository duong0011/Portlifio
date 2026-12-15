// Tết fair mini games, played in a dialog over the field (the booths are in src/world/fair.ts):
//   darts (ném phi tiêu), rings (ném vòng), fishing (câu cá), pot (đập niêu, blindfolded), sack (nhảy bao bố).
// Each game draws on one 2D canvas in a fixed 420 × 420 space and takes mouse, touch and the keyboard (Space / Enter to
// act, arrows to move). Beat a game's target and you get a red envelope (lì xì) with a New Year wish. Best scores stay
// in localStorage.
import { sfx } from "./sound.js";

const S = 420;
const BEST_KEY = "ttd.fair.best";
const META = {
  darts: { title: "Ném phi tiêu · Darts", how: "Six darts. Tap (or Space) when the crosshair is over a balloon. Gold balloons count triple.", target: 50 },
  rings: { title: "Ném vòng · Ring toss", how: "Five rings. Tap once to aim, tap again to set the throw's strength. Far bottles score more.", target: 40 },
  fishing: { title: "Câu cá · Fishing", how: "Fishing off the quay. Tap the river to cast; when the float dips and shows “!”, tap fast to reel in. Forty seconds.", target: 50 },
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
    if (e.code === "Space" || e.code === "Enter") { e.preventDefault(); cur.act?.(); }
    else if (e.code === "ArrowLeft" || e.code === "ArrowRight") { e.preventDefault(); cur.key?.(e.code, true); }
  });
  dlg.addEventListener("keyup", (e) => { if (e.code === "ArrowLeft" || e.code === "ArrowRight") cur?.key?.(e.code, false); });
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
    add(n, x, y) { score += n; if (n > 0) float(`+${n}`, x, y); bar(); },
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
  // Ném phi tiêu: a crosshair drifts over a board of balloons; each tap throws a dart at it
  darts(api) {
    const COLORS = ["#E23B3B", "#3BA5E2", "#E25FB0", "#5FD06A", "#F28A3B"];
    const balloons = [];
    const gold = Math.floor(Math.random() * 12);
    for (let r = 0; r < 3; r++) for (let k = 0; k < 4; k++) {
      const i = r * 4 + k;
      balloons.push({ x: 120 + k * 60 + (r % 2) * 18, y: 120 + r * 62, r: 22, c: i === gold ? "#F2C14E" : COLORS[i % 5], gold: i === gold, alive: true, ph: Math.random() * 6 });
    }
    let darts = 6, t = 0, flying = null;
    const stuck = [];
    const aim = () => ({ x: 210 + 150 * Math.sin(t * 1.15) * Math.cos(t * 0.37), y: 150 + 95 * Math.sin(t * 1.83 + 0.6) });
    api.left(`Darts ${darts}`);
    const throwIt = () => {
      if (flying || darts <= 0) return;
      darts--; api.left(`Darts ${darts}`);
      const a = aim();
      flying = { x0: 210, y0: 410, x: a.x, y: a.y, t: 0 };
      sfx("click");
    };
    return {
      update(dt) {
        t += dt;
        if (flying) {
          flying.t += dt / 0.22;
          if (flying.t >= 1) {
            const { x, y } = flying;
            flying = null;
            const hit = balloons.find((b) => b.alive && Math.hypot(b.x - x, b.y + Math.sin(t * 2 + b.ph) * 3 - y) < b.r + 2);
            if (hit) { hit.alive = false; burst(hit.x, hit.y, [hit.c, "#fff"], 20); api.add(hit.gold ? 30 : 10, hit.x, hit.y - 20); sfx("pickup"); }
            else { stuck.push({ x, y }); sfx("deny"); }
            if (darts === 0 || balloons.every((b) => !b.alive)) api.end();
          }
        }
      },
      draw(c) {
        sky(c); lanterns(c, t);
        // the board
        c.fillStyle = "#6E1C18"; c.fillRect(64, 70, 292, 230);
        c.fillStyle = "#C9A26B"; c.fillRect(74, 80, 272, 210);
        c.strokeStyle = "#E8B64A"; c.lineWidth = 4; c.strokeRect(66, 72, 288, 226);
        for (const b of balloons) if (b.alive) {
          const y = b.y + Math.sin(t * 2 + b.ph) * 3;
          c.strokeStyle = "rgba(60,40,20,.6)"; c.lineWidth = 1; c.beginPath(); c.moveTo(b.x, y + b.r); c.lineTo(b.x, y + b.r + 12); c.stroke();
          c.fillStyle = b.c; c.beginPath(); c.ellipse(b.x, y, b.r * 0.9, b.r, 0, 0, Math.PI * 2); c.fill();
          c.fillStyle = "rgba(255,255,255,.45)"; c.beginPath(); c.ellipse(b.x - 7, y - 8, 4, 7, -0.4, 0, Math.PI * 2); c.fill();
          if (b.gold) text(c, "×3", b.x, y + 1, 12, "#6E1C18");
        }
        for (const s of stuck) { c.fillStyle = "#333"; c.fillRect(s.x - 1.5, s.y - 1.5, 3, 3); c.fillStyle = "#E23B3B"; c.fillRect(s.x - 1, s.y + 2, 2, 12); }
        // counter
        c.fillStyle = "#B8322A"; c.fillRect(0, 330, S, 90); c.fillStyle = "#E8B64A"; c.fillRect(0, 326, S, 6);
        for (let k = 0; k < darts; k++) { c.fillStyle = "#3B3B3B"; c.fillRect(30 + k * 18, 360, 3, 34); c.fillStyle = "#E23B3B"; c.fillRect(27 + k * 18, 386, 9, 10); }
        if (flying) {
          const k = flying.t, x = flying.x0 + (flying.x - flying.x0) * k, y = flying.y0 + (flying.y - flying.y0) * k - Math.sin(k * Math.PI) * 40;
          c.fillStyle = "#3B3B3B"; c.fillRect(x - 1.5, y - 1.5, 3, 18 * (1 - k * 0.6)); c.fillStyle = "#E23B3B"; c.fillRect(x - 4, y + 14 * (1 - k * 0.6), 8, 6);
        }
        if (!api.ended && darts > 0) {
          const a = aim();
          c.strokeStyle = "#FFF6C8"; c.lineWidth = 2;
          c.beginPath(); c.arc(a.x, a.y, 12, 0, Math.PI * 2); c.moveTo(a.x - 18, a.y); c.lineTo(a.x + 18, a.y); c.moveTo(a.x, a.y - 18); c.lineTo(a.x, a.y + 18); c.stroke();
        }
      },
      up(x, y, tap) { if (tap) throwIt(); },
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

  // Câu cá: off the quay's railing into the river. Cast where you tap; a fish comes, nibbles, then bites (the float
  // dips): tap in time to reel it in
  fishing(api) {
    const W = { top: 92, bottom: 318 };   // the river between the far bank and the railing
    const P = { x: 210, y: (W.top + W.bottom) / 2 };
    const inPond = (x, y, m = 0) => x > m && x < S - m && y > W.top + m * 0.6 && y < W.bottom - m * 0.6;
    const spawn = (golden = false) => {
      let x, y;
      do { x = rand(0, S); y = rand(W.top, W.bottom); } while (!inPond(x, y, 30));
      const size = golden ? 1.1 : rand(0.7, 1.3);
      return { x, y, a: rand(0, 6.28), v: rand(25, 45), size, golden, turn: 0, state: "swim", wait: 0 };
    };
    const fish = [spawn(true), ...Array.from({ length: 6 }, () => spawn())];
    let time = 40, t = 0, bob = null, respawn = [];
    api.left(`Time ${time}`);
    const cast = (x, y) => {
      if (!inPond(x, y, 12)) return;
      for (const f of fish) if (f.state !== "swim") { f.state = "swim"; f.v = 70; }   // scared off
      bob = { x, y, state: "wait", t: 0, fish: null };
      sfx("click");
    };
    const reel = () => {
      if (!bob) return false;
      if (bob.state === "bite") {
        const f = bob.fish;
        fish.splice(fish.indexOf(f), 1);
        const pts = f.golden ? 50 : Math.round(f.size * 15);
        api.add(pts, bob.x, bob.y - 30);
        burst(bob.x, bob.y, f.golden ? ["#F2C14E", "#fff"] : ["#9AD7F0", "#fff"], 18, 110);
        sfx("pickup");
        respawn.push(1.6);
        bob = null;
        return true;
      }
      return false;
    };
    return {
      update(dt) {
        t += dt;
        if (!api.ended) {
          time = Math.max(0, time - dt);
          api.left(`Time ${Math.ceil(time)}`);
          if (time <= 0) { bob = null; api.end(); }
        }
        respawn = respawn.map((r) => r - dt).filter((r) => { if (r <= 0) { fish.push(spawn(Math.random() < 0.15)); return false; } return true; });
        if (bob) {
          bob.t += dt;
          if (bob.state === "wait" && !bob.fish && bob.t > 0.6) {
            // the nearest fish in reach comes to the hook
            let best = null, bd = 120;
            for (const f of fish) { const d = Math.hypot(f.x - bob.x, f.y - bob.y); if (d < bd && f.state === "swim") { bd = d; best = f; } }
            if (best) { best.state = "come"; bob.fish = best; }
          }
          if (bob.state === "bite" && bob.t > 0.75) {   // too slow: it gets away
            bob.fish.state = "swim"; bob.fish.v = 80; bob.fish = null; bob.state = "wait"; bob.t = 0;
          }
        }
        for (const f of fish) {
          if (f.state === "come" && bob) {
            const dx = bob.x - f.x, dy = bob.y - f.y, d = Math.hypot(dx, dy);
            f.a = Math.atan2(dy, dx); f.v = 35;
            if (d < 14) { f.state = "nibble"; f.wait = rand(0.5, 1.4); f.v = 0; }
          } else if (f.state === "nibble" && bob) {
            f.wait -= dt;
            if (f.wait <= 0) { f.state = "bite"; bob.state = "bite"; bob.t = 0; sfx("open"); }
          } else if (f.state === "swim") {
            f.turn += dt;
            if (f.turn > 1.2) { f.turn = 0; f.a += rand(-1, 1); }
            f.v += (35 - f.v) * dt;
          }
          if (f.state === "swim" || f.state === "come") {
            const nx = f.x + Math.cos(f.a) * f.v * dt, ny = f.y + Math.sin(f.a) * f.v * dt;
            if (inPond(nx, ny, 22)) { f.x = nx; f.y = ny; } else f.a += Math.PI * 0.6;
          }
        }
      },
      draw(c) {
        // night sky, the far bank with its lights, the river with their reflections shimmering
        sky(c, "#0E1426", "#1A2340");
        c.fillStyle = "#0B1018"; c.beginPath(); c.moveTo(0, 70);
        for (let x = 0; x <= S; x += 30) c.lineTo(x, 62 - Math.abs(Math.sin(x * 0.07)) * 14 - (x % 90 === 0 ? 10 : 0));
        c.lineTo(S, W.top); c.lineTo(0, W.top); c.closePath(); c.fill();
        // lights on the far bank, each with its reflection: a column of short shimmering streaks fading toward us
        const LIGHTS = ["#FFC47A", "#FF6A5A", "#FFE08A", "#7FD0FF"], LX = [22, 61, 118, 152, 197, 246, 268, 315, 362, 398];
        LX.forEach((x, k) => {
          c.fillStyle = LIGHTS[k % 4]; c.fillRect(x - 2, 72 + (k % 3) * 4, 4, 4);
        });
        const gr = c.createLinearGradient(0, W.top, 0, W.bottom);
        gr.addColorStop(0, "#142848"); gr.addColorStop(1, "#0D1B30");
        c.fillStyle = gr; c.fillRect(0, W.top, S, W.bottom - W.top);
        LX.forEach((x, k) => {
          for (let j = 0; j < 9; j++) {
            const y = W.top + 4 + ((k * 5) % 7) + j * 9 + (j * j) * 0.6, w = (14 - j) * (0.8 + 0.3 * Math.sin(t * 2.4 + j * 1.7 + k));
            c.globalAlpha = 0.5 * (1 - j / 9); c.fillStyle = LIGHTS[k % 4];
            c.fillRect(x - w / 2 + Math.sin(t * 1.8 + j * 1.3 + k) * 2.5, y, w, 2);
          }
        });
        c.globalAlpha = 1;
        c.strokeStyle = "rgba(255,255,255,.07)"; c.lineWidth = 1.5;
        for (let k = 0; k < 5; k++) { const y = W.top + 30 + k * 40; c.beginPath(); c.moveTo(0, y); for (let x = 0; x <= S; x += 20) c.lineTo(x, y + Math.sin(x * 0.05 + t * 1.5 + k) * 2.5); c.stroke(); }
        for (const f of fish) {
          c.save(); c.translate(f.x, f.y); c.rotate(f.a); c.scale(f.size, f.size);
          const wig = Math.sin(t * 12 + f.x) * (f.v > 1 ? 0.35 : 0.1);
          c.fillStyle = f.golden ? "#F2C14E" : "rgba(150,190,210,.55)";
          c.beginPath(); c.ellipse(0, 0, 14, 6.5, 0, 0, Math.PI * 2); c.fill();
          c.beginPath(); c.moveTo(-12, 0); c.lineTo(-22, -7 + wig * 10); c.lineTo(-22, 7 + wig * 10); c.closePath(); c.fill();
          c.fillStyle = "#1a1a1a"; c.beginPath(); c.arc(8, -2, 1.4, 0, Math.PI * 2); c.fill();
          c.restore();
        }
        // the quay at our feet: the stone kerb at the water, the promenade, and the iron railing in front, over the river
        c.fillStyle = "#5E5A52"; c.fillRect(0, W.bottom, S, 14);
        c.fillStyle = "#2B2925"; c.fillRect(0, W.bottom + 14, S, S - W.bottom - 14);
        c.fillStyle = "#16191C";
        c.fillRect(0, 300, S, 7); c.fillRect(0, 344, S, 4);
        for (let x = 18; x < S; x += 64) c.fillRect(x, 300, 7, S - 300);
        c.fillStyle = "rgba(255,196,122,.25)"; c.fillRect(0, 300, S, 2);   // lamplight on the top rail
        const tip = { x: 330, y: 250 };
        c.strokeStyle = "#8A5A2B"; c.lineWidth = 5; c.beginPath(); c.moveTo(400, 420); c.lineTo(tip.x, tip.y); c.stroke();
        if (bob) {
          const dip = bob.state === "bite" ? 4 + Math.sin(bob.t * 40) * 2 : Math.sin(t * 3) * 1.2;
          c.strokeStyle = "rgba(255,255,255,.5)"; c.lineWidth = 1; c.beginPath(); c.moveTo(tip.x, tip.y); c.quadraticCurveTo((tip.x + bob.x) / 2, Math.min(tip.y, bob.y) - 40, bob.x, bob.y + dip); c.stroke();
          c.fillStyle = "#E23B3B"; c.beginPath(); c.arc(bob.x, bob.y + dip, 5, Math.PI, 0); c.fill();
          c.fillStyle = "#fff"; c.beginPath(); c.arc(bob.x, bob.y + dip, 5, 0, Math.PI); c.fill();
          if (bob.state === "bite") text(c, "!", bob.x, bob.y - 22, 26, "#FFE08A", "center", 900);
        } else if (!api.ended) text(c, "Tap the river to cast", 210, 340, 14, "#FFE08A");
      },
      get cast() { return !!bob; },
      get biting() { return bob?.state === "bite"; },
      down(x, y) { if (!api.ended && !reel()) cast(x, y); },
      act() { if (!reel() && !bob) cast(P.x + rand(-80, 80), P.y + rand(-50, 50)); },
    };
  },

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
  sack(api) {
    const FIN = 380, START = 40;
    const kids = [
      { x: START, lane: 0, c: "#3BA5E2", hop: 0, cd: rand(0.3, 0.6), you: false, done: 0 },
      { x: START, lane: 1, c: "#5FD06A", hop: 0, cd: rand(0.3, 0.6), you: false, done: 0 },
      { x: START, lane: 2, c: "#FFB547", hop: 0, cd: 0, you: true, done: 0, stun: 0 },
    ];
    let t = 0, needle = 0, go = -1.5, place = 0;
    api.left("Ready…");
    const zone = (n) => { const d = Math.abs(n - 0.5); return d < 0.1 ? "green" : d < 0.24 ? "yellow" : "red"; };
    const hopYou = () => {
      const me = kids[2];
      if (go < 0 || me.done || me.hop > 0 || me.stun > 0 || api.ended) return;
      const z = zone(needle);
      me.hop = 0.001; me.dist = z === "green" ? 26 : z === "yellow" ? 15 : 4;
      if (z === "red") { me.stun = 0.6; sfx("deny"); } else sfx("click");
    };
    return {
      update(dt) {
        t += dt;
        if (go < 0) { go += dt; api.left(go < -1 ? "Ready…" : "Set…"); if (go >= 0) { api.left("Go!"); sfx("open"); } }
        needle = (Math.sin(t * 4.2) + 1) / 2;
        for (const k of kids) {
          if (k.stun > 0) k.stun -= dt;
          if (go >= 0 && !k.you && !k.done && k.hop === 0) {
            k.cd -= dt;
            if (k.cd <= 0) { k.hop = 0.001; k.dist = rand(14, 24); k.cd = rand(0.15, 0.4); }
          }
          if (k.hop > 0) {
            const before = k.hop;
            k.hop += dt / 0.42;
            k.x += (k.dist * (Math.min(1, k.hop) - before));
            if (k.hop >= 1) k.hop = 0;
          }
          if (!k.done && k.x >= FIN) {
            k.done = ++place;
            if (k.you) { api.add([100, 60, 30][k.done - 1], k.x, 230 + k.lane * 60); burst(k.x, 250 + k.lane * 60, ["#F2C14E", "#E23B3B", "#fff"], 24); api.end(); }
          }
        }
        if (!kids[2].done && place >= 2 && !api.ended) { kids[2].done = 3; api.add(30, kids[2].x, 330); api.end(); }
      },
      draw(c) {
        sky(c, "#1B1530", "#203A2C"); lanterns(c, t);
        c.fillStyle = "#2F5A2A"; c.fillRect(0, 170, S, 210);
        for (let l = 0; l < 3; l++) { c.fillStyle = l % 2 ? "#356A30" : "#2F5A2A"; c.fillRect(0, 180 + l * 60, S, 56); }
        c.fillStyle = "#fff"; for (let k = 0; k < 9; k++) { c.fillStyle = k % 2 ? "#fff" : "#222"; c.fillRect(FIN + 8, 180 + k * 20, 8, 20); }
        c.fillStyle = "rgba(255,255,255,.5)"; c.fillRect(START - 4, 180, 3, 176);
        text(c, "ĐÍCH", FIN + 12, 166, 12, "#FFE08A");
        for (const k of kids) {
          const y = 226 + k.lane * 60 - Math.sin(Math.min(1, k.hop) * Math.PI) * 26;
          c.fillStyle = "#B08D57"; c.beginPath(); c.roundRect(k.x - 13, y - 22, 26, 34, 6); c.fill();
          c.fillStyle = k.c; c.fillRect(k.x - 10, y - 38, 20, 18);
          c.fillStyle = "#E2B48C"; c.beginPath(); c.arc(k.x, y - 46, 9, 0, Math.PI * 2); c.fill();
          if (k.you) text(c, "YOU", k.x, y - 66, 11, "#FFE08A");
          if (k.done) text(c, ["1st", "2nd", "3rd"][k.done - 1], k.x - 34, y - 30, 12, "#FFE08A");
        }
        // the timing meter
        c.fillStyle = "rgba(0,0,0,.45)"; c.fillRect(60, 384, 300, 22);
        c.fillStyle = "#E23B3B"; c.fillRect(60, 384, 300, 22);
        c.fillStyle = "#F2C14E"; c.fillRect(60 + 300 * 0.26, 384, 300 * 0.48, 22);
        c.fillStyle = "#5FD06A"; c.fillRect(60 + 300 * 0.4, 384, 300 * 0.2, 22);
        c.fillStyle = "#fff"; c.fillRect(60 + needle * 300 - 2, 378, 4, 34);
        if (go < 0) text(c, go < -1 ? "Ready…" : "Set…", 210, 120, 26, "#FFE08A");
        else if (t < 1.8 + 1.5 && !api.ended) text(c, "Go!", 210, 120, 26, "#5FD06A");
      },
      up(x, y, tap) { if (tap) hopYou(); },
      act: hopYou,
    };
  },
};
