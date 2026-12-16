// The festival's look in the main game (GDD v2 map): what the grey block-out (world/blockout.ts, ?blockout) stands for,
// built for the night scene: earth paths and lantern posts along the ring, Sân Đình's plaza with Cây Nêu, the lantern
// table, the scholar's desk and the wish tree; the gate; the pier with its ramp; the canal with water, walls, the
// promenade bridge, the arched footbridge and the food boats; the market's stalls, the bánh chưng stove and the flower
// market; the games square's lion yard and lô tô stage (and darts and ring toss booths when the fair's are not used);
// the star hill and the firefly pond. Static: meshes are merged per material; obstacles go into river.obstacles.
// The riverside's railing, kerb and bench where the pier meets the promenade are hidden (their triangles collapsed,
// restored on dispose), so the way onto the pier is open. Low poly and flat-coloured: the art pass replaces it.
import type { Scene } from "@babylonjs/core/scene";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreateSphere } from "@babylonjs/core/Meshes/Builders/sphereBuilder";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import { Matrix, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Geo, type Riverside } from "../world/riverside";
import type { Kit } from "../world/kit";
import { ANCHOR, AXIS, CANAL, GATE, HILL, HUB, PIER, POND, RING, pathGraph, type XZ } from "./layout.ts";
import { DISHES } from "./slice.ts";
import { FOOTBRIDGE_RISE } from "./ground.ts";
import { WindPlugin } from "./wind.ts";
import { createKeepers, type KeeperSpot } from "./keepers.ts";
import { buildMarket } from "./market.ts";
import { createStrollers, type Footprint } from "./strollers.ts";
import { Crowd } from "./crowd.ts";
import { splitDrum } from "./drumKit.ts";

export interface StageOpts {
  /** Build the darts and ring toss booths in Sân Hội (false when the fair's booths are used). */
  ownBooths?: boolean;
  /** The field's kit (world.kit): its festival props (kit_v2 env_E8–E11) replace the boxes wherever the kit has them. */
  kit?: Kit | null;
  /** The player (world.player): the stalls' keepers turn to them, strollers step round them. */
  player?: { readonly state: { x: number; z: number } } | null;
}

const PALETTE = {
  earth: "#4e4032", stone: "#8c877c", plaza: "#6d5f52", wood: "#8a6440", darkwood: "#4f3522", red: "#9e2a22", gold: "#d9a441",
  cream: "#efe6d2", water: "#16404e", leaf: "#2f5a2c", mound: "#2c4626", pot: "#26221f", brick: "#7a3b2a", cloth: "#b5352b",
  mai: "#f6c945", dao: "#f28fb0", bamboo: "#c9b27a", paper: "#c9302c",
};
/** Lantern colours by zone (GDD v2: each zone its own light colour). */
const ZONE_LIGHT = { market: "#ffcc4d", games: "#ff5a3c", garden: "#9be37a", hub: "#ffd86b", river: "#fff0c8" };

export function createStage(scene: Scene, river: Riverside, opts: StageOpts = {}) {
  const bank = river.bankZ, bank0 = bank(AXIS.x);
  const mats = new Map<string, StandardMaterial>();
  const WATER = { spec: 0.6, lift: 0.8 };   // the canal and the pond: glossy, and still blue far from any lamp
  // lift: how much of its own colour a lit material keeps in the dark (the water, far from any lamp, needs more)
  const mat = (hex: string, opt: { glow?: boolean; alpha?: number; spec?: number; lift?: number } = {}) => {
    const key = hex + (opt.glow ? "g" : "") + (opt.alpha ?? 1) + (opt.spec !== undefined || opt.lift !== undefined ? `s${opt.spec}l${opt.lift}` : "");
    let m = mats.get(key);
    if (!m) {
      m = new StandardMaterial("stage_" + key, scene);
      const c = Color3.FromHexString(hex);
      if (opt.glow) { m.disableLighting = true; m.emissiveColor = c.scale(0.75); }
      else { m.diffuseColor = c; m.emissiveColor = c.scale(opt.lift ?? 0.22); m.specularColor = new Color3(opt.spec ?? 0.05, opt.spec ?? 0.05, opt.spec ?? 0.05); }
      if (opt.alpha !== undefined) m.alpha = opt.alpha;
      mats.set(key, m);
    }
    return m;
  };
  const parts = new Map<StandardMaterial, Mesh[]>();
  const add = (m: Mesh, material: StandardMaterial) => { m.isPickable = false; const l = parts.get(material) ?? []; l.push(m); parts.set(material, l); return m; };
  const obstacles: { x: number; z: number; r: number }[] = [];
  /** Who minds the stalls, the scholar at his desk (keepers.ts, drawn by the crowd at the end). */
  const keeperSpots: KeeperSpot[] = [];
  const block = (x: number, z: number, r: number) => obstacles.push({ x, z, r });
  const box = (c: XZ, w: number, d: number, h: number, hex: string, y0 = 0, rotY = 0, o: Parameters<typeof mat>[1] = {}) => {
    const m = CreateBox("stage_box", { width: w, height: h, depth: d }, scene);
    m.position.set(c[0], y0 + h / 2, c[1]); m.rotation.y = rotY;
    return add(m, mat(hex, o));
  };
  const cyl = (c: XZ, dTop: number, dBot: number, h: number, hex: string, y0 = 0, tess = 12, o: Parameters<typeof mat>[1] = {}) => {
    const m = CreateCylinder("stage_cyl", { diameterTop: dTop, diameterBottom: dBot, height: h, tessellation: tess }, scene);
    m.position.set(c[0], y0 + h / 2, c[1]);
    return add(m, mat(hex, o));
  };
  const ball = (c: XZ, d: number, hex: string, y: number, o: { glow?: boolean } = {}) => {
    const m = CreateSphere("stage_ball", { diameter: d, segments: 4 }, scene); m.position.set(c[0], y, c[1]);
    return add(m, mat(hex, o));
  };
  /** The dirt paths laid on the meadow, [a x, a z, b x, b z, width]: the grass draws them into its ground, with round
   *  ends so they join without corners (grass.setPaths), and grows no blades on them. */
  const paths: [number, number, number, number, number][] = [];
  const strip = (a: XZ, b: XZ, w: number) => {
    // one straight on from the last (the ring's sides, cut at the cross paths): one segment (the grass takes 40 at most)
    const l = paths[paths.length - 1];
    if (l && l[4] === w && l[2] === a[0] && l[3] === a[1]) {
      const ux = l[2] - l[0], uz = l[3] - l[1], vx = b[0] - a[0], vz = b[1] - a[1];
      if (Math.abs(ux * vz - uz * vx) < 1e-6 * Math.hypot(ux, uz) * Math.hypot(vx, vz) && ux * vx + uz * vz > 0) { l[2] = b[0]; l[3] = b[1]; return; }
    }
    paths.push([a[0], a[1], b[0], b[1], w]);
  };
  // kit models (kit.ts: origin on the floor, facing +z), merged into one lit and one glowing mesh at the end
  const kitBody = new Geo(), kitGlow = new Geo();
  /** Puts kit model `name` at c, turned by rotY (0 faces +z) and raised by y; false when the kit lacks it (draw the boxes). */
  const dimmed = new Map<object, { p: number[]; n: number[]; c: number[]; i: number[] }>();
  const footprints: Footprint[] = [];
  const FOOTPRINT = /stall|stove|banhchung_table|lantern_table|lion_drum|loto_|ongdo_|stone_bench|flower_stand|pot_.*_axis/;
  /** (dim: its glowing parts this bright, as a lantern post's: up close, at full brightness, it burnt out white) */
  const put = (name: string, c: XZ, rotY = 0, y = 0, body = kitBody, glow = kitGlow, dim = 1) => {
    const model = opts.kit?.get(name);
    if (!model) return false;
    const m = Matrix.RotationY(rotY).multiply(Matrix.Translation(c[0], y, c[1]));
    // what stands on the ground by the walks: its bounds, for the strollers to keep clear of (strollers.ts)
    if (FOOTPRINT.test(name)) footprints.push({ x: c[0], z: c[1], yaw: rotY, x0: model.min.x, x1: model.max.x, z0: model.min.z, z1: model.max.z });
    for (const part of model.parts) {
      if (!part.glow) { body.add(part, m); continue; }
      let d = dim === 1 ? part : dimmed.get(part);
      if (!d) dimmed.set(part, d = { ...part, c: part.c.map((v, i) => (i % 4 === 3 ? v : v * dim)) });
      glow.add(d, m);
    }
    return true;
  };
  const LANTERN_POST: Record<string, string> = { [ZONE_LIGHT.games]: "red", [ZONE_LIGHT.garden]: "green" };
  /** A post with a hanging lantern (zone colour). */
  const pools: [XZ, string][] = [];   // a pool of lantern light on the ground under each post (built at the end)
  const lanternPost = (c: XZ, hex: string, pool = true) => {
    if (pool) pools.push([c, hex]);
    if (put(`env_lantern_post_${LANTERN_POST[hex] ?? "gold"}`, c, Math.atan2(HUB.c[0] - c[0], HUB.c[1] - c[1]), 0, kitBody, kitGlow, 0.75)) return;
    cyl(c, 0.08, 0.1, 2.3, PALETTE.darkwood);
    box([c[0], c[1]], 0.05, 0.05, 0.05, PALETTE.darkwood, 2.3);
    ball(c, 0.42, hex, 2.0, { glow: true });
  };

  // ------------------------------------------------------------ paths, and lanterns along them
  const g = pathGraph(bank);
  /** Each designed path's width (edge "a-b"): the side paths narrow, the hub's cross paths 3 m, the ring 4 m. */
  const pathWidth = (k: string) => ["G-T", "G-F", "W-FB0", "FB1-A15", "RW-W", "RE-E"].includes(k) ? 2.5 : ["H-XW", "XW-W", "H-XE", "XE-E"].includes(k) ? 3 : RING.width;
  strip([AXIS.x, AXIS.from], [AXIS.x, bank0 + 5.8], AXIS.width);
  const skip = new Set(["S-G", "G-RS", "RS-H", "H-HN", "HN-PM", "PM-Q", "Q-PIER", "RNW-PM", "RNE-PM"]);
  for (const [a, b] of g.e) {
    const k = `${a}-${b}`; if (skip.has(k)) continue;
    const w = pathWidth(k);
    if (k === "FB0-FB1") continue;   // the footbridge
    strip(g.n[a], g.n[b], w);
    // lanterns every 12 m on the ring's inner side
    const len = Math.hypot(g.n[b][0] - g.n[a][0], g.n[b][1] - g.n[a][1]);
    if (w !== RING.width || len < 6) continue;
    const zone = Math.max(g.n[a][0], g.n[b][0]) > 30 ? ZONE_LIGHT.market : Math.min(g.n[a][0], g.n[b][0]) < -30 ? ZONE_LIGHT.games : ZONE_LIGHT.garden;
    for (let s = 6; s < len; s += 12) {
      const u = s / len, x = g.n[a][0] + (g.n[b][0] - g.n[a][0]) * u, z = g.n[a][1] + (g.n[b][1] - g.n[a][1]) * u;
      const nx = -(g.n[b][1] - g.n[a][1]) / len, nz = (g.n[b][0] - g.n[a][0]) / len, side = Math.sign((HUB.c[0] - x) * nx + (HUB.c[1] - z) * nz) || 1;
      const p: XZ = [x + nx * side * (RING.width / 2 + 0.5), z + nz * side * (RING.width / 2 + 0.5)];
      lanternPost(p, zone); block(p[0], p[1], 0.2);
    }
  }
  // along the axis: apricot pots and lanterns (GDD: "hai bên chậu mai")
  for (let z = -6; z > bank0 + 8; z -= 6) for (const s of [-1, 1]) {
    if (Math.abs(z - HUB.c[1]) < HUB.r + 1) continue;
    const c: XZ = [AXIS.x + s * (AXIS.width / 2 + 0.7), z];
    if (!put(Math.round(z / 6) % 2 ? "env_pot_kumquat_axis" : "env_pot_mai_axis", c, -s * Math.PI / 2)) {
      cyl(c, 0.5, 0.36, 0.42, PALETTE.brick); ball([c[0], c[1]], 0.85, PALETTE.mai, 0.85);
    }
    block(c[0], c[1], 0.3);
  }

  // ------------------------------------------------------------ Sân Đình: plaza, Cây Nêu, table, scholar, wish tree
  // the kit's paved courtyard (kit_v2 env_E17: Bát Tràng brick, a stone kerb, a stone circle round the pole)
  if (!put("env_plaza_dinh", HUB.c)) {
    cyl(HUB.c, HUB.r * 2, HUB.r * 2, 0.04, PALETTE.plaza, 0.02, 48);
    cyl(HUB.c, (HUB.r - 1.5) * 2, (HUB.r - 1.5) * 2, 0.04, PALETTE.stone, 0.03, 48);
  }
  paths.push([HUB.c[0], HUB.c[1], HUB.c[0], HUB.c[1], HUB.r * 2]);   // the plaza is bare too (a zero segment is a disc)
  const neu = put("env_cay_neu", HUB.c);   // the kit's pole stands on its own stone plinth
  if (!neu) {
    cyl(HUB.c, 0.22, 0.34, HUB.neu, PALETTE.bamboo, 0, 10);
    box([HUB.c[0] + 0.8, HUB.c[1]], 1.4, 0.06, 3.6, PALETTE.cloth, HUB.neu - 6);
    ball(HUB.c, 0.9, PALETTE.gold, HUB.neu + 0.2, { glow: true });
    for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2; ball([HUB.c[0] + Math.cos(a) * 0.7, HUB.c[1] + Math.sin(a) * 0.7], 0.3, ZONE_LIGHT.hub, HUB.neu - 1.2, { glow: true }); }
  }
  if (!neu) cyl(HUB.c, 1.4, 1.6, 0.4, PALETTE.stone);
  block(HUB.c[0], HUB.c[1], 0.8);
  // the lantern table
  if (!put("env_lantern_table", [-6, -23])) {
    box([-6, -23], 2.4, 1.4, 0.1, PALETTE.wood, 0.8);
    for (const [dx, dz] of [[-1, -0.55], [1, -0.55], [-1, 0.55], [1, 0.55]]) box([-6 + dx, -23 + dz], 0.1, 0.1, 0.8, PALETTE.darkwood);
  }
  block(-6, -23, 1.3);
  // the scholar's desk (A09): a low table on a mat, red paper, the scholar sitting behind it
  const [sx, sz] = ANCHOR.A09;
  if (!put("env_ongdo_desk", [sx, sz])) {
    box([sx, sz], 3, 2.2, 0.02, PALETTE.leaf, 0.03);
    box([sx, sz], 2.0, 0.9, 0.35, PALETTE.darkwood, 0.05);
    box([sx, sz + 0.1], 0.7, 0.5, 0.01, PALETTE.paper, 0.4);
  }
  // him: the calligrapher writing (rig_v2's SitWrite, KayKit-based: cross-legged on the mat, brush on the paper), else
  // the kit's still figure
  if (river.rigs.get("calligrapher")?.clips.has("SitWrite")) keeperSpots.push({ who: "calligrapher", x: sx - 0.2, z: sz - 0.9, yaw: 0, clip: "SitWrite" });
  else if (!put("env_ongdo_seated", [sx - 0.2, sz - 0.9])) {
    box([sx - 0.2, sz - 0.9], 0.5, 0.45, 0.55, PALETTE.cream, 0.05);
    ball([sx - 0.2, sz - 0.9], 0.3, "#c99a72", 0.82);
    cyl([sx - 0.2, sz - 0.9], 0.18, 0.18, 0.12, PALETTE.darkwood, 0.94, 8);
  }
  block(sx, sz, 1.2);
  // the wish tree (A10): trunk, canopy, red tags
  const [wx, wz] = ANCHOR.A10;
  const treeBody = new Geo(), treeGlow = new Geo();   // its own meshes, swaying in the breeze (wind.ts)
  if (!put("env_wish_tree", [wx, wz], 0, 0, treeBody, treeGlow)) {
    cyl([wx, wz], 0.35, 0.55, 2.6, PALETTE.darkwood);
    for (const [dx, dy, dz, d] of [[0, 3.1, 0, 2.6], [0.9, 2.7, 0.4, 1.8], [-0.8, 2.8, -0.3, 1.9], [0.2, 3.6, -0.5, 1.6]]) ball([wx + dx, wz + dz], d, PALETTE.leaf, dy);
    for (let k = 0; k < 14; k++) { const a = k * 2.4, r = 1.0 + (k % 3) * 0.3; box([wx + Math.cos(a) * r, wz + Math.sin(a) * r], 0.12, 0.02, 0.26, PALETTE.cloth, 1.9 + (k % 4) * 0.25); }
  }
  block(wx, wz, 1.2);

  // ------------------------------------------------------------ the gate
  // the kit's gate (kit_v2 env_E12): posts, roofed beam and the sign board whose faces carry the text planes below
  const gate = put("env_festival_gate", [0, GATE.z]);
  for (const s of [-1, 1]) {
    if (!gate) { box([s * GATE.half, GATE.z], 0.5, 0.5, GATE.height, PALETTE.red); box([s * GATE.half, GATE.z], 0.7, 0.7, 0.3, PALETTE.gold, GATE.height); }
    block(s * GATE.half, GATE.z, 0.45);
  }
  if (!gate) box([0, GATE.z], GATE.half * 2 + 1.4, 0.5, 0.35, PALETTE.red, GATE.height - 0.5);
  {
    const W = 1024, H = 160, tex = new DynamicTexture("stage_gate", { width: W, height: H }, scene, true);
    const c = tex.getContext() as unknown as CanvasRenderingContext2D;
    c.fillStyle = "#9e2a22"; c.fillRect(0, 0, W, H); c.strokeStyle = "#d9a441"; c.lineWidth = 10; c.strokeRect(8, 8, W - 16, H - 16);
    c.fillStyle = "#ffd86b"; c.font = "800 92px Georgia, serif"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText("CHÚC MỪNG NĂM MỚI", W / 2, H / 2 + 6, W - 60);
    tex.update();
    tex.wrapU = 1; tex.uScale = -1;   // (wrap) the plane's front face shows the canvas mirrored
    const m = new StandardMaterial("stage_gate", scene); m.emissiveTexture = tex; m.diffuseTexture = tex; m.disableLighting = true;   // one-sided: a face seen from behind would show the text mirrored
    mats.set("gate-sign", m);
    if (!gate) box([0, GATE.z], GATE.half * 2 - 0.4, 0.5, 1.0, PALETTE.red, GATE.height - 1.65);   // the board between the two faces
    for (const s of [-1, 1]) {
      const p = CreatePlane("stage_gate_sign", { width: GATE.half * 2 - 0.4, height: 1.0 }, scene);
      p.position.set(0, GATE.height - 1.15, GATE.z + s * 0.27); p.rotation.y = s > 0 ? Math.PI : 0;   // a plane faces -z: each face turned outward from the board
      add(p, m);
    }
  }

  // ------------------------------------------------------------ the pier and its ramp, lanterns at its end
  const pz1 = bank0 - PIER.length;
  // the kit's pier (kit_v2 env_E12): deck, ramp, railings, pilings; it runs out from the bank toward the river (−z)
  const pier = put("env_pier", [AXIS.x, bank0]);
  if (!pier) {
    box([AXIS.x, (bank0 + pz1) / 2], PIER.half * 2, bank0 - pz1, 0.25, PALETTE.wood, PIER.top - 0.25);
    for (let k = 0; k < Math.floor(PIER.length / 0.6); k++) box([AXIS.x, bank0 - 0.3 - k * 0.6], PIER.half * 2 - 0.1, 0.04, 0.012, PALETTE.darkwood, PIER.top);
  }
  for (const s of [-1, 1]) {
    if (!pier) {
      box([AXIS.x + s * (PIER.half - 0.1), (bank0 + pz1) / 2], 0.1, bank0 - pz1, 0.08, PALETTE.darkwood, PIER.top + 0.85);
      for (let z = bank0 - 1; z >= pz1; z -= 3) { box([AXIS.x + s * (PIER.half - 0.1), z], 0.14, 0.14, 0.9, PALETTE.darkwood, PIER.top); cyl([AXIS.x + s * (PIER.half - 0.4), z], 0.3, 0.3, 2.4, PALETTE.darkwood, -2.1, 8); }
    }
    // the pier head's lanterns stand over the water: no light pool on the ground (it read as a grey patch on the
    // river), their light mirrored on the water instead (riverWater.ts)
    lanternPost([AXIS.x + s * (PIER.half - 0.2), pz1 + 0.4], ZONE_LIGHT.river, false);
  }
  river.water.setLights([-1, 1].map((s) => ({ x: AXIS.x + s * (PIER.half - 0.2), y: PIER.top + 2.0, z: pz1 + 0.4 })));
  if (!pier) {
    box([AXIS.x, pz1 + 0.07], PIER.half * 2, 0.14, 0.9, PALETTE.darkwood, PIER.top);   // the end rail
    box([AXIS.x, bank0 + 0.6], PIER.half * 2, 1.2, 0.04, PALETTE.wood, PIER.top / 2 - 0.02);   // the ramp (ground.ts raises the player over it)
  }

  // ------------------------------------------------------------ the canal: water, walls, bridges, boats
  const cx = (CANAL.x0 + CANAL.x1) / 2, cw = CANAL.x1 - CANAL.x0, cz0 = bank(cx) + 0.5;
  box([cx, (cz0 + CANAL.south) / 2], cw, cz0 - CANAL.south, 0.02, PALETTE.water, -0.08, 0, WATER);
  // the walls: the kit's 4 m stone embankment (kit_v2 env_E12) laid end to end, the last one pulled back to the end
  // (its stone face, the kit's front, turned toward the water point w; the flat back is buried in the bank)
  const wall = (a: XZ, b: XZ, w: XZ) => {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.ceil(len / 4);
    let rot = Math.atan2(b[0] - a[0], b[1] - a[1]) - Math.PI / 2;
    if (Math.sin(rot) * (w[0] - (a[0] + b[0]) / 2) + Math.cos(rot) * (w[1] - (a[1] + b[1]) / 2) < 0) rot += Math.PI;
    for (let k = 0; k < n; k++) {
      const u = Math.min(k * 4 + 2, len - 2) / len;
      if (!put("env_canal_wall", [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u], rot)) return false;
    }
    return true;
  };
  const inCanal: XZ = [cx, (cz0 + CANAL.south) / 2];
  for (const wx of [CANAL.x0, CANAL.x1]) if (!wall([wx, cz0], [wx, CANAL.south], inCanal)) box([wx, (cz0 + CANAL.south) / 2], 0.35, cz0 - CANAL.south, 0.75, PALETTE.stone, -0.6);
  if (!wall([CANAL.x0 - 0.17, CANAL.south], [CANAL.x1 + 0.17, CANAL.south], inCanal)) box([cx, CANAL.south], cw + 0.35, 0.35, 0.75, PALETTE.stone, -0.6);
  if (!put("env_canal_mouth_bridge", [cx, bank(cx) + 3])) box([cx, bank(cx) + 3], cw + 2, 5.6, 0.12, PALETTE.stone, 0.0);   // the promenade's bridge over the mouth
  // the footbridge: an arch of planks and two curved rails (ground.ts: its top FOOTBRIDGE_RISE)
  const span = cw + 2, n = put("env_footbridge", [cx, CANAL.bridgeZ]) ? 0 : 9;   // the kit's arched bridge (env_E12) follows the same rise
  for (let k = 0; k < n; k++) {
    const x0 = CANAL.x0 - 1 + (k * span) / n, w = span / n, u = (k + 0.5) / n, y = FOOTBRIDGE_RISE * Math.sin(Math.PI * u * u * (3 - 2 * u));
    box([x0 + w / 2, CANAL.bridgeZ], w + 0.05, CANAL.bridgeHalf * 2, 0.12, PALETTE.wood, y - 0.1);
    for (const s of [-1, 1]) box([x0 + w / 2, CANAL.bridgeZ + s * (CANAL.bridgeHalf - 0.05)], w + 0.05, 0.08, 0.08, PALETTE.red, y + 0.8);
    if (k % 2 === 0) for (const s of [-1, 1]) box([x0 + w / 2, CANAL.bridgeZ + s * (CANAL.bridgeHalf - 0.05)], 0.08, 0.08, 0.8, PALETTE.red, y);
  }
  // the food boats: hull, awning, a lantern each (one per dish, moored by its stand)
  for (const d of DISHES) {
    const c: XZ = [cx - 2.2, d.at[1]];
    if (put("env_food_boat", c, 0, -0.1)) continue;
    box(c, 2.0, 4.4, 0.45, PALETTE.darkwood, -0.1);
    box([c[0], c[1]], 1.7, 1.6, 0.06, PALETTE.cloth, 1.35);
    for (const [dx, dz] of [[-0.75, -0.7], [0.75, -0.7], [-0.75, 0.7], [0.75, 0.7]]) box([c[0] + dx, c[1] + dz], 0.06, 0.06, 1.0, PALETTE.darkwood, 0.35);
    ball([c[0], c[1] + 1.6], 0.35, ZONE_LIGHT.market, 1.1, { glow: true });
    box([c[0], c[1] - 0.4], 0.5, 0.5, 0.3, PALETTE.pot, 0.35);
  }

  // ------------------------------------------------------------ Chợ Bến: stalls, the bánh chưng stove, the flower market
  const stall = (c: XZ, roof: string, faceX: number) => {
    if (put("env_market_stall", c, faceX * Math.PI / 2)) return;
    box(c, 3.2, 2.6, 0.9, PALETTE.wood, 0);                       // counter
    for (const [dx, dz] of [[-1.5, -1.2], [1.5, -1.2], [-1.5, 1.2], [1.5, 1.2]]) box([c[0] + dx, c[1] + dz], 0.1, 0.1, 2.5, PALETTE.darkwood);
    box(c, 3.6, 3.0, 0.15, roof, 2.5);
    ball([c[0] + faceX * 1.7, c[1]], 0.35, ZONE_LIGHT.market, 2.2, { glow: true });
  };
  for (const z of [-46, -40, -30]) { stall([49, z], PALETTE.cloth, 1); block(49, z, 1.6); }
  // who minds the stalls (keepers.ts): behind each market counter (the stall faces +x), beside the flower stands (they
  // face -x), behind the bánh chưng wrapping table
  keeperSpots.push(
    { who: "vendor_banhmi", x: 49 - 0.45, z: -46 - 0.3, yaw: Math.PI / 2 },
    { who: "vendor_tea", x: 49 - 0.45, z: -40 - 0.3, yaw: Math.PI / 2 },
    { who: "vendor_corn", x: 49 - 0.45, z: -30 - 0.3, yaw: Math.PI / 2 },
  );
  const [px, pz] = ANCHOR.A08;
  if (!put("env_banhchung_stove", [px, pz])) {
    box([px, pz], 4, 3, 0.6, PALETTE.brick);                          // the stove
    cyl([px, pz], 1.5, 1.3, 1.0, PALETTE.pot, 0.6, 16);                // the pot
    box([px, pz], 1.6, 0.12, 0.08, PALETTE.wood, 1.62);                 // its lid's handle
  }
  block(px, pz, 1.8);
  paths.push([px, pz + 2.0, px, pz + 2.0, 2.0]);   // bare ground for the fire in front of the stove (festival.ts), so the grass hides no flame
  if (put("env_banhchung_table", [px + 3.4, pz], -Math.PI / 2)) {   // the wrapping table beside it
    block(px + 3.4, pz, 1.0);
    keeperSpots.push({ who: "hijab_woman", x: px + 4.2, z: pz, yaw: -Math.PI / 2, open: true });
  }
  for (const z of [-44, -40, -32, -28]) {
    if (!put(z < -36 ? "env_flower_stand_mai" : "env_flower_stand_dao", [75, z], -Math.PI / 2)) {
      box([75, z], 3, 2.4, 0.8, PALETTE.wood);
      const hex = z < -36 ? PALETTE.mai : PALETTE.dao;
      for (let k = 0; k < 5; k++) { const c: XZ = [74 + (k % 3) * 0.9, z - 0.7 + Math.floor(k / 3) * 1.2]; cyl(c, 0.35, 0.26, 0.3, PALETTE.brick, 0.8, 8); ball(c, 0.7, hex, 1.5); }
    }
    block(75, z, 1.3);
    if (z === -44 || z === -32) keeperSpots.push({ who: z === -44 ? "grandma" : "woman_dress", x: 75, z: z + 1.95, yaw: -Math.PI / 2, open: true });
  }
  // the flower market is past the meadow's lanterns: posts along its walk, between the stands and the canal
  for (const z of [-47, -42, -30, -25]) { lanternPost([71, z], ZONE_LIGHT.market); block(71, z, 0.2); }
  // the flower market is past the canal and the ring's lanterns: a row behind the stands and a pair at its path
  for (const p of [[79.5, -24], [79.5, -36], [79.5, -46], [71, -33.5], [71, -38.5]] as XZ[]) { lanternPost(p, ZONE_LIGHT.market); block(p[0], p[1], 0.2); }

  // ------------------------------------------------------------ chợ Tết: stalls along the paths (market.ts), each with its keeper
  const market = opts.kit ? buildMarket({ scene, kit: opts.kit, nodes: g.n, width: (a, b) => pathWidth(`${a}-${b}`), body: kitBody, glow: kitGlow }) : null;
  if (market) { obstacles.push(...market.obstacles); keeperSpots.push(...market.keepers); paths.push(...market.ground); footprints.push(...market.footprints); }   // (the ground under them bare)

  // ------------------------------------------------------------ Sân Hội: lion yard and drum, the lô tô stage, booths
  const [lx, lz] = ANCHOR.A11;
  if (!put("env_lion_yard", [lx, lz])) cyl([lx, lz], 14, 14, 0.04, "#4f3a30", 0.02, 40);   // beaten earth, a brick rim (kit_v2 env_E17)
  paths.push([lx, lz, lx, lz, 14]);   // the yard is bare earth: no grass over it
  // the kit's drum is built apart by festival.ts (A11: its two sticks are picked up off the skin; drumKit.ts splits them
  // off): only its footprint here, its geometry into a scratch Geo that is never drawn
  const drumKit = opts.kit?.get("env_lion_drum");
  if (!(drumKit && splitDrum(drumKit) ? put("env_lion_drum", [lx, lz], 0, 0, new Geo(), new Geo()) : put("env_lion_drum", [lx, lz]))) {
    cyl([lx, lz], 1.2, 1.2, 0.9, PALETTE.red, 0.5, 18);                // the drum on its stand
    cyl([lx, lz], 1.25, 1.25, 0.05, PALETTE.cream, 1.4, 18);
    box([lx, lz], 0.9, 0.9, 0.5, PALETTE.darkwood);
  }
  block(lx, lz, 0.8);
  const [ox, oz] = ANCHOR.A06;
  if (put("env_loto_stage", [ox, oz])) put("env_loto_board", [ox + 3.4, oz - 1.6], 0, 0.8);
  else {
    box([ox, oz], 10, 6, 0.8, PALETTE.red);
    box([ox, oz - 2.6], 10, 0.3, 2.6, PALETTE.darkwood, 0.8);
    box([ox, oz - 2.4], 6, 0.1, 1.0, PALETTE.gold, 2.6);
    box([ox, oz], 1.6, 0.8, 0.75, PALETTE.wood, 0.8);
  }
  for (const s of [-1, 1]) lanternPost([ox + s * 5.4, oz + 3.2], ZONE_LIGHT.games);
  block(ox, oz, 3.5); block(ox - 3.5, oz, 2.6); block(ox + 3.5, oz, 2.6);
  // lanterns round the lion yard's rim (the yard is past the ring's lanterns), clear of the lô tô stage and of the lion's
  // way in from the east along z = lz
  for (let k = 0; k < 10; k++) {
    const a = (k / 10) * Math.PI * 2 + 0.3, p: XZ = [lx + Math.cos(a) * 7.8, lz + Math.sin(a) * 7.8];
    if (p[0] > ox - 6.5 && p[0] < ox + 6.5 && p[1] > oz - 4.5 && p[1] < oz + 4.5) continue;
    if (Math.abs(p[1] - lz) < 2 && p[0] > lx) continue;
    if (p[1] < bank(p[0]) + 7) continue;
    lanternPost(p, ZONE_LIGHT.games); block(p[0], p[1], 0.2);
  }
  if (opts.ownBooths) for (const id of ["A03", "A04"] as const) {
    const c = ANCHOR[id];
    box([c[0], c[1] - 0.6], 4, 1.2, 1.0, PALETTE.wood);
    box([c[0], c[1] - 1.4], 4, 0.2, 2.6, PALETTE.red);
    box([c[0], c[1] - 0.6], 4.4, 1.8, 0.12, PALETTE.cloth, 2.6);
    block(c[0], c[1] - 0.8, 1.8);
  }

  // ------------------------------------------------------------ Vườn Xuân: the star hill and the firefly pond
  // the kit's mound (kit_v2 env_E13) follows ground.ts's height (the player walks on it), a stone bench at its top
  if (!put("env_hill_mound", HILL.c)) {
    const hill = CreateCylinder("stage_hill", { diameterTop: 2.4, diameterBottom: HILL.r * 2, height: HILL.top, tessellation: 40 }, scene);
    hill.position.set(HILL.c[0], HILL.top / 2 - 0.12, HILL.c[1]); add(hill, mat(PALETTE.mound));
  }
  if (!put("env_stone_bench", [HILL.c[0] - 0.6, HILL.c[1] + 0.4], Math.PI, HILL.top - 0.07))   // facing the river and the sky over it
    cyl([HILL.c[0] - 0.6, HILL.c[1] + 0.4], 0.6, 0.7, 0.4, PALETTE.stone, HILL.top - 0.15);   // a stone seat at the top
  cyl(POND.c, POND.r * 2, POND.r * 2, 0.02, PALETTE.water, -0.02, 32, WATER);
  if (!put("env_pond", POND.c)) for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI * 2; ball([POND.c[0] + Math.cos(a) * POND.r, POND.c[1] + Math.sin(a) * POND.r], 0.55, PALETTE.stone, 0.1); }
  block(POND.c[0], POND.c[1], POND.r - 0.6);
  // wildflower clusters around the pond and the hill's foot (GDD: "cụm hoa" so the meadow is not one flat carpet)
  for (const [c, r, n] of [[POND.c, POND.r + 1.4, 9], [HILL.c, HILL.r + 0.8, 11]] as const) for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2 + 0.4, rr = r + (k % 3) * 0.5;
    put(`env_flower_cluster_${"abc"[k % 3]}`, [c[0] + Math.cos(a) * rr, c[1] + Math.sin(a) * rr], k * 1.7);
  }

  // ------------------------------------------------------------ merge per material (static)
  const merged: Mesh[] = [];
  for (const [m, list] of parts) {
    const one = Mesh.MergeMeshes(list, true, true, undefined, false, false);
    if (!one) continue;
    one.name = "stage_" + m.name; one.material = m; one.isPickable = false; one.freezeWorldMatrix();
    merged.push(one);
  }
  // the kit models: vertex colours on white, lit like the fair's booths (a little emissive so they read at night);
  // their glowing parts (lantern paper, bulbs, embers) unlit, in the glow layer
  if (kitBody.i.length) {
    const m = new StandardMaterial("stage_kit", scene);
    m.diffuseColor = Color3.White(); m.specularColor = Color3.Black(); m.emissiveColor = new Color3(0.15, 0.16, 0.2);
    mats.set("kit", m);
    const one = kitBody.mesh("stage_kit", scene, m);
    one.alwaysSelectAsActiveMesh = false; one.refreshBoundingInfo(); one.freezeWorldMatrix();
    merged.push(one);
  }
  if (kitGlow.i.length) {
    const m = new StandardMaterial("stage_kit_glow", scene);
    m.disableLighting = true; m.emissiveColor = Color3.White();
    mats.set("kit-glow", m);
    const one = kitGlow.mesh("stage_kit_glow", scene, m);
    one.alwaysSelectAsActiveMesh = false; one.refreshBoundingInfo(); one.freezeWorldMatrix();
    merged.push(one);
  }
  // the wish tree: the kit's material with a breeze in its vertex shader, the crown swaying and the blossoms fluttering
  for (const [g, key] of [[treeBody, "kit"], [treeGlow, "kit-glow"]] as const) {
    if (!g.i.length) continue;
    const base = mats.get(key), m = (base ?? new StandardMaterial("stage_tree", scene)).clone(`stage_tree_${key}`)!;
    new WindPlugin(m, [wx, wz]);
    mats.set(`tree-${key}`, m);
    const one = g.mesh(`stage_tree_${key}`, scene, m);
    one.alwaysSelectAsActiveMesh = false; one.refreshBoundingInfo(); one.freezeWorldMatrix();
    merged.push(one);
  }
  // the lantern light on the ground: one disc per post, warm in the middle and fading out, added onto what is beneath
  // (unlit, additive, no depth write), so the dark yards past the meadow read as lit where the lanterns stand
  if (pools.length) {
    // its height: above the plaza's paving (0.047–0.055) and its stone kerb (0.06), with a depth offset too: a disc
    // level with the kerb fought it in the depth buffer and flickered (Owen 2026-12-15)
    const SEG = 20, R = 3.6, Y = 0.085, pos: number[] = [], col: number[] = [], idx: number[] = [];
    for (const [c, hex] of pools) {
      const k = Color3.FromHexString(hex), base = pos.length / 3;
      pos.push(c[0], Y, c[1]); col.push(k.r, k.g, k.b, 0.42);
      for (let i = 0; i < SEG; i++) {
        const a = (i / SEG) * Math.PI * 2;
        pos.push(c[0] + Math.cos(a) * R * 0.45, Y, c[1] + Math.sin(a) * R * 0.45); col.push(k.r, k.g, k.b, 0.2);
        pos.push(c[0] + Math.cos(a) * R, Y, c[1] + Math.sin(a) * R); col.push(k.r, k.g, k.b, 0);
      }
      for (let i = 0; i < SEG; i++) {
        const j = (i + 1) % SEG, m0 = base + 1 + i * 2, m1 = base + 1 + j * 2;
        idx.push(base, m1, m0, m0, m1, m1 + 1, m0, m1 + 1, m0 + 1);
      }
    }
    const one = new Mesh("stage_lantern_light", scene);
    one.setVerticesData(VertexBuffer.PositionKind, pos);
    one.setVerticesData(VertexBuffer.ColorKind, col, false, 4);
    one.setIndices(idx);
    const m = new StandardMaterial("stage_lantern_light", scene);
    m.disableLighting = true; m.emissiveColor = Color3.White(); m.diffuseColor = Color3.Black(); m.specularColor = Color3.Black();
    m.backFaceCulling = false; m.disableDepthWrite = true; m.alphaMode = 1; m.zOffset = -2;   // ALPHA_ADD, drawn just in front
    one.hasVertexAlpha = true; one.useVertexColors = true;
    mats.set("lantern-light", m);
    one.material = m; one.isPickable = false; one.freezeWorldMatrix();
    merged.push(one);
  }
  const glow = scene.effectLayers.find((l) => l.getClassName() === "GlowLayer") as { addExcludedMesh(m: Mesh): void } | undefined;
  if (glow) for (const m of merged) if (!(m.material as StandardMaterial).disableLighting || m.name === "stage_lantern_light") glow.addExcludedMesh(m);

  // the people: the keepers, and people strolling the paths and stopping at the stalls (strollers.ts, clear of
  // everything in the way), all drawn by one GPU crowd (crowd.ts), built once everyone is in it
  const crowd = new Crowd(scene, river.rigs, "fest_people");
  const keepers = createKeepers(scene, river.rigs, keeperSpots, obstacles, crowd, opts.player ?? null);
  river.obstacles.push(...obstacles);
  const strollers = createStrollers(scene, river.rigs, g.n, market?.stalls ?? [], river.obstacles, crowd, opts.player ?? null, footprints);
  if (import.meta.env.DEV && paths.length > 32) console.warn(`stage: ${paths.length} paths, the grass draws 32`);
  crowd.build();
  if (import.meta.env.DEV) (window as unknown as { __market: unknown }).__market = { stalls: market?.stalls ?? [], obstacles: market?.obstacles ?? [], keepers: keeperSpots, strollers, paths, crowd };

  // ------------------------------------------------------------ the way onto the pier: hide the railing, kerb and bench there
  // (all under 1.3 m); the festoon wire and its lantern overhead (2.1 m up and more) stay
  const onPierWay = (x: number, z: number) => Math.abs(x - AXIS.x) <= PIER.half - 0.3 && z > bank0 - 0.9 && z < bank0 + 6.4;
  const restore = clearArea(scene, (p) => onPierWay(p.x, p.z) && p.y < 1.9,
    (name) => name.startsWith("riverside_props") || name.startsWith("riverside_lights") || name === "fair_booths" || name === "fair_bulbs");
  // and what those hidden props stood for: the bench's two seats (else the player sits on air there) and the riverside's
  // obstacles for them (the stage's own, pushed above, stay)
  const goneSeats = river.seats.filter((s) => onPierWay(s.x, s.z));
  const goneObstacles = river.obstacles.filter((o) => !obstacles.includes(o) && onPierWay(o.x, o.z));
  for (const s of goneSeats) river.seats.splice(river.seats.indexOf(s), 1);
  for (const o of goneObstacles) river.obstacles.splice(river.obstacles.indexOf(o), 1);

  return {
    meshes: [...merged, ...(market?.meshes ?? [])],
    paths,
    dispose() {
      restore();
      river.seats.push(...goneSeats);
      river.obstacles.push(...goneObstacles);
      keepers.dispose();
      river.water.setLights([]);
      strollers.dispose();
      crowd.dispose();
      market?.dispose();
      for (const o of obstacles) { const i = river.obstacles.indexOf(o); if (i >= 0) river.obstacles.splice(i, 1); }
      for (const m of merged) m.dispose();
      for (const m of mats.values()) { (m.emissiveTexture as DynamicTexture | null)?.dispose(); m.dispose(); }
    },
  };
}
export type Stage = ReturnType<typeof createStage>;

/**
 * Drop the triangles of static meshes that lie wholly inside a region (their three corners pass `inside`), so a merged
 * mesh loses one piece (a railing's modules, a bench) without being rebuilt: their indices are made degenerate, the
 * vertices stay. Returns a function that restores them.
 */
function clearArea(scene: Scene, inside: (p: Vector3) => boolean, pick: (name: string) => boolean) {
  const saved: { mesh: Mesh; idx: number[] }[] = [];
  const v = new Vector3(), w = new Vector3();
  for (const m of scene.meshes) {
    if (!(m instanceof Mesh) || !pick(m.name) || m.hasThinInstances || m.skeleton) continue;
    const pos = m.getVerticesData(VertexBuffer.PositionKind), idx = m.getIndices();
    if (!pos || !idx) continue;
    const wm = m.computeWorldMatrix(true), memo = new Map<number, boolean>();
    const inAt = (i: number) => {
      let r = memo.get(i);
      if (r === undefined) { v.set(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]); Vector3.TransformCoordinatesToRef(v, wm, w); r = inside(w); memo.set(i, r); }
      return r;
    };
    const out = Array.from(idx);
    let changed = false;
    for (let t = 0; t < out.length; t += 3) {
      if (!inAt(out[t]) || !inAt(out[t + 1]) || !inAt(out[t + 2])) continue;
      out[t + 1] = out[t + 2] = out[t];
      changed = true;
    }
    if (!changed) continue;
    saved.push({ mesh: m, idx: Array.from(idx) });
    m.setIndices(out);
  }
  return () => { for (const s of saved) if (!s.mesh.isDisposed()) s.mesh.setIndices(s.idx); };
}
