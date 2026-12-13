// Rice field: a browser re-creation of the "thousands of plants" optimization.
// naive = every plant drawn and transformed on its own each frame (like one GameObject per plant)
// dod   = plants stored in flat arrays, baked once into horizontal chunks; each frame only the
//         chunks are drawn, swayed by one skew transform each (the "sway shader").

const HORIZON = 0.46;      // horizon height as a fraction of the canvas
const BANDS = 36;          // number of chunks in DOD mode

export function createField(host, { onMode, onStats }) {
  const canvas = document.createElement("canvas");
  canvas.id = "field-canvas";
  canvas.setAttribute("aria-label", "Rice field swaying in the wind");
  host.prepend(canvas);
  const ctx = canvas.getContext("2d");

  let cssW = 0, cssH = 0, dpr = 1;
  let count = 20000, mode = "naive";
  let px, py, ph, pphase, pcol;          // flat typed arrays (the DOD data)
  let sky = null, chunks = [];
  let raf = 0, last = 0, frames = [], costs = [], statT = 0;

  const COLS = ["#2c5e3a", "#3a7445", "#4f9a55", "#5fa851", "#7db65a", "#b8b860"];

  function sizeTo() {
    const r = host.getBoundingClientRect();
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    cssW = Math.max(1, Math.round(r.width));
    cssH = Math.max(1, Math.round(r.height));
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    buildSky();
    seed();
  }

  function buildSky() {
    sky = document.createElement("canvas");
    sky.width = canvas.width; sky.height = canvas.height;
    const g = sky.getContext("2d");
    g.scale(dpr, dpr);
    const hz = cssH * HORIZON;
    const grad = g.createLinearGradient(0, 0, 0, hz);
    grad.addColorStop(0, "#070c1f"); grad.addColorStop(0.75, "#1d2c5a"); grad.addColorStop(1, "#3a4a7a");
    g.fillStyle = grad; g.fillRect(0, 0, cssW, hz + 2);
    let s = 11;
    const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    g.fillStyle = "#fff";
    for (let i = 0; i < 140; i++) { g.globalAlpha = 0.3 + r() * 0.7; g.fillRect(r() * cssW, r() * hz * 0.8, 1.4, 1.4); }
    g.globalAlpha = 1;
    g.fillStyle = "#f4e7c3"; g.beginPath(); g.arc(cssW * 0.8, cssH * 0.14, cssH * 0.045, 0, Math.PI * 2); g.fill();
    // far tree line + bridge silhouette
    g.fillStyle = "#0e1a2c";
    g.beginPath(); g.moveTo(0, hz);
    for (let x = 0; x <= cssW; x += 18) g.lineTo(x, hz - 8 - Math.abs(Math.sin(x * 0.05)) * 14 - (x % 54 === 0 ? 10 : 0));
    g.lineTo(cssW, hz); g.closePath(); g.fill();
    const bx = cssW * 0.22, by = hz - 70;
    g.fillRect(bx - 3, by, 6, 62);
    g.strokeStyle = "#0e1a2c"; g.lineWidth = 1.2;
    for (let k = 1; k <= 5; k++) { g.beginPath(); g.moveTo(bx, by + 4); g.lineTo(bx - k * 22, hz - 10); g.moveTo(bx, by + 4); g.lineTo(bx + k * 22, hz - 10); g.stroke(); }
    g.fillRect(0, hz - 12, cssW, 3);
    // field ground
    const gg = g.createLinearGradient(0, hz, 0, cssH);
    gg.addColorStop(0, "#14301f"); gg.addColorStop(1, "#0a1a10");
    g.fillStyle = gg; g.fillRect(0, hz, cssW, cssH - hz);
  }

  function seed() {
    const hz = cssH * HORIZON;
    px = new Float32Array(count); py = new Float32Array(count); ph = new Float32Array(count);
    pphase = new Float32Array(count); pcol = new Uint8Array(count);
    let s = 4242;
    const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const tmp = [];
    while (tmp.length < count) {
      const d = Math.pow(r(), 1.6);                 // more clumps far away (they're smaller)
      const cy = hz + 6 + (1 - d) * (cssH - hz - 6);
      const depth = (cy - hz) / (cssH - hz);        // 0 far … 1 near
      const cx = r() * cssW, n = 4 + Math.floor(r() * 6), spread = 4 + depth * 22;
      for (let k = 0; k < n && tmp.length < count; k++) {
        const y = Math.min(cssH, cy + (r() - 0.5) * spread * 0.4);
        const col = Math.min(COLS.length - 1, Math.floor(depth * 3.2 + r() * 2.8));
        tmp.push([cx + (r() - 0.5) * spread, y, (8 + depth * 46) * (0.8 + r() * 0.4), r() * Math.PI * 2, col]);
      }
    }
    tmp.sort((a, b) => a[1] - b[1]);                // painter's order: far first
    tmp.forEach((t, i) => { px[i] = t[0]; py[i] = t[1]; ph[i] = t[2]; pphase[i] = t[3]; pcol[i] = t[4]; });
    bakeChunks();
  }

  function drawPlant(g, x, y, h, col) {
    g.strokeStyle = COLS[col];
    g.lineWidth = Math.max(1, h * 0.06);
    g.beginPath();
    g.moveTo(x, y); g.quadraticCurveTo(x - h * 0.1, y - h * 0.55, x - h * 0.32, y - h);
    g.moveTo(x, y); g.quadraticCurveTo(x + h * 0.04, y - h * 0.6, x + h * 0.06, y - h * 1.08);
    g.moveTo(x, y); g.quadraticCurveTo(x + h * 0.14, y - h * 0.5, x + h * 0.36, y - h * 0.86);
    g.stroke();
  }

  // DOD bake: group plants by depth band, render each band once into its own canvas
  function bakeChunks() {
    const hz = cssH * HORIZON;
    chunks = [];
    let i = 0;
    for (let b = 0; b < BANDS; b++) {
      const y0 = hz + ((cssH - hz) * b) / BANDS, y1 = hz + ((cssH - hz) * (b + 1)) / BANDS;
      const start = i;
      while (i < count && py[i] < y1) i++;
      if (i === start) continue;
      let maxH = 0;
      for (let k = start; k < i; k++) maxH = Math.max(maxH, ph[k]);
      const top = y0 - maxH * 1.1, pad = 30;
      const c = document.createElement("canvas");
      c.width = Math.ceil((cssW + pad * 2) * dpr); c.height = Math.ceil((y1 - top + 2) * dpr);
      const g = c.getContext("2d");
      g.setTransform(dpr, 0, 0, dpr, pad * dpr, -top * dpr);
      g.lineCap = "round";
      for (let k = start; k < i; k++) drawPlant(g, px[k], py[k], ph[k], pcol[k]);
      chunks.push({ c, top, bottom: y1, pad, phase: b * 0.42 });
    }
  }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    const t = now / 1000;
    if (last) {
      frames.push(now - last);
      if (frames.length > 40) frames.shift();
    }
    last = now;
    const c0 = performance.now();

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(sky, 0, 0);
    ctx.lineCap = "round";

    if (mode === "naive") {
      // one object per plant: own transform, own state change, own draw
      for (let i = 0; i < count; i++) {
        const sway = Math.sin(t * 1.7 + pphase[i] + px[i] * 0.006) * 0.16;
        ctx.save();
        ctx.setTransform(dpr, 0, 0, dpr, px[i] * dpr, py[i] * dpr);
        ctx.rotate(sway);
        drawPlant(ctx, 0, 0, ph[i], pcol[i]);
        ctx.restore();
      }
    } else {
      // one draw per chunk; the skew is the sway shader
      for (const ch of chunks) {
        const k = Math.sin(t * 1.7 + ch.phase) * 0.12;
        ctx.setTransform(dpr, 0, k * dpr, dpr, (-ch.pad - k * ch.bottom) * dpr, 0);
        ctx.drawImage(ch.c, 0, ch.top, ch.c.width / dpr, ch.c.height / dpr);
      }
    }

    costs.push(performance.now() - c0);
    if (costs.length > 40) costs.shift();
    if (now - statT > 250 && frames.length > 5) {
      statT = now;
      const avg = frames.reduce((a, b) => a + b, 0) / frames.length;
      const ms = costs.reduce((a, b) => a + b, 0) / costs.length;
      onStats({ fps: Math.min(60, Math.round(1000 / avg)), ms, draws: mode === "naive" ? count : chunks.length, count, mode });
    }
  }

  const ro = new ResizeObserver(() => sizeTo());

  return {
    start() { sizeTo(); ro.observe(host); last = 0; frames = []; raf = requestAnimationFrame(frame); },
    stop() { cancelAnimationFrame(raf); ro.disconnect(); },
    setMode(m) { mode = m; frames = []; costs = []; last = 0; onMode(m); },
    setCount(n) { count = n; frames = []; last = 0; if (cssW > 1) seed(); },
    get mode() { return mode; },
    get count() { return count; },
  };
}
