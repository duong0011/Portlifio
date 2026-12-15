// Nhảy bao bố (sack race), the fair's mini game on a 420 × 420 canvas. Three kids in rice sacks hop to the finish; the
// player hops with a tap (or Space) timed on the meter: green is a long hop, yellow a short one, red a stumble.
// Drawn as a cartoon: a village night behind a bamboo fence and a cheering crowd, lanterns and bunting over a mown
// track, burlap sacks with stamps and rope, kids with faces that react, dust, squash and stretch, a wooden meter.
// Used by src/game/minigames.js (which owns the dialog, the score bar and the shared particles).
import { sfx } from "./sound.js";

const S = 420, FIN = 380, START = 40;
const FONT = "'Baloo 2', system-ui, sans-serif";
const INK = "#3A2418";   // the outline of everything drawn
/** Each lane: where its kids stand (their feet), how large they are (the far lane is smaller), its band of track. */
const LANES = [
  { foot: 254, scale: 0.84, top: 214, bottom: 279 },
  { foot: 306, scale: 0.92, top: 279, bottom: 331 },
  { foot: 360, scale: 1.0, top: 331, bottom: 377 },
];
const METER = { x: 60, y: 389, w: 300, h: 16 };
const HOP = 0.42, LAND = 0.14;   // a hop's time, the squash on landing (s)

export interface SackApi {
  add(n: number, x: number, y: number, quiet?: boolean): void;
  left(text: string): void;
  end(): void;
  readonly ended: boolean;
}
type Burst = (x: number, y: number, colors: string[], n?: number, speed?: number) => void;
type Hair = "bowl" | "pigtails" | "band";
interface Kid { x: number; lane: number; shirt: string; hair: Hair; stamp: string; ink: string; you: boolean; hop: number; dist: number; cd: number; done: number; stun: number; land: number; ph: number }
interface Puff { x: number; y: number; vx: number; r: number; t: number; life: number; lane: number }
interface Pop { text: string; color: string; x: number; y: number; t: number }
interface Spark { x: number; y: number; r: number; c: string; t: number }

const rand = (a: number, b: number) => a + Math.random() * (b - a);

export function createSackRace(api: SackApi, burst: Burst) {
  const kids: Kid[] = [
    { x: START, lane: 0, shirt: "#4C9BE8", hair: "bowl", stamp: "GẠO", ink: "#B8362E", you: false, hop: 0, dist: 0, cd: rand(0.3, 0.6), done: 0, stun: 0, land: 0, ph: 0 },
    { x: START, lane: 1, shirt: "#5DC46A", hair: "pigtails", stamp: "NẾP", ink: "#2F5FA8", you: false, hop: 0, dist: 0, cd: rand(0.3, 0.6), done: 0, stun: 0, land: 0, ph: 2 },
    { x: START, lane: 2, shirt: "#FFB02E", hair: "band", stamp: "TẾT", ink: "#C2261E", you: true, hop: 0, dist: 0, cd: 0, done: 0, stun: 0, land: 0, ph: 4 },
  ];
  const me = kids[2];
  const puffs: Puff[] = [], pops: Pop[] = [], fireworks: Spark[][] = [];
  const crowd = makeCrowd();
  let t = 0, needle = 0, go = -1.5, place = 0, cheer = 0, nextFirework = 1.2, bg: HTMLCanvasElement | null = null;
  api.left("Ready…");

  const zone = (n: number) => { const d = Math.abs(n - 0.5); return d < 0.1 ? "green" : d < 0.24 ? "yellow" : "red"; };
  const hopYou = () => {
    if (go < 0 || me.done || me.hop > 0 || me.stun > 0 || api.ended) return;
    const z = zone(needle);
    me.hop = 0.001; me.dist = z === "green" ? 26 : z === "yellow" ? 15 : 4;
    const head = LANES[2].foot - 74, side = me.x + 46;   // beside the head: the YOU marker is over it
    if (z === "red") { me.stun = 0.6; sfx("deny"); pops.push({ text: "Oops!", color: "#FF7A6B", x: side, y: head, t: 0 }); }
    else { sfx("click"); pops.push(z === "green" ? { text: "Perfect!", color: "#8CF29A", x: side, y: head, t: 0 } : { text: "Good", color: "#FFE08A", x: side, y: head, t: 0 }); }
    if (z === "green") cheer = Math.min(1, cheer + 0.35);
  };

  return {
    update(dt: number) {
      t += dt;
      const was = go;
      go += dt;   // keeps counting after the start, so "Go!" fades out
      if (was < 0) { api.left(go < -1 ? "Ready…" : go < 0 ? "Set…" : "Go!"); if (go >= 0) sfx("open"); }
      needle = (Math.sin(t * 4.2) + 1) / 2;
      cheer = Math.max(0.15, cheer - dt * 0.4);
      for (const k of kids) {
        if (k.stun > 0) k.stun -= dt;
        if (k.land > 0) k.land -= dt;
        if (go >= 0 && !k.you && !k.done && k.hop === 0) {
          k.cd -= dt;
          if (k.cd <= 0) { k.hop = 0.001; k.dist = rand(14, 24); k.cd = rand(0.15, 0.4); }
        }
        if (k.hop > 0) {
          const before = k.hop;
          k.hop += dt / HOP;
          k.x += k.dist * (Math.min(1, k.hop) - before);
          if (k.hop >= 1) {
            k.hop = 0; k.land = LAND;
            const L = LANES[k.lane];
            for (let i = 0; i < 4; i++) puffs.push({ x: k.x + rand(-12, 12) * L.scale, y: L.foot + rand(-2, 2), vx: rand(-30, 10), r: rand(3, 5) * L.scale, t: 0, life: rand(0.35, 0.55), lane: k.lane });
          }
        }
        if (!k.done && k.x >= FIN) {
          k.done = ++place;
          cheer = 1;
          const L = LANES[k.lane];
          if (k.you) { api.add([100, 60, 30][k.done - 1], k.x, L.foot - 80); burst(k.x, L.foot - 50, ["#F2C14E", "#E23B3B", "#fff", "#8CF29A"], 30); api.end(); }
        }
      }
      if (!me.done && place >= 2 && !api.ended) { me.done = 3; api.add(30, me.x, LANES[2].foot - 80); api.end(); }
      for (let i = puffs.length - 1; i >= 0; i--) { const p = puffs[i]; p.t += dt; p.x += p.vx * dt; if (p.t > p.life) puffs.splice(i, 1); }
      for (let i = pops.length - 1; i >= 0; i--) { pops[i].t += dt; if (pops[i].t > 0.8) pops.splice(i, 1); }
      // a small firework now and then, high in the sky
      nextFirework -= dt;
      if (nextFirework <= 0) {
        nextFirework = rand(1.6, 3.2);
        const x = rand(60, 300), y = rand(48, 92), c = ["#FFD36B", "#FF7A9A", "#8FD3FF", "#B8F28A"][Math.floor(rand(0, 4))];
        fireworks.push(Array.from({ length: 14 }, (_, i) => ({ x, y, r: i, c, t: 0 })));
      }
      for (let i = fireworks.length - 1; i >= 0; i--) { for (const s of fireworks[i]) s.t += dt; if (fireworks[i][0].t > 1.3) fireworks.splice(i, 1); }
    },

    draw(c: CanvasRenderingContext2D) {
      const dpr = c.getTransform().a || 1;
      if (!bg || bg.width !== Math.round(S * dpr)) bg = background(dpr);
      c.drawImage(bg, 0, 0, S, S);
      drawFireworks(c, fireworks);
      bunting(c, t);
      lanterns(c, t);
      drawCrowd(c, crowd, t, cheer);
      fence(c);
      for (const k of kids) {
        const L = LANES[k.lane];
        for (const p of puffs) if (p.lane === k.lane) puff(c, p);
        drawKid(c, k, L.scale, L.foot, t);
      }
      for (const k of kids) if (k.done) medal(c, k.x + 22 * LANES[k.lane].scale, LANES[k.lane].foot - 74 * LANES[k.lane].scale, k.done);
      if (!me.done) marker(c, me, t);
      for (const p of pops) {
        const a = 1 - p.t / 0.8, s = 1 + 0.35 * Math.max(0, 1 - p.t * 6);
        label(c, p.text, p.x, p.y - p.t * 34, 17 * s, p.color, a);
      }
      meter(c, needle, t, zone(needle) === "green" && go >= 0 && !me.done);
      if (go < 0) countdown(c, go < -1 ? "Ready…" : "Set…", (go + 1.5) % 0.5 / 0.5 + (go < -1 ? 0 : 0), "#FFE08A");
      else if (go < 1.5 && !api.ended) countdown(c, "Go!", go / 1.5, "#8CF29A");
    },
    up(_x: number, _y: number, tap: boolean) { if (tap) hopYou(); },
    act: hopYou,
  };
}

// ------------------------------------------------------------------ the still background, drawn once into a canvas
function background(dpr: number) {
  const cv = document.createElement("canvas");
  cv.width = cv.height = Math.round(S * dpr);
  const c = cv.getContext("2d")!;
  c.scale(dpr, dpr);
  // the night sky
  const sky = c.createLinearGradient(0, 0, 0, 200);
  sky.addColorStop(0, "#120E2E"); sky.addColorStop(0.65, "#2B1D4A"); sky.addColorStop(1, "#4A2B4F");
  c.fillStyle = sky; c.fillRect(0, 0, S, 214);
  const seed = mulberry(7);
  for (let i = 0; i < 46; i++) {
    const x = seed() * S, y = 34 + seed() * 90, r = seed() < 0.15 ? 1.4 : 0.8;
    c.fillStyle = `rgba(255,244,214,${0.35 + seed() * 0.5})`; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
  }
  // the moon, low over the roofs
  const mg = c.createRadialGradient(304, 96, 4, 304, 96, 46);
  mg.addColorStop(0, "rgba(255,236,190,.35)"); mg.addColorStop(1, "rgba(255,236,190,0)");
  c.fillStyle = mg; c.fillRect(250, 40, 110, 110);
  c.fillStyle = "#FFF0C8"; c.beginPath(); c.arc(304, 96, 15, 0, Math.PI * 2); c.fill();
  c.fillStyle = "rgba(230,205,160,.55)"; c.beginPath(); c.arc(299, 92, 3, 0, Math.PI * 2); c.arc(309, 101, 2.2, 0, Math.PI * 2); c.fill();
  // far hills, then the village: tiled roofs with turned-up eaves, lit windows, areca palms
  c.fillStyle = "#2A1F48";
  c.beginPath(); c.moveTo(0, 160);
  for (let x = 0; x <= S; x += 20) c.lineTo(x, 150 + Math.sin(x * 0.021) * 9 + Math.sin(x * 0.057) * 4);
  c.lineTo(S, 214); c.lineTo(0, 214); c.fill();
  const houses = [[-6, 60, 34], [52, 54, 42], [118, 70, 30], [196, 58, 38], [262, 64, 30], [336, 56, 40], [392, 50, 32]];
  for (const [x, w, h] of houses) house(c, x, 186, w, h);
  for (const [x, h] of [[44, 58], [186, 66], [330, 52], [410, 60]]) palm(c, x, 186, h);
  // the track: mown grass in three lanes
  const grass = c.createLinearGradient(0, 210, 0, 378);
  grass.addColorStop(0, "#3E7A34"); grass.addColorStop(1, "#4F9A3E");
  c.fillStyle = grass; c.fillRect(0, 210, S, 168);
  LANES.forEach((L, i) => { c.fillStyle = i % 2 ? "rgba(255,255,255,.05)" : "rgba(0,0,0,.05)"; c.fillRect(0, L.top, S, L.bottom - L.top); });
  c.save(); c.beginPath(); c.rect(0, 212, S, 166); c.clip();
  c.fillStyle = "rgba(255,255,255,.045)";
  for (let x = -200; x < S; x += 44) { c.beginPath(); c.moveTo(x, 378); c.lineTo(x + 22, 378); c.lineTo(x + 22 + 80, 212); c.lineTo(x + 80, 212); c.fill(); }
  c.restore();
  // the trampled dirt edge along the fence
  c.fillStyle = "#6B4A2E"; c.fillRect(0, 208, S, 6);
  c.fillStyle = "rgba(0,0,0,.18)"; c.fillRect(0, 214, S, 3);
  // chalk lines between the lanes
  c.strokeStyle = "rgba(255,255,255,.55)"; c.lineWidth = 2; c.setLineDash([10, 8]);
  for (const y of [LANES[0].bottom, LANES[1].bottom]) { c.beginPath(); c.moveTo(0, y); c.lineTo(S, y); c.stroke(); }
  c.setLineDash([]);
  // grass tufts, mai petals and red paper from the firecrackers
  for (let i = 0; i < 70; i++) {
    const x = seed() * S, y = 218 + seed() * 156, kind = seed();
    if (kind < 0.55) { c.strokeStyle = `rgba(${kind < 0.3 ? "30,70,25" : "120,190,90"},.7)`; c.lineWidth = 1.2; c.beginPath(); c.moveTo(x - 3, y); c.lineTo(x - 1, y - 5); c.moveTo(x, y); c.lineTo(x + 1, y - 6); c.moveTo(x + 3, y); c.lineTo(x + 4, y - 4); c.stroke(); }
    else if (kind < 0.8) { c.fillStyle = "#FFD23F"; petal(c, x, y, seed() * 6); }
    else { c.fillStyle = "#D8342A"; c.save(); c.translate(x, y); c.rotate(seed() * 3); c.fillRect(-2.5, -1, 5, 2); c.restore(); }
  }
  // the start line and the finish: a checkered strip and a red banner on a bamboo pole
  c.fillStyle = "rgba(255,255,255,.85)"; c.fillRect(START - 19, 214, 4, 164);
  for (let y = 214, r = 0; y < 378; y += 7, r++) for (let col = 0; col < 2; col++) {
    c.fillStyle = (r + col) % 2 ? "#F7F2E4" : "#25201C"; c.fillRect(FIN + 6 + col * 7, y, 7, Math.min(7, 378 - y));
  }
  bamboo(c, 404, 96, 214, 5);
  c.fillStyle = "rgba(0,0,0,.25)"; c.beginPath(); c.ellipse(404, 214, 8, 3, 0, 0, Math.PI * 2); c.fill();
  banner(c, 344, 104, 58, 40);
  return cv;
}

function house(c: CanvasRenderingContext2D, x: number, base: number, w: number, h: number) {
  c.fillStyle = "#33254F"; c.fillRect(x + 4, base - h, w - 8, h);
  // the roof, its ends turned up
  c.fillStyle = "#3D2A58";
  c.beginPath(); c.moveTo(x - 6, base - h + 2); c.quadraticCurveTo(x + 2, base - h, x + 6, base - h - 14);
  c.lineTo(x + w - 6, base - h - 14); c.quadraticCurveTo(x + w - 2, base - h, x + w + 6, base - h + 2);
  c.quadraticCurveTo(x + w / 2, base - h - 4, x - 6, base - h + 2); c.fill();
  c.strokeStyle = "rgba(255,200,140,.18)"; c.lineWidth = 1; c.beginPath(); c.moveTo(x + 6, base - h - 14); c.lineTo(x + w - 6, base - h - 14); c.stroke();
  // lit windows with a glow
  for (let k = 0; k < Math.floor((w - 12) / 16); k++) {
    const wx = x + 10 + k * 16, wy = base - h + 8;
    const gl = c.createRadialGradient(wx + 4, wy + 5, 1, wx + 4, wy + 5, 14);
    gl.addColorStop(0, "rgba(255,190,100,.35)"); gl.addColorStop(1, "rgba(255,190,100,0)");
    c.fillStyle = gl; c.fillRect(wx - 10, wy - 9, 28, 28);
    c.fillStyle = "#FFC46B"; c.fillRect(wx, wy, 8, 10);
    c.fillStyle = "#33254F"; c.fillRect(wx + 3.5, wy, 1, 10);
  }
}
function palm(c: CanvasRenderingContext2D, x: number, base: number, h: number) {
  c.strokeStyle = "#2B2046"; c.lineWidth = 3; c.lineCap = "round";
  c.beginPath(); c.moveTo(x, base); c.quadraticCurveTo(x - 4, base - h / 2, x + 2, base - h); c.stroke();
  c.fillStyle = "#2B2046";
  for (let k = 0; k < 6; k++) {
    const a = -Math.PI / 2 + (k - 2.5) * 0.55;
    c.save(); c.translate(x + 2, base - h); c.rotate(a);
    c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(10, -5, 22, 4); c.quadraticCurveTo(10, 1, 0, 0); c.fill();
    c.restore();
  }
}
function petal(c: CanvasRenderingContext2D, x: number, y: number, a: number) {
  for (let k = 0; k < 5; k++) { const b = a + (k / 5) * Math.PI * 2; c.beginPath(); c.arc(x + Math.cos(b) * 1.8, y + Math.sin(b) * 1.8, 1.4, 0, Math.PI * 2); c.fill(); }
  c.fillStyle = "#E0861A"; c.beginPath(); c.arc(x, y, 0.9, 0, Math.PI * 2); c.fill();
}
function bamboo(c: CanvasRenderingContext2D, x: number, top: number, bottom: number, w: number) {
  const g = c.createLinearGradient(x - w, 0, x + w, 0);
  g.addColorStop(0, "#9C7A34"); g.addColorStop(0.45, "#E4C46E"); g.addColorStop(1, "#8A6A2C");
  c.fillStyle = g; c.fillRect(x - w / 2, top, w, bottom - top);
  c.fillStyle = "#6E5222"; for (let y = top + 18; y < bottom; y += 24) c.fillRect(x - w / 2 - 0.5, y, w + 1, 2);
}
function banner(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  c.fillStyle = "rgba(0,0,0,.3)"; c.beginPath(); c.roundRect(x + 2, y + 3, w, h, 4); c.fill();
  const g = c.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, "#E2412F"); g.addColorStop(1, "#A8231B");
  c.fillStyle = g; c.beginPath(); c.moveTo(x, y); c.lineTo(x + w, y); c.lineTo(x + w, y + h); c.lineTo(x + w / 2, y + h - 7); c.lineTo(x, y + h); c.closePath(); c.fill();
  c.strokeStyle = "#F2C14E"; c.lineWidth = 2; c.stroke();
  c.strokeStyle = INK; c.lineWidth = 1; c.beginPath(); c.moveTo(x, y); c.lineTo(x + w + 2, y); c.stroke();
  c.font = `800 17px ${FONT}`; c.textAlign = "center"; c.textBaseline = "middle";
  c.fillStyle = "rgba(0,0,0,.35)"; c.fillText("ĐÍCH", x + w / 2 + 1, y + h / 2 - 2);
  c.fillStyle = "#FFE08A"; c.fillText("ĐÍCH", x + w / 2, y + h / 2 - 3);
}

// ------------------------------------------------------------------ the moving decor
function lanterns(c: CanvasRenderingContext2D, t: number) {
  const y0 = 22;
  c.strokeStyle = "rgba(255,214,150,.45)"; c.lineWidth = 1.5;
  c.beginPath(); c.moveTo(0, y0 - 10); c.quadraticCurveTo(S / 2, y0 + 14, S, y0 - 10); c.stroke();
  for (let k = 0; k < 6; k++) {
    const x = 35 + k * 70, sag = y0 + 2 + Math.sin((k + 0.5) / 6 * Math.PI) * 10, sw = Math.sin(t * 1.6 + k * 1.3) * 0.12;
    c.save(); c.translate(x, sag); c.rotate(sw);
    const gl = c.createRadialGradient(0, 14, 2, 0, 14, 30);
    gl.addColorStop(0, "rgba(255,120,70,.42)"); gl.addColorStop(1, "rgba(255,120,70,0)");
    c.fillStyle = gl; c.beginPath(); c.arc(0, 14, 30, 0, Math.PI * 2); c.fill();
    c.strokeStyle = "rgba(255,214,150,.6)"; c.lineWidth = 1; c.beginPath(); c.moveTo(0, 0); c.lineTo(0, 3); c.stroke();
    const body = c.createRadialGradient(-3, 11, 2, 0, 14, 13);
    body.addColorStop(0, "#FF6A45"); body.addColorStop(1, "#C0241C");
    c.fillStyle = body; c.beginPath(); c.ellipse(0, 14, 11, 11.5, 0, 0, Math.PI * 2); c.fill();
    c.strokeStyle = "rgba(120,20,10,.55)"; c.lineWidth = 1;
    for (const r of [4.5, 9]) { c.beginPath(); c.ellipse(0, 14, r, 11.5, 0, 0, Math.PI * 2); c.stroke(); }
    c.fillStyle = "#F2C14E"; c.beginPath(); c.roundRect(-6, 2, 12, 3.5, 1.5); c.roundRect(-6, 23, 12, 3.5, 1.5); c.fill();
    c.strokeStyle = "#F2C14E"; c.lineWidth = 1.2; c.beginPath();
    for (const dx of [-2, 0, 2]) { c.moveTo(dx, 26.5); c.lineTo(dx + Math.sin(t * 2 + k) * 1.5, 34); }
    c.stroke();
    c.restore();
  }
}
function bunting(c: CanvasRenderingContext2D, t: number) {
  const COLORS = ["#E23B3B", "#F2C14E", "#3BA5E2", "#5DC46A", "#E25FB0"];
  const y0 = 58;
  c.strokeStyle = "rgba(255,240,210,.4)"; c.lineWidth = 1;
  c.beginPath(); c.moveTo(0, y0); c.quadraticCurveTo(S / 2, y0 + 22, S, y0); c.stroke();
  for (let k = 0; k < 17; k++) {
    const u = (k + 0.5) / 17, x = u * S, y = y0 + 4 * u * (1 - u) * 11 * 2 * 0.5 + 4 * u * (1 - u) * 11;
    const sw = Math.sin(t * 2.2 + k * 0.9) * 1.6;
    c.fillStyle = COLORS[k % COLORS.length];
    c.beginPath(); c.moveTo(x - 7, y); c.lineTo(x + 7, y); c.lineTo(x + sw, y + 14); c.closePath(); c.fill();
    c.fillStyle = "rgba(255,255,255,.18)"; c.beginPath(); c.moveTo(x - 7, y); c.lineTo(x, y); c.lineTo(x + sw * 0.5, y + 7); c.closePath(); c.fill();
  }
}
function drawFireworks(c: CanvasRenderingContext2D, list: Spark[][]) {
  for (const fw of list) for (const s of fw) {
    const k = s.t / 1.3, a = s.r / fw.length * Math.PI * 2, d = 26 * (1 - Math.pow(1 - Math.min(1, s.t / 0.6), 3));
    c.globalAlpha = Math.max(0, 1 - k) * 0.85;
    c.fillStyle = s.c; c.beginPath(); c.arc(s.x + Math.cos(a) * d, s.y + Math.sin(a) * d + s.t * s.t * 8, 1.6, 0, Math.PI * 2); c.fill();
  }
  c.globalAlpha = 1;
}

interface Fan { x: number; y: number; s: number; shirt: string; skin: string; hair: string; ph: number; flag: 0 | 1 | 2 }
function makeCrowd(): Fan[] {
  const r = mulberry(31), SHIRTS = ["#7C4A8C", "#3F6FA0", "#A0503E", "#4E8A5A", "#B88A3A", "#8A3F5E"], SKINS = ["#E6B48E", "#D9A27A", "#F0C6A2"];
  const out: Fan[] = [];
  for (const [row, y, s] of [[0, 196, 0.78], [1, 206, 0.9]] as const) {
    for (let x = 6 + row * 9; x < S; x += 19 + r() * 6) {
      out.push({ x, y, s, shirt: SHIRTS[Math.floor(r() * SHIRTS.length)], skin: SKINS[Math.floor(r() * SKINS.length)], hair: r() < 0.2 ? "#5A4636" : "#1E1814", ph: r() * 6, flag: r() < 0.22 ? 1 : r() < 0.3 ? 2 : 0 });
    }
  }
  return out;
}
function drawCrowd(c: CanvasRenderingContext2D, crowd: Fan[], t: number, cheer: number) {
  for (const f of crowd) {
    const bob = Math.abs(Math.sin(t * 6 + f.ph)) * (1 + cheer * 4), y = f.y - bob, s = f.s;
    c.fillStyle = f.shirt; c.beginPath(); c.roundRect(f.x - 8 * s, y - 14 * s, 16 * s, 20 * s, 6 * s); c.fill();
    // an arm up with a flag or a lantern, waving
    if (f.flag) {
      const wave = Math.sin(t * 7 + f.ph) * 0.35 * (0.5 + cheer), hx = f.x + 7 * s + Math.sin(wave) * 6, hy = y - 26 * s;
      c.strokeStyle = f.shirt; c.lineWidth = 3.5 * s; c.lineCap = "round"; c.beginPath(); c.moveTo(f.x + 5 * s, y - 10 * s); c.lineTo(hx, hy); c.stroke();
      if (f.flag === 1) {
        c.strokeStyle = "#D8C49A"; c.lineWidth = 1; c.beginPath(); c.moveTo(hx, hy); c.lineTo(hx, hy - 14 * s); c.stroke();
        c.fillStyle = "#D8342A"; c.beginPath(); c.moveTo(hx, hy - 14 * s); c.lineTo(hx + 12 * s, hy - 10 * s + wave * 3); c.lineTo(hx, hy - 6 * s); c.fill();
        c.fillStyle = "#FFD23F"; c.beginPath(); c.arc(hx + 4 * s, hy - 10 * s, 1.5 * s, 0, Math.PI * 2); c.fill();
      } else {
        c.fillStyle = "#FF8A3D"; c.beginPath(); c.ellipse(hx, hy - 6 * s, 4.5 * s, 5 * s, 0, 0, Math.PI * 2); c.fill();
      }
    }
    c.fillStyle = f.skin; c.beginPath(); c.arc(f.x, y - 21 * s, 7 * s, 0, Math.PI * 2); c.fill();
    c.fillStyle = f.hair; c.beginPath(); c.arc(f.x, y - 23 * s, 7.2 * s, Math.PI * 1.02, Math.PI * 1.98); c.fill();
    // the lanterns' warm light on their faces
    c.fillStyle = "rgba(255,170,90,.18)"; c.beginPath(); c.arc(f.x, y - 21 * s, 7 * s, 0, Math.PI * 2); c.fill();
  }
}
function fence(c: CanvasRenderingContext2D) {
  for (const y of [199, 207]) {
    const g = c.createLinearGradient(0, y - 2, 0, y + 3);
    g.addColorStop(0, "#E4C46E"); g.addColorStop(1, "#8A6A2C");
    c.fillStyle = g; c.fillRect(0, y - 2, S, 4.5);
  }
  for (let x = 10; x < S; x += 30) {
    bamboo(c, x, 190, 212, 5);
    c.fillStyle = "#E8CC7A"; c.beginPath(); c.ellipse(x, 190, 2.5, 1.2, 0, 0, Math.PI * 2); c.fill();
  }
}

// ------------------------------------------------------------------ the kids
function drawKid(c: CanvasRenderingContext2D, k: Kid, sc: number, foot: number, t: number) {
  const h = Math.min(1, k.hop), air = k.hop > 0 ? Math.sin(h * Math.PI) : 0;
  const lift = air * 30 * sc;
  let sx = 1, sy = 1, lean = 0;
  if (k.hop > 0) {
    if (h < 0.12) { const q = h / 0.12; sy = 0.86 + 0.24 * q; sx = 1.1 - 0.14 * q; }   // crouch, then spring up
    else { sy = 1 + 0.1 * air; sx = 1 - 0.05 * air; }
    lean = 0.1 * air;
  } else if (k.land > 0) { const q = k.land / LAND; sy = 1 - 0.16 * q; sx = 1 + 0.14 * q; }
  else sy = 1 + Math.sin(t * 3 + k.ph) * 0.02;
  if (k.stun > 0) lean = Math.sin(t * 22) * 0.12;
  // the shadow stays on the ground, smaller when the kid is up in the air
  c.fillStyle = `rgba(20,30,12,${0.38 - air * 0.18})`;
  c.beginPath(); c.ellipse(k.x, foot + 1, 17 * sc * (1 - air * 0.35), 4.5 * sc * (1 - air * 0.3), 0, 0, Math.PI * 2); c.fill();
  if (k.you) {   // a warm ring under the player
    c.strokeStyle = `rgba(255,214,90,${0.55 + Math.sin(t * 5) * 0.2})`; c.lineWidth = 2;
    c.beginPath(); c.ellipse(k.x, foot + 1, 22 * sc, 6.5 * sc, 0, 0, Math.PI * 2); c.stroke();
  }
  // speed lines behind a hop
  if (air > 0.2) {
    c.strokeStyle = `rgba(255,255,255,${0.35 * air})`; c.lineWidth = 2; c.lineCap = "round";
    for (const dy of [-40, -26, -12]) { c.beginPath(); c.moveTo(k.x - 22 * sc, foot - lift + dy * sc); c.lineTo(k.x - (34 + (dy === -26 ? 8 : 0)) * sc, foot - lift + dy * sc); c.stroke(); }
  }
  c.save();
  c.translate(k.x, foot - lift);
  c.rotate(lean);
  c.scale(sc * sx, sc * sy);
  c.lineJoin = "round"; c.lineCap = "round";
  // the body in its shirt, and the arms down to the sack's rim
  c.fillStyle = k.shirt; c.strokeStyle = INK; c.lineWidth = 1.8;
  c.beginPath(); c.roundRect(-11, -50, 22, 20, 7); c.fill(); c.stroke();
  c.fillStyle = "rgba(255,255,255,.2)"; c.beginPath(); c.roundRect(-8, -48, 7, 12, 3); c.fill();
  c.strokeStyle = INK; c.lineWidth = 6.5; c.beginPath(); c.moveTo(-9, -45); c.lineTo(-15, -34); c.moveTo(9, -45); c.lineTo(15, -34); c.stroke();
  c.strokeStyle = k.shirt; c.lineWidth = 4; c.beginPath(); c.moveTo(-9, -45); c.lineTo(-15, -34); c.moveTo(9, -45); c.lineTo(15, -34); c.stroke();
  head(c, k, t, air);
  sack(c, k);
  // the hands, holding the rim
  c.fillStyle = "#F6C9A0"; c.strokeStyle = INK; c.lineWidth = 1.5;
  for (const x of [-15, 15]) { c.beginPath(); c.arc(x, -33, 3.6, 0, Math.PI * 2); c.fill(); c.stroke(); }
  c.restore();
  // dizzy stars round the head after a stumble
  if (k.stun > 0) {
    for (let i = 0; i < 3; i++) {
      const a = t * 6 + (i / 3) * Math.PI * 2;
      star(c, k.x + Math.cos(a) * 15 * sc, foot - lift - 80 * sc + Math.sin(a) * 4 * sc, 3.6 * sc, "#FFE08A");
    }
  }
}
function sack(c: CanvasRenderingContext2D, k: Kid) {
  const p = new Path2D();
  p.moveTo(-15, -35);
  p.bezierCurveTo(-20, -22, -19, -6, -14, -1);
  p.quadraticCurveTo(0, 3.5, 14, -1);
  p.bezierCurveTo(19, -6, 20, -22, 15, -35);
  // the gathered rim
  p.quadraticCurveTo(12, -39, 9, -35); p.quadraticCurveTo(6, -39, 3, -35); p.quadraticCurveTo(0, -39, -3, -35);
  p.quadraticCurveTo(-6, -39, -9, -35); p.quadraticCurveTo(-12, -39, -15, -35);
  p.closePath();
  const g = c.createLinearGradient(-18, 0, 18, 0);
  g.addColorStop(0, "#B48A52"); g.addColorStop(0.45, "#D9B57A"); g.addColorStop(1, "#9E7743");
  c.fillStyle = g; c.fill(p);
  // the weave
  c.save(); c.clip(p);
  c.strokeStyle = "rgba(90,60,30,.16)"; c.lineWidth = 0.8;
  c.beginPath();
  for (let y = -38; y < 4; y += 3) { c.moveTo(-20, y); c.lineTo(20, y); }
  for (let x = -20; x < 20; x += 3) { c.moveTo(x, -40); c.lineTo(x, 4); }
  c.stroke();
  // folds, and the stamp in faded ink
  c.strokeStyle = "rgba(90,58,28,.45)"; c.lineWidth = 1.3;
  c.beginPath(); c.moveTo(-8, -28); c.quadraticCurveTo(-10, -18, -7, -8); c.moveTo(9, -26); c.quadraticCurveTo(11, -16, 8, -6); c.stroke();
  c.save(); c.translate(1, -15); c.rotate(-0.08);
  c.strokeStyle = k.ink; c.globalAlpha = 0.6; c.lineWidth = 1.4;
  c.beginPath(); c.roundRect(-10, -6.5, 20, 12, 2); c.stroke();
  c.fillStyle = k.ink; c.font = `800 8.5px ${FONT}`; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(k.stamp, 0, 0);
  c.restore();
  c.restore();
  // the rope tied under the rim
  c.strokeStyle = "#6B4A26"; c.lineWidth = 2.6; c.beginPath(); c.moveTo(-16, -31); c.quadraticCurveTo(0, -28, 16, -31); c.stroke();
  c.strokeStyle = "#C9A060"; c.lineWidth = 1; c.setLineDash([2, 2]); c.beginPath(); c.moveTo(-16, -31); c.quadraticCurveTo(0, -28, 16, -31); c.stroke(); c.setLineDash([]);
  c.strokeStyle = INK; c.lineWidth = 1.8; c.stroke(p);
}
function head(c: CanvasRenderingContext2D, k: Kid, t: number, air: number) {
  const hx = 1, hy = -62, r = 13.5;
  // hair behind the head: the pigtails, the headband's tails
  if (k.hair === "pigtails") {
    for (const s of [-1, 1]) {
      c.fillStyle = "#2A1A12"; c.strokeStyle = INK; c.lineWidth = 1.5;
      c.beginPath(); c.ellipse(hx + s * 15, hy + 3 + air * -2, 5.5, 7, s * 0.4, 0, Math.PI * 2); c.fill(); c.stroke();
      c.fillStyle = "#E23B5A"; c.beginPath(); c.arc(hx + s * 11.5, hy - 3, 3, 0, Math.PI * 2); c.fill();
    }
  }
  if (k.hair === "band") {
    const w = Math.sin(t * 9) * 3 + air * -4;
    c.fillStyle = "#D8342A"; c.strokeStyle = INK; c.lineWidth = 1.3;
    c.beginPath(); c.moveTo(hx - 11, hy - 7); c.quadraticCurveTo(hx - 20, hy - 6 + w, hx - 26, hy - 2 + w); c.lineTo(hx - 24, hy + 2 + w); c.quadraticCurveTo(hx - 18, hy - 1 + w, hx - 11, hy - 3); c.fill(); c.stroke();
    c.beginPath(); c.moveTo(hx - 11, hy - 6); c.quadraticCurveTo(hx - 18, hy + 2 - w, hx - 23, hy + 8 - w); c.lineTo(hx - 20, hy + 9 - w); c.quadraticCurveTo(hx - 15, hy + 3 - w, hx - 11, hy - 3); c.fill(); c.stroke();
  }
  // the face
  c.fillStyle = "#F6C9A0"; c.strokeStyle = INK; c.lineWidth = 1.8;
  c.beginPath(); c.arc(hx, hy, r, 0, Math.PI * 2); c.fill(); c.stroke();
  c.fillStyle = "#F6C9A0"; c.beginPath(); c.arc(hx - 12.5, hy + 1, 3, 0, Math.PI * 2); c.fill(); c.stroke();   // the ear
  // the hair on top
  c.fillStyle = "#2A1A12";
  c.beginPath();
  if (k.hair === "bowl") {
    c.arc(hx, hy - 1, r + 1.5, Math.PI * 0.98, Math.PI * 2.02);
    c.lineTo(hx + r + 1, hy - 2); c.quadraticCurveTo(hx + 6, hy - 6, hx - 2, hy - 5); c.quadraticCurveTo(hx - 9, hy - 3, hx - r - 1.5, hy + 1);
  } else if (k.hair === "pigtails") {
    c.arc(hx, hy - 1, r + 1.2, Math.PI * 0.95, Math.PI * 2.05);
    c.quadraticCurveTo(hx + 8, hy - 9, hx + 2, hy - 7); c.quadraticCurveTo(hx - 5, hy - 10, hx - r - 1, hy + 2);
  } else {
    c.moveTo(hx - r - 1, hy - 2); c.lineTo(hx - 12, hy - 12); c.lineTo(hx - 7, hy - 13); c.lineTo(hx - 5, hy - 19); c.lineTo(hx, hy - 15);
    c.lineTo(hx + 4, hy - 20); c.lineTo(hx + 7, hy - 14); c.lineTo(hx + 13, hy - 15); c.lineTo(hx + r + 1, hy - 4); c.quadraticCurveTo(hx, hy - 8, hx - r - 1, hy - 2);
  }
  c.closePath(); c.fill(); c.strokeStyle = INK; c.lineWidth = 1.5; c.stroke();
  c.fillStyle = "rgba(255,255,255,.18)"; c.beginPath(); c.ellipse(hx - 3, hy - 11, 5, 1.8, -0.2, 0, Math.PI * 2); c.fill();
  if (k.hair === "band") { c.fillStyle = "#D8342A"; c.fillRect(hx - r + 1, hy - 7.5, 2 * r - 2, 4); c.strokeStyle = INK; c.lineWidth = 1; c.strokeRect(hx - r + 1, hy - 7.5, 2 * r - 2, 4); }
  // cheeks, eyes, mouth: they look ahead (to the right)
  c.fillStyle = "rgba(240,110,110,.45)"; c.beginPath(); c.arc(hx - 4, hy + 5, 2.8, 0, Math.PI * 2); c.arc(hx + 11, hy + 5, 2.6, 0, Math.PI * 2); c.fill();
  const ex = [hx, hx + 8], ey = hy + 0.5;
  c.strokeStyle = "#2B1B14"; c.fillStyle = "#2B1B14"; c.lineWidth = 1.6;
  if (k.stun > 0) {
    for (const x of ex) { c.beginPath(); c.moveTo(x - 2, ey - 2); c.lineTo(x + 2, ey + 2); c.moveTo(x + 2, ey - 2); c.lineTo(x - 2, ey + 2); c.stroke(); }
    c.beginPath(); c.moveTo(hx + 1, hy + 8); for (let i = 1; i <= 4; i++) c.lineTo(hx + 1 + i * 2, hy + 8 + (i % 2 ? -1.2 : 0)); c.stroke();
  } else if (k.done === 1) {
    for (const x of ex) { c.beginPath(); c.arc(x, ey + 1, 2.4, Math.PI * 1.1, Math.PI * 1.9); c.stroke(); }
    c.fillStyle = "#8A2A22"; c.beginPath(); c.arc(hx + 4.5, hy + 6.5, 3.6, 0, Math.PI); c.fill();
  } else {
    for (const x of ex) {
      c.fillStyle = "#2B1B14"; c.beginPath(); c.ellipse(x, ey, 1.9, 2.6, 0, 0, Math.PI * 2); c.fill();
      c.fillStyle = "#fff"; c.beginPath(); c.arc(x + 0.7, ey - 1, 0.75, 0, Math.PI * 2); c.fill();
    }
    if (air > 0.15) { c.fillStyle = "#8A2A22"; c.beginPath(); c.ellipse(hx + 4.5, hy + 7, 2.2, 2.8, 0, 0, Math.PI * 2); c.fill(); }
    else { c.strokeStyle = "#2B1B14"; c.lineWidth = 1.4; c.beginPath(); c.arc(hx + 4.5, hy + 4.5, 3, Math.PI * 0.2, Math.PI * 0.8); c.stroke(); }
  }
}
function puff(c: CanvasRenderingContext2D, p: Puff) {
  const k = p.t / p.life;
  c.fillStyle = `rgba(214,196,160,${0.55 * (1 - k)})`;
  c.beginPath(); c.arc(p.x, p.y - k * 6, p.r * (1 + k * 1.4), 0, Math.PI * 2); c.fill();
}
function marker(c: CanvasRenderingContext2D, k: Kid, t: number) {
  const L = LANES[k.lane], air = k.hop > 0 ? Math.sin(Math.min(1, k.hop) * Math.PI) : 0;
  const x = k.x + 1, y = L.foot - air * 30 * L.scale - 100 * L.scale + Math.sin(t * 5) * 2.5;
  label(c, "YOU", x, y - 10, 13, "#FFE08A");
  c.fillStyle = "#FFE08A"; c.strokeStyle = INK; c.lineWidth = 1.5;
  c.beginPath(); c.moveTo(x - 5, y - 1); c.lineTo(x + 5, y - 1); c.lineTo(x, y + 5); c.closePath(); c.fill(); c.stroke();
}
function medal(c: CanvasRenderingContext2D, x: number, y: number, place: number) {
  const [face, rim] = [["#FFD54A", "#C9961E"], ["#E4E9F0", "#9AA4B2"], ["#E3995A", "#A5602A"]][place - 1];
  c.fillStyle = "#D8342A"; c.beginPath(); c.moveTo(x - 6, y - 16); c.lineTo(x - 1, y - 4); c.lineTo(x - 7, y - 4); c.closePath(); c.fill();
  c.fillStyle = "#3B7BD8"; c.beginPath(); c.moveTo(x + 6, y - 16); c.lineTo(x + 1, y - 4); c.lineTo(x + 7, y - 4); c.closePath(); c.fill();
  c.fillStyle = face; c.strokeStyle = rim; c.lineWidth = 2.2;
  c.beginPath(); c.arc(x, y, 9, 0, Math.PI * 2); c.fill(); c.stroke();
  c.font = `800 12px ${FONT}`; c.textAlign = "center"; c.textBaseline = "middle"; c.fillStyle = INK; c.fillText(String(place), x, y + 1);
}

// ------------------------------------------------------------------ the meter and the words
function meter(c: CanvasRenderingContext2D, needle: number, t: number, hot: boolean) {
  const { x, y, w, h } = METER;
  // the wooden plaque under it
  c.fillStyle = "rgba(0,0,0,.35)"; c.beginPath(); c.roundRect(x - 20, y - 11, w + 40, h + 22, 12); c.fill();
  const wood = c.createLinearGradient(0, y - 12, 0, y + h + 10);
  wood.addColorStop(0, "#7A5232"); wood.addColorStop(1, "#4A2E1A");
  c.fillStyle = wood; c.beginPath(); c.roundRect(x - 20, y - 12, w + 40, h + 21, 12); c.fill();
  c.strokeStyle = "#F2C14E"; c.lineWidth = 2; c.stroke();
  c.fillStyle = "#F2C14E"; for (const nx of [x - 11, x + w + 11]) { c.beginPath(); c.arc(nx, y + h / 2, 2.2, 0, Math.PI * 2); c.fill(); }
  // the zones
  c.save();
  c.beginPath(); c.roundRect(x, y, w, h, h / 2); c.clip();
  c.fillStyle = "#D8453B"; c.fillRect(x, y, w, h);
  c.fillStyle = "#F2C14E"; c.fillRect(x + w * 0.26, y, w * 0.48, h);
  c.fillStyle = hot ? "#7EE58C" : "#58C46A"; c.fillRect(x + w * 0.4, y, w * 0.2, h);
  c.fillStyle = "rgba(255,255,255,.28)"; c.fillRect(x, y + 1, w, h * 0.38);
  c.fillStyle = "rgba(0,0,0,.2)"; c.fillRect(x, y + h - 3, w, 3);
  c.strokeStyle = "rgba(58,36,24,.5)"; c.lineWidth = 1.2;
  c.beginPath(); for (const u of [0.26, 0.4, 0.6, 0.74]) { c.moveTo(x + w * u, y); c.lineTo(x + w * u, y + h); } c.stroke();
  c.restore();
  c.strokeStyle = INK; c.lineWidth = 2; c.beginPath(); c.roundRect(x, y, w, h, h / 2); c.stroke();
  star(c, x + w / 2, y + h / 2, 4.6 + (hot ? Math.sin(t * 20) * 0.8 : 0), hot ? "#FFFFFF" : "#E8FFE0");
  // the needle: a gold pointer over a white line
  const nx = x + needle * w;
  c.save();
  c.shadowColor = "rgba(255,230,140,.9)"; c.shadowBlur = hot ? 10 : 4;
  c.fillStyle = "#fff"; c.strokeStyle = INK; c.lineWidth = 1.2;
  c.beginPath(); c.roundRect(nx - 2, y - 4, 4, h + 8, 2); c.fill(); c.stroke();
  c.fillStyle = "#FFD54A";
  c.beginPath(); c.moveTo(nx - 6, y - 11); c.lineTo(nx + 6, y - 11); c.lineTo(nx, y - 3); c.closePath(); c.fill(); c.stroke();
  c.restore();
}
function star(c: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  c.fillStyle = color; c.beginPath();
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? r * 0.45 : r; c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
  c.closePath(); c.fill();
}
function label(c: CanvasRenderingContext2D, s: string, x: number, y: number, size: number, color: string, alpha = 1) {
  c.save();
  c.globalAlpha = Math.max(0, alpha);
  c.font = `800 ${size}px ${FONT}`; c.textAlign = "center"; c.textBaseline = "middle";
  c.lineJoin = "round"; c.strokeStyle = INK; c.lineWidth = Math.max(3, size * 0.22); c.strokeText(s, x, y);
  c.fillStyle = color; c.fillText(s, x, y);
  c.restore();
}
function countdown(c: CanvasRenderingContext2D, s: string, k: number, color: string) {
  const pop = 1 + 0.5 * Math.max(0, 1 - k * 4), a = k > 0.75 && s === "Go!" ? (1 - k) / 0.25 : 1;
  c.save();
  c.translate(S / 2, 138); c.scale(pop, pop);
  label(c, s, 0, 0, 40, color, a);
  c.restore();
}

/** A small seeded random (mulberry32), so the still decor comes out the same every time. */
function mulberry(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let x = a; x = Math.imul(x ^ (x >>> 15), x | 1); x ^= x + Math.imul(x ^ (x >>> 7), x | 61); return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
}
