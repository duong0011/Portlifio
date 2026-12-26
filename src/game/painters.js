// Textures painted at runtime onto named planes of the Blender models (canvas 2D → DynamicTexture).
import { EXPERIENCE, EDUCATION, PLAYABLES, screenVideo, screenPoster } from "../data/content.js";

const FONT = (w, size, family = "Space Grotesk") => `${w} ${size}px "${family}", system-ui, sans-serif`;
const MARQUEE = ["#ff6ad5", "#5ad1ff", "#ffb547", "#7be08a"];

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}
function fitText(ctx, text, maxW, size, weight = 700, family) {
  let s = size;
  do { ctx.font = FONT(weight, s, family); s -= 2; } while (ctx.measureText(text).width > maxW && s > 10);
}

const SIZES = {
  monitor_screen: [1024, 576],
  diploma_face: [800, 600],
  window_glass: [1024, 768],
  door_sign: [1024, 256],
  arcade_sign: [2048, 342],
};

export const painters = {
  size(name) {
    if (SIZES[name]) return SIZES[name];
    if (name.startsWith("face_")) return [384, 512];
    if (name.startsWith("marquee_")) return [1024, 256];
    return null;
  },
  poster: (slug) => screenPoster(slug),
  video: (slug) => (PLAYABLES.find((p) => p.slug === slug)?.game ? null : screenVideo(slug)),   // a game: its poster stays on

  paint(name, ctx, w, h, state) {
    if (name === "monitor_screen") return monitor(ctx, w, h, state);
    if (name.startsWith("face_")) return badge(ctx, w, h, EXPERIENCE.find((x) => x.id === name.slice(5)));
    if (name === "diploma_face") return diploma(ctx, w, h);
    if (name === "window_glass") return windowView(ctx, w, h);
    if (name === "door_sign") return sign(ctx, w, h, "ARCADE", `${PLAYABLES.length} games ▶`, "#ff6ad5");
    if (name === "arcade_sign") return sign(ctx, w, h, "DUONG'S ARCADE", "playable ads built in Unity", "#5ad1ff");
    if (name.startsWith("marquee_")) {
      const i = PLAYABLES.findIndex((p) => p.slug === name.slice(8));
      return i >= 0 && marquee(ctx, w, h, PLAYABLES[i].short, MARQUEE[i % MARQUEE.length], PLAYABLES[i].game ? "▶ PLAY" : "▶ WATCH");
    }
    return false;
  },
};

function monitor(ctx, w, h) {
  // Duong's editor: a bit of the grass shader he is known for, and a green 60 FPS
  ctx.fillStyle = "#0b1220"; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = "#121b2e"; ctx.fillRect(0, 0, w, 64);
  ctx.font = FONT(500, 26, "JetBrains Mono"); ctx.fillStyle = "#8d95a8";
  ctx.fillText("GrassChunk.compute  ·  Playable_v42", 32, 42);
  const code = [
    ["#5ad1ff", "[BurstCompile]"],
    ["#c792ea", "struct WindJob : IJobParallelFor {"],
    ["#dfe3ea", "  public NativeArray<float4> clumps;"],
    ["#dfe3ea", "  public void Execute(int i) {"],
    ["#ffb547", "    float w = sin(t + clumps[i].x * k);"],
    ["#dfe3ea", "    clumps[i] = bend(clumps[i], w);"],
    ["#dfe3ea", "  }"],
    ["#dfe3ea", "}"],
  ];
  ctx.font = FONT(400, 30, "JetBrains Mono");
  code.forEach(([c, t], i) => { ctx.fillStyle = "#4a5470"; ctx.fillText(String(i + 1).padStart(2), 28, 118 + i * 44); ctx.fillStyle = c; ctx.fillText(t, 92, 118 + i * 44); });
  ctx.fillStyle = "#7be08a"; ctx.font = FONT(700, 34, "JetBrains Mono");
  ctx.fillText("● 60 FPS", w - 220, h - 36);
  return true;
}

function badge(ctx, w, h, x) {
  if (!x) return false;
  ctx.fillStyle = "#eef0f5"; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = x.color; ctx.fillRect(0, 0, w, h * 0.24);
  ctx.fillStyle = "#c9cfdc"; ctx.beginPath(); ctx.arc(w / 2, h * 0.47, w * 0.2, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#8d95a8"; ctx.beginPath(); ctx.arc(w / 2, h * 0.43, w * 0.09, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(w / 2, h * 0.56, w * 0.15, h * 0.06, 0, Math.PI, 0); ctx.fill();
  fitText(ctx, x.badge, w * 0.86, 76);
  ctx.fillStyle = "#1c2030"; ctx.textAlign = "center"; ctx.fillText(x.badge, w / 2, h * 0.8);
  ctx.font = FONT(500, 28, "Inter"); ctx.fillStyle = "#5a6275"; ctx.fillText(x.when.split(" – ")[0], w / 2, h * 0.9);
  ctx.textAlign = "left";
  return true;
}

function diploma(ctx, w, h) {
  ctx.fillStyle = "#f4ecd8"; ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = "#b8963e"; ctx.lineWidth = 14; ctx.strokeRect(24, 24, w - 48, h - 48);
  ctx.textAlign = "center"; ctx.fillStyle = "#3a2a1a";
  ctx.font = FONT(700, 46); ctx.fillText("DIPLOMA", w / 2, 130);
  fitText(ctx, EDUCATION.school, w - 140, 58); ctx.fillText(EDUCATION.school, w / 2, 250);
  fitText(ctx, EDUCATION.degree, w - 140, 34, 500, "Inter"); ctx.fillText(EDUCATION.degree, w / 2, 320);
  ctx.font = FONT(700, 40); ctx.fillStyle = "#b8963e"; ctx.fillText("GPA " + EDUCATION.gpa, w / 2, 430);
  ctx.fillStyle = "#c8433a"; ctx.beginPath(); ctx.arc(w - 130, h - 120, 46, 0, Math.PI * 2); ctx.fill();
  ctx.textAlign = "left";
  return true;
}

// a clear morning over a garden, out of focus as a lens would see it from inside: painted small and scaled up
function windowView(ctx, w, h) {
  const W = 128, H = 96, c = document.createElement("canvas");
  c.width = W; c.height = H;
  const g = c.getContext("2d");
  let s = 11;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const blob = (x, y, rad, color, a) => {
    const q = g.createRadialGradient(x, y, 0, x, y, rad);
    q.addColorStop(0, color); q.addColorStop(0.55, color); q.addColorStop(1, color + "00");
    g.globalAlpha = a; g.fillStyle = q; g.fillRect(x - rad, y - rad, rad * 2, rad * 2); g.globalAlpha = 1;
  };
  const pick = (list) => list[Math.floor(r() * list.length)];
  const sky = g.createLinearGradient(0, 0, 0, H * 0.66);
  sky.addColorStop(0, "#8fbfe6"); sky.addColorStop(0.5, "#c3def0"); sky.addColorStop(1, "#fbeed6");
  g.fillStyle = sky; g.fillRect(0, 0, W, H);
  blob(W * 0.86, H * 0.1, 40, "#fff3d6", 0.75);   // the sun is up there, outside the frame
  for (const [x, y, n] of [[24, 18, 9], [66, 28, 8], [100, 34, 6]])
    for (let i = 0; i < n; i++) blob(x + (r() - 0.5) * 30, y + (r() - 0.5) * 5, 4 + r() * 6, "#ffffff", 0.4);
  for (let i = 0; i < 46; i++) blob(r() * W, H * 0.6 + (r() - 0.5) * 5, 5 + r() * 5, pick(["#a9bfb4", "#9db7a6", "#b7c8b6"]), 0.7);   // hills in the haze
  for (let i = 0; i < 90; i++) blob(r() * W, H * 0.68 + (r() - 0.5) * 9, 3 + r() * 6, pick(["#6f9460", "#86a868", "#5d8455", "#a3ba74"]), 0.75);
  const lawn = g.createLinearGradient(0, H * 0.74, 0, H);
  lawn.addColorStop(0, "#b9cb7c"); lawn.addColorStop(1, "#7fa254");
  g.fillStyle = lawn; g.fillRect(0, H * 0.76, W, H * 0.24);
  for (let i = 0; i < 70; i++) blob(r() * W, H * 0.77 + r() * H * 0.23, 2 + r() * 6, pick(["#cddb8e", "#8fb05e", "#e4e3a0", "#6f9650"]), 0.5);
  for (let i = 0; i < 80; i++) { const x = (r() * r()) * 34, y = r() * H * 0.62; blob(x, y, 2.5 + r() * 5, pick(["#5f8a4c", "#7da45a", "#a9c56f", "#4f7a45"]), 0.8); }   // a tree at the left
  for (let i = 0; i < 26; i++) blob(r() * 40, r() * H * 0.6, 1.5 + r() * 2, "#f4f2c0", 0.6);   // sun between its leaves
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
  const mid = document.createElement("canvas");   // two steps: smoother than one
  mid.width = W * 3; mid.height = H * 3;
  const m = mid.getContext("2d");
  m.imageSmoothingEnabled = true; m.imageSmoothingQuality = "high";
  m.drawImage(c, 0, 0, mid.width, mid.height);
  ctx.drawImage(mid, 0, 0, w, h);
  return true;
}

function sign(ctx, w, h, title, sub, color) {
  ctx.fillStyle = "#120c22"; rr(ctx, 0, 0, w, h, h * 0.18); ctx.fill();
  ctx.strokeStyle = color; ctx.lineWidth = h * 0.05; rr(ctx, h * 0.06, h * 0.06, w - h * 0.12, h - h * 0.12, h * 0.14); ctx.stroke();
  ctx.textAlign = "center"; ctx.fillStyle = color;
  ctx.shadowColor = color; ctx.shadowBlur = h * 0.12;
  fitText(ctx, title, w * 0.86, h * 0.46); ctx.fillText(title, w / 2, h * 0.56);
  ctx.shadowBlur = 0; ctx.fillStyle = "#e8ebf2";
  fitText(ctx, sub, w * 0.8, h * 0.17, 500, "Inter"); ctx.fillText(sub, w / 2, h * 0.84);
  ctx.textAlign = "left";
  return true;
}

function marquee(ctx, w, h, text, color, call) {
  ctx.fillStyle = "#14082a"; ctx.fillRect(0, 0, w, h);
  ctx.textAlign = "center"; ctx.fillStyle = color; ctx.shadowColor = color; ctx.shadowBlur = 24;
  fitText(ctx, text, w * 0.9, h * 0.5); ctx.fillText(text, w / 2, h * 0.5);
  ctx.shadowBlur = 0; ctx.fillStyle = "#ffffff";
  ctx.font = FONT(700, h * 0.2, "Inter"); ctx.fillText(call, w / 2, h * 0.86);
  ctx.textAlign = "left";
  return true;
}
