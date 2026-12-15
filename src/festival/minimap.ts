// The minimap (the owner: "thêm một minimap để hiển thị những vị trí tương tác được để user biết"): a carved frame in the
// HUD's top-right corner with a top-down field around the player (about 60 m across, north-up: the river at the top, as
// the camera first looks) and a pin on everything the E prompt can start (mapSpots.ts): greyed with a tick when done,
// pulsing when it is its moment, a pointer on the frame's edge when it is off the view. A click, a tap or M opens the
// whole field (a modal dialog: the pointer lock lets go as for any dialog); Esc, M, a tap or ✕ closes it.
// Canvas 2D only: the field is drawn once into an image; the pins are redrawn at most 15 times a second.
import { CANAL, HILL, HUB, GATE, PIER, POND, type XZ } from "./layout.ts";
import { edgeClamp, toMap, type MapSpot, type SpotKind } from "./mapSpots.ts";

/** The field drawn: x from X0 to X1, z from Z0 (across the river) to Z1 (behind the gate), K px per metre. */
const X0 = -98, X1 = 88, Z0 = -76, Z1 = 7, K = 5;
/** The minimap shows this many metres across. */
export const MAP_VIEW = 60;
const HZ = 15;

export const KIND_COLOR: Record<SpotKind, string> = {
  game: "#f2a33a", rest: "#aab3dd", food: "#ffd23f", craft: "#8fd16a", lantern: "#e0554a", fair: "#f28fb0",
};
const KIND_NAME: Record<SpotKind, string> = {
  game: "Trò chơi", rest: "Nghỉ chân", food: "Ẩm thực", craft: "Làm Tết", lantern: "Hoa đăng", fair: "Gian hội chợ",
};
const WOOD = "#2e1709";
const FONT = "'Baloo 2', ui-rounded, system-ui, sans-serif";

export interface MinimapOpts {
  bankZ(x: number): number;
  /** What stands in the way (the stalls' footprints among them, as rows of circles). */
  obstacles: readonly { x: number; z: number; r: number }[];
  /** The dirt paths (stage.ts), [a x, a z, b x, b z, width]; a zero-length one is a disc. */
  paths: readonly (readonly [number, number, number, number, number])[];
  spots(): MapSpot[];
  player(): { x: number; z: number; yaw: number };
  /** Something else owns the screen (a panel to type in): M does nothing. */
  busy?(): boolean;
}

/** The field, top-down, once: grass, the river and its promenade, the canal and its footbridge, the pier, the pond and the
 *  hill, the paths, Sân Đình, the stalls. */
function drawBase(o: MinimapOpts) {
  const c = document.createElement("canvas");
  c.width = (X1 - X0) * K; c.height = (Z1 - Z0) * K;
  const g = c.getContext("2d")!;
  const X = (x: number) => (x - X0) * K, Y = (z: number) => (z - Z0) * K;
  // grass, a little lighter in a few soft patches
  g.fillStyle = "#3f5a34"; g.fillRect(0, 0, c.width, c.height);
  for (let i = 0; i < 40; i++) {
    const x = ((i * 977) % 186) + X0, z = ((i * 613) % 80) + Z0 + 3, r = 5 + ((i * 37) % 9);
    g.fillStyle = "rgba(120,160,90,.10)"; g.beginPath(); g.arc(X(x), Y(z), r * K, 0, Math.PI * 2); g.fill();
  }
  const water = (path: () => void) => {
    g.fillStyle = "#2c5b80"; g.beginPath(); path(); g.fill();
    g.strokeStyle = "rgba(170,210,240,.55)"; g.lineWidth = 2; g.stroke();
  };
  // the promenade along the bank, then the river beyond it
  g.fillStyle = "#9c8566"; g.beginPath();
  for (let x = X0; x <= X1; x += 2) g.lineTo(X(x), Y(o.bankZ(x) + 5));
  for (let x = X1; x >= X0; x -= 2) g.lineTo(X(x), Y(o.bankZ(x)));
  g.closePath(); g.fill();
  water(() => { g.moveTo(X(X0), 0); for (let x = X0; x <= X1; x += 2) g.lineTo(X(x), Y(o.bankZ(x))); g.lineTo(X(X1), 0); g.closePath(); });
  // ripples
  g.strokeStyle = "rgba(170,210,240,.22)"; g.lineWidth = 1.5;
  for (let z = Z0 + 4; z < -58; z += 5) for (let x = X0 + ((z * 7) % 13); x < X1; x += 26) { g.beginPath(); g.moveTo(X(x), Y(z)); g.lineTo(X(x + 6), Y(z)); g.stroke(); }
  // the canal into the market, the promenade's bridge over its mouth and the footbridge across it
  water(() => g.rect(X(CANAL.x0), Y(o.bankZ((CANAL.x0 + CANAL.x1) / 2)), (CANAL.x1 - CANAL.x0) * K, (CANAL.south - o.bankZ((CANAL.x0 + CANAL.x1) / 2)) * K));
  g.fillStyle = "#9c8566"; g.fillRect(X(CANAL.x0 - 1), Y(o.bankZ(CANAL.x0) + 1), (CANAL.x1 - CANAL.x0 + 2) * K, 4 * K);
  g.fillStyle = "#8a5a2c"; g.strokeStyle = WOOD; g.lineWidth = 2;
  g.fillRect(X(CANAL.x0 - 1), Y(CANAL.bridgeZ - CANAL.bridgeHalf), (CANAL.x1 - CANAL.x0 + 2) * K, CANAL.bridgeHalf * 2 * K);
  g.strokeRect(X(CANAL.x0 - 1), Y(CANAL.bridgeZ - CANAL.bridgeHalf), (CANAL.x1 - CANAL.x0 + 2) * K, CANAL.bridgeHalf * 2 * K);
  // the pier into the river
  const b0 = o.bankZ(0);
  g.fillRect(X(-PIER.half), Y(b0 - PIER.length), PIER.half * 2 * K, PIER.length * K);
  g.strokeRect(X(-PIER.half), Y(b0 - PIER.length), PIER.half * 2 * K, PIER.length * K);
  // the pond and the hill
  water(() => g.arc(X(POND.c[0]), Y(POND.c[1]), POND.r * K, 0, Math.PI * 2));
  g.fillStyle = "#56784a"; g.beginPath(); g.arc(X(HILL.c[0]), Y(HILL.c[1]), HILL.r * K, 0, Math.PI * 2); g.fill();
  g.strokeStyle = "rgba(30,50,20,.45)"; g.lineWidth = 2;
  for (const r of [HILL.r, HILL.r * 0.6]) { g.beginPath(); g.arc(X(HILL.c[0]), Y(HILL.c[1]), r * K, 0, Math.PI * 2); g.stroke(); }
  // the dirt paths: a darker edge under, the path over (round ends join them)
  g.lineCap = "round";
  for (const [pass, col, pad] of [[0, "#6e4a28", 1.4], [1, "#b98a55", 0]] as const) {
    g.strokeStyle = col; g.fillStyle = col;
    for (const [ax, az, bx, bz, w] of o.paths) {
      if (ax === bx && az === bz) { if (w > 2 * HUB.r - 0.1) continue; g.beginPath(); g.arc(X(ax), Y(az), (w / 2) * K + pad, 0, Math.PI * 2); g.fill(); continue; }
      g.lineWidth = w * K + pad * 2; g.beginPath(); g.moveTo(X(ax), Y(az)); g.lineTo(X(bx), Y(bz)); g.stroke();
    }
    void pass;
  }
  // Sân Đình: the brick courtyard, its stone circle, Cây Nêu
  g.fillStyle = "#c98f5e"; g.strokeStyle = WOOD; g.lineWidth = 3;
  g.beginPath(); g.arc(X(HUB.c[0]), Y(HUB.c[1]), HUB.r * K, 0, Math.PI * 2); g.fill(); g.stroke();
  g.strokeStyle = "rgba(240,220,180,.55)"; g.lineWidth = 2;
  g.beginPath(); g.arc(X(HUB.c[0]), Y(HUB.c[1]), (HUB.r - 1.5) * K, 0, Math.PI * 2); g.stroke();
  g.fillStyle = "#ffd23f"; g.beginPath(); g.arc(X(HUB.c[0]), Y(HUB.c[1]), 0.9 * K, 0, Math.PI * 2); g.fill();
  // the gate
  g.strokeStyle = "#c8322b"; g.lineWidth = 1.2 * K; g.beginPath(); g.moveTo(X(-GATE.half), Y(GATE.z)); g.lineTo(X(GATE.half), Y(GATE.z)); g.stroke();
  // stalls and other big things in the way, as small wooden blocks
  g.fillStyle = "#6b3f1f"; g.strokeStyle = WOOD; g.lineWidth = 1.5;
  for (const ob of o.obstacles) {
    if (ob.r < 0.45 || ob.z < o.bankZ(ob.x) + 2) continue;
    const r = ob.r * K;
    g.fillRect(X(ob.x) - r, Y(ob.z) - r, r * 2, r * 2);
  }
  return c;
}

export function createMinimap(o: MinimapOpts) {
  let base: HTMLCanvasElement | null = null;   // drawn on the first frame shown (the stalls are in by then)
  const el = (tag: string, cls: string, parent: HTMLElement) => { const e = document.createElement(tag); e.className = cls; parent.appendChild(e); return e; };
  // the frame in the HUD
  const root = el("div", "fest-map", document.body);
  const tab = el("b", "name-tab", root); tab.textContent = "Bản đồ";
  const mini = el("canvas", "", root) as HTMLCanvasElement;
  mini.setAttribute("role", "button"); mini.tabIndex = 0;
  mini.setAttribute("aria-label", "Bản đồ: mở bản đồ cả hội (phím M)");
  const tip = el("span", "tip", root); tip.hidden = true;
  const key = el("kbd", "keycap", root); key.textContent = "M"; key.setAttribute("aria-hidden", "true");
  // the whole field
  const big = el("dialog", "fest-bigmap dialog-box framed", document.body) as HTMLDialogElement;
  big.setAttribute("aria-label", "Bản đồ Tết Bên Sông");
  const h3 = el("h3", "name-tab", big); h3.textContent = "Bản đồ Tết Bên Sông";
  const x = el("button", "btn-x", big) as HTMLButtonElement; x.type = "button"; x.textContent = "✕"; x.setAttribute("aria-label", "Đóng bản đồ");
  const wrap = el("div", "wrap", big);
  const full = el("canvas", "", wrap) as HTMLCanvasElement;
  const legend = el("div", "legend", big);
  for (const k of Object.keys(KIND_NAME) as SpotKind[]) { const s = el("span", "", legend); el("i", "", s).style.background = KIND_COLOR[k]; s.append(KIND_NAME[k]); }
  { const s = el("span", "", legend); el("i", "done", s).textContent = "✓"; s.append("Đã xong"); }
  { const s = el("span", "", legend); el("i", "now", s); s.append("Đang diễn ra"); }
  const list = el("ul", "sr-only", big);   // the spots as text, for screen readers

  let last = -1, spots: MapSpot[] = [];
  const dpr = () => Math.min(2, window.devicePixelRatio || 1);
  /** The minimap's pins this frame (css px, for the tooltip and the tests). */
  let pinsMini: { s: MapSpot; x: number; y: number; edge: boolean }[] = [];
  let pinsBig: { s: MapSpot; x: number; y: number }[] = [];

  function pin(g: CanvasRenderingContext2D, s: MapSpot, px: number, py: number, r: number, t: number) {
    g.save();
    if (s.state === "now") {
      // a gentle pulse: a gold ring swelling out and fading
      const u = (t * 0.7) % 1;
      g.strokeStyle = `rgba(255,210,63,${0.85 * (1 - u)})`; g.lineWidth = r * 0.45;
      g.beginPath(); g.arc(px, py, r * (1.2 + u * 1.3), 0, Math.PI * 2); g.stroke();
    }
    if (s.state === "later") g.globalAlpha = 0.6;
    g.fillStyle = s.state === "done" ? "#8b857a" : KIND_COLOR[s.kind];
    g.strokeStyle = WOOD; g.lineWidth = Math.max(1.5, r * 0.32);
    if (s.state === "later") g.setLineDash([r * 0.45, r * 0.35]);
    g.beginPath(); g.arc(px, py, r, 0, Math.PI * 2); g.fill(); g.stroke();
    g.setLineDash([]);
    if (s.state === "done") {
      g.strokeStyle = "#fff3d6"; g.lineWidth = r * 0.34; g.lineCap = "round"; g.lineJoin = "round";
      g.beginPath(); g.moveTo(px - r * 0.45, py); g.lineTo(px - r * 0.1, py + r * 0.38); g.lineTo(px + r * 0.5, py - r * 0.4); g.stroke();
    } else {
      // a highlight, as on the HUD's buttons
      g.fillStyle = "rgba(255,255,255,.45)"; g.beginPath(); g.arc(px - r * 0.3, py - r * 0.32, r * 0.3, 0, Math.PI * 2); g.fill();
    }
    g.restore();
  }
  function arrow(g: CanvasRenderingContext2D, px: number, py: number, yaw: number, r: number) {
    // the player: a cream arrowhead with a wooden outline, the way they face ((sin yaw, cos yaw) on x and z; z is down here)
    const a = Math.atan2(Math.cos(yaw), Math.sin(yaw));
    g.save(); g.translate(px, py); g.rotate(a);
    g.fillStyle = "#fff3d6"; g.strokeStyle = WOOD; g.lineWidth = r * 0.28; g.lineJoin = "round";
    g.beginPath(); g.moveTo(r * 1.15, 0); g.lineTo(-r * 0.75, r * 0.78); g.lineTo(-r * 0.35, 0); g.lineTo(-r * 0.75, -r * 0.78); g.closePath();
    g.fill(); g.stroke();
    g.restore();
  }
  function drawMini(t: number) {
    const css = mini.clientWidth || 1, d = dpr(), W = Math.round(css * d);
    if (mini.width !== W) { mini.width = W; mini.height = W; }
    const g = mini.getContext("2d")!, p = o.player(), s = W / MAP_VIEW, c: XZ = [p.x, p.z];
    g.fillStyle = "#26301f"; g.fillRect(0, 0, W, W);
    const sw = MAP_VIEW * K;
    g.drawImage(base!, (p.x - X0) * K - sw / 2, (p.z - Z0) * K - sw / 2, sw, sw, 0, 0, W, W);
    pinsMini = [];
    const k = Math.max(0.72, Math.min(1, css / 166)), r = 6 * k * d, m = 9 * k * d;   // smaller pins on a phone's smaller map
    const order = [...spots].sort((a, b) => (a.state === "done" ? 0 : a.state === "now" ? 2 : 1) - (b.state === "done" ? 0 : b.state === "now" ? 2 : 1));
    for (const sp of order) {
      const [px, py] = toMap(sp.at, c, s, W, W);
      const e = edgeClamp(px, py, W, W, m);
      if (!e) { pin(g, sp, px, py, r, t); pinsMini.push({ s: sp, x: px / d, y: py / d, edge: false }); continue; }
      if (sp.state === "done") continue;
      // off the view: a small pointer on the edge, the way to it
      g.save(); g.translate(e.x, e.y); g.rotate(e.a);
      if (sp.state === "now") { g.fillStyle = `rgba(255,210,63,${0.5 + 0.5 * Math.sin(t * 4.4)})`; g.beginPath(); g.arc(0, 0, r * 1.25, 0, Math.PI * 2); g.fill(); }
      g.globalAlpha = sp.state === "later" ? 0.6 : 1;
      g.fillStyle = KIND_COLOR[sp.kind]; g.strokeStyle = WOOD; g.lineWidth = 1.6 * d; g.lineJoin = "round";
      g.beginPath(); g.moveTo(r * 0.95, 0); g.lineTo(-r * 0.6, r * 0.7); g.lineTo(-r * 0.6, -r * 0.7); g.closePath(); g.fill(); g.stroke();
      g.restore();
      pinsMini.push({ s: sp, x: e.x / d, y: e.y / d, edge: true });
    }
    arrow(g, W / 2, W / 2, p.yaw, 7.5 * k * d);
  }
  function drawBig(t: number) {
    const cssW = wrap.clientWidth || 1, d = dpr(), W = Math.round(cssW * d), H = Math.round((W * (Z1 - Z0)) / (X1 - X0));
    if (full.width !== W || full.height !== H) { full.width = W; full.height = H; }
    const g = full.getContext("2d")!, s = W / ((X1 - X0) * K);
    g.drawImage(base!, 0, 0, W, H);
    const P = (a: XZ): XZ => [(a[0] - X0) * K * s, (a[1] - Z0) * K * s];
    const r = 7.5 * d;
    pinsBig = [];
    for (const sp of spots) { const [px, py] = P(sp.at); pin(g, sp, px, py, r, t); pinsBig.push({ s: sp, x: px / d, y: py / d }); }
    // labels: beside each pin, the first free place of right, left, above, below (none over another label or a pin)
    g.font = `800 ${11.5 * d}px ${FONT}`; g.textBaseline = "middle";
    const taken: [number, number, number, number][] = pinsBig.map((q) => [q.x * d - r, q.y * d - r, q.x * d + r, q.y * d + r]);
    const hit = (b: [number, number, number, number]) => b[0] < 0 || b[2] > W || b[1] < 0 || b[3] > H || taken.some((q) => b[0] < q[2] && b[2] > q[0] && b[1] < q[3] && b[3] > q[1]);
    const order = [...pinsBig].sort((a, b) => (a.s.state === "done" ? 1 : 0) - (b.s.state === "done" ? 1 : 0));
    for (const q of order) {
      const text = q.s.name, tw = g.measureText(text).width + 8 * d, th = 16 * d, px = q.x * d, py = q.y * d, gap = r + 3 * d;
      const tries: [number, number][] = [[px + gap, py - th / 2], [px - gap - tw, py - th / 2], [px - tw / 2, py - gap - th], [px - tw / 2, py + gap]];
      const at = tries.map(([lx, ly]) => [lx, ly, lx + tw, ly + th] as [number, number, number, number]).find((b) => !hit(b));
      if (!at) continue;
      taken.push(at);
      g.fillStyle = q.s.state === "done" ? "rgba(46,23,9,.62)" : "rgba(46,23,9,.86)";
      g.beginPath(); g.roundRect(at[0], at[1], tw, th, 5 * d); g.fill();
      g.fillStyle = q.s.state === "done" ? "#d9cbb0" : q.s.state === "now" ? "#ffd23f" : "#fff3d6";
      g.fillText(text, at[0] + 4 * d, at[1] + th / 2 + 0.5 * d);
    }
    const p = o.player(), [ax, ay] = P([p.x, p.z]);
    arrow(g, ax, ay, p.yaw, 9 * d);
  }
  function update(force = false) {
    const t = performance.now() / 1000;
    if (!force && t - last < 1 / HZ) return;
    const showMini = root.checkVisibility?.() ?? true;
    if (!showMini && !big.open) return;
    last = t;
    base ??= drawBase(o);
    spots = o.spots();
    if (showMini) drawMini(t);
    if (big.open) drawBig(t);
  }
  function open() {
    if (big.open) return;
    update(true);
    tip.hidden = true;
    big.showModal();
    list.replaceChildren(...spots.map((s) => { const li = document.createElement("li"); li.textContent = `${s.name}: ${{ done: "đã xong", now: "đang diễn ra", open: "mở", later: "chưa tới giờ" }[s.state]}`; return li; }));
    update(true);
    x.focus();
  }
  const close = () => { if (big.open) big.close(); };
  mini.addEventListener("click", open);
  mini.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); } });
  // a tap anywhere on the big map closes it (it has nothing else to press)
  big.addEventListener("click", close);
  // the pin under the mouse: its name
  mini.addEventListener("pointermove", (e) => {
    if (e.pointerType === "touch") return;
    const r = mini.getBoundingClientRect(), mx = e.clientX - r.left - mini.clientLeft, my = e.clientY - r.top - mini.clientTop;
    let best: (typeof pinsMini)[number] | null = null, bd = 10;
    for (const q of pinsMini) { const dd = Math.hypot(q.x - mx, q.y - my); if (dd < bd) { bd = dd; best = q; } }
    tip.hidden = !best;
    if (best) { tip.textContent = best.s.state === "done" ? `${best.s.name} ✓` : best.s.name; tip.style.top = `${best.y + mini.offsetTop + mini.clientTop}px`; }
  });
  mini.addEventListener("pointerleave", () => { tip.hidden = true; });
  const onKey = (e: KeyboardEvent) => {
    if (e.code !== "KeyM" || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if ((e.target as HTMLElement | null)?.closest?.("textarea, input, [contenteditable]")) return;
    if (big.open) { e.preventDefault(); close(); return; }
    if (document.querySelector("dialog[open]") || document.body.classList.contains("fest-sky") || o.busy?.()) return;
    e.preventDefault(); open();
  };
  addEventListener("keydown", onKey);

  return {
    update: () => update(),
    open, close,
    get isOpen() { return big.open; },
    /** For tests: where a spot's pin is on the minimap (css px from its top-left), and the map's size; null when not drawn. */
    probe(id: string) { const q = pinsMini.find((p) => p.s.id === id); return q ? { x: q.x, y: q.y, edge: q.edge, size: mini.clientWidth, state: q.s.state } : null; },
    probeBig(id: string) { const q = pinsBig.find((p) => p.s.id === id); return q ? { x: q.x, y: q.y, w: wrap.clientWidth } : null; },
    get spots() { return spots; },
    dispose() { removeEventListener("keydown", onKey); if (big.open) big.close(); root.remove(); big.remove(); },
  };
}
/** The big map's projection, for tests: a field point to css px on a canvas w px wide. */
export const bigMapAt = (p: XZ, w: number): XZ => [((p[0] - X0) / (X1 - X0)) * w, ((p[1] - Z0) / (X1 - X0)) * w];
export const MAP_BOUNDS = { X0, X1, Z0, Z1 };
