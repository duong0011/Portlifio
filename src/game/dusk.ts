// The painted dusk look of the games' canvases (the field's own look, world/painterly.ts): a painted plate behind each
// game (public/assets/ui/dusk/<name>.webp, no moving thing in it), and the things on it in earth colours with a thin,
// uneven ink line and a dry brush of light and shade. Every shape is steady: its unevenness comes from where it is.
import { type P as Pt, dab, dry, paint, pen, rough, stamp, sweep } from "./inkwork.ts";
export const DUSK = {
  ink: "#2b1d1a", inkSoft: "rgba(43,29,26,.55)", paper: "#ecdcb6", paperDk: "#cfb583", cream: "#f6ead0",
  gold: "#e3ae4b", ochre: "#c98a3a", orange: "#cf6f35", son: "#a93a2c", sonDk: "#742820", indigo: "#33476b", indigoDk: "#22304c",
  leaf: "#6d8040", leafDk: "#46572f", wood: "#8a5f3c", woodDk: "#553823", woodHi: "#b98a5a", clay: "#a4613c", clayDk: "#6d3b27",
  night: "#2a2742", water: "#3f5a6b", skin: "#d9a37c", violet: "rgba(58,44,88,.42)", sun: "rgba(255,206,140,.5)",
};
export const DISPLAY = "'Alegreya', Georgia, serif";
export const BODY = "Inter, system-ui, sans-serif";
type C2 = CanvasRenderingContext2D;

const plates = new Map<string, HTMLImageElement>();
/** The painted plate, or null until it has loaded (asking starts the load). */
export function plate(name: string): HTMLImageElement | null {
  let im = plates.get(name);
  if (!im) {
    im = new Image(); im.decoding = "async";
    im.onerror = () => console.error(`dusk plate missing: ${name}`);
    im.src = `assets/ui/dusk/${name}.webp`;
    plates.set(name, im);
  }
  return im.complete && im.naturalWidth ? im : null;
}
/** The plate over the whole canvas; until it has loaded, a quiet brushed evening in its colour. */
export function backdrop(g: C2, name: string, w: number, h: number, wait = DUSK.night) {
  const im = plate(name);
  if (im) { g.drawImage(im, 0, 0, w, h); return; }
  stamp(g, `wait-${wait}-${w}x${h}`, 0, 0, w, h, (q) => {
    q.fillStyle = wait; q.fillRect(0, 0, w, h);
    const v = q.createLinearGradient(0, 0, w * 0.25, h);
    v.addColorStop(0, "rgba(226,160,104,.34)"); v.addColorStop(0.55, "rgba(160,96,84,.1)"); v.addColorStop(1, "rgba(34,24,52,.42)");
    q.fillStyle = v; q.fillRect(0, 0, w, h);
    sweep(q, 0, 0, w, h * 0.75, 3, 46, ["rgba(240,190,136,.07)", "rgba(255,226,180,.06)", "rgba(58,44,88,.07)"], 16);
    sweep(q, 0, h * 0.3, w, h * 0.7, 11, 46, ["rgba(38,28,58,.1)", "rgba(226,160,110,.05)"], 14);
  });
}

const noise = (n: number) => { const s = Math.sin(n * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s) - 0.5; };
type P = Pt;
/** A closed (or open) line through the points with a slight wobble. Leaves the path for the caller to fill or stroke. */
export function hand(g: C2, pts: readonly P[], closed = true, wob = 1.1) {
  g.beginPath();
  const n = pts.length, at = (i: number): P => { const p = pts[(i + n) % n]; return [p[0] + noise(i % n + p[0] * 0.31 + n) * wob, p[1] + noise(i % n * 3.7 + p[1] * 0.17) * wob]; };
  g.moveTo(...at(0));
  for (let i = 1; i <= (closed ? n : n - 1); i++) {
    const a = at(i - 1), b = at(i), L = Math.hypot(b[0] - a[0], b[1] - a[1]), k = noise(i * 5.3 + n) * Math.min(2.2, L * 0.035);
    g.quadraticCurveTo((a[0] + b[0]) / 2 - ((b[1] - a[1]) / (L || 1)) * k, (a[1] + b[1]) / 2 + ((b[0] - a[0]) / (L || 1)) * k, b[0], b[1]);
  }
  if (closed) g.closePath();
}
/** The ink line on the current path: a thin line, and a second, broken pass a little heavier. */
export function ink(g: C2, w = 1.4, color = DUSK.ink) {
  g.save(); g.lineJoin = g.lineCap = "round"; g.strokeStyle = color; g.lineWidth = w; g.stroke();
  g.globalAlpha *= 0.55; g.lineWidth = w * 1.9; g.setLineDash([w * 13, w * 9, w * 5, w * 14]); g.stroke(); g.restore();
}
/** Inside the current path: one violet shadow shape across the lower right and thin dry strokes of light, tapered. */
export function brushed(g: C2, x: number, y: number, w: number, h: number, seed = 1, light: string = DUSK.sun, shade: string = DUSK.violet) {
  g.save(); g.clip();
  g.fillStyle = shade; g.beginPath(); g.moveTo(x + w, y + h * 0.2); g.quadraticCurveTo(x + w * 0.86, y + h * 0.74, x + w * 0.24, y + h); g.lineTo(x + w, y + h); g.closePath(); g.fill();
  dry(g, x, y, w * 0.9, h * 0.8, seed, Math.max(3, Math.min(14, Math.round(h / 7))), light);
  g.restore();
}
/** A painted shape: flat colour, dry strokes, one shadow, a warm rim, ink. */
export function shape(g: C2, pts: readonly P[], fill: string, o: { ink?: number; seed?: number; wob?: number; brush?: boolean } = {}) {
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]), x = Math.min(...xs), y = Math.min(...ys), w = Math.max(...xs) - x, h = Math.max(...ys) - y, d = Math.min(w, h), seed = o.seed ?? 1, wob = (o.wob ?? 1.1) * 0.7, line: P[] = [];
  pts.forEach((p, i) => {   // the edge wavers a little between its corners
    const q = pts[(i + 1) % pts.length], n = Math.max(1, Math.round(Math.hypot(q[0] - p[0], q[1] - p[1]) / 12));
    for (let k = 0; k < n; k++) line.push([p[0] + (q[0] - p[0]) * k / n + noise(seed + i * 7 + k * 1.3) * wob, p[1] + (q[1] - p[1]) * k / n + noise(seed + i * 5 + k * 2.9) * wob]);
  });
  paint(g, line, fill, { raw: true, w: (o.ink ?? 1.4) * 0.85, shade: Math.min(5, d * 0.16), rim: Math.min(1.2, d * 0.05), seed,
    inside: o.brush === false ? undefined : (q) => dry(q, x, y, w, h, seed, Math.max(3, Math.min(16, Math.round(h / 8)))) });
}
export const box = (x: number, y: number, w: number, h: number): P[] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
export const round = (x: number, y: number, rx: number, ry = rx, n = 14): P[] => Array.from({ length: n }, (_, i) => [x + Math.cos((i / n) * Math.PI * 2) * rx, y + Math.sin((i / n) * Math.PI * 2) * ry] as P);

/** Words on the picture: warm type on a soft ink shadow. */
export function words(g: C2, s: string, x: number, y: number, size = 16, color = DUSK.cream, align: CanvasTextAlign = "center", alpha = 1) {
  g.save(); g.globalAlpha *= alpha; g.font = `800 ${size}px ${DISPLAY}`; g.textAlign = align; g.textBaseline = "middle"; g.lineJoin = "round";
  g.strokeStyle = "rgba(43,29,26,.82)"; g.lineWidth = Math.max(2.5, size * 0.17); g.strokeText(s, x, y + 0.5); g.fillStyle = color; g.fillText(s, x, y); g.restore();
}
/** A line of help on a dark brush stroke. */
export function note(g: C2, s: string, x: number, y: number, size = 14, color = DUSK.cream) {
  g.save(); g.font = `800 ${size}px ${DISPLAY}`; const w = g.measureText(s).width + size * 2.2, h = size * 1.75;
  g.fillStyle = "rgba(36,28,40,.72)"; hand(g, [[x - w / 2, y - h * 0.4], [x + w / 2 - 6, y - h / 2], [x + w / 2, y + h * 0.25], [x + w / 2 - 12, y + h / 2], [x - w / 2 + 9, y + h * 0.44]], true, 2); g.fill();
  g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = color; g.fillText(s, x, y + 0.5); g.restore();
}
/** A strength or progress gauge: a bamboo trough filled with paint, k 0..1. Upright when taller than wide. */
export function gauge(g: C2, x: number, y: number, w: number, h: number, k: number, color: string = DUSK.gold) {
  g.save(); g.translate(x, y);
  stamp(g, `trough${w}x${h}`, -5, -5, w + 10, h + 10, (q) => {
    paint(q, rough(-2.6, -2.6, w + 5.2, h + 5.2, 5, 1), "#8a6a40", { raw: true, w: 1.1, shade: 1.6, rim: 0.9 });
    paint(q, rough(0, 0, w, h, 8, 0.6), "#2a2028", { raw: true, w: 0.8, shade: 0, rim: 0 });
    const up = h > w, L = up ? h : w;
    for (const u of [0.25, 0.5, 0.75]) up ? pen(q, [[-3, L * u], [-0.4, L * u + 0.4]], 1.3, DUSK.woodDk) : pen(q, [[L * u, -3], [L * u + 0.4, -0.4]], 1.3, DUSK.woodDk);
  });
  const q = Math.max(0, Math.min(1, k));
  if (q > 0.01) {
    g.fillStyle = color; g.beginPath();
    if (h > w) { const top = 1.6 + (h - 3.2) * (1 - q); g.moveTo(1.6, top + 1); g.lineTo(w * 0.5, top); g.lineTo(w - 1.6, top + 0.8); g.lineTo(w - 1.8, h - 1.4); g.lineTo(1.8, h - 1.8); }
    else { const e = 1.6 + (w - 3.2) * q; g.moveTo(1.6, 1.8); g.lineTo(e - 1, 1.6); g.lineTo(e, h * 0.45); g.lineTo(e - 1.2, h - 1.6); g.lineTo(1.8, h - 1.8); }
    g.closePath(); g.fill();
    g.fillStyle = "rgba(58,44,88,.26)"; if (h > w) g.fillRect(w * 0.64, h - 1.8 - (h - 4) * q, w * 0.36 - 1.7, (h - 4) * q); else g.fillRect(1.8, h * 0.62, Math.max(0, (w - 4) * q - 1), h * 0.38 - 1.7);
  }
  g.restore();
}
/** A rattan ring lying flat (or in the air), its near side over whatever it is round when `front`. */
export function hoop(g: C2, x: number, y: number, rx: number, ry: number, w: number, color: string = DUSK.ochre, part: "all" | "front" | "back" = "all") {
  const a = part === "back" ? Math.PI : 0, b = part === "front" ? Math.PI : Math.PI * 2;
  const arc = (dy: number, k: number, c: string, from = a, to = b) => { g.strokeStyle = c; g.lineWidth = k; g.beginPath(); g.ellipse(x, y + dy, rx, ry, 0, from, to); g.stroke(); };
  g.save(); g.lineCap = "butt";
  arc(0.25, w + 1.5, DUSK.ink); arc(0, w, color);
  arc(w * 0.26, w * 0.42, "rgba(58,44,88,.36)");                                   // the under side
  g.setLineDash([Math.max(0.8, w * 0.24), w * 1.1]); arc(0, w * 0.92, "rgba(43,29,26,.42)");   // the wound strip
  g.setLineDash([rx * 0.5, rx * 0.16, rx * 0.22, rx * 0.3]); arc(-w * 0.3, Math.max(0.5, w * 0.2), "rgba(255,226,170,.7)");
  g.restore();
}
/** A stoneware bottle standing on (x, y), s its scale (56 px tall at 1): glaze run down to a bare foot, a red paper stopper. */
export function bottle(g: C2, x: number, y: number, s: number, color: string) {
  g.save(); g.translate(x, y); g.scale(s, s);
  stamp(g, `bottle${color}`, -17, -63, 62, 70, (q) => {
    paint(q, [[-11, 0], [4, -3], [40, -2.4], [24, 3], [2, 4]], "rgba(48,36,66,.38)", { w: 0, shade: 0, rim: 0 });
    const body: Pt[] = [[-10, 0], [-10, 0], [-12.6, -10], [-13, -21], [-9.6, -33], [-4.4, -40], [-3.8, -51], [-3.8, -51], [3.8, -51], [3.8, -51], [4.4, -40], [9.6, -33], [13, -21], [12.6, -10], [10, 0], [10, 0], [0, 1.4]];
    paint(q, body, color, { w: 1.2, shade: 5, rim: 1.4, seed: 2, inside: (z) => {
      z.fillStyle = "#a07850"; z.fill(new Path2D("M-16 -5C-10 -7 -7 -3 -3 -5 1 -8 5 -4 9 -6 12 -7 14 -5 16 -5V4H-16Z"));   // where the glaze stopped
      pen(z, [[-15, -5.4], [-7, -4.6], [-3, -5.6], [1, -7], [5, -5], [9, -6.4], [15, -5]], 0.8, "rgba(43,29,26,.55)");
      dry(z, -12, -38, 22, 32, 4, 7, "rgba(255,232,190,.42)", 0.25);
      pen(z, [[-9.4, -30], [-10.8, -21], [-9.8, -12]], 1.7, "rgba(255,236,200,.5)");
      for (const v of [-34.5, -32.6]) pen(z, [[-11, v], [0, v + 1.8], [11, v]], 0.7, "rgba(246,234,208,.55)", v);
    } });
    paint(q, [[-5, -51], [-5.4, -56.6], [-2, -59.6], [2.4, -59.4], [5.4, -56.4], [5, -51], [0, -50]], DUSK.son, { w: 0.9, shade: 1.8, rim: 0.8 });
    pen(q, [[-4.8, -51.6], [0, -50.4], [4.8, -51.6]], 1.2, DUSK.paperDk);
  });
  g.restore();
}
/** Five painted petals: mai (yellow, round) or đào (pink, pointed). `turn` picks one of four ways it lies. */
export function blossom(g: C2, x: number, y: number, r: number, color: string, turn = Math.floor((noise(x + y * 0.3) + 0.5) * 4)) {
  const R = r < 8 ? 6 : r < 14 ? 12 : 20, k = r / R, mai = parseInt(color.slice(3, 5), 16) > 150;
  g.save(); g.translate(x, y); g.scale(k, k);
  stamp(g, `blossom${color}${R}-${turn}`, -R * 1.25, -R * 1.25, R * 2.5, R * 2.5, (q) => {
    const w = R < 8 ? 0.6 : R < 14 ? 0.75 : 0.95;
    for (let i = 0; i < 5; i++) {
      const a = i / 5 * Math.PI * 2 - 1.5 + turn * 0.33 + noise(i + turn * 9) * 0.24, L = R * (1 + noise(i * 3 + turn) * 0.14), W = R * (mai ? 0.62 : 0.52);
      q.save(); q.rotate(a);
      const p: Pt[] = mai ? [[0, 0], [0, 0], [L * 0.36, -W * 0.72], [L * 0.78, -W * 0.9], [L * 1.02, -W * 0.36], [L * 0.94, 0], [L * 1.02, W * 0.4], [L * 0.76, W * 0.92], [L * 0.34, W * 0.7]]
        : [[0, 0], [0, 0], [L * 0.34, -W * 0.8], [L * 0.76, -W * 0.8], [L * 1.06, -W * 0.05], [L * 1.06, -W * 0.05], [L * 0.76, W * 0.84], [L * 0.32, W * 0.76]];
      paint(q, p, color, { w, shade: R * 0.07, rim: R * 0.05, sun: -2.55 - a, seed: i, inside: (z) => {
        dab(z, L * 0.1, 0, L * 0.38, W * 0.5, mai ? "rgba(176,92,40,.38)" : "rgba(146,44,66,.42)");
        if (R > 8) for (const v of [-0.34, 0, 0.32]) pen(z, [[L * 0.2, v * W * 0.5], [L * 0.56, v * W], [L * 0.84, v * W * 1.2]], w * 0.55, mai ? "rgba(255,240,196,.6)" : "rgba(255,236,226,.6)", v);
      } });
      q.restore();
    }
    dab(q, 0, 0, R * 0.13, R * 0.13, mai ? "#8a3f28" : "#7c2436");
    for (let i = 0; i < (R < 8 ? 5 : 9); i++) { const a = i * 0.72 + turn, d = R * (0.32 + 0.12 * (i % 2)), ex = Math.cos(a) * d, ey = Math.sin(a) * d; if (R > 8) pen(q, [[0, 0], [ex * 0.6 + 0.3, ey * 0.6], [ex, ey]], 0.55, "rgba(116,50,30,.8)", i); dab(q, ex, ey, R * 0.05, R * 0.05, mai ? "#7a3a20" : "#f0c668"); }
  });
  g.restore();
}

let grain: HTMLCanvasElement | null = null;
/** The last coat over a finished frame: paper tooth and long dry strokes, so plate and drawn things share one surface. */
export function varnish(g: C2, w: number, h: number) {
  if (!grain) {
    grain = document.createElement("canvas"); grain.width = grain.height = 512;
    const q = grain.getContext("2d")!; q.fillStyle = "#808080"; q.fillRect(0, 0, 512, 512); q.lineCap = "round";
    for (let i = 0; i < 1500; i++) {
      const u = noise(i * 1.7) + 0.5, v = noise(i * 3.1 + 9) + 0.5, k = noise(i * 7.7 + 3), x = u * 560 - 24, y = v * 512, L = 14 + (noise(i * 2.3) + 0.5) * 60, a = noise(i * 0.37) * 0.5 - 0.35;
      q.strokeStyle = k > 0 ? "rgba(255,240,214,.10)" : "rgba(30,20,50,.10)"; q.lineWidth = 1 + Math.abs(k) * 7;
      q.beginPath(); q.moveTo(x, y); q.lineTo(x + Math.cos(a) * L, y + Math.sin(a) * L); q.stroke();
    }
  }
  g.save(); g.globalCompositeOperation = "soft-light"; g.globalAlpha = 0.55; g.drawImage(grain, 0, 0, w, h); g.restore();
}
