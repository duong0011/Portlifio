// Khám phá Bến Xuân in the scene (quests.ts holds the data and the rules): dresses the meadows the festival's map left
// bare and puts the quests' things on them.
//   The places: Vườn Mai Đào (a grove of mai and đào round a stone bench), Bãi lửa trại (a campfire under a Tết banner,
//   benches round it: sit for a story and a hint), Lùm cây cổ thụ (old trees, bushes, a firefly jar), Đồng hoa dại
//   (wildflowers round the year's goat), Vườn đá bonsai (rocks, potted mai, a stone lamp). Each with lantern light.
//   The meadows between them: grass tufts, flowers and rocks scattered off the paths, so the grass is not one carpet.
//   The quests: red envelopes that turn and glint (walk over them), glowing flowers (E), ducklings that wait, peeping,
//   and follow the player in a line (E) to their mother, who swims on the firefly pond with the ones already home.
// Static dressing is merged into one lit and one glowing mesh (kit vertex colours, like stage.ts); obstacles go into
// river.obstacles and come out again on dispose. The festival asks what is in reach (candidates) and passes E on.
import type { Scene } from "@babylonjs/core/scene";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { Geo, type Riverside } from "../world/riverside";
import type { Kit } from "../world/kit";
import { BOOTH_GROUND } from "../world/fair";
import { POND, type XZ } from "./layout.ts";
import type { MapSpot } from "./mapSpots.ts";
import {
  DIRT, DUCKLINGS, ENVELOPES, EXPLORE_KEY, FLOWERS, HOME_REACH, MOTHER, PLACES, QUEST, QUESTS, allDone, collect, direction,
  nearestLeft, parseExplore, placeAt, progress, type ExploreSave, type QuestId,
} from "./quests.ts";

/** Something the E prompt can start here: its key (the festival's `near`), where, how near, what the prompt says. */
export interface ExploreTarget { key: `x:${string}`; at: XZ; reach: number; label: string }
type Path = readonly [number, number, number, number, number];

export interface ExploreOpts {
  kit?: Kit;
  /** The dirt paths (stage.ts): the scattered tufts keep off them. */
  paths: readonly Path[];
  /** The floor's height (the festival's ground: the hill, the pier). */
  floorAt: (x: number, z: number) => number;
  toast: (text: string) => void;
  say: (text: string) => void;
  storage: Storage | null;
  /** Calm motion (the festival's setting): the envelopes turn and the ducklings hop less. */
  calm?: () => boolean;
}

// ------------------------------------------------------------ the places' dressing: [model, x, z, yaw, scale, y]
type Put = readonly [string, number, number, number?, number?, number?];
const face = (x: number, z: number, cx: number, cz: number) => Math.atan2(cx - x, cz - z);   // turn +z toward (cx, cz)
const ring = (c: XZ, r: number, n: number, a0: number, f: (i: number, x: number, z: number, a: number) => Put): Put[] =>
  Array.from({ length: n }, (_, i) => { const a = a0 + (i / n) * Math.PI * 2; return f(i, c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r, a); });

const MAIDAO: XZ = [62, -7], FIRE: XZ = [-62, -6], WOODS: XZ = [-84, -37], WILD: XZ = [-44, -4], ROCKS: XZ = [47, -3];
const BENCH = { at: [MAIDAO[0], MAIDAO[1] - 0.6] as XZ, yaw: Math.PI };   // facing the river
const GOAT: XZ = [WILD[0], WILD[1] - 2];
const DRESS: Put[] = [
  // Vườn Mai Đào: mai and đào in a loose ring, petals under them, the bench in the middle, two posts
  // (the tree on the camera's side left out: the ring opens toward the player, a path of stones in to the bench)
  ...ring(MAIDAO, 5.6, 9, 0.3, (i, x, z) => [i % 2 ? "env_tet_peach_tree" : "env_tet_apricot_tree", x, z, i * 2.1, 1.75] as Put).filter((_, i) => i !== 2),
  ...[0, 1, 2, 3, 4].map((i) => ["env_tile_stone", MAIDAO[0] + (i % 2 ? 0.3 : -0.2), MAIDAO[1] + 8.6 - i * 1.7, 0.4 * i, 0.42] as Put),
  ["env_rock_grass", MAIDAO[0] - 2.2, MAIDAO[1] + 6.4, 0.6, 1.2], ["env_flower_cluster_b", MAIDAO[0] + 1.8, MAIDAO[1] + 6.8, 1.2, 2.0],
  ["env_flower_cluster_a", MAIDAO[0] - 1.5, MAIDAO[1] + 8.8, 2.0, 1.9], ["env_rock_b", MAIDAO[0] + 2.6, MAIDAO[1] + 8.6, 2.4, 1.1],
  ...ring(MAIDAO, 4.6, 9, 0.65, (i, x, z) => ["env_petals_pile", x, z, i * 1.3, 1.6]),
  ["env_stone_bench", BENCH.at[0], BENCH.at[1], BENCH.yaw],
  ["env_pot_mai_small", MAIDAO[0] - 1.9, MAIDAO[1] - 1.0, 0.4, 1.3], ["env_pot_dao_small", MAIDAO[0] + 1.9, MAIDAO[1] - 1.0, 1.1, 1.3],
  ["env_tile_stone", MAIDAO[0], MAIDAO[1] + 1.4, 0.2, 0.75], ["env_tile_stone", MAIDAO[0] + 0.3, MAIDAO[1] + 3.2, -0.3, 0.7],
  // Bãi lửa trại: the fire, three benches round it (none on the camera's side), the banner behind, a lantern line
  ["env_cooking_fire", FIRE[0], FIRE[1], 0, 1.15],
  ...[0, 1, 2, 3, 4].map((i) => ["env_tile_stone", FIRE[0] + (i % 2 ? 0.35 : -0.25), FIRE[1] + 8.4 - i * 1.6, 0.5 * i, 0.42] as Put),
  ["env_flower_cluster_c", FIRE[0] - 1.6, FIRE[1] + 7.2, 0.3, 2.0], ["env_rock_grass", FIRE[0] + 1.9, FIRE[1] + 6.6, 1.7, 1.2],
  ["env_flower_cluster_a", FIRE[0] + 1.5, FIRE[1] + 8.8, 2.6, 1.9], ["env_rock_b", FIRE[0] - 2.4, FIRE[1] + 8.9, 0.9, 1.0],
  ...([[-3, 0], [3, 0], [0, -3]] as const).map(([dx, dz]) => ["env_bench", FIRE[0] + dx, FIRE[1] + dz, face(FIRE[0] + dx, FIRE[1] + dz, FIRE[0], FIRE[1])] as Put),
  ["env_tet_banner", FIRE[0], FIRE[1] - 6.5, 0],
  ...ring(FIRE, 1.6, 7, 0.2, (i, x, z) => ["env_rock_a", x, z, i * 0.9, 1.1]),
  ["env_tet_firecrackers", FIRE[0] - 2.3, FIRE[1] - 6.6, 0, 1, 2.9], ["env_tet_firecrackers", FIRE[0] + 2.3, FIRE[1] - 6.6, 0, 1, 2.9],
  ["env_tet_kumquat", FIRE[0] - 4.2, FIRE[1] - 5.6, 0.5], ["env_tet_kumquat", FIRE[0] + 4.2, FIRE[1] - 5.6, 2.1],
  // Lùm cây cổ thụ: big crowns at the back, smaller ones and bushes nearer, rocks, a firefly jar on a rock
  ["env_tree_round", WOODS[0] - 4, WOODS[1] + 3.5, 0.3], ["env_tree_round", WOODS[0] + 4.5, WOODS[1] - 4, 1.9],
  ["env_tree_tall", WOODS[0] - 2, WOODS[1] - 5.5, 0], ["env_tree_tall", WOODS[0] + 6, WOODS[1] + 3, 2.2], ["env_tree_tall", WOODS[0] - 7, WOODS[1] - 2, 4.1],
  ["env_tree_small", WOODS[0] + 1, WOODS[1] + 6.5, 1], ["env_tree_small", WOODS[0] - 6.5, WOODS[1] - 7, 2.6], ["env_tree_small", WOODS[0] + 8, WOODS[1] - 3, 0.4],
  ...ring(WOODS, 3.2, 6, 0.5, (i, x, z) => [i % 2 ? "env_bush" : "env_hedge", x, z, i * 1.4, 1 + (i % 3) * 0.15] as Put).filter((_, i) => i !== 1),
  ["env_rock_b", WOODS[0] + 2.6, WOODS[1] + 5.0, 0.8, 1.3], ["env_firefly_jar", WOODS[0] + 2.6, WOODS[1] + 5.0, 0, 2.4, 0.6],
  ["env_rock_grass", WOODS[0] - 2.2, WOODS[1] + 0.8, 2.0], ["env_rock_b", WOODS[0] + 2.5, WOODS[1] + 1.2, 3.3],
  // Đồng hoa dại: the goat on a plinth of tiles, flowers all round
  ["env_tile_stone", GOAT[0], GOAT[1], 0.785, 0.9], ["env_tet_goat", GOAT[0], GOAT[1], 0.25, 1, 0.08],
  ...ring(GOAT, 2.5, 12, 0, (i, x, z) => [`env_flower_cluster_${"abc"[i % 3]}`, x, z, i * 1.7, 2.0]),
  ...ring(GOAT, 3.6, 14, 0.22, (i, x, z) => [i % 2 ? "env_grass_flowers" : `env_flower_cluster_${"cab"[i % 3]}`, x, z, i * 2.3, 2.1]),
  // Vườn đá bonsai: a stone lamp, rocks, potted mai and đào, a kumquat, stepping stones
  ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([dx, dz]) => ["env_tile_stone", ROCKS[0] + dx * 1.0, ROCKS[1] + dz * 1.0, 0, 1.0] as Put),
  ["env_lamp_tet", ROCKS[0] - 1.4, ROCKS[1] - 1.5, 0.6], ["env_rock_b", ROCKS[0] + 0.9, ROCKS[1] - 1.4, 0.4, 1.6],
  ["env_rock_grass", ROCKS[0] + 2.4, ROCKS[1] - 0.4, 2.4, 1.3], ["env_rock_b", ROCKS[0] - 2.4, ROCKS[1] + 0.4, 2.8, 1.2],
  ["env_pot_mai_small", ROCKS[0] - 0.8, ROCKS[1] + 1.2, 0.2, 1.8], ["env_pot_dao_small", ROCKS[0] + 0.8, ROCKS[1] + 1.2, 1.4, 1.8],
  ["env_pot_mai_small", ROCKS[0], ROCKS[1] - 0.2, 2.2, 1.5], ["env_tet_kumquat", ROCKS[0] + 1.6, ROCKS[1] - 2.5, 1.0, 1.0],
];
/** What blocks the player among the dressing (a trunk, a bench, the fire): model → radius (times its scale). */
const BLOCK: Record<string, number> = {
  env_tet_peach_tree: 0.35, env_tet_apricot_tree: 0.35, env_stone_bench: 0.75, env_bench: 0.75, env_cooking_fire: 0.7,
  env_tree_round: 0.6, env_tree_tall: 0.5, env_tree_small: 0.4, env_bush: 0.5, env_hedge: 0.8, env_rock_b: 0.5, env_tet_goat: 0.65,
  env_lamp_tet: 0.3, env_tet_kumquat: 0.5, env_pot_mai_small: 0.25, env_pot_dao_small: 0.25, env_rock_grass: 0.55,
};
/** Glowing parts drawn dimmer than the kit's (the glow layer's bloom off a bright fire washed over the player). */
const DIM: Record<string, number> = { env_cooking_fire: 0.5, env_lamp_tet: 0.75, env_firefly_jar: 0.8 };
/** Lantern posts (with a pool of light under each): where, which colour. */
const POSTS: [XZ, "gold" | "red" | "green"][] = [
  [[MAIDAO[0] - 3.2, MAIDAO[1] + 2.2], "gold"], [[MAIDAO[0] + 3.2, MAIDAO[1] + 2.2], "gold"],
  [[FIRE[0] - 5.5, FIRE[1] - 2.5], "red"], [[FIRE[0] + 5.5, FIRE[1] - 2.5], "red"],
  [[WOODS[0] + 3.5, WOODS[1] + 5.5], "green"], [[WILD[0] + 4, WILD[1] + 3], "green"],
];
const POST_HEX = { gold: "#ffcc4d", red: "#ff5a3c", green: "#9be37a" };
/** Extra pools of light with no post: the fire's, the stone lamp's. */
const GLOWS: [XZ, string, number][] = [[FIRE, "#c8642a", 3.8], [[ROCKS[0] - 1.4, ROCKS[1] - 1.5], "#ffd86b", 3.4], [[WOODS[0] - 1.5, WOODS[1] - 0.5], "#6fae4a", 5]];

/** The meadows the tufts are scattered on: [x0, x1, z0, z1, how many]. */
const MEADOWS: [number, number, number, number, number][] = [
  [-93, -33, -15, 2.5, 24], [36, 83, -17, 2.5, 22], [-93, -68, -46, -27, 9], [-70, -47, -46, -38, 5],
  [-16, -4, -24, -16, 3], [13, 25, -46, -35, 4], [77, 83, -46, -18, 5], [-30, -15, -2, 2.5, 3], [15, 30, -2, 2.5, 3],   // (the fair's booths stand by the spawn)
  [-74, -50, -1, 2.8, 6], [50, 76, -1, 2.8, 6],   // the camera's foreground at the campfire and the grove
];
const TUFTS = ["env_grass_patch_l", "env_grass_patch_m", "env_grass_flowers", "env_grass_patch_m", "env_flower_cluster_a", "env_flower_cluster_b", "env_rock_grass", "env_flower_cluster_c", "env_grass_patch_l", "env_rock_a"];

const STORIES = [
  "The fire keeper says: in the old days everyone came to the pier on New Year's Eve to float a lantern and wish for a year of calm waters.",
  "The fire keeper says: when the yellow apricot blooms right at midnight, the whole year goes smoothly.",
  "The fire keeper says: every year the mother duck at the firefly pond loses a few ducklings, too busy watching the lion dance.",
  "The fire keeper says: whoever finds a red envelope in the grass starts the year with good fortune.",
  "The fire keeper says: in the Year of the Goat, the gentle goat brings luck and plenty to every home.",
];
const BLESSINGS = ["Peace and prosperity!", "May all your wishes come true!", "A full and cosy Year of the Goat!", "Abundant health!", "May money flow in like water!"];

export function createExplore(scene: Scene, river: Riverside, player: { readonly state: { x: number; z: number } }, opts: ExploreOpts) {
  const kit = opts.kit;
  const save: ExploreSave = parseExplore((() => { try { return opts.storage?.getItem(EXPLORE_KEY) ?? null; } catch { return null; } })());
  const persist = () => { try { opts.storage?.setItem(EXPLORE_KEY, JSON.stringify(save)); } catch { /* blocked: still playable */ } };
  const root = new TransformNode("explore", scene);
  const mats: StandardMaterial[] = [];
  const material = (name: string, glow: boolean) => {
    const m = new StandardMaterial(name, scene);
    if (glow) { m.disableLighting = true; m.emissiveColor = Color3.White(); }
    else { m.diffuseColor = Color3.White(); m.specularColor = Color3.Black(); m.emissiveColor = new Color3(0.15, 0.16, 0.2); }
    mats.push(m); return m;
  };
  const bodyMat = material("explore_kit", false), glowMat = material("explore_kit_glow", true);

  // ------------------------------------------------------------ static dressing: merged per strip of the field (30 m of x)
  // so the strips off screen are culled; each strip one lit and one glowing mesh
  const strips = new Map<number, [Geo, Geo]>();
  const strip = (x: number) => { const k = Math.floor((x + 94) / 30); let g = strips.get(k); if (!g) strips.set(k, g = [new Geo(), new Geo()]); return g; };
  const added: { x: number; z: number; r: number }[] = [];
  const block = (x: number, z: number, r: number) => { const o = { x, z, r }; added.push(o); river.obstacles.push(o); };
  const put = (name: string, x: number, z: number, yaw = 0, s = 1, y = 0, into: [Geo, Geo] = strip(x)) => {
    const model = kit?.get(name);
    if (!model) return false;
    const m = Matrix.Scaling(s, s, s).multiply(Matrix.RotationY(yaw)).multiply(Matrix.Translation(x, opts.floorAt(x, z) + y, z));
    const dim = DIM[name] ?? 1;
    for (const q of model.parts) {
      if (!q.glow) { into[0].add(q, m); continue; }
      into[1].add(dim === 1 ? q : { ...q, c: q.c.map((v, i) => (i % 4 === 3 ? v : v * dim)) }, m);
    }
    return true;
  };
  for (const [name, x, z, yaw = 0, s = 1, y = 0] of DRESS) {
    put(name, x, z, yaw, s, y);
    const r = BLOCK[name];
    if (r) block(x, z, r * s);
  }
  // lantern posts: the kit's (turned to face the place's middle), each with its pool of light
  const pools: [XZ, string, number][] = [...GLOWS];
  for (const [c, colour] of POSTS) {
    const p = placeAt(c[0], c[1]);
    put(`env_lantern_post_${colour}`, c[0], c[1], p ? face(c[0], c[1], p.c[0], p.c[1]) : 0);
    block(c[0], c[1], 0.2);
    pools.push([c, POST_HEX[colour], 3.6]);
  }
  // the scattered tufts: seeded, off the paths, clear of what stands and of the places' own dressing and the quests' things
  let seed = 20261215;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const offPath = (x: number, z: number, m: number) => [...opts.paths, ...DIRT, ...BOOTH_GROUND].every(([ax, az, bx, bz, w]) => {
    const vx = bx - ax, vz = bz - az, L = vx * vx + vz * vz, t = L ? Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / L)) : 0;
    return Math.hypot(x - ax - t * vx, z - az - t * vz) > w / 2 + m;
  });
  const things: XZ[] = [...ENVELOPES, ...FLOWERS, ...DUCKLINGS].map((i) => i.at);
  const clear = (x: number, z: number) =>
    z > river.bankZ(x) + 7 && offPath(x, z, 1.2) &&
    river.obstacles.every((o) => Math.hypot(x - o.x, z - o.z) > o.r + 1.1) &&
    PLACES.every((p) => Math.hypot(x - p.c[0], z - p.c[1]) > p.r * 0.75) &&
    Math.hypot(x - POND.c[0], z - POND.c[1]) > POND.r + 2 &&
    things.every((t) => Math.hypot(x - t[0], z - t[1]) > 1.4);
  const tufts: XZ[] = [];
  for (const [x0, x1, z0, z1, n] of MEADOWS) {
    for (let k = 0, tries = 0; k < n && tries < n * 12; tries++) {
      const x = x0 + rnd() * (x1 - x0), z = z0 + rnd() * (z1 - z0);
      if (!clear(x, z) || tufts.some((t) => Math.hypot(x - t[0], z - t[1]) < 2.2)) continue;
      const name = TUFTS[Math.floor(rnd() * TUFTS.length)];
      put(name, x, z, rnd() * Math.PI * 2, 0.9 + rnd() * 0.6);
      if (name === "env_rock_grass") block(x, z, 0.5);
      tufts.push([x, z]); k++;
    }
  }
  const meshes: Mesh[] = [];
  const glowLayer = scene.effectLayers.find((l) => l.getClassName() === "GlowLayer") as { addExcludedMesh(m: Mesh): void } | undefined;
  for (const [k, [body, glow]] of strips) for (const [g, m, name] of [[body, bodyMat, `explore_dress${k}`], [glow, glowMat, `explore_dress_glow${k}`]] as const) {
    if (!g.i.length) continue;
    const one = g.mesh(name, scene, m); one.parent = root; one.isPickable = false;
    one.alwaysSelectAsActiveMesh = false; one.refreshBoundingInfo(); one.freezeWorldMatrix();
    if (m === bodyMat) glowLayer?.addExcludedMesh(one);
    meshes.push(one);
  }
  // the pools of light: discs added onto the ground, warm in the middle (stage.ts draws its posts' the same way)
  {
    const SEG = 20, Y = 0.085, pos: number[] = [], col: number[] = [], idx: number[] = [];
    for (const [c, hex, R] of pools) {
      const k = Color3.FromHexString(hex), base = pos.length / 3, y = opts.floorAt(c[0], c[1]) + Y;
      pos.push(c[0], y, c[1]); col.push(k.r, k.g, k.b, 0.42);
      for (let i = 0; i < SEG; i++) {
        const a = (i / SEG) * Math.PI * 2;
        pos.push(c[0] + Math.cos(a) * R * 0.45, y, c[1] + Math.sin(a) * R * 0.45); col.push(k.r, k.g, k.b, 0.2);
        pos.push(c[0] + Math.cos(a) * R, y, c[1] + Math.sin(a) * R); col.push(k.r, k.g, k.b, 0);
      }
      for (let i = 0; i < SEG; i++) {
        const j = (i + 1) % SEG, m0 = base + 1 + i * 2, m1 = base + 1 + j * 2;
        idx.push(base, m1, m0, m0, m1, m1 + 1, m0, m1 + 1, m0 + 1);
      }
    }
    const one = new Mesh("explore_light", scene);
    one.setVerticesData(VertexBuffer.PositionKind, pos);
    one.setVerticesData(VertexBuffer.ColorKind, col, false, 4);
    one.setIndices(idx);
    const m = new StandardMaterial("explore_light", scene); mats.push(m);
    m.disableLighting = true; m.emissiveColor = Color3.White(); m.diffuseColor = Color3.Black(); m.specularColor = Color3.Black();
    m.backFaceCulling = false; m.disableDepthWrite = true; m.alphaMode = 1; m.zOffset = -2;   // additive, just in front
    one.hasVertexAlpha = true; one.useVertexColors = true;
    one.material = m; one.isPickable = false; one.parent = root; one.freezeWorldMatrix();
    glowLayer?.addExcludedMesh(one);
    meshes.push(one);
  }

  // ------------------------------------------------------------ the quests' things (each its own node: they move, they go)
  /** A kit model under its own node (lit and glowing parts), or a stand-in box in `hex` when the kit lacks it. */
  const thing = (name: string, model: string, s: number, hex: string) => {
    const node = new TransformNode(name, scene); node.parent = root;
    const mdl = kit?.get(model);
    if (mdl) {
      for (const g of [false, true]) {
        const geo = new Geo();
        for (const q of mdl.parts) if (q.glow === g) geo.add(q, Matrix.Scaling(s, s, s));
        if (!geo.i.length) continue;
        const mesh = geo.mesh(`${name}${g ? "_glow" : ""}`, scene, g ? glowMat : bodyMat);
        mesh.parent = node; mesh.isPickable = false; mesh.alwaysSelectAsActiveMesh = false; mesh.refreshBoundingInfo();
        if (!g) glowLayer?.addExcludedMesh(mesh);
      }
    } else {
      const b = CreateBox(`${name}_box`, { size: 0.3 * s }, scene); b.position.y = 0.15 * s; b.parent = node; b.isPickable = false;
      const m = new StandardMaterial(`${name}_mat`, scene); m.diffuseColor = Color3.FromHexString(hex); m.emissiveColor = Color3.FromHexString(hex).scale(0.4); mats.push(m);
      b.material = m;
    }
    return node;
  };
  const envelopes = ENVELOPES.map((e, i) => ({ ...e, node: thing(`explore_lixi_${e.id}`, "env_red_envelope", 3.4, "#c8322b"), phase: i * 1.37 }));
  const flowers = FLOWERS.map((f, i) => ({ ...f, node: thing(`explore_flower_${f.id}`, "env_flower_glow", 1.7, "#ffe27a"), phase: i * 0.91 }));
  for (const f of flowers) f.node.position.set(f.at[0], opts.floorAt(f.at[0], f.at[1]), f.at[1]);
  // a glint over each envelope and flower still to find: one glowing cube, thin instances
  const sparkMat = new StandardMaterial("explore_spark", scene); sparkMat.disableLighting = true; sparkMat.emissiveColor = Color3.FromHexString("#ffe39a"); mats.push(sparkMat);
  const spark = CreateBox("explore_spark", { size: 0.07 }, scene); spark.material = sparkMat; spark.parent = root; spark.isPickable = false; spark.alwaysSelectAsActiveMesh = true;
  const SPARKS = 3, sparkBuf = new Float32Array((ENVELOPES.length + FLOWERS.length + DUCKLINGS.length) * SPARKS * 16);
  spark.thinInstanceSetBuffer("matrix", sparkBuf, 16, false);

  type Duck = { id: string; at: XZ; node: TransformNode; x: number; z: number; yaw: number; state: "wait" | "follow" | "home"; phase: number; slot: number };
  const mother = thing("explore_duck_mother", "env_pet_duck", 1.25, "#f2d36b");
  const ducks: Duck[] = DUCKLINGS.map((d, i) => ({
    id: d.id, at: d.at, node: thing(`explore_duckling_${d.id}`, "env_pet_duck", 1.05, "#ffe27a"),   // big enough to stand out of the grass
    x: d.at[0], z: d.at[1], yaw: i * 1.3, state: save.ducks.includes(d.id) ? "home" : "wait", phase: i * 0.77, slot: 0,
  }));
  let homeSlots = 0;
  for (const d of ducks) if (d.state === "home") d.slot = homeSlots++;
  /** The player's trail (newest first), for the line of ducklings to walk along. */
  const trail: XZ[] = [];

  // ------------------------------------------------------------ rules
  const toast = opts.toast, say = opts.say;
  function finish(q: QuestId) {
    const def = QUEST.get(q)!;
    toast(`Completed: ${def.name} · ${def.reward}`);
    if (allDone(save)) say("You've explored all of the Spring Wharf: envelopes, flowers, ducklings and every hidden corner. Well done!");
    else say(`Quest “${def.name}” done! Open Explore to see the ones left.`);
  }
  function got(q: QuestId, id: string, text: (n: number, total: number) => string) {
    const r = collect(save, q, id);
    if (!r) return;
    toast(text(r.count, r.total));
    persist();
    if (r.finished) finish(q);
  }
  const following = () => ducks.filter((d) => d.state === "follow");
  function hint(from: XZ): string {
    const n = nearestLeft(save, from, following().map((d) => d.id));
    if (!n) return "The Spring Wharf has nothing left to hide from you.";
    const m = Math.round(Math.hypot(n.at[0] - from[0], n.at[1] - from[1]) / 5) * 5;
    return `I think there is ${n.name} to the ${direction(from, n.at)}, about ${Math.max(5, m)} metres away.`;
  }
  let story = 0, blessing = 0, motherSaid = false;
  const mtx = new Matrix();

  const api = {
    save,
    /** For tests: what the dressing blocks (also in river.obstacles while it stands). */
    obstacles: added as readonly { x: number; z: number; r: number }[],
    /** What E can start in reach (the festival picks the nearest of these and its own). */
    candidates(): ExploreTarget[] {
      const out: ExploreTarget[] = [];
      for (const f of flowers) if (!save.flowers.includes(f.id)) out.push({ key: `x:flower:${f.id}`, at: f.at, reach: 1.9, label: "Pick the spring flower" });
      for (const d of ducks) if (d.state === "wait") out.push({ key: `x:duck:${d.id}`, at: [d.x, d.z], reach: 2.2, label: "Lead the duckling home" });
      out.push({ key: "x:fire", at: FIRE, reach: 3.4, label: "Sit by the fire and hear a story" });
      out.push({ key: "x:goat", at: GOAT, reach: 2.4, label: "Pat the goat for luck" });
      out.push({ key: "x:bench", at: BENCH.at, reach: 2.0, label: "Sit and admire the blossoms" });
      return out;
    },
    interact(key: string) {
      const st = player.state, here: XZ = [st.x, st.z];
      const [, kind, id] = key.split(":");
      if (kind === "flower") { got("flowers", id, (n, t) => `Spring flower picked (${n}/${t})`); return; }
      if (kind === "duck") {
        const d = ducks.find((q) => q.id === id && q.state === "wait"); if (!d) return;
        d.state = "follow";
        const n = following().length;
        toast(`Ducklings following you: ${n} · lead them to the firefly pond`);
        if (n === 1) say("Cheep cheep! The duckling waddles along behind you. Its mother is at the firefly pond, by the Spring Garden!");
        return;
      }
      if (kind === "fire") { say(`${STORIES[story++ % STORIES.length]} ${hint(here)}`); return; }
      if (kind === "goat") { toast(`The goat mascot: ${BLESSINGS[blessing++ % BLESSINGS.length]}`); return; }
      if (kind === "bench") toast("A spring breeze stirs the branches, and yellow petals drift down by the stone bench.");
    },
    /** For the minimap: the places (found or not) and the mother duck. */
    spots(): MapSpot[] {
      const out: MapSpot[] = PLACES.map((p) => ({ id: `x:${p.id}`, name: save.places.includes(p.id) ? p.name : `${p.name} (not visited)`, at: p.c, kind: "explore", state: save.places.includes(p.id) ? "done" : "open" }));
      out.push({ id: "x:mother", name: "Mother Duck", at: MOTHER, kind: "explore", state: save.ducks.length >= DUCKLINGS.length ? "done" : following().length ? "now" : "open" });
      return out;
    },
    /** The quests' progress (the Khám phá panel). */
    view: () => QUESTS.map((q) => ({ ...q, count: progress(save, q.id), done: save.done.includes(q.id) })),
    get following() { return following().length; },
    tick(dt: number) {
      const st = player.state, t = performance.now() / 1000, calm = !!opts.calm?.();
      // places: walking in finds them
      const p = placeAt(st.x, st.z);
      if (p && !save.places.includes(p.id)) {
        got("places", p.id, (n, total) => `Discovered: ${p.name} (${n}/${total})`);
        say(p.note);
      }
      // envelopes: walking over picks them up
      let si = 0;
      const glint = (x: number, y: number, z: number, ph: number) => {
        for (let k = 0; k < SPARKS; k++, si++) {
          const a = t * 1.6 + ph + (k * Math.PI * 2) / SPARKS, u = (t * 0.7 + ph + k / SPARKS) % 1;
          const s = Math.sin(Math.PI * u);
          Matrix.ComposeToRef(new Vector3(s, s, s), Quaternion.FromEulerAngles(t * 3 + k, t * 2, 0), new Vector3(x + Math.cos(a) * 0.35, y + u * 0.7, z + Math.sin(a) * 0.35), mtx);
          mtx.copyToArray(sparkBuf, si * 16);
        }
      };
      for (const e of envelopes) {
        const gone = save.envelopes.includes(e.id);
        e.node.setEnabled(!gone);
        if (gone) continue;
        if (Math.hypot(st.x - e.at[0], st.z - e.at[1]) < 1.3) { got("envelopes", e.id, (n, total) => `Red envelope found (${n}/${total})`); continue; }
        const y = opts.floorAt(e.at[0], e.at[1]);
        e.node.position.set(e.at[0], y + 0.45 + (calm ? 0 : 0.08 * Math.sin(t * 2 + e.phase)), e.at[1]);
        e.node.rotation.set(Math.PI / 2 - 0.25, (calm ? 0.4 : t * 1.4) + e.phase, 0);   // stood on its edge, turning
        glint(e.at[0], y + 0.4, e.at[1], e.phase);
      }
      for (const f of flowers) {
        const gone = save.flowers.includes(f.id);
        f.node.setEnabled(!gone);
        if (gone) continue;
        f.node.rotation.y = calm ? 0 : 0.15 * Math.sin(t * 0.8 + f.phase);
        glint(f.at[0], opts.floorAt(f.at[0], f.at[1]) + 0.25, f.at[1], f.phase);
      }
      // a duckling still waiting glints too (the meadow's grass is as tall as it is)
      for (const d of ducks) if (d.state === "wait") glint(d.x, opts.floorAt(d.x, d.z) + 0.3, d.z, d.phase);
      // the unused glints are folded away
      sparkBuf.fill(0, si * 16);
      spark.thinInstanceBufferUpdated("matrix");
      spark.thinInstanceCount = si;

      // the trail: a point each 0.25 m the player goes
      const last = trail[0];
      if (!last || Math.hypot(st.x - last[0], st.z - last[1]) > 0.25) { trail.unshift([st.x, st.z]); if (trail.length > 120) trail.pop(); }
      // the mother swims round the pond; the ones home swim in a line behind her
      const ma = t * 0.18, mr = POND.r - 1.6;
      const mx = POND.c[0] + Math.cos(ma) * mr, mz = POND.c[1] + Math.sin(ma) * mr;
      mother.position.set(mx, -0.04 + 0.02 * Math.sin(t * 1.7), mz);
      mother.rotation.set(0, Math.atan2(-Math.sin(ma), Math.cos(ma)), 0);   // along the circle (+z when going round)
      // bringing them home: the line within reach of the pond
      const atPond = Math.hypot(st.x - POND.c[0], st.z - POND.c[1]) < HOME_REACH;
      // the mother's plea, once a visit, the first time the player comes by the pond with no duckling in tow
      if (atPond && !motherSaid && !following().length && save.ducks.length < DUCKLINGS.length) {
        motherSaid = true;
        say(`Quack quack! Mother Duck is missing ducklings: ${DUCKLINGS.length - save.ducks.length}. ${hint([st.x, st.z])}`);
      }
      let fi = 0;
      for (const d of ducks) {
        let tx = d.x, tz = d.z, onWater = false;
        if (d.state === "follow" && atPond) {
          d.state = "home"; d.slot = homeSlots++;
          got("ducks", d.id, (n, total) => `Duckling back with its mother (${n}/${total})`);
        }
        if (d.state === "follow") {
          // a point along the trail behind the player, each duckling a little further back
          const want = 1.1 + fi * 0.8; fi++;
          let acc = 0, px = st.x, pz = st.z;
          for (const q of trail) { const l = Math.hypot(q[0] - px, q[1] - pz); if (acc + l >= want) { const u = (want - acc) / (l || 1); px += (q[0] - px) * u; pz += (q[1] - pz) * u; acc = want; break; } acc += l; px = q[0]; pz = q[1]; }
          tx = px; tz = pz;
        } else if (d.state === "home") {
          const a = ma - 0.42 * (d.slot + 1);
          tx = POND.c[0] + Math.cos(a) * mr; tz = POND.c[1] + Math.sin(a) * mr; onWater = true;
        } else { tx = d.at[0]; tz = d.at[1]; }
        const dx = tx - d.x, dz = tz - d.z, dist = Math.hypot(dx, dz);
        const k = Math.min(1, dt * (d.state === "follow" ? 6 : 3));
        d.x += dx * k; d.z += dz * k;
        if (dist > 0.03) d.yaw = Math.atan2(dx, dz);
        else if (d.state === "wait") d.yaw += dt * 0.6 * Math.sin(t * 0.5 + d.phase);   // looking about
        const moving = dist > 0.05 && !onWater;
        const hop = calm ? 0 : moving ? Math.abs(Math.sin(t * 12 + d.phase)) * 0.07 : d.state === "wait" ? Math.max(0, Math.sin(t * 3 + d.phase)) ** 8 * 0.12 : 0;
        const y = onWater ? -0.03 + 0.015 * Math.sin(t * 2 + d.phase) : opts.floorAt(d.x, d.z);
        d.node.position.set(d.x, y + hop, d.z);
        d.node.rotation.set(0, d.yaw, calm || onWater ? 0 : (moving ? 0.18 : 0.08) * Math.sin(t * (moving ? 12 : 2) + d.phase));
      }
    },
    dispose() {
      for (const o of added) { const i = river.obstacles.indexOf(o); if (i >= 0) river.obstacles.splice(i, 1); }
      root.dispose(false, false);
      for (const m of mats) m.dispose();
    },
  };
  return api;
}
export type Explore = ReturnType<typeof createExplore>;
