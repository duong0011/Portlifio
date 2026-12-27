// Block-out of the field for map v2 (GDD v2.0, "Tết Bên Sông v2", phase 0). Dev tool, off unless the page is opened
// with ?blockout: flat grey-box shapes over the real riverside for the axis (gate → Cây Nêu → quay), the ring path, the
// five zones, the canal and the pier, plus a panel that measures the walk: designed path lengths and straight lines from
// the path graph, and a stopwatch that times each leg between checkpoints as you walk.
// Nothing here changes the normal game: the shapes, their obstacles and the panel exist only in block-out mode.
//
// Layout in metres, field coordinates: the camera looks toward -z (the river); +x is screen-right, -x screen-left (checked
// by projecting both into the default view). The games square sits on the left (-x), where the fair's booths already
// are (fair.ts: darts -22.5, ring toss -42.5, sack race -62.5), the market and its canal on the right (+x): map v2
// mirrored left to right. The bank is river.bankZ(x), about -54; the player keeps to z <= 3 (player.ts BOUNDS).
import type { Scene } from "@babylonjs/core/scene";
import { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import type { GlowLayer } from "@babylonjs/core/Layers/glowLayer";
import type { Riverside } from "./riverside";
import type { Player } from "./player";
import type { Grass } from "./grass";
import { AXIS, CANAL, GAMES, GATE, HILL, HUB, MARKET, PIER, POND, RING, SPAWN, ANCHOR, pathGraph as graph, type XZ } from "../festival/layout";
import { ACTIVITIES } from "../festival/data";

/** player.ts: WALK and RUN (m/s). Kept in step by hand; the panel shows the live speed to check them. */
const WALK = 1.75, RUN = 5.0;

type Pri = "P0" | "P1" | "P2";

// ------------------------------------------------------------ layout (shared with the festival: festival/layout.ts)
const PRI_OF = new Map(ACTIVITIES.map((a) => [a.id, a.priority]));
interface Act { id: string; name: string; at: XZ; pri: Pri }
// A01's marker stands beside the gate, not in the way through it
const ACTS: Act[] = ACTIVITIES.map((a) => ({ id: a.id, name: a.name, at: a.id === "A01" ? [6, GATE.z] : ANCHOR[a.id], pri: PRI_OF.get(a.id)! }));

/** Checkpoints for the stopwatch (radius in m) and the teleport buttons. */
const CHECK: { id: string; name: string; at: XZ; r: number }[] = [
  { id: "S", name: "Start", at: SPAWN, r: 2.5 },
  { id: "G", name: "Spring Gate", at: [0, GATE.z], r: 2.5 },
  { id: "H", name: "New Year Pole", at: HUB.c, r: 4 },
  { id: "Q", name: "Pier (foot)", at: [0, -52.5], r: 3 },
  { id: "W", name: "River Market", at: MARKET, r: 5 },
  { id: "E", name: "Fairground", at: GAMES, r: 5 },
  { id: "T", name: "Star hill", at: [20, -4], r: 3 },
  { id: "F", name: "Fireflies", at: [-20, -4], r: 3 },
];

/** Routes the GDD sets targets for: seconds running (Shift), as decided after phase 0 (GDD v2 metrics and QA24). */
const ROUTES: { from: string; to: string; name: string; target: number }[] = [
  { from: "S", to: "H", name: "Start → New Year Pole", target: 12 },
  { from: "H", to: "Q", name: "New Year Pole → pier (foot)", target: 10 },
  { from: "H", to: "W", name: "Village Square → River Market", target: 12 },
  { from: "H", to: "E", name: "Village Square → Fairground", target: 12 },
  { from: "H", to: "T", name: "Village Square → Star hill", target: 12 },
  { from: "H", to: "F", name: "Village Square → Fireflies", target: 12 },
  { from: "W", to: "Q", name: "River Market → pier", target: 25 },
  { from: "E", to: "Q", name: "Fairground → pier", target: 25 },
  { from: "T", to: "Q", name: "Star hill → pier", target: 25 },
  { from: "F", to: "Q", name: "Fireflies → pier", target: 25 },
  { from: "A15", to: "Q", name: "Flower Market → pier", target: 25 },
];

export function createBlockout(scene: Scene, camera: ArcRotateCamera, river: Riverside, player: Player, grass: Grass | null) {
  const bank = river.bankZ;
  const root = new TransformNode("blockout", scene);
  const glow = scene.effectLayers.find((l) => l.getClassName() === "GlowLayer") as GlowLayer | undefined;
  const mats = new Map<string, StandardMaterial>();
  const mat = (hex: string, alpha = 1) => {
    const key = hex + alpha;
    let m = mats.get(key);
    if (!m) {
      m = new StandardMaterial("bo_" + key, scene);
      m.disableLighting = true;            // flat grey-box colours, readable at night
      m.emissiveColor = Color3.FromHexString(hex);
      m.alpha = alpha;
      m.fogEnabled = false;                // stays readable from the overhead view
      mats.set(key, m);
    }
    return m;
  };
  const own = <T extends Mesh>(m: T, glowOk = false) => {
    m.parent = root; m.isPickable = false;
    if (glow && !glowOk) glow.addExcludedMesh(m);
    return m;
  };
  const obstacles: { x: number; z: number; r: number }[] = [];
  const block = (x: number, z: number, r: number) => obstacles.push({ x, z, r });

  /** A flat strip on the ground from a to b (paths). */
  const strip = (a: XZ, b: XZ, w: number, hex: string, y = 0.04) => {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const m = own(CreateBox("bo_strip", { width: w, height: 0.04, depth: len + w * 0.5 }, scene));
    m.position.set((a[0] + b[0]) / 2, y, (a[1] + b[1]) / 2);
    m.rotation.y = Math.atan2(b[0] - a[0], b[1] - a[1]);
    m.material = mat(hex);
    return m;
  };
  const disc = (c: XZ, r: number, hex: string, y = 0.05, h = 0.04, alpha = 1) => {
    const m = own(CreateCylinder("bo_disc", { diameter: r * 2, height: h, tessellation: 48 }, scene));
    m.position.set(c[0], y, c[1]); m.material = mat(hex, alpha);
    return m;
  };
  const box = (c: XZ, w: number, d: number, h: number, hex: string, y0 = 0, glowOk = false) => {
    const m = own(CreateBox("bo_box", { width: w, height: h, depth: d }, scene), glowOk);
    m.position.set(c[0], y0 + h / 2, c[1]); m.material = mat(hex);
    return m;
  };
  const label = (text: string, at: XZ, y: number, size: number, hex = "#fff6d8") => {
    const W = 1024, H = 160;
    const tex = new DynamicTexture("bo_lbl", { width: W, height: H }, scene, true);
    tex.hasAlpha = true;
    const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
    ctx.font = `700 ${H * 0.62}px system-ui, sans-serif`;
    const tw = Math.min(W - 40, ctx.measureText(text).width);
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = "rgba(8,16,20,0.78)";
    ctx.beginPath(); ctx.roundRect((W - tw) / 2 - 22, 12, tw + 44, H - 24, 22); ctx.fill();
    ctx.fillStyle = hex; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(text, W / 2, H / 2 + 4, W - 60);
    tex.update();
    const m = new StandardMaterial("bo_lbl", scene);
    m.disableLighting = true; m.emissiveTexture = tex; m.opacityTexture = tex; m.backFaceCulling = false; m.fogEnabled = false;
    const p = own(CreatePlane("bo_lbl", { width: size * (W / H), height: size }, scene));
    p.position.set(at[0], y, at[1]); p.billboardMode = Mesh.BILLBOARDMODE_ALL; p.material = m;
    return p;
  };

  // ------------------------------------------------------------ ground: axis, ring, hub, zones
  const PATH = "#8a7158", PLAZA = "#6b3b33";
  strip([AXIS.x, AXIS.from], [AXIS.x, bank(0) + 5.8], AXIS.width, PATH);
  const g = graph(bank);
  for (const [a, b] of g.e) {
    if (["S-G", "G-RS", "RS-H", "H-HN", "HN-PM", "PM-Q", "Q-PIER", "RNW-PM", "RNE-PM"].includes(`${a}-${b}`)) continue;   // axis, promenade
    const k = `${a}-${b}`;
    const w = ["G-T", "G-F", "W-FB0", "FB1-A15", "RW-W", "RE-E"].includes(k) ? 2.5 : ["H-XW", "XW-W", "H-XE", "XE-E"].includes(k) ? 3 : RING.width;
    strip(g.n[a], g.n[b], w, PATH);
  }
  disc(HUB.c, HUB.r, PLAZA, 0.06);
  disc(HUB.c, HUB.r - 1.5, "#7b4a3d", 0.07);
  // zone floors (translucent): market gold, games red
  box([60, -38], 34, 32, 0.03, "#c99a3a", 0.0).material = mat("#c99a3a", 0.22);
  box([-60, -36], 36, 34, 0.03, "#b5352b", 0.0).material = mat("#b5352b", 0.22);

  // ------------------------------------------------------------ landmarks
  // Cây Nêu: a tall pole with a red banner and a gold top, seen from the whole ring
  const neu = own(CreateCylinder("bo_neu", { diameterTop: 0.25, diameterBottom: 0.6, height: HUB.neu, tessellation: 12 }, scene), true);
  neu.position.set(HUB.c[0], HUB.neu / 2, HUB.c[1]); neu.material = mat("#e9d9a8");
  box([HUB.c[0] + 0.9, HUB.c[1]], 1.6, 0.1, 4, "#c0392b", HUB.neu - 6.5, true);
  disc([HUB.c[0], HUB.c[1]], 0.9, "#f2c14e", HUB.neu, 0.5);
  block(HUB.c[0], HUB.c[1], 0.8);
  // Cổng Xuân: two posts and a beam across the axis, facing the spawn
  for (const s of [-1, 1]) { box([s * GATE.half, GATE.z], 0.6, 0.6, GATE.height, "#8e2820"); block(s * GATE.half, GATE.z, 0.45); }
  box([0, GATE.z], GATE.half * 2 + 1.4, 0.5, 1.2, "#b5352b", GATE.height - 1.4);
  // hub furniture: lantern table, ông đồ, wish tree
  box([-6, -23], 2.4, 1.4, 0.9, "#c9a86a"); block(-6, -23, 1.3);
  box([7, -31], 2.0, 1.2, 0.8, "#e9e1cc"); block(7, -31, 1.2);
  disc([6, -21], 1.6, "#e2b73c", 1.6, 2.6); block(6, -21, 1.2);
  // pier: a deck from the bank into the river, its top at PIER.top (walkable: festival/ground.ts), a ramp up from the promenade
  const pz1 = bank(0) - PIER.length;
  box([0, (bank(0) + pz1) / 2], PIER.half * 2, bank(0) - pz1, 2.3, "#9a8670", PIER.top - 2.3);
  box([0, bank(0) + 0.6], PIER.half * 2, 1.2, 0.05, "#6e5c4a", PIER.top / 2 - 0.02);
  for (const s of [-1, 1]) box([s * (PIER.half - 0.1), (bank(0) + pz1) / 2], 0.15, bank(0) - pz1, 0.9, "#6e5c4a", PIER.top);   // rails
  // canal: water cut from the bank into the market, a bridge where the promenade crosses its mouth, a footbridge across
  const cx = (CANAL.x0 + CANAL.x1) / 2, cw = CANAL.x1 - CANAL.x0, cz0 = bank(cx) + 0.5;
  box([cx, (cz0 + CANAL.south) / 2], cw, cz0 - CANAL.south, 0.03, "#2f6f86", 0.02);
  box([cx, bank(cx) + 3], cw + 2, 5.6, 0.1, "#8a7764", 0.05);
  // the footbridge: an arch (as festival/ground.ts raises the player over it), in seven planks
  for (let k = 0; k < 7; k++) {
    const x0 = CANAL.x0 - 1 + (k * (cw + 2)) / 7, w = (cw + 2) / 7, u = (k + 0.5) / 7;
    box([x0 + w / 2, CANAL.bridgeZ], w + 0.05, CANAL.bridgeHalf * 2, 0.14, "#a8835c", 0.7 * Math.sin(Math.PI * u * u * (3 - 2 * u)) - 0.1);
  }
  // the water itself blocks the way (festival/ground.ts), not circles
  for (const z of [-48, -42, -30]) box([cx, z], 2.4, 5, 0.6, "#c98a4a", 0.03);   // the food boats
  // market stalls between the ring and the canal, the bánh chưng pot, the flower market on the far bank
  for (const z of [-46, -40, -30]) { box([49, z], 3.5, 3, 2.6, "#b5352b"); block(49, z, 1.6); }
  box([48, -22], 4, 3, 1.4, "#8e2820"); block(48, -22, 1.8);
  for (const z of [-44, -40, -32, -28]) { box([75, z], 3, 2.4, 1.2, z < -36 ? "#f2c14e" : "#e88fa0"); block(75, z, 1.3); }
  // games square: darts, ring toss, the lion yard, the lô tô stage
  box([-50, -44], 4, 2.5, 2.8, "#b5352b"); block(-50, -44, 1.8);
  box([-62, -44], 4, 2.5, 2.8, "#8e2820"); block(-62, -44, 1.8);
  disc([-58, -30], 7, "#4f3a30", 0.05);
  disc([-58, -30], 6.4, "#5b4436", 0.06);
  box([-72, -24], 10, 6, 1.0, "#6b2a24"); block(-72, -24, 3.5);
  // south garden: the stargazing hill (a low mound you walk up: festival/ground.ts) and the firefly pond
  const hill = own(CreateCylinder("bo_hill", { diameterTop: 2.4, diameterBottom: HILL.r * 2, height: HILL.top, tessellation: 40 }, scene));
  hill.position.set(HILL.c[0], HILL.top / 2 - 0.12, HILL.c[1]); hill.material = mat("#3d5d37");
  disc(POND.c, POND.r, "#2a4a56", 0.03);
  block(POND.c[0], POND.c[1], POND.r - 0.6);

  // ------------------------------------------------------------ labels and activity markers
  const PRI: Record<Pri, string> = { P0: "#f2c14e", P1: "#6fa3b5", P2: "#9a8fd0" };
  for (const a of ACTS) {
    const pole = own(CreateCylinder("bo_act", { diameter: 0.35, height: 2.4, tessellation: 10 }, scene));
    pole.position.set(a.at[0], 1.2, a.at[1]); pole.material = mat(PRI[a.pri]);
    label(`${a.id} ${a.name}`, a.at, 3.2, 0.7, PRI[a.pri]);
  }
  for (const [text, at] of [["Village Square", [0, -14]], ["River Market", [60, -26]], ["Fairground", [-60, -20]], ["Spring Garden", [-8, 2]], ["Riverside", [-22, -52]]] as [string, XZ][])
    label(text, at, 7, 1.6);
  label("New Year Pole 14 m", [HUB.c[0], HUB.c[1]], HUB.neu + 1.6, 1.0);

  // ------------------------------------------------------------ obstacles (block-out only)
  river.obstacles.push(...obstacles);

  // ------------------------------------------------------------ panel: routes, live position, stopwatch
  const routes = ROUTES.map((r) => {
    const path = g.path(r.from, r.to), line = g.d(g.n[r.from], g.n[r.to]);
    return { ...r, path, line, walk: path / WALK, run: path / RUN, lineWalk: line / WALK };
  });
  const loop = { length: g.loopLen, walk: g.loopLen / WALK, run: g.loopLen / RUN };
  const legs: { from: string; to: string; s: number; m: number }[] = [];
  const f1 = (v: number) => v.toFixed(1);
  const ui = document.createElement("div");
  ui.id = "blockout-panel";
  ui.style.cssText = "position:fixed;left:12px;top:150px;z-index:60;width:min(340px,calc(100vw - 24px));max-height:calc(100vh - 230px);overflow:auto;"
    + "background:rgba(8,18,22,.9);color:#f3ecdc;font:13px/1.45 system-ui,sans-serif;border:1px solid #2c4a52;border-radius:10px;padding:10px 12px";
  const btn = "background:#8e2820;color:#fff;border:0;border-radius:6px;padding:4px 7px;margin:2px;font:12px system-ui;cursor:pointer";
  ui.innerHTML = `<button id="bo-fold" style="all:unset;cursor:pointer;font-weight:700;font-size:14px">Block-out map v2 · Phase 0 ▾</button>
    <div id="bo-body"><div id="bo-live" style="margin:6px 0;color:#b9c4c2"></div>
    <div>${CHECK.map((c) => `<button style="${btn}" data-tp="${c.id}">${c.name}</button>`).join("")}</div>
    <div style="margin:6px 0">
      <button style="${btn};background:#2c4a52" id="bo-grass">G: grass</button>
      <button style="${btn};background:#2c4a52" id="bo-top">M: top view</button>
      <button style="${btn};background:#2c4a52" id="bo-copy">Copy numbers</button>
    </div>
    <b>Designed routes · targets are for running (Shift, ${RUN} m/s)</b>
    <table style="width:100%;border-collapse:collapse;font-size:12px;margin-top:4px">
      <tr style="color:#b9c4c2"><td>Route</td><td>m</td><td>run</td><td>target</td><td>walk</td></tr>
      ${routes.map((r) => `<tr><td>${r.name}</td><td>${Math.round(r.path)}</td><td style="color:${r.run <= r.target ? "#9be39b" : "#ff9a86"}">${f1(r.run)}s</td><td>≤${r.target}s</td><td style="color:#b9c4c2">${f1(r.walk)}s</td></tr>`).join("")}
      <tr><td>Full main loop</td><td>${Math.round(loop.length)}</td><td style="color:${loop.run <= 75 ? "#9be39b" : "#ff9a86"}">${f1(loop.run)}s</td><td>≤75s</td><td style="color:#b9c4c2">${f1(loop.walk)}s</td></tr>
    </table>
    <b style="display:block;margin-top:8px">Timed as you go (between checkpoints)</b>
    <div id="bo-legs" style="color:#b9c4c2">Pass 2 checkpoints for the first number.</div></div>`;
  document.body.append(ui);
  const live = ui.querySelector<HTMLElement>("#bo-live")!, legsEl = ui.querySelector<HTMLElement>("#bo-legs")!;
  const body = ui.querySelector<HTMLElement>("#bo-body")!, fold = ui.querySelector<HTMLElement>("#bo-fold")!;
  const setFold = (shut: boolean) => { body.hidden = shut; fold.textContent = `Block-out map v2 · Pha 0 ${shut ? "▸" : "▾"}`; };
  fold.addEventListener("click", () => setFold(!body.hidden));
  if (innerWidth < 900) setFold(true);   // narrow screens: start folded, the scene first
  const nameOf = (id: string) => CHECK.find((c) => c.id === id)?.name ?? id;

  ui.addEventListener("click", (ev) => {
    const t = (ev.target as HTMLElement).closest<HTMLElement>("[data-tp]");
    if (!t) return;
    const c = CHECK.find((k) => k.id === t.dataset.tp)!;
    player.teleport(c.at[0], c.at[1], Math.PI);
    last = null;
  });
  const grassCount = grass?.count ?? 0;
  let grassOn = true;
  const toggleGrass = () => {
    if (!grass) return;
    grassOn = !grassOn;
    grass.setCount(grassOn ? grassCount : 1);
  };
  ui.querySelector("#bo-grass")!.addEventListener("click", toggleGrass);
  let top: { alpha: number; beta: number; radius: number; lim: (number | null)[] } | null = null;
  const toggleTop = () => {
    if (!top) {
      top = { alpha: camera.alpha, beta: camera.beta, radius: camera.radius,
        lim: [camera.lowerAlphaLimit, camera.upperAlphaLimit, camera.lowerBetaLimit, camera.upperBetaLimit, camera.lowerRadiusLimit, camera.upperRadiusLimit] };
      camera.lowerAlphaLimit = camera.upperAlphaLimit = null;
      camera.lowerBetaLimit = 0.05; camera.upperBetaLimit = 1.4; camera.lowerRadiusLimit = 20; camera.upperRadiusLimit = 220;
      camera.alpha = Math.PI / 2; camera.beta = 0.32; camera.radius = 115;
    } else {
      [camera.lowerAlphaLimit, camera.upperAlphaLimit, camera.lowerBetaLimit, camera.upperBetaLimit, camera.lowerRadiusLimit, camera.upperRadiusLimit] = top.lim;
      camera.alpha = top.alpha; camera.beta = top.beta; camera.radius = top.radius;
      top = null;
    }
  };
  ui.querySelector("#bo-top")!.addEventListener("click", toggleTop);
  const result = () => ({ walkSpeed: WALK, runSpeed: RUN, routes: routes.map(({ name, path, line, walk, run, target }) => ({ name, path, line, walk, run, target })), loop, legs });
  ui.querySelector("#bo-copy")!.addEventListener("click", async (ev) => {
    const b = ev.target as HTMLButtonElement;
    try { await navigator.clipboard.writeText(JSON.stringify(result(), null, 1)); b.textContent = "Copied"; } catch { b.textContent = "Could not copy"; }
    setTimeout(() => (b.textContent = "Copy numbers"), 1500);
  });
  const onKey = (e: KeyboardEvent) => {
    if (e.repeat || document.querySelector("dialog[open]")) return;
    if (e.code === "KeyG") toggleGrass();
    else if (e.code === "KeyM") toggleTop();
  };
  addEventListener("keydown", onKey);

  // stopwatch: a leg runs from leaving one checkpoint to entering another; a teleport (or any jump) restarts it
  let last: { id: string; t: number; m: number } | null = null, inside: string | null = null;
  let px = player.state.x, pz = player.state.z, walked = 0, liveT = 0;
  const tick = () => {
    const s = player.state, now = performance.now() / 1000;
    const step = Math.hypot(s.x - px, s.z - pz);
    if (step > 3) { last = null; walked = 0; } else walked += step;
    px = s.x; pz = s.z;
    if (top) camera.target.set(0, 0, -28);
    const here = CHECK.find((c) => Math.hypot(s.x - c.at[0], s.z - c.at[1]) < c.r)?.id ?? null;
    if (here !== inside) {
      if (here && last && last.id !== here) {
        legs.unshift({ from: last.id, to: here, s: now - last.t, m: walked - last.m });
        legs.length = Math.min(legs.length, 10);
        legsEl.innerHTML = legs.map((l) => `${nameOf(l.from)} → ${nameOf(l.to)}: <b style="color:#f3ecdc">${f1(l.s)} s</b> · ${Math.round(l.m)} m`).join("<br>");
      }
      if (inside && !here) last = { id: inside, t: now, m: walked };   // left a checkpoint: the leg starts
      if (here) last = last && last.id === here ? last : { id: here, t: now, m: walked };
      inside = here;
    }
    if (now - liveT > 0.2) {
      liveT = now;
      const zone = Math.hypot(s.x - HUB.c[0], s.z - HUB.c[1]) < HUB.r ? "Village Square" : s.x > 42 ? "River Market" : s.x < -42 ? "Fairground"
        : s.z < bank(s.x) + 6 ? "Riverside" : s.z > RING.south ? "Spring Garden" : "inside the ring";
      live.textContent = `x ${f1(s.x)} · z ${f1(s.z)} · ${zone} · ${f1(player.gait.speed)} m/s`;
    }
  };
  scene.onBeforeRenderObservable.add(tick);

  const api = {
    routes, loop, legs, result,
    dispose() {
      scene.onBeforeRenderObservable.removeCallback(tick);
      removeEventListener("keydown", onKey);
      for (const o of obstacles) { const i = river.obstacles.indexOf(o); if (i >= 0) river.obstacles.splice(i, 1); }
      if (!grassOn) toggleGrass();
      if (top) toggleTop();
      ui.remove();
      root.dispose(false, true);
      for (const m of mats.values()) m.dispose();
    },
  };
  if (import.meta.env.DEV) (window as unknown as { __blockout: typeof api }).__blockout = api;
  return api;
}
