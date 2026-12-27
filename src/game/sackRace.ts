// Nhảy bao bố (sack race), the fair's mini game on a 420 × 420 canvas. Three kids in rice sacks hop to the finish; the
// player hops with a tap (or Space) timed on the meter: green is a long hop, yellow a short one, red a stumble.
// Drawn in ink, flat earth colours and dry brush (dusk.ts, inkwork.ts) over a painted plate: a cheering crowd behind a
// bamboo fence, lanterns and bunting over the track, jute sacks with stamps and rope, kids with small faces that react,
// dust, squash and stretch, a timber meter. Still forms are sprites, painted once.
// Used by src/game/minigames.js (which owns the dialog, the score bar and the shared particles).
import { sfx } from "./sound.js";
import { DISPLAY, DUSK, blossom, plate, words } from "./dusk.ts";
import { type C2, type P, board, cord, dab, dry, lantern, limb, mulberry, nib, oval, paint, pen, pennant, rough, stamp, trace, typeReady } from "./inkwork.ts";

const S = 420, FIN = 380, START = 40;
const INK = DUSK.ink;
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
    { x: START, lane: 0, shirt: "#4d617f", hair: "bowl", stamp: "RICE", ink: "#8c3328", you: false, hop: 0, dist: 0, cd: rand(0.3, 0.6), done: 0, stun: 0, land: 0, ph: 0 },
    { x: START, lane: 1, shirt: "#a35a5c", hair: "pigtails", stamp: "GRAIN", ink: "#33476b", you: false, hop: 0, dist: 0, cd: rand(0.3, 0.6), done: 0, stun: 0, land: 0, ph: 2 },
    { x: START, lane: 2, shirt: "#cf8a3c", hair: "band", stamp: "TẾT", ink: "#8c2f24", you: true, hop: 0, dist: 0, cd: 0, done: 0, stun: 0, land: 0, ph: 4 },
  ];
  const me = kids[2];
  const puffs: Puff[] = [], pops: Pop[] = [], fireworks: Spark[][] = [];
  const crowd = makeCrowd();
  let t = 0, needle = 0, go = -1.5, place = 0, cheer = 0, nextFirework = 1.2, bg: HTMLCanvasElement | null = null, painted = "";
  api.left("Ready…");

  const zone = (n: number) => { const d = Math.abs(n - 0.5); return d < 0.1 ? "green" : d < 0.24 ? "yellow" : "red"; };
  const hopYou = () => {
    if (go < 0 || me.done || me.hop > 0 || me.stun > 0 || api.ended) return;
    const z = zone(needle);
    me.hop = 0.001; me.dist = z === "green" ? 26 : z === "yellow" ? 15 : 4;
    const head = LANES[2].foot - 74, side = me.x + 46;   // beside the head: the YOU marker is over it
    if (z === "red") { me.stun = 0.6; sfx("deny"); pops.push({ text: "Oops!", color: "#f0a184", x: side, y: head, t: 0 }); }
    else { sfx("click"); pops.push(z === "green" ? { text: "Perfect!", color: "#c3cf86", x: side, y: head, t: 0 } : { text: "Good", color: "#f0cf86", x: side, y: head, t: 0 }); }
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
          if (k.you) { api.add([100, 60, 30][k.done - 1], k.x, L.foot - 80); burst(k.x, L.foot - 50, ["#e3ae4b", "#a93a2c", "#f6ead0", "#9aa85c"], 30); api.end(); }
        }
      }
      if (!me.done && place >= 2 && !api.ended) { me.done = 3; api.add(30, me.x, LANES[2].foot - 80); api.end(); }
      for (let i = puffs.length - 1; i >= 0; i--) { const p = puffs[i]; p.t += dt; p.x += p.vx * dt; if (p.t > p.life) puffs.splice(i, 1); }
      for (let i = pops.length - 1; i >= 0; i--) { pops[i].t += dt; if (pops[i].t > 0.8) pops.splice(i, 1); }
      // a small firework now and then, high in the sky
      nextFirework -= dt;
      if (nextFirework <= 0) {
        nextFirework = rand(1.6, 3.2);
        const x = rand(60, 300), y = rand(48, 92), c = ["#e8bd6a", "#d98a72", "#c9b9cf", "#c9c98a"][Math.floor(rand(0, 4))];
        fireworks.push(Array.from({ length: 14 }, (_, i) => ({ x, y, r: i, c, t: 0 })));
      }
      for (let i = fireworks.length - 1; i >= 0; i--) { for (const s of fireworks[i]) s.t += dt; if (fireworks[i][0].t > 1.3) fireworks.splice(i, 1); }
    },

    draw(c: CanvasRenderingContext2D) {
      const dpr = c.getTransform().a || 1, ready = `${!!plate("sack")} ${typeReady()}`;
      if (!bg || bg.width !== Math.round(S * dpr) || painted !== ready) { painted = ready; bg = background(dpr); }
      c.lineCap = c.lineJoin = "round";
      c.drawImage(bg, 0, 0, S, S);
      drawFireworks(c, fireworks);
      bunting(c, t);
      lanterns(c, t);
      drawCrowd(c, crowd, t, cheer);
      stamp(c, "fence", 0, 184, S, 32, fence);
      for (const k of kids) {
        const L = LANES[k.lane];
        for (const p of puffs) if (p.lane === k.lane) puff(c, p);
        drawKid(c, k, L.scale, L.foot, t);
      }
      for (const k of kids) if (k.done) medal(c, k.x + 22 * LANES[k.lane].scale, LANES[k.lane].foot - 74 * LANES[k.lane].scale, k.done);
      if (!me.done) marker(c, me, t);
      for (const p of pops) {
        const a = 1 - p.t / 0.8, s = 1 + 0.35 * Math.max(0, 1 - p.t * 6);
        words(c, p.text, p.x, p.y - p.t * 34, 17 * s, p.color, "center", Math.max(0, a));
      }
      meter(c, needle, t, zone(needle) === "green" && go >= 0 && !me.done);
      if (go < 0) countdown(c, go < -1 ? "Ready…" : "Set…", (go + 1.5) % 0.5 / 0.5, "#f0cf86");
      else if (go < 1.5 && !api.ended) countdown(c, "Go!", go / 1.5, "#c3cf86");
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
  c.scale(dpr, dpr); c.lineCap = c.lineJoin = "round";
  const im = plate("sack");
  if (im) c.drawImage(im, 0, 0, S, S); else { c.fillStyle = DUSK.leafDk; c.fillRect(0, 0, S, S); }
  const seed = mulberry(7);
  // chalk lines between the lanes, dragged by hand: broken, thicker where the chalk was pressed
  for (const y of [LANES[0].bottom, LANES[1].bottom]) for (let x = -4, i = 0; x < S; x += 19, i++) {
    const a = Math.sin(i * 2.7 + y) * 0.9, L = 10 + Math.sin(i * 1.9 + y) * 3;
    pen(c, [[x, y + a], [x + L * 0.5, y - a * 0.6], [x + L, y + a * 0.5]], 2.6, "rgba(246,234,208,.6)", i);
  }
  // grass tufts, mai petals and red paper from the firecrackers
  for (let i = 0; i < 70; i++) {
    const x = seed() * S, y = 218 + seed() * 156, kind = seed();
    if (kind < 0.55) { const col = kind < 0.3 ? "rgba(58,66,38,.75)" : "rgba(150,146,82,.75)"; for (const [d, top, bend] of [[-2.6, 5, -1.6], [0, 6.4, 0.8], [2.4, 4.4, 2.2]]) pen(c, [[x + d, y], [x + d * 0.9, y - top * 0.6], [x + d + bend, y - top]], 1.2, col, i); }
    else if (kind < 0.8) petal(c, x, y, seed() * 6);
    else { c.save(); c.translate(x, y); c.rotate(seed() * 3); c.fillStyle = DUSK.son; c.beginPath(); c.moveTo(-2.6, -0.8); c.lineTo(2.2, -1.1); c.lineTo(2.7, 0.8); c.lineTo(-2.1, 1); c.fill(); c.restore(); }
  }
  // the start line in chalk; the finish in squares of lime and soot; a cloth banner on a bamboo pole
  for (const [dx, w, a] of [[-18, 3.4, 0.72], [-15.6, 1.6, 0.5]]) nib(c, Array.from({ length: 24 }, (_, i) => [START + dx + Math.sin(i * 2.1) * 0.5, 214 + i * 7.1] as P), w, `rgba(246,234,208,${a})`, dx);
  for (let y = 214, r = 0; y < 378; y += 7, r++) for (let col = 0; col < 2; col++) {
    c.fillStyle = (r + col) % 2 ? "rgba(238,224,192,.86)" : "rgba(43,29,26,.72)";
    c.fill(trace(rough(FIN + 6 + col * 7, y, 7, Math.min(7, 378 - y), r * 2 + col, 0.9)));
  }
  paint(c, [[398, 214], [410, 212], [419, 213.6], [410, 216.4]], "rgba(48,36,66,.4)", { w: 0, shade: 0, rim: 0 });
  bamboo(c, 404, 96, 214, 5);
  banner(c, 344, 104, 58, 40);
  return cv;
}

function petal(c: CanvasRenderingContext2D, x: number, y: number, a: number) {
  for (let k = 0; k < 5; k++) { const b = a + (k / 5) * Math.PI * 2; dab(c, x + Math.cos(b) * 1.8, y + Math.sin(b) * 1.3, 1.5, 1, k % 2 ? "#d8a94a" : "#c69238", b); }
  dab(c, x, y, 0.8, 0.7, DUSK.clayDk);
}
function bamboo(c: CanvasRenderingContext2D, x: number, top: number, bottom: number, w: number) {
  paint(c, [[x - w / 2, top], [x + w / 2, top + 0.4], [x + w / 2 + 0.3, bottom], [x - w / 2 + 0.2, bottom]], "#a98a52", { raw: true, w: 0.9, shade: w * 0.42, rim: 0.7, seed: x });
  for (let y = top + (bottom - top > 40 ? 18 : 9), i = 0; y < bottom; y += 24, i++) pen(c, [[x - w / 2 - 0.6, y], [x, y + 0.9], [x + w / 2 + 0.6, y - 0.1]], 1.2, DUSK.woodDk, x + i);
}
function banner(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  // red cloth tied to the pole, its lower edge worn into two tongues
  paint(c, [[x, y], [x, y], [x + w * 0.5, y + 1.4], [x + w, y], [x + w, y], [x + w - 0.8, y + h * 0.5], [x + w, y + h], [x + w, y + h], [x + w * 0.72, y + h - 3], [x + w / 2, y + h - 8], [x + w / 2, y + h - 8], [x + w * 0.27, y + h - 2.6], [x - 1, y + h + 1], [x - 1, y + h + 1], [x + 1, y + h * 0.5]], DUSK.son, { w: 1.1, shade: 3.4, rim: 1.1, inside: (q) => {
    dry(q, x, y, w, h, 4, 9, "rgba(240,150,100,.34)", 0.03);
    pen(q, [[x + 13, y], [x + 11, y + 16], [x + 14, y + h]], 1.6, "rgba(70,24,30,.4)"); pen(q, [[x + 47, y], [x + 49, y + 18], [x + 46, y + h]], 1.4, "rgba(70,24,30,.35)");
    pen(q, [[x, y + 4.4], [x + w / 2, y + 5.6], [x + w, y + 4.2]], 0.9, DUSK.gold);
  } });
  pen(c, [[x - 4, y - 0.6], [x + w / 2, y + 0.6], [x + w + 5, y - 1]], 1.8, DUSK.woodDk);
  for (const kx of [x + 3, x + w - 3]) pen(c, [[kx - 1, y - 2.4], [kx + 0.6, y + 2.6]], 1.3, DUSK.paperDk);
  c.font = `800 17px ${DISPLAY}`; c.textAlign = "center"; c.textBaseline = "middle"; c.fillStyle = DUSK.cream; c.fillText("FINISH", x + w / 2, y + h / 2 - 1);
}

// ------------------------------------------------------------------ the moving decor
function lanterns(c: CanvasRenderingContext2D, t: number) {
  cord(c, 12, 24, S);
  for (let k = 0; k < 6; k++) { const x = 35 + k * 70, u = x / S; lantern(c, x, 12 + 48 * u * (1 - u), t, k); }
}
function bunting(c: CanvasRenderingContext2D, t: number) {
  const y0 = 58;
  cord(c, y0, 44, S);
  for (let k = 0; k < 17; k++) { const u = (k + 0.5) / 17; pennant(c, u * S, y0 + 88 * u * (1 - u), 6.4, 14, Math.sin(t * 2.2 + k * 0.9) * 1.6, k); }
}
function drawFireworks(c: CanvasRenderingContext2D, list: Spark[][]) {
  // each spark a short stroke flung outward
  c.lineWidth = 1.3;
  for (const fw of list) for (const s of fw) {
    const a = s.r / fw.length * Math.PI * 2, d = 26 * (1 - Math.pow(1 - Math.min(1, s.t / 0.6), 3)), from = d * (0.72 + (s.r % 3) * 0.06), fall = s.t * s.t * 8;
    c.globalAlpha = Math.max(0, 1 - s.t / 1.3) * 0.8;
    c.strokeStyle = s.c; c.beginPath(); c.moveTo(s.x + Math.cos(a) * from, s.y + Math.sin(a) * from + fall * 0.7); c.lineTo(s.x + Math.cos(a) * d, s.y + Math.sin(a) * d + fall); c.stroke();
  }
  c.globalAlpha = 1;
}

interface Fan { x: number; y: number; s: number; shirt: string; skin: string; hair: string; ph: number; flag: 0 | 1 | 2 }
function makeCrowd(): Fan[] {
  const r = mulberry(31), SHIRTS = ["#6b4a42", "#43506c", "#8a5f3c", "#5d6a42", "#a07c48", "#6e4350"], SKINS = ["#c48d66", "#b57c58", "#cf9b74"];
  const out: Fan[] = [];
  for (const [row, y, s] of [[0, 196, 0.78], [1, 206, 0.9]] as const) {
    for (let x = 6 + row * 9; x < S; x += 19 + r() * 6) {
      out.push({ x, y, s, shirt: SHIRTS[Math.floor(r() * SHIRTS.length)], skin: SKINS[Math.floor(r() * SKINS.length)], hair: r() < 0.2 ? "#6e6058" : "#2b211e", ph: r() * 6, flag: r() < 0.22 ? 1 : r() < 0.3 ? 2 : 0 });
    }
  }
  return out;
}
function drawCrowd(c: CanvasRenderingContext2D, crowd: Fan[], t: number, cheer: number) {
  crowd.forEach((f, i) => {
    const bob = Math.abs(Math.sin(t * 6 + f.ph)) * (1 + cheer * 4);
    c.save(); c.translate(f.x, f.y - bob); c.scale(f.s, f.s);
    if (f.flag) {   // an arm up with a paper flag or a little lantern, waving
      const wave = Math.sin(t * 7 + f.ph) * 0.35 * (0.5 + cheer), hx = 7 + Math.sin(wave) * 7, hy = -27;
      c.strokeStyle = INK; c.lineWidth = 4.2; c.beginPath(); c.moveTo(6, -10); c.lineTo(hx, hy + 2); c.stroke();
      c.strokeStyle = f.shirt; c.lineWidth = 3; c.stroke();
      dab(c, hx, hy, 1.9, 2.1, f.skin);
      if (f.flag === 1) {
        c.strokeStyle = DUSK.paperDk; c.lineWidth = 1; c.beginPath(); c.moveTo(hx, hy + 1); c.lineTo(hx + 0.4, hy - 15); c.stroke();
        c.fillStyle = DUSK.son; c.beginPath(); c.moveTo(hx, hy - 15); c.quadraticCurveTo(hx + 6, hy - 15 + wave * 4, hx + 12, hy - 11 + wave * 3); c.lineTo(hx + 0.3, hy - 6.4); c.fill();
        dab(c, hx + 4, hy - 10.6, 1.4, 1.2, DUSK.gold);
      } else { dab(c, hx, hy - 6, 7.4, 8, "rgba(255,176,100,.22)"); dab(c, hx, hy - 6, 4, 4.8, "#c8703a"); dab(c, hx - 0.4, hy - 5.4, 2, 2.8, "#f0c580"); }
    }
    stamp(c, `fan${i}`, -13, -36, 26, 46, (q) => fan(q, f));
    c.restore();
  });
}
/** One villager behind the fence, waist up: some under a nón lá, some with a khăn rằn, most bareheaded. */
function fan(q: C2, f: Fan) {
  const kind = f.ph < 2 ? "hat" : f.ph < 3 ? "scarf" : "bare", seed = f.x;
  paint(q, [[-2.6, -16], [2.6, -16], [7.4, -12.6], [8.6, -4], [8.4, 6], [8.4, 6], [-8.4, 6], [-8.4, 6], [-8.6, -4], [-7.2, -12.6]], f.shirt, { w: 0.9, shade: 3.4, rim: 1, seed, inside: (r) => dry(r, -8, -13, 16, 20, seed, 3, "rgba(255,216,160,.3)", 0.6) });
  if (kind === "scarf") paint(q, [[-4, -16], [0, -14.6], [4, -16.2], [4.4, -13], [0.6, -11.4], [-4.2, -12.8]], "#d2c19c", { w: 0.7, shade: 1, rim: 0.4, inside: (r) => { for (let k = -5; k < 6; k += 2.2) pen(r, [[k, -17], [k + 0.6, -11]], 0.6, "rgba(60,44,52,.6)"); } });
  paint(q, [[-4.4, -22], [-3, -26.4], [1, -27.4], [4.2, -24.6], [4.6, -20.6], [3.2, -16.8], [0.6, -15], [-2.4, -16.4]], f.skin, { w: 0.8, shade: 2.2, rim: 0.8, seed });
  if (kind !== "hat") paint(q, [[-4.8, -20.4], [-5, -25], [-1.6, -28.6], [2.8, -28], [5, -24.4], [4.8, -22.4], [1, -24.8], [-2.8, -23.6]], f.hair, { w: 0.4, shade: 0, rim: 0.7 });
  dab(q, -0.4, -20.8, 0.6, 0.55, DUSK.ink); dab(q, 2.6, -20.8, 0.55, 0.55, DUSK.ink); pen(q, [[0, -17.8], [1.4, -17.2], [2.8, -17.9]], 0.6, "#5e2b26");
  if (kind === "hat") paint(q, [[-11, -23], [-11, -23], [-5, -28], [0.4, -33.4], [0.4, -33.4], [5.8, -28], [11.4, -23], [11.4, -23], [4, -21.8], [-4, -21.8]], "#c4a66c", { w: 0.8, shade: 3.4, rim: 0.9, seed, inside: (r) => { for (const k of [0.45, 0.8]) pen(r, [[-11 * k, -33 + 10 * k], [0.4, -31.6 + 10 * k], [11 * k, -33 + 10 * k]], 0.6, "rgba(92,60,34,.55)"); } });
}
function fence(c: C2) {
  // two rails of split bamboo lashed to short posts
  for (const [y, s] of [[199, 3], [207, 8]]) {
    paint(c, Array.from({ length: 22 }, (_, i) => [i * 21 - 10, y - 1.8 + Math.sin(i * 1.7 + s) * 0.5] as P).concat(Array.from({ length: 22 }, (_, i) => [431 - i * 21, y + 2 + Math.sin(i * 2.3 + s) * 0.4] as P)), "#a5854d", { raw: true, w: 0.8, shade: 1.5, rim: 0.7, seed: s });
    for (let x = 22 + s * 3; x < S; x += 47) pen(c, [[x, y - 2.2], [x + 0.7, y], [x, y + 2.4]], 0.9, DUSK.woodDk, x);
  }
  for (let x = 10, i = 0; x < S; x += 30, i++) {
    bamboo(c, x + Math.sin(i * 2.9) * 0.8, 189.4 + Math.sin(i * 1.7), 212.5, 4.6);
    for (const y of [199, 207]) { pen(c, [[x - 3.2, y - 2.4], [x + 3.2, y + 2.4]], 1, DUSK.paperDk, x); pen(c, [[x + 3.2, y - 2.4], [x - 3.2, y + 2.4]], 1, DUSK.woodDk, x); }
  }
}

// ------------------------------------------------------------------ the kids
type Face = "calm" | "air" | "stun" | "win";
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
  // the shadow stays on the ground, long to the right in the evening, smaller when the kid is up in the air
  c.save(); c.translate(k.x, foot + 1); c.scale(sc * (1 - air * 0.35), sc * (1 - air * 0.3)); c.globalAlpha = 1 - air * 0.45;
  stamp(c, "kidShadow", -20, -7, 62, 14, (q) => paint(q, [[-16, 0], [-6, -4], [12, -4.4], [38, -2.6], [26, 2.6], [4, 4.4], [-10, 3.4]], "rgba(48,36,66,.46)", { w: 0, shade: 0, rim: 0 }));
  c.restore();
  if (k.you) {   // a ring brushed on the ground under the player
    c.strokeStyle = `rgba(240,196,104,${0.62 + Math.sin(t * 5) * 0.2})`; c.lineWidth = 1.9;
    c.beginPath(); c.ellipse(k.x, foot + 1, 22 * sc, 6.5 * sc, 0, 0.2, 2.9); c.stroke();
    c.lineWidth = 1.1; c.beginPath(); c.ellipse(k.x, foot + 1, 22 * sc, 6.5 * sc, 0, 3.3, 6.1); c.stroke();
  }
  if (air > 0.2) for (const dy of [-40, -26, -12]) {   // dry strokes trailing a hop
    const y = foot - lift + dy * sc;
    pen(c, [[k.x - 22 * sc, y], [k.x - 28 * sc, y + 0.8], [k.x - (34 + (dy === -26 ? 8 : 0)) * sc, y + 0.4]], 1.9, `rgba(246,234,208,${0.5 * air})`, dy);
  }
  const face: Face = k.stun > 0 ? "stun" : k.done === 1 ? "win" : k.hop > 0 && air > 0.15 ? "air" : "calm";
  c.save();
  c.translate(k.x, foot - lift);
  c.rotate(lean);
  c.scale(sc * sx, sc * sy);
  if (k.hair === "pigtails") for (const s of [-1, 1]) {
    c.save(); c.translate(0.6 + s * 7.6, -71); c.rotate(s * (0.5 + air * 0.5));
    stamp(c, "pigtail", -5, -3, 10, 17, (q) => { paint(q, [[-1.6, 0], [1.6, 0], [3, 5], [1.6, 11], [0, 13], [0, 13], [-2, 10.6], [-2.8, 5]], HAIR, { w: 0.6, shade: 0, rim: 0.8 }); paint(q, [[-2.2, -0.6], [2.2, -0.8], [2, 2], [-2, 2]], DUSK.son, { w: 0.6, shade: 0.6, rim: 0.3 }); });
    c.restore();
  }
  if (k.hair === "band") {   // the headband's two ends in the wind
    const w = Math.sin(t * 9) * 3 + air * -4;
    for (const [dy, v, L] of [[0, w, 15], [1.4, -w * 0.8 + 5, 12]]) { const p: P[] = [[-5, -74 + dy], [-6 - L * 0.5, -73.4 + dy + v * 0.5], [-6 - L, -71 + dy + v]]; pen(c, p, 4.4, INK, 2); pen(c, p, 3, DUSK.son, 2); }
  }
  stamp(c, `kid${k.lane}-${face}`, -24, -88, 48, 94, (q) => kid(q, k, face));
  c.restore();
  // mai petals wheeling round the head after a stumble
  if (k.stun > 0) for (let i = 0; i < 3; i++) {
    const a = t * 6 + (i / 3) * Math.PI * 2;
    c.save(); c.translate(k.x + Math.cos(a) * 15 * sc, foot - lift - 82 * sc + Math.sin(a) * 4 * sc); c.scale(sc, sc);
    stamp(c, "maiSmall", -5, -5, 10, 10, (q) => blossom(q, 0, 0, 3.9, DUSK.gold));
    c.restore();
  }
}
const SKIN = "#cd9870", HAIR = "#2b211e";
/** A kid standing in a sack, feet at the origin: shirt, arms down to the rim, head, sack, fingers over the rim. */
function kid(q: C2, k: Kid, face: Face) {
  paint(q, [[-1.8, -65], [3.4, -65], [3.8, -56], [-2.4, -56]], SKIN, { w: 0.7, shade: 1.8, rim: 0 });
  paint(q, [[-2.8, -60], [4, -60.4], [9.4, -57], [10.6, -46], [10.4, -32], [10.4, -32], [-10.4, -32], [-10.4, -32], [-10.6, -46], [-8.8, -56.6]], k.shirt, { shade: 3.6, rim: 1.1, inside: (r) => {
    dry(r, -10, -58, 20, 26, k.lane + 3, 6, "rgba(255,222,166,.36)", 0.8);
    pen(r, [[-6, -44], [-3, -40], [-5, -34]], 0.8, "rgba(43,29,26,.45)"); pen(r, [[7, -48], [5, -42], [7, -35]], 0.8, "rgba(43,29,26,.4)");
  } });
  pen(q, [[-2.6, -60], [1.4, -55.6], [4.2, -60.2]], 0.8); pen(q, [[1.4, -55.6], [1.8, -46], [1.4, -36]], 0.7);   // the áo bà ba's round neck and front
  for (const y of [-52, -46, -40]) dab(q, 1.7, y, 0.65, 0.65, DUSK.cream);
  if (k.hair === "bowl") paint(q, [[-4.4, -61.6], [0.6, -59.4], [5.6, -61.8], [7, -58], [2.6, -54.6], [3.6, -48], [0.4, -46.6], [-0.6, -54.6], [-5.6, -57.4]], "#d8c8a4", { w: 0.8, shade: 1.4, rim: 0.6, inside: (r) => {
    r.strokeStyle = "rgba(60,44,52,.6)"; r.lineWidth = 0.7; r.beginPath(); for (let i = -8; i < 10; i += 2.4) { r.moveTo(i, -64); r.lineTo(i - 0.6, -44); r.moveTo(-8, -54 + i); r.lineTo(9, -53 + i); } r.stroke();
  } });
  for (const s of [-1, 1]) limb(q, [s * 8 + 0.3, -55.4], [s * 14.6, -46], [s * 13.6, -36], [3.2, 2.9, 2.5], k.shirt, { w: 0.9 });
  q.save(); q.translate(1, -70); kidHead(q, k, face); q.restore();
  sack(q, k);
  for (const s of [-1, 1]) { paint(q, [[s * 13.8 - 2.6, -36], [s * 13.8, -37.4], [s * 13.8 + 2.6, -36], [s * 13.8 + 2.2, -32.6], [s * 13.8 - 2.2, -32.4]], SKIN, { w: 0.8, shade: 1.2, rim: 0.5 }); for (const d of [-0.8, 0.8]) pen(q, [[s * 13.8 + d, -34.8], [s * 13.8 + d, -32.8]], 0.5); }
}
function sack(q: C2, k: Kid) {
  // jute: a rim gathered by the rope, folds pulled down from it, the mill's stamp in faded ink
  paint(q, [[-15, -36], [-15, -36], [-17.8, -24], [-17, -9], [-12.6, -0.8], [-4, 0.6], [5, 1], [13, -0.8], [17.2, -10], [17.6, -24], [15, -36], [15, -36], [11.4, -38], [7.4, -35.4], [3.2, -38.2], [-1, -35.6], [-5.8, -38], [-10, -35.4]], "#ab895b", { w: 1.2, shade: 5, rim: 1.3, seed: k.lane, inside: (r) => {
    r.strokeStyle = "rgba(74,48,30,.24)"; r.lineWidth = 0.55; r.setLineDash([3, 1.6, 5, 2]); r.beginPath();
    for (let y = -36; y < 3; y += 2.7) { r.moveTo(-20, y); r.lineTo(20, y + 0.8); }
    for (let x = -19; x < 20; x += 2.9) { r.moveTo(x, -40); r.lineTo(x * 1.05, 4); }
    r.stroke(); r.setLineDash([]);
    dry(r, -17, -30, 22, 28, 11 + k.lane, 6, "rgba(255,226,170,.5)", 0.3);
    for (const [x0, x1, y1] of [[-10, -12, -14], [-4.6, -5.4, -24], [4.6, 6, -23], [10.4, 13, -12]]) pen(r, [[x0, -31], [(x0 + x1) / 2 + 0.7, (y1 - 31) / 2], [x1, y1]], 1.1, "rgba(58,36,26,.6)", x0);
    pen(r, [[-12, -6], [-4, -3.6], [6, -5]], 0.9, "rgba(58,36,26,.45)");
    r.save(); r.translate(0.4, -14.5); r.rotate(-0.08); r.globalAlpha = 0.78;
    nib(r, rough(-10.4, -6.4, 20.8, 12.6, k.lane + 2, 0.7), 1.1, k.ink, 3, true);
    r.fillStyle = k.ink; r.font = `800 9px ${DISPLAY}`; r.textAlign = "center"; r.textBaseline = "middle"; r.fillText(k.stamp, 0, 0.4);
    r.restore();
  } });
  pen(q, [[-16.4, -31.4], [-6, -29.4], [6, -29.2], [16.4, -31.2]], 2.4, DUSK.woodDk, 1); pen(q, [[-16, -31.8], [-6, -29.9], [6, -29.7], [16, -31.7]], 1, DUSK.paperDk, 4);
  pen(q, [[4, -29.4], [6.4, -25.6], [5.4, -22.6]], 1.1, DUSK.woodDk);
}
/** A small round face turned a little to the finish; two dabs, a mouth, and what the race does to them. */
function kidHead(q: C2, k: Kid, face: Face) {
  paint(q, [[-6.8, -1], [-5.6, -7], [0, -9.4], [5.4, -7.4], [7.2, -2], [7.5, 1.6], [5.8, 5.8], [2.4, 8.6], [-1.6, 7.6], [-5.4, 4]], SKIN, { w: 1, shade: 2.8, rim: 0.9, seed: k.lane });
  paint(q, oval(-6.4, 0.8, 1.5, 2.1, 7), SKIN, { w: 0.7, shade: 0.6, rim: 0.4 });
  dab(q, -1.6, 3.4, 2, 1.4, "rgba(176,66,44,.24)"); dab(q, 5.8, 3.2, 1.3, 1.3, "rgba(176,66,44,.22)");
  const cap: P[] = k.hair === "bowl" ? [[-7.2, 0.6], [-8, -4.6], [-4.8, -9.8], [0.6, -11.2], [6, -9.2], [8, -3.6], [8, -3.6], [4, -4.4], [-0.6, -3.8], [-4.6, -2.6], [-5.6, 1.4], [-5.6, 1.4]]
    : k.hair === "pigtails" ? [[-7.4, 0], [-8, -5], [-4.4, -10], [1, -11.2], [6, -9.2], [7.9, -3], [7.9, -3], [5, -6.4], [2.2, -8.2], [2.2, -8.2], [-2, -5.6], [-5.6, 0], [-5.6, 0]]
    : [[-7.4, 0], [-8.8, -6], [-5, -9.6], [-4.4, -13], [-4.4, -13], [-0.4, -10.8], [3.2, -13.4], [3.2, -13.4], [5, -9.8], [9, -9.4], [9, -9.4], [7.8, -3.6], [7.8, -3.6], [0, -6.4], [-5.6, -1.6], [-5.6, -1.6]];
  paint(q, cap, HAIR, { w: 0.6, shade: 0, rim: 1.1 });
  for (const u of [-3, 0.6, 4]) pen(q, [[u, -10], [u * 1.25, -7.6], [u * 1.35, -5.6]], 0.6, "rgba(176,128,96,.55)", u);
  if (k.hair === "band") paint(q, [[-7.8, -5], [0, -7.8], [7.8, -5.4], [7.7, -2.8], [0, -5], [-7.6, -2.2]], DUSK.son, { w: 0.7, shade: 1, rim: 0.6 });
  const eyes = [0.4, 5], lip = "#5e2b26", line = (p: P[], w = 0.9, color: string = DUSK.ink) => pen(q, p, w, color);
  line([[3.4, 0.2], [4, 2], [3, 2.3]], 0.55, "rgba(94,43,38,.8)");
  if (face === "stun") {
    for (const x of eyes) { line([[x - 1.6, -1.6], [x + 1.2, -0.5], [x - 1.4, 0.5]], 0.8); line([[x - 1.6, -3.2], [x + 1.4, -2.6]], 0.6); }
    line([[0.6, 5.2], [1.8, 4.3], [3, 5.3], [4.4, 4.4]], 0.8, lip);
  } else if (face === "win") {
    for (const x of eyes) { line([[x - 1.5, -0.2], [x, -1.5], [x + 1.5, -0.3]]); line([[x - 1.4, -3.3], [x + 1.2, -3.8]], 0.55); }
    paint(q, [[0.4, 3.9], [3, 4.4], [5.2, 3.7], [4.2, 6.3], [1.8, 6.4]], lip, { w: 0.5, shade: 0, rim: 0 });
  } else {
    for (const x of eyes) { dab(q, x, -0.6, 0.85, 1.1, DUSK.ink); line([[x - 1.5, face === "air" ? -3.6 : -2.9], [x + 1.3, face === "air" ? -3.9 : -3.1]], 0.6); }
    if (face === "air") dab(q, 2.9, 5.2, 1.3, 1.6, lip); else line([[1.2, 4.6], [2.8, 5.4], [4.6, 4.5]], 0.8, lip);
  }
}
function puff(c: CanvasRenderingContext2D, p: Puff) {
  // dust: a dry smear, flatter than it is tall, with a lighter lick on the sunny side
  const k = p.t / p.life, r = p.r * (1 + k * 1.4), a = 1 - k, y = p.y - k * 6;
  dab(c, p.x, y, r * 1.15, r * 0.7, `rgba(188,156,116,${0.5 * a})`, -0.2);
  dab(c, p.x - r * 0.35, y - r * 0.22, r * 0.55, r * 0.28, `rgba(246,222,176,${0.5 * a})`, -0.3);
}
function marker(c: CanvasRenderingContext2D, k: Kid, t: number) {
  const L = LANES[k.lane], air = k.hop > 0 ? Math.sin(Math.min(1, k.hop) * Math.PI) : 0;
  const x = k.x + 1, y = L.foot - air * 30 * L.scale - 100 * L.scale + Math.sin(t * 5) * 2.5;
  words(c, "YOU", x, y - 10, 13, "#f0cf86");
  c.save(); c.translate(x, y);
  stamp(c, "mark", -8, -4, 16, 13, (q) => paint(q, [[-5, -1.4], [-5, -1.4], [0, -0.4], [5, -1.2], [5, -1.2], [0.4, 5.6], [0.4, 5.6]], DUSK.gold, { w: 0.9, shade: 1.2, rim: 0.5 }));
  c.restore();
}
function medal(c: CanvasRenderingContext2D, x: number, y: number, place: number) {
  // a painted wooden disc on a red cord, the place on it in ink
  c.save(); c.translate(x, y);
  stamp(c, `medal${place}`, -13, -20, 26, 33, (q) => {
    pen(q, [[-5, -17], [-3.4, -11], [-0.6, -7]], 1.9, DUSK.son); pen(q, [[5.4, -17], [3.6, -11], [0.8, -7]], 1.9, DUSK.sonDk);
    paint(q, oval(0, 0, 9, 8.8, 10), [DUSK.gold, "#c9c2b4", "#c48a5c"][place - 1], { w: 1.1, shade: 2.4, rim: 1, seed: place, inside: (r) => dry(r, -8, -7, 16, 14, place, 4, "rgba(255,244,214,.55)", 0.2) });
    q.font = `800 13px ${DISPLAY}`; q.textAlign = "center"; q.textBaseline = "middle"; q.fillStyle = INK; q.fillText(String(place), 0, 0.6);
  });
  c.restore();
}

// ------------------------------------------------------------------ the meter and the words
function meter(c: CanvasRenderingContext2D, needle: number, t: number, hot: boolean) {
  const { x, y, w, h } = METER;
  // a timber board with the zones brushed on it: red, ochre, leaf green
  stamp(c, `sackMeter${hot}`, x - 24, y - 15, w + 48, h + 28, (q) => {
    board(q, x - 20, y - 11, w + 40, h + 20, 5);
    paint(q, rough(x, y, w, h, 2, 0.8), "#a4432f", { raw: true, w: 0, shade: 0, rim: 0, inside: (r) => {
      for (const [a, b, col] of [[0.26, 0.74, "#c98a3a"], [0.4, 0.6, hot ? "#94a552" : "#6d8040"]] as const) { r.fillStyle = col; r.fillRect(x + w * a, y - 2, w * (b - a), h + 4); }
      dry(r, x, y, w, h, 6, 9, "rgba(255,232,186,.4)", 0);
      for (const u of [0.26, 0.4, 0.6, 0.74]) pen(r, [[x + w * u, y - 1], [x + w * u + 0.3, y + h + 1]], 1.1, "rgba(43,29,26,.8)", u * 9);
    } });
    nib(q, rough(x, y, w, h, 2, 0.8), 1.3, INK, 2, true);
  });
  const s = 1 + (hot ? Math.sin(t * 20) * 0.17 : 0);
  c.save(); c.translate(x + w / 2, y + h / 2); c.scale(s, s); stamp(c, "maiMeter", -7, -7, 14, 14, (q) => blossom(q, 0, 0, 5.2, DUSK.cream)); c.restore();
  // the needle: a bamboo splint, a red cord end on top
  c.save(); c.translate(x + needle * w, y);
  stamp(c, "needle", -8, -14, 16, 38, (q) => {
    paint(q, [[-1.7, -5], [1.7, -5], [1.3, h + 5], [1.3, h + 5], [-1.1, h + 5], [-1.1, h + 5]], DUSK.cream, { w: 1, shade: 1.1, rim: 0 });
    paint(q, [[-5.6, -11.4], [-5.6, -11.4], [0, -10.4], [5.6, -11.2], [5.6, -11.2], [0.3, -2.6], [0.3, -2.6]], DUSK.gold, { w: 1, shade: 1.6, rim: 0.6 });
  });
  c.restore();
}
function countdown(c: CanvasRenderingContext2D, s: string, k: number, color: string) {
  const pop = 1 + 0.5 * Math.max(0, 1 - k * 4), a = k > 0.75 && s === "Go!" ? (1 - k) / 0.25 : 1;
  c.save();
  c.translate(S / 2, 138); c.scale(pop, pop);
  words(c, s, 0, 0, 40, color, "center", Math.max(0, a));
  c.restore();
}
