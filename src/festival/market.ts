// Tết market stalls along the festival's dirt paths (chợ Tết): each kind sells something of the New Year (bánh mứt kẹo,
// câu đối, lì xì, hoa mai đào quất, bánh chưng giò chả, đèn lồng, đèn cá và đèn kéo quân, trà nước, ngũ quả, kẹo bông,
// tò he). The kit's stall bodies (env_market_stall, env_game_booth, env_cart_umbrella, env_banhchung_table) are reused,
// their awnings tinted per stall; the goods are kit props where the kit has them (dishes, scrolls, lanterns, pot plants)
// and small boxes, balls and cylinders where it has none (mứt trays, envelope fans, fruit with stems and leaves, giò
// slices, tò he, carp lanterns), all merged into the stage's kit meshes. Two stalls of a kind lay their goods out
// differently. Each stall carries its name on its front, on its back and (the walled ones) on pennants at its sides, so
// it reads from along the path too: one texture for every sign. A keeper stands behind each counter (keepers.ts);
// strollers.ts walks people past and stops them on the trodden ground in front (Stall.front); the ground under and in
// front of each stall is bare (grounds: no grass buries the stalls' feet).
import type { Scene } from "@babylonjs/core/scene";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Matrix } from "@babylonjs/core/Maths/math.vector";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { CreateBoxVertexData } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreateSphereVertexData } from "@babylonjs/core/Meshes/Builders/sphereBuilder";
import { CreateCylinderVertexData } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Geo } from "../world/riverside";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { HangPlugin } from "./wind.ts";
import { endThing, startThing } from "../world/things.ts";
import type { Kit, Model } from "../world/kit";
import type { KeeperSpot } from "./keepers.ts";
import type { XZ } from "./layout.ts";
import { grounds, placeStalls, type Kind } from "./marketLayout.ts";

type RGBA = [number, number, number, number];

/** A stall as the strollers see it: where it stands, the way its counter faces, where browsers stand. */
export interface Stall {
  kind: Kind; x: number; z: number; yaw: number;
  /** In front of the counter, on the trodden ground just off the path (browsers stand along it, facing the keeper). */
  front: XZ;
  /** Unit vector along the path there (browse spots are spread along it). */
  along: XZ;
  /** Where its keeper stands. */
  keeper: XZ;
}

/** The colours used for the goods the kit has no model of (as the kit's vertex colours: used as they are). */
const C = {
  red: "#c7332e", deepred: "#8e1d1a", gold: "#e8b33d", cream: "#f7e8c9", wood: "#7a4c30", darkwood: "#4a2f1f",
  bamboo: "#c9b27a", leaf: "#3f7a34", banana: "#4f8a3a", string: "#d8c49a", ink: "#1d1a18", white: "#f2efe8",
  pink: "#f08cb0", green: "#2f8a3a", blue: "#2f6fc8", yellow: "#f2c53a", orange: "#e8862a", purple: "#8a4fc0",
  watermelon: "#2f5a26", pomelo: "#b8c94a", mango: "#f0a830", dragon: "#d6306e", stool: "#2f6fc8", lacquer: "#a3211b",
  gio: "#f2e2d2", flesh: "#e0383a", rind: "#eef0d8", fin: "#7ab83a", fish: "#ff7a2a", paper: "#ffe3a0", steel: "#9aa3ad",
};
const rgba = (hex: string, k = 1): RGBA => { const c = Color3.FromHexString(hex); return [c.r * k, c.g * k, c.b * k, 1]; };

const BOX = CreateBoxVertexData({ size: 1 });
const BALL = CreateSphereVertexData({ diameter: 1, segments: 5 });
const CYL = new Map<string, VertexData>();
const cylData = (top: number, tess: number) => {
  const k = `${top}|${tess}`;
  let v = CYL.get(k);
  if (!v) { v = CreateCylinderVertexData({ diameterTop: top, diameterBottom: 1, height: 1, tessellation: tess }); CYL.set(k, v); }
  return v;
};

/** Short names, stacked a word a line, for the pennants at a stall's sides. */
const SHORT: Record<Kind, string[]> = {
  banhmut: ["TẾT", "SWEETS"], caudoi: ["LUCKY", "WORDS"], lixi: ["LUCKY", "MONEY"], hoa: ["TẾT", "BLOOMS"], banhchung: ["RICE", "CAKES"],
  denlong: ["SILK", "LAMPS"], denca: ["FISH", "LAMPS"], tra: ["CANE", "JUICE"], nguqua: ["FIVE", "FRUITS"], keobong: ["CANDY", "FLOSS"], tohe: ["DOUGH", "TOYS"],
};
/** The fillings of a mứt tray, its middle first: hạt dưa, mứt dừa (white, pink, green), gừng, cà rốt, me, sen, kẹo. */
const MUT = ["#b3201c", "#f7f3ea", "#f2a7c0", "#9ed37a", "#f3e2a0", "#f08a2a", "#8a4a22", "#efe4c8", "#e8b33d"];

export interface MarketCtx {
  scene: Scene;
  kit: Kit;
  /** pathGraph's nodes and the width of each edge's path ("a-b"). */
  nodes: Record<string, XZ>;
  width: (a: string, b: string) => number;
  /** The stage's merged kit geometry (lit, and glowing parts). */
  body: Geo; glow: Geo;
}

/** A primitive's placing: turned about z, then x, then y (radians); glow: drawn unlit in the glow layer at this
 *  brightness; k: its colour's brightness when lit; centre: placed by its middle (else its bottom); off: moved by this
 *  (in its own axes) before it is turned; pivot: the frame it is placed in (else the stall's). */
type Prim = { ry?: number; rx?: number; rz?: number; glow?: number; k?: number; centre?: boolean; off?: [number, number, number]; pivot?: Matrix };

export function buildMarket(ctx: MarketCtx) {
  const { scene, kit, nodes, body, glow } = ctx;
  const places = placeStalls(nodes, ctx.width, (m) => kit.has(m));
  const obstacles = places.flatMap((p) => p.circles);
  const keepers: KeeperSpot[] = places.map((p) => ({ who: p.slot.keeper, x: p.keeper[0], z: p.keeper[1], yaw: p.yaw }));
  const stalls: Stall[] = places.map((p) => ({ kind: p.kind, x: p.x, z: p.z, yaw: p.yaw, front: p.front, along: p.along, keeper: p.keeper }));
  // the text on the stalls: cells of one texture (laid out at the end), and the quads showing them
  type Cell = { w: number; h: number; draw: (g: CanvasRenderingContext2D, w: number, h: number) => void };
  const cells = new Map<string, Cell>();
  const quads: { cell: string; frame: Matrix; w: number; h: number; hang: number[] }[] = [];
  // what hangs (lanterns, couplets, pennants, firecrackers, string lights) swings in the wind (wind.ts HangPlugin):
  // its own two meshes, each vertex with its thing's hang point and kind (aHang)
  const hangBody = new Geo(), hangGlow = new Geo();
  let hanging: number[] | null = null;   // while drawing a hanging thing: [x, y, z of its hang point, kind + phase]
  const NO_HANG = [0, 0, 0, 0];

  // kit models with an awning tint (the kit's red cloth high on the body takes the stall's colour), glowing parts dimmed
  // (a lantern right by a keeper's face burnt out its pattern and the face), the market stall's back wall lowered
  const variants = new Map<string, Model["parts"]>();
  const partsOf = (name: string, tint: string | null, above: number, dim: number) => {
    const model = kit.get(name)!;
    if (!tint && dim === 1 && name !== "env_market_stall") return model.parts;
    const key = `${name}|${tint}|${dim}`;
    let parts = variants.get(key);
    if (!parts) {
      const t = tint ? rgba(tint) : null;
      parts = model.parts.map((p) => {
        if (p.glow) return dim === 1 ? p : { ...p, c: p.c.map((v, i) => (i % 4 === 3 ? v : v * dim)) };
        const c = p.c.slice();
        if (t) for (let v = 0; v < p.p.length / 3; v++) {
          const r = c[v * 4], g = c[v * 4 + 1], b = c[v * 4 + 2];
          if (p.p[v * 3 + 1] > above && r > 0.6 && g < 0.35 && b < 0.3) { c[v * 4] = t[0]; c[v * 4 + 1] = t[1]; c[v * 4 + 2] = t[2]; }
        }
        return name === "env_market_stall" ? lowerBack({ ...p, c }) : { ...p, c };
      });
      variants.set(key, parts);
    }
    return parts;
  };

  // a few stalls of a kind: which of them this is (they lay out their goods differently)
  const seen = new Map<Kind, number>();
  for (const place of places) {
    startThing();   // the whole stall, what hangs on it too (seeThrough.ts)
    const { slot, yaw, kind } = place, spec = { body: place.body, sign: place.sign };
    const v = seen.get(kind) ?? 0;
    seen.set(kind, v + 1);
    const frame = Matrix.RotationY(yaw).multiply(Matrix.Translation(place.x, 0, place.z));
    let rs = 7 + places.indexOf(place) * 13;
    const rnd = () => { rs = (rs * 16807) % 2147483647; return (rs - 1) / 2147483646; };

    // ---- helpers in the stall's frame (y: the bottom of the thing)
    const at = (x: number, y: number, z: number, rot = 0, s = 1) => Matrix.Scaling(s, s, s).multiply(Matrix.RotationY(rot)).multiply(Matrix.Translation(x, y, z)).multiply(frame);
    /** A frame inside the stall's: at (x, y, z), turned by ry, tipped forward (toward the path) by rx. */
    const sub = (x: number, y: number, z: number, rx = 0, ry = 0) => Matrix.RotationX(rx).multiply(Matrix.RotationY(ry)).multiply(Matrix.Translation(x, y, z)).multiply(frame);
    /** Draws a hanging thing (in draw) swinging about (x, y, z): kind 1 a scroll or pennant, 2 a lantern, 3 light things. */
    const swing = (x: number, y: number, z: number, kind: number, draw: () => void) => {
      const w = Vector3.TransformCoordinates(new Vector3(x, y, z), frame);
      hanging = [w.x, w.y, w.z, kind + rnd() * 0.9];
      draw();
      hanging = null;
    };
    const model = (name: string, x: number, y: number, z: number, rot = 0, s = 1, tint: string | null = null, above = 99, dim = 1) => {
      if (!kit.has(name)) return false;
      const m = at(x, y, z, rot, s);
      if (hanging && name === "env_tet_lantern_string") {
        // a string of lanterns: the wire stays put; each lantern swings on its own from where it meets the wire, the
        // small things fixed on the wire (bulbs, the hooks at its ends) hardly stir
        for (const it of strung(name, partsOf(name, tint, above, dim))) {
          const top = Vector3.TransformCoordinates(new Vector3(...it.top), m), h = [top.x, top.y, top.z, (it.lantern ? 2 : 4) + rnd() * 0.9];
          for (const piece of it.pieces) {
            if (it.wire) (piece.glow ? glow : body).add(piece, m);
            else (piece.glow ? hangGlow : hangBody).add(piece, m, [h]);
          }
        }
        return true;
      }
      for (const part of partsOf(name, tint, above, dim)) {
        if (hanging) (part.glow ? hangGlow : hangBody).add(part, m, [hanging]);
        else if (part.glow && name === "env_market_stall") {
          // the string lights under the awning: fixed on their wire, each bulb only stirs a little, on its own
          for (const b of bulbs(part)) {
            const top = Vector3.TransformCoordinates(new Vector3(b.top[0], b.top[1] + 0.05, b.top[2]), m);
            hangGlow.add(b, m, [[top.x, top.y, top.z, 4 + rnd() * 0.9]]);
          }
        } else (part.glow ? glow : body).add(part, m);
      }
      return true;
    };
    const prim = (vd: VertexData, sx: number, sy: number, sz: number, x: number, y: number, z: number, hex: string, o: Prim = {}) => {
      let m = Matrix.Scaling(sx, sy, sz).multiply(Matrix.Translation(o.off?.[0] ?? 0, (o.centre ? 0 : sy / 2) + (o.off?.[1] ?? 0), o.off?.[2] ?? 0));
      if (o.rz) m = m.multiply(Matrix.RotationZ(o.rz));
      if (o.rx) m = m.multiply(Matrix.RotationX(o.rx));
      if (o.ry) m = m.multiply(Matrix.RotationY(o.ry));
      m = m.multiply(Matrix.Translation(x, y, z)).multiply(o.pivot ?? frame);
      if (hanging) (o.glow ? hangGlow : hangBody).shape(vd, m, rgba(hex, o.glow ?? o.k ?? 1), [hanging]);
      else (o.glow ? glow : body).shape(vd, m, rgba(hex, o.glow ?? o.k ?? 1));
    };
    const box = (w: number, h: number, d: number, x: number, y: number, z: number, hex: string, o: Prim = {}) => prim(BOX, w, h, d, x, y, z, hex, o);
    const ell = (dx: number, dy: number, dz: number, x: number, y: number, z: number, hex: string, o: Prim = {}) => prim(BALL, dx, dy, dz, x, y, z, hex, o);
    /** A cylinder of diameter dm and length h standing at (x, y, z), or lying along x (lie: y is still its bottom). */
    const cyl = (dm: number, h: number, x: number, y: number, z: number, hex: string, o: Prim & { lie?: boolean; top?: number; tess?: number } = {}) =>
      prim(cylData(o.top ?? 1, o.tess ?? 8), dm, h, dm, x, y + (o.lie && !o.centre ? dm / 2 : 0), z, hex,
        { ...o, centre: o.lie || o.centre, rz: (o.lie ? Math.PI / 2 : 0) + (o.rz ?? 0) });
    // the old helpers' shapes
    const cube = (w: number, h: number, dd: number, x: number, y: number, z: number, hex: string, rot = 0, lit = true, k = 1) => box(w, h, dd, x, y, z, hex, lit ? { ry: rot, k } : { ry: rot, glow: k });
    const ball = (dx: number, dy: number, dz: number, x: number, y: number, z: number, hex: string, o: Prim = {}) => ell(dx, dy, dz, x, y, z, hex, o);
    const tube = (dm: number, h: number, x: number, y: number, z: number, hex: string, o: { lie?: boolean; top?: number; tess?: number; rot?: number } = {}) => cyl(dm, h, x, y, z, hex, { ...o, ry: o.rot });

    // ---- text: a quad showing a cell, facing +z of the frame it is given (centre (x, y, z), w × h)
    const text = (key: string, draw: Cell["draw"], w: number, h: number, m: Matrix) => {
      const k = `${key}|${w.toFixed(2)}x${h.toFixed(2)}`;
      if (!cells.has(k)) cells.set(k, { w, h, draw });
      quads.push({ cell: k, frame: m, w, h, hang: hanging ?? NO_HANG });
    };
    const name = spec.sign;
    /** A sign board with the stall's name: centre (x, y, z), w × h, facing +z (ry π: facing -z); a dark frame behind it. */
    const sign = (x: number, y: number, z: number, w: number, h: number, board = true, ry = 0) => {
      const s = ry ? -1 : 1;
      if (board) box(w + 0.08, h + 0.08, 0.05, x, y - h / 2 - 0.04, z - s * 0.03, C.darkwood);
      text(name, drawName(name), w, h, Matrix.RotationY(ry).multiply(Matrix.Translation(x, y, z + s * 0.002)).multiply(frame));
    };
    /** The same sign seen from behind: its back, the name again. */
    const signBack = (x: number, y: number, z: number, w: number, h: number) =>
      text(name, drawName(name), w, h, Matrix.RotationY(Math.PI).multiply(Matrix.Translation(x, y, z)).multiply(frame));
    /** A pennant with the short name hung at the stall's side at x, its faces to either side (read from along the path). */
    const pennant = (x: number, top: number, z: number, w: number, h: number, cord = 0) => {
      const words = SHORT[kind], bg = slot.tint ?? C.deepred;
      swing(x, top + cord, z, 1, () => {
        box(0.025, 0.025, w + 0.06, x, top, z, C.bamboo);
        if (cord) for (const t of [-1, 1]) cyl(0.008, cord, x, top, z + t * w * 0.4, C.ink, { tess: 4 });
        for (const s of [-1, 1]) text(`pennant:${words.join(" ")}:${bg}`, drawPennant(words, bg), w, h,
          Matrix.RotationY((s * Math.PI) / 2).multiply(Matrix.Translation(x + s * 0.004, top - h / 2, z)).multiply(frame));
      });
    };
    const hang = (nm: string, x: number, top: number, z: number, rot = 0, dim = 1) =>
      swing(x, top, z, /lantern_(hex|lotus|red)/.test(nm) ? 2 : 3, () => model(nm, x, top, z, rot, 1, null, 99, dim));
    /** A gift box (tied with a gold ribbon). */
    const gift = (x: number, y: number, z: number, w: number, h: number, hex: string, rot = 0) => {
      cube(w, h, w * 0.8, x, y, z, hex, rot);
      cube(w + 0.01, h + 0.005, 0.03, x, y, z, C.gold, rot);
      cube(0.03, h + 0.005, w * 0.8 + 0.01, x, y, z, C.gold, rot);
    };
    const leaf = (x: number, y: number, z: number, ry: number, s = 1, pivot?: Matrix) => ell(0.13 * s, 0.012, 0.05 * s, x, y, z, C.leaf, { ry, rz: 0.25, pivot });

    // ---- goods the kit has no model of
    /** A mứt tray (khay mứt): a round lacquer tray of n compartments round a middle one, each with its sweets. */
    const tray = (P: Matrix, r: number, n: number, fill: string[]) => {
      const tess = n === 8 ? 8 : 16;
      cyl(r * 2 + 0.035, 0.035, 0, -0.005, 0, C.gold, { tess, pivot: P });
      cyl(r * 2, 0.045, 0, 0, 0, C.lacquer, { tess, pivot: P });
      cyl(r * 0.66, 0.052, 0, 0, 0, C.gold, { tess: 12, pivot: P });
      cyl(r * 0.58, 0.056, 0, 0, 0, fill[0], { tess: 12, pivot: P });
      for (let i = 0; i < 4; i++) ell(0.035, 0.02, 0.025, (rnd() - 0.5) * r * 0.35, 0.056, (rnd() - 0.5) * r * 0.35, fill[0], { ry: rnd() * 3, pivot: P });
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2, rr = r * 0.66;
        box(0.012, 0.03, r * 0.66, Math.sin(a) * rr, 0.04, Math.cos(a) * rr, C.gold, { ry: a, pivot: P });
        const b = a + Math.PI / n, hex = fill[1 + (k % (fill.length - 1))];
        for (let j = 0; j < 4; j++) {
          const q = r * (0.5 + 0.35 * ((j % 2) ? 0.85 : 0.35)), c = b + (j < 2 ? -0.18 : 0.18);
          ell(0.05, 0.026, 0.04, Math.sin(c) * q, 0.045, Math.cos(c) * q, hex, { ry: c + rnd(), pivot: P });
        }
      }
    };
    /** A tray raised on a stand on the counter at (x, z), its top tipped toward the path. */
    const raisedTray = (x: number, y: number, z: number, height: number, r: number, n: number, fill: string[], tip = 0.55) => {
      cyl(r * 0.8, 0.03, x, y, z, C.darkwood, { tess: 10 });
      cyl(0.05, height, x, y + 0.03, z, C.darkwood, { tess: 6 });
      tray(sub(x, y + 0.03 + height, z, tip), r, n, fill);
    };
    /** A red envelope (bao lì xì) standing in frame P at (x, y, z), turned by a about its bottom, with a gold seal. */
    const envelope = (P: Matrix, x: number, y: number, z: number, a: number, hex: string, seal = C.gold, s = 1) => {
      box(0.09 * s, 0.15 * s, 0.006, x, y, z, hex, { rz: a, pivot: P });
      box(0.045 * s, 0.045 * s, 0.004, x, y, z, seal, { rz: a, off: [0, 0.07 * s, 0.005], pivot: P });
    };
    /** A fan of envelopes standing upright on a little block, facing the path. */
    const fan = (x: number, y: number, z: number, n: number, cols: string[], spread = 1.25) => {
      box(0.16, 0.05, 0.07, x, y, z, C.darkwood);
      const P = sub(x, y + 0.04, z);
      for (let i = 0; i < n; i++) {
        const a = -spread + (2 * spread * i) / (n - 1), hex = cols[i % cols.length];
        envelope(P, 0, 0, -0.015 + i * 0.003, a, hex, hex === C.gold ? C.red : C.gold, 1.4);
      }
    };
    // fruit (y: its bottom), each with what makes it read: stems, leaves, fins, segments
    const pomelo = (x: number, y: number, z: number, s = 1, P?: Matrix) => {
      ell(0.17 * s, 0.155 * s, 0.17 * s, x, y, z, C.pomelo, { pivot: P });
      cyl(0.055 * s, 0.035 * s, x, y + 0.145 * s, z, "#9aab3a", { top: 0.5, pivot: P });
      leaf(x + 0.05 * s, y + 0.165 * s, z, rnd() * 6, s, P);
    };
    const orange = (x: number, y: number, z: number, s = 1, P?: Matrix) => {
      ell(0.08 * s, 0.075 * s, 0.08 * s, x, y, z, "#f08a1e", { pivot: P });
      cyl(0.01, 0.02, x, y + 0.07 * s, z, C.darkwood, { tess: 4, pivot: P });
      leaf(x + 0.03 * s, y + 0.078 * s, z + 0.01, rnd() * 6, 0.55 * s, P);
    };
    const mango = (x: number, y: number, z: number, ry: number, P?: Matrix) => {
      ell(0.085, 0.075, 0.13, x, y, z, C.mango, { ry, rx: 0.12, pivot: P });
      ell(0.05, 0.03, 0.06, x, y + 0.045, z, "#b8c43a", { ry, off: [0, 0, 0.03], pivot: P });   // its green shoulder
      cyl(0.012, 0.03, x, y + 0.07, z, C.darkwood, { tess: 4, pivot: P });
    };
    const dragon = (x: number, y: number, z: number, s = 1, P?: Matrix) => {
      ell(0.1 * s, 0.13 * s, 0.1 * s, x, y, z, C.dragon, { pivot: P });
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2 + rnd() * 0.4, hy = y + (0.03 + (i % 3) * 0.035) * s;
        box(0.03 * s, 0.05 * s, 0.006, x + Math.sin(a) * 0.045 * s, hy, z + Math.cos(a) * 0.045 * s, C.fin, { rx: 0.6, ry: a, pivot: P });
      }
      box(0.025 * s, 0.05 * s, 0.006, x, y + 0.115 * s, z, C.fin, { pivot: P });
    };
    const bananas = (x: number, y: number, z: number, ry: number, s = 1, P?: Matrix) => {
      for (let i = 0; i < 5; i++) {
        const a = ry + (i - 2) * 0.16;
        ell(0.038 * s, 0.038 * s, 0.19 * s, x + Math.sin(a) * 0.08 * s, y + Math.abs(i - 2) * 0.006, z + Math.cos(a) * 0.08 * s, "#f2d23a", { rx: -0.35, ry: a, pivot: P });
      }
      cyl(0.04 * s, 0.05 * s, x, y + 0.02, z, "#5c7a2a", { tess: 5, pivot: P });
    };
    /** Half a watermelon, its red face tipped toward the path. */
    const cutMelon = (x: number, y: number, z: number, d = 0.3) => {
      const P = sub(x, y + 0.03, z, 0.55);
      ell(d, d, d, 0, 0, 0, C.watermelon, { centre: true, pivot: P, off: [0, -0.002, 0] });
      cyl(d * 0.99, 0.01, 0, 0, 0, C.rind, { tess: 14, pivot: P });
      cyl(d * 0.9, 0.014, 0, 0, 0, C.flesh, { tess: 14, pivot: P });
      for (let i = 0; i < 7; i++) { const a = i * 0.9, q = d * (0.15 + 0.1 * (i % 3)); box(0.012, 0.004, 0.02, Math.sin(a) * q, 0.013, Math.cos(a) * q, C.ink, { ry: a, pivot: P }); }
    };
    const custard = (x: number, y: number, z: number, P?: Matrix) => {
      ell(0.12, 0.11, 0.12, x, y, z, "#9fbf6a", { pivot: P });
      for (let i = 0; i < 10; i++) { const a = i * 2.4, h = 0.03 + (i % 3) * 0.025, q = 0.055 - Math.abs(h - 0.055) * 0.4; ell(0.03, 0.025, 0.03, x + Math.sin(a) * q, y + h, z + Math.cos(a) * q, "#7fa24a", { pivot: P }); }
    };
    const papaya = (x: number, y: number, z: number, ry: number, P?: Matrix) => {
      ell(0.11, 0.1, 0.21, x, y, z, "#d99a3a", { ry, pivot: P });
      ell(0.08, 0.06, 0.1, x, y + 0.035, z, "#8fa83a", { ry, off: [0, 0, -0.06], pivot: P });
    };
    const figs = (x: number, y: number, z: number, P?: Matrix) => {
      for (let i = 0; i < 8; i++) ell(0.045, 0.045, 0.045, x + ((i % 3) - 1) * 0.04, y + Math.floor(i / 3) * 0.03, z + (((i * 2) % 3) - 1) * 0.035, "#8fae4a", { pivot: P });
    };
    const basket = (x: number, y: number, z: number, dm: number, h = 0.09) => cyl(dm, h, x, y, z, C.bamboo, { top: 1.25, tess: 12 });
    /** A dough figure (tò he) on a stick: a body, a head and what makes it a rooster, a buffalo, a dragon, a fish. */
    const figure = (x: number, y: number, z: number, kind2: number, ry: number) => {
      const k = 1.45;   // the warm lamp over them
      const P = sub(x, y, z, 0, ry), cols = [C.red, C.yellow, C.green, C.pink, C.blue, C.orange, C.white, C.purple];
      const c0 = cols[kind2 % cols.length], c1 = cols[(kind2 + 3) % cols.length], c2 = cols[(kind2 + 5) % cols.length];
      if (kind2 % 4 === 0) {   // a rooster: red comb, a fan of tail feathers
        ell(0.11, 0.1, 0.13, 0, 0, 0, c0, { k, pivot: P });
        ell(0.065, 0.065, 0.065, 0, 0.085, 0.05, c1, { k, pivot: P });
        box(0.015, 0.035, 0.045, 0, 0.14, 0.05, C.red, { k, pivot: P });
        for (let i = 0; i < 3; i++) box(0.022, 0.1, 0.03, 0, 0.04, -0.06, cols[(kind2 + i) % cols.length], { rx: -0.6, rz: (i - 1) * 0.4, k, pivot: P });
      } else if (kind2 % 4 === 1) {   // a buffalo: long body, horns
        ell(0.15, 0.09, 0.1, 0, 0, 0, "#6a6a74", { k, pivot: P });
        ell(0.06, 0.06, 0.06, 0.08, 0.05, 0, "#6a6a74", { k, pivot: P });
        for (const s of [-1, 1]) box(0.012, 0.012, 0.06, 0.09, 0.1, s * 0.03, C.cream, { ry: s * 0.5, rx: -0.4, k, pivot: P });
        box(0.06, 0.02, 0.105, 0, 0.07, 0, c2, { k, pivot: P });   // a saddle cloth
      } else if (kind2 % 4 === 2) {   // a dragon: long green body, a yellow head, a red mane
        ell(0.17, 0.07, 0.07, 0, 0, 0, C.green, { k, pivot: P });
        ell(0.065, 0.06, 0.06, 0.09, 0.04, 0, C.yellow, { k, pivot: P });
        box(0.08, 0.035, 0.012, -0.01, 0.06, 0, C.red, { k, pivot: P });
        box(0.05, 0.012, 0.03, -0.1, 0.02, 0, C.yellow, { rz: 0.5, k, pivot: P });
      } else {   // a fish: orange body, a big tail, fins
        ell(0.15, 0.08, 0.05, 0, 0.01, 0, C.fish, { k, pivot: P });
        box(0.06, 0.07, 0.01, -0.09, 0.015, 0, C.red, { rz: 0.4, k, pivot: P });
        box(0.06, 0.07, 0.01, -0.09, 0.015, 0, C.yellow, { rz: -0.4, k, pivot: P });
        ell(0.02, 0.02, 0.02, 0.05, 0.05, 0.022, C.ink, { pivot: P });
      }
    };
    /** A carp lantern (đèn cá chép) hung at (x, top, z), seen side on: paper lit from within. */
    const carp = (x: number, top: number, z: number, s = 1, flip = 1) => {
      const g = 0.45;
      hanging = [...Vector3.TransformCoordinates(new Vector3(x, top, z), frame).asArray(), 2 + rnd() * 0.9];
      cyl(0.008, 0.18 * s, x, top - 0.18 * s, z, C.ink, { tess: 4 });
      const P = sub(x, top - 0.18 * s - 0.1 * s, z, 0, flip > 0 ? 0 : Math.PI);
      ell(0.42 * s, 0.2 * s, 0.17 * s, 0, 0, 0, C.fish, { centre: true, glow: g, pivot: P });
      ell(0.2 * s, 0.13 * s, 0.175 * s, 0.1 * s, -0.02 * s, 0, C.gold, { centre: true, glow: g, pivot: P });
      for (const t of [-1, 1]) box(0.16 * s, 0.13 * s, 0.01, -0.25 * s, 0.03 * s * t, 0, C.red, { centre: true, rz: t * 0.55, glow: g * 0.9, pivot: P });
      box(0.12 * s, 0.07 * s, 0.01, -0.02 * s, 0.11 * s, 0, C.red, { centre: true, rz: -0.2, glow: g * 0.9, pivot: P });
      for (const t of [-1, 1]) ell(0.035 * s, 0.035 * s, 0.02, 0.16 * s, 0.03 * s, t * 0.07 * s, C.ink, { centre: true, pivot: P });
      hanging = null;
    };
    /** A revolving lantern (đèn kéo quân): a six-sided paper drum lit within, riders' shadows on it, a red roof. */
    const keoQuan = (x: number, y: number, z: number) => {
      cyl(0.42, 0.04, x, y, z, C.red, { tess: 6 });
      cyl(0.38, 0.36, x, y + 0.04, z, "#ffb24a", { tess: 6, glow: 0.32 });
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + Math.PI / 6, q = 0.168;
        box(0.08, 0.1, 0.004, x + Math.sin(a) * q, y + 0.1 + (i % 2) * 0.06, z + Math.cos(a) * q, C.ink, { ry: a });
        box(0.03, 0.05, 0.004, x + Math.sin(a + 0.25) * q, y + 0.2 - (i % 2) * 0.05, z + Math.cos(a + 0.25) * q, C.ink, { ry: a });
      }
      cyl(0.42, 0.035, x, y + 0.4, z, C.red, { tess: 6 });
      cyl(0.36, 0.12, x, y + 0.435, z, C.red, { tess: 6, top: 0.15 });
      for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; cyl(0.015, 0.12, x + Math.sin(a) * 0.2, y - 0.08, z + Math.cos(a) * 0.2, C.gold, { tess: 4 }); }
    };

    // ---- the body; its name on the front, the back and (the walled ones) at its sides
    const tint = slot.tint;
    const counter = 0.91, cz = 1.05;   // the market stall's counter top and the row along its front
    if (spec.body === "stall") {
      model("env_market_stall", 0, 0, 0, 0, 1, tint, 2.3);
      sign(0, 3.03, 1.1, 1.56, 0.23, false);   // on the kit's board over the awning
      // the back wall, lowered (lowerBack): a rail on it, braces across the opening over it, the name on it
      tube(0.05, 3.2, 0, 1.53, -1.33, C.bamboo, { lie: true });
      for (const t of [-1, 1]) cyl(0.04, 3.12, 0, 2.0, -1.33, C.bamboo, { lie: true, centre: true, rz: t * 0.29 });
      sign(0, 1.2, -1.385, 1.5, 0.28, true, Math.PI);
      for (const s of [-1, 1]) pennant(s * 1.76, 2.42, 0.95, 0.3, 0.95, 0.38);
    } else if (spec.body === "booth") {
      model("env_game_booth", 0, 0, 0, 0, 1, tint, 2.0);
      model("env_booth_counter", 0, 0, 0.2);
      sign(0, 2.95, 0.86, 1.9, 0.28);
      sign(0, 1.95, -0.71, 1.5, 0.26, true, Math.PI);
      for (const s of [-1, 1]) pennant(s * 1.34, 2.35, 0.5, 0.28, 0.85);
    } else if (spec.body === "cart") {
      model("env_cart_umbrella", 0, 0, 0);
      // standing on a short post on the umbrella's top, over the keeper's head
      tube(0.035, 0.13, 0, 2.32, -0.06, C.darkwood, { tess: 6 });
      sign(0, 2.56, -0.06, 1.15, 0.17);
      signBack(0, 2.56, -0.06 - 0.058, 1.15, 0.17);
    } else if (spec.body === "table") {
      model("env_banhchung_table", 0, 0, 0);
      // a parasol of bamboo and red cloth over the table
      tube(0.05, 2.25, -0.8, 0, -0.35, C.bamboo);
      tube(2.3, 0.45, -0.25, 2.0, -0.1, C.red, { top: 0.04, tess: 8 });
      sign(0, 0.6, 0.5, 1.5, 0.22);   // hung on the table's front
    } else {
      // an open lot of potted trees: two bamboo poles with the name between them, the trees behind, small pots in front
      for (const sx of [-2.05, 2.05]) tube(0.07, 2.5, sx, 0, 0.85, C.bamboo);
      sign(0, 2.25, 0.87, 3.6, 0.42);
      signBack(0, 2.25, 0.87 - 0.058, 3.6, 0.42);
      for (const s of [-1, 1]) pennant(s * 2.1, 1.95, 0.66, 0.3, 0.85);
    }

    // ---- the goods
    switch (kind) {
      case "banhmut": {
        if (v % 2 === 0) {
          // a big eight-sided mứt tray raised in the middle, tipped to the path; dishes and gift boxes either side
          raisedTray(0, counter, 1.0, 0.32, 0.33, 8, MUT);
          model("env_dish_mut", -1.2, counter, cz, 0.3); model("env_prize_candy", -0.72, counter, cz + 0.05, -0.4);
          model("env_dish_mut", 1.2, counter, cz, 2.0); model("env_prize_candy", 0.72, counter, cz + 0.05, 0.6);
          gift(-1.38, counter, cz - 0.25, 0.2, 0.13, C.red, 0.2); gift(1.38, counter, cz - 0.25, 0.22, 0.14, "#c2306e", -0.2);
          for (let i = 0; i < 5; i++) gift(-1.0 + i * 0.5, 1.87, -1.08, 0.2, 0.12, i % 2 ? C.gold : C.red, i * 0.2);
          hang("env_tet_lantern_red", -1.45, 2.45, 1.2, 0, 0.5); hang("env_tet_lantern_red", 1.45, 2.45, 1.2, 0, 0.5);
        } else {
          // a tower of tin boxes of biscuits; two round trays at different heights; jars of sweets on the back shelf
          const tins = [C.red, C.blue, C.gold, "#2a8a5a", C.red, C.purple];
          let t = 0;
          for (let row = 0; row < 3; row++) for (let i = 0; i < 3 - row; i++) {
            const x = -1.1 + (i - (2 - row) / 2) * 0.23, y = counter + row * 0.13, hex = tins[t++ % tins.length];
            cyl(0.21, 0.12, x, y, cz - 0.05, hex, { tess: 14 });
            cyl(0.215, 0.018, x, y + 0.11, cz - 0.05, C.gold, { tess: 14 });
          }
          model("env_dish_mut", -0.45, counter, cz, 1.2);
          raisedTray(0.25, counter, 1.02, 0.2, 0.22, 6, [MUT[4], MUT[0], MUT[5], MUT[1], MUT[6], MUT[3]], 0.6);
          raisedTray(0.92, counter, 0.98, 0.4, 0.24, 6, [MUT[8], MUT[2], MUT[7], MUT[5], MUT[0], MUT[1]], 0.5);
          gift(1.38, counter, cz - 0.2, 0.18, 0.12, C.red, 0.3);
          for (let i = 0; i < 6; i++) {
            const x = -1.1 + i * 0.44;
            cyl(0.15, 0.2, x, 1.84, -1.08, "#dfe8e8", { tess: 10, k: 0.9 });
            cyl(0.13, 0.13, x, 1.85, -1.08, MUT[1 + (i % 8)], { tess: 10 });
            cyl(0.16, 0.03, x, 2.04, -1.08, C.red, { tess: 10 });
          }
          hang("env_tet_firecrackers", -1.5, 2.45, 1.25); hang("env_tet_lantern_red", 1.45, 2.45, 1.2, 0, 0.5);
        }
        break;
      }
      case "caudoi": {
        // a pair of couplets on the front posts in big brush strokes; single words hung along the back; sheets of red
        // paper with a word on them on the counter; brushes and ink
        const right = ["GOOD", "LUCK", "GOOD", "CHEER"], left = ["ALL", "YOUR", "DREAMS", "BLOOM"];
        for (const [s, words] of [[1, right], [-1, left]] as const) {
          const x = s * 1.5;
          swing(x, 2.36, 1.34, 1, () => {
            text(`couplet:${words.join(" ")}`, drawScroll(words), 0.3, 1.3, Matrix.Translation(x, 1.68, 1.345).multiply(frame));
            for (const y of [1.0, 2.34]) tube(0.035, 0.38, x, y - 0.017, 1.34, C.darkwood, { lie: true });
          });
        }
        ["BLISS", "LUCK", "LIFE", "HEART"].forEach((w, i) => {
          const x = -1.05 + i * 0.7;
          swing(x, 2.4, -0.85, 1, () => {
            text(`scroll:${w}`, drawScroll([w]), 0.36, 0.62, Matrix.Translation(x, 1.78, -0.84).multiply(frame));
            tube(0.03, 0.44, x, 2.08, -0.85, C.darkwood, { lie: true });
            tube(0.01, 0.3, x, 2.1, -0.85, C.ink, { tess: 4 });
          });
        });
        ["JOY", "PEACE", "SPRING"].forEach((w, i) => {
          const x = -0.95 + i * 0.85;
          text(`sheet:${w}`, drawSheet(w), 0.32, 0.32, Matrix.RotationX(-Math.PI / 2 + 0.3).multiply(Matrix.Translation(x, counter + 0.07, 1.02)).multiply(frame));
          box(0.3, 0.05, 0.05, x, counter, 0.9, C.darkwood);   // the sheet leans on a block
        });
        model("env_brush", -0.5, counter + 0.01, cz - 0.15, 0.4);
        model("env_brush", 1.3, counter + 0.01, cz - 0.1, -0.3);
        tube(0.12, 0.05, 0.45, counter, cz - 0.22, C.ink, { tess: 10 });
        break;
      }
      case "lixi": {
        if (v % 2 === 0) {
          // two tall fans of envelopes at the front corners, packs of them between, firecrackers, a vase of peach
          fan(-0.95, counter, 1.2, 11, [C.red, C.gold, "#d42a5a", C.red]);
          fan(0.95, counter, 1.2, 11, [C.gold, C.red, C.red, "#d42a5a"]);
          for (const gx of [-0.35, 0.35]) for (let i = 0; i < 6; i++) {
            model("env_red_envelope", gx + (i - 2.5) * 0.06, counter + i * 0.004, cz + Math.abs(i - 2.5) * 0.012, (i - 2.5) * 0.25);
          }
          hang("env_tet_firecrackers", -1.5, 2.45, 1.25); hang("env_tet_firecrackers", 1.5, 2.45, 1.25);
          hang("env_tet_lantern_string", -1.45, 2.42, 1.27, 0, 0.6);
          tube(0.12, 0.2, 1.38, counter, cz - 0.3, C.blue, { top: 0.7, tess: 10 });
          model("env_tet_peach_branch", 1.38, counter + 0.18, cz - 0.3, -Math.PI / 2 + 0.3);
          model("env_tet_peach_branch", 1.38, counter + 0.18, cz - 0.3, Math.PI / 2 + 0.6);
        } else {
          // an upright rack of envelopes in rows at the front, leaning back a little; stacks of packs either side
          const P = sub(0, counter, 1.15, -0.2);
          box(1.0, 0.56, 0.03, 0, 0, -0.025, C.wood, { pivot: P });
          box(1.06, 0.04, 0.05, 0, 0.54, -0.025, C.gold, { pivot: P });
          const cols = ["#c2306e", C.red, C.gold, "#e85a8a", C.red, C.gold, "#c2306e"];
          for (let r = 0; r < 3; r++) for (let c = 0; c < 7; c++) {
            const hex = cols[(c + r * 2) % cols.length];
            envelope(P, -0.4 + c * 0.133, 0.03 + r * 0.17, 0, (rnd() - 0.5) * 0.08, hex, hex === C.gold ? C.red : C.gold);
          }
          for (const [gx, n2] of [[-1.15, 5], [1.15, 4]] as const) for (let i = 0; i < n2; i++) cube(0.2, 0.025, 0.12, gx, counter + i * 0.026, cz - 0.05, i % 2 ? C.gold : "#c2306e", (i - 2) * 0.12);
          hang("env_tet_lantern_string", -1.45, 2.42, 1.27, 0, 0.6);
          hang("env_tet_firecrackers", 1.5, 2.45, 1.25);
          tube(0.12, 0.2, -1.38, counter, cz - 0.35, C.gold, { top: 0.7, tess: 10 });
          model("env_tet_peach_branch", -1.38, counter + 0.18, cz - 0.35, Math.PI / 2 + 0.2);
        }
        break;
      }
      case "hoa": {
        // trees behind (apricot, kumquat, peach set to the right), the keeper in front of them; small pots of mai and
        // đào on two low benches, an aisle between them to the keeper
        model("env_tet_apricot_tree", -1.35, 0, -0.65, 0.3);
        model("env_tet_kumquat", -0.3, 0, -0.75, 1.1, 0.9);
        model("env_tet_peach_tree", 1.55, 0, -0.7, Math.PI, 0.85);
        cube(2.0, 0.16, 0.5, -1.0, 0, 0.55, C.wood);
        cube(0.95, 0.16, 0.5, 1.6, 0, 0.55, C.wood);
        [-1.75, -1.25, -0.75, -0.25, 1.35, 1.85].forEach((x, i) => model(i % 2 ? "env_pot_dao_small" : "env_pot_mai_small", x, 0.16, 0.55, i * 0.9));
        break;
      }
      case "banhchung": {
        // bánh chưng stacked on the counter, a tray of them, two rolls of giò lụa in banana leaf (cut, the pale face
        // toward the path) and slices of it on a plate, dong leaves
        for (const [gx, n2] of [[-1.3, 3], [-1.0, 2]] as const) for (let i = 0; i < n2; i++) model("env_dish_banhchung", gx, counter + i * 0.065, cz, i * 0.4);
        model("env_tet_banhchung_tray", -0.4, counter, cz - 0.08, 0.2);
        for (const gx of [0.58, 0.74]) {
          tube(0.13, 0.3, gx, counter, cz - 0.05, C.banana, { lie: true, rot: Math.PI / 2, tess: 10 });
          for (const t of [-0.1, -0.02]) tube(0.135, 0.012, gx, counter, cz - 0.05 + t, C.string, { lie: true, rot: Math.PI / 2, tess: 10 });
          tube(0.115, 0.012, gx, counter + 0.008, cz + 0.105, C.gio, { lie: true, rot: Math.PI / 2, tess: 10 });
        }
        cyl(0.3, 0.015, 0.17, counter, 1.12, C.white, { tess: 14 });
        for (let i = 0; i < 4; i++) {
          const x = 0.06 + i * 0.07, P = sub(x, counter + 0.07, 1.12, 1.15, -0.15);
          cyl(0.115, 0.016, 0, 0, 0, C.banana, { centre: true, tess: 12, pivot: P });
          cyl(0.104, 0.02, 0, 0, 0, C.gio, { centre: true, tess: 12, pivot: P, k: 1.15 });
        }
        model("env_la_dong", 1.08, counter, cz, 0.2); model("env_la_dong", 1.14, counter + 0.03, cz, -0.3);
        model("env_lat_bundle", 1.38, counter, cz + 0.05, 1.3);
        hang("env_tet_lantern_red", -1.45, 2.45, 1.2, 0, 0.5); hang("env_tet_lantern_red", 1.45, 2.45, 1.2, 0, 0.5);
        break;
      }
      case "denlong": {
        // lanterns hung high at the sides (none before the keeper's face), dimmed so their patterns show; toys and small
        // lanterns on the counter; star lanterns on sticks
        hang("env_tet_lantern_hex", -1.05, 2.3, 0.7, 0, 0.4);
        hang("env_tet_lantern_lotus", -0.62, 2.3, 0.7, 0, 0.4);
        hang("env_tet_lantern_red", 1.02, 2.4, 0.7, 0, 0.4);
        model("env_prize_mini_lantern", -0.85, 0.95, 0.45, 0.2, 1, null, 99, 0.6);
        model("env_prize_duck_plush", -0.4, 0.95, 0.42, -0.3);
        model("env_prize_mini_lantern", 0.15, 0.95, 0.5, -0.1, 1, null, 99, 0.6);
        model("env_prize_bear", 0.55, 0.95, 0.42, 0.25);
        model("env_prize_mini_lantern", 0.95, 0.95, 0.45, 0.35, 1, null, 99, 0.6);
        for (const [sx, sy] of [[-0.3, 1.5], [1.05, 1.3]] as const) {
          tube(0.025, sy - 0.25, sx, 0.95, 0.62, C.bamboo, { tess: 5 });
          cube(0.32, 0.32, 0.06, sx, sy, 0.62, C.yellow, Math.PI / 4, false, 0.7);
          cube(0.32, 0.32, 0.06, sx, sy, 0.62, C.red, 0, false, 0.62);
        }
        break;
      }
      case "denca": {
        // carp lanterns hung at the sides, two revolving lanterns on the counter, little carps on sticks for children
        carp(-1.0, 2.25, 0.72, 1, 1); carp(-0.5, 2.1, 0.72, 0.8, -1); carp(1.0, 2.25, 0.72, 1, -1);
        keoQuan(-0.72, 0.95, 0.45);
        keoQuan(0.85, 0.95, 0.45);
        for (const [x, y] of [[-0.3, 1.35], [0.45, 1.25]] as const) {
          tube(0.02, y - 0.95, x, 0.95, 0.6, C.bamboo, { tess: 5 });
          const P = sub(x, y + 0.06, 0.6, 0, x > 0 ? Math.PI : 0);
          ell(0.2, 0.1, 0.08, 0, 0, 0, C.red, { centre: true, glow: 0.5, pivot: P });
          box(0.08, 0.08, 0.01, -0.12, 0, 0, C.gold, { centre: true, rz: 0.5, glow: 0.45, pivot: P });
        }
        break;
      }
      case "tra": {
        // a teapot, cups of tea and glasses of sugarcane juice on the cart; two stools beside it
        ball(0.2, 0.16, 0.2, -0.45, 0.95, 0.22, C.white);
        tube(0.03, 0.12, -0.33, 1.0, 0.22, C.white, { tess: 6 });
        for (let i = 0; i < 3; i++) model("env_food_tea", -0.15 + i * 0.16, 0.95, 0.27);
        for (let i = 0; i < 2; i++) model("env_dish_sugarcane_juice", 0.4 + i * 0.15, 0.95, 0.27);
        for (const [sx, sz] of [[-1.35, 0.55], [1.35, 0.55]]) cube(0.3, 0.28, 0.3, sx, 0, sz, sx < 0 ? C.stool : C.red, 0.2);
        break;
      }
      case "nguqua": {
        if (v % 2 === 0) {
          // the south's five-fruit tray (cầu, dừa, đủ, xoài, sung) raised in the middle; half a watermelon, pomelos with
          // their leaves in a basket, mangoes, dragon fruit
          const P = sub(0, counter + 0.14, 1.0);
          cyl(0.1, 0.14, 0, counter, 1.0, C.gold, { tess: 10 });
          cyl(0.5, 0.03, 0, 0, 0, C.gold, { top: 1.15, tess: 16, pivot: P });
          model("env_food_coconut", -0.02, counter + 0.17, 0.9, 0.3);
          custard(0, 0.03, 0.03, P);
          papaya(-0.14, 0.03, 0.06, 0.9, P); mango(0.15, 0.03, 0.08, -0.6, P); mango(0.13, 0.03, -0.06, 0.3, P);
          figs(-0.13, 0.03, -0.08, P);
          for (let i = 0; i < 6; i++) leaf(Math.sin(i) * 0.21, 0.03, Math.cos(i) * 0.21, i + 1.2, 0.9, P);
          cutMelon(-1.15, counter, cz, 0.32);
          basket(-0.6, counter, cz, 0.36);
          pomelo(-0.66, counter + 0.05, cz - 0.04); pomelo(-0.52, counter + 0.05, cz + 0.05, 0.95); pomelo(-0.6, counter + 0.16, cz, 0.9);
          basket(0.62, counter, cz, 0.36, 0.06);
          for (let i = 0; i < 5; i++) mango(0.52 + (i % 3) * 0.1, counter + 0.04 + Math.floor(i / 3) * 0.06, cz - 0.05 + (i % 2) * 0.1, i * 0.7);
          for (let i = 0; i < 3; i++) dragon(1.08 + i * 0.13, counter, cz - 0.03 + (i % 2) * 0.08);
          for (let i = 0; i < 3; i++) ell(0.3, 0.27, 0.34, -1.1 + i * 1.1, 1.84, -1.08, C.watermelon);
        } else {
          // the north's five-fruit tray (a hand of bananas holding a pomelo, oranges, dragon fruit, chillies) raised in
          // the middle; a basket of oranges with leaves, coconuts, half a watermelon, a pile of dragon fruit
          const P = sub(0, counter + 0.14, 1.0);
          cyl(0.1, 0.14, 0, counter, 1.0, C.gold, { tess: 10 });
          cyl(0.52, 0.03, 0, 0, 0, C.gold, { top: 1.15, tess: 16, pivot: P });
          bananas(0, 0.03, -0.05, 0, 1.25, P);
          pomelo(0, 0.08, -0.02, 1.15, P);
          for (let i = 0; i < 5; i++) { const a = -1.3 + i * 0.65; orange(Math.sin(a) * 0.17, 0.03, Math.cos(a) * 0.15, 1, P); }
          dragon(-0.17, 0.03, -0.1, 0.9, P); dragon(0.17, 0.03, -0.1, 0.9, P);
          for (let i = 0; i < 3; i++) ell(0.02, 0.02, 0.08, -0.05 + i * 0.05, 0.11, 0.14, "#e0281e", { rx: 0.3, ry: (i - 1) * 0.3, pivot: P });
          basket(-1.12, counter, cz, 0.38);
          for (let i = 0; i < 7; i++) orange(-1.22 + (i % 3) * 0.1, counter + 0.05 + Math.floor(i / 3) * 0.06, cz - 0.05 + ((i * 2) % 3) * 0.05, 1);
          for (let i = 0; i < 2; i++) model("env_food_coconut", -0.62 + i * 0.17, counter + 0.05, cz, i);
          cutMelon(0.55, counter, cz, 0.3);
          basket(1.12, counter, cz, 0.38, 0.06);
          for (let i = 0; i < 4; i++) dragon(1.04 + (i % 2) * 0.15, counter + 0.04 + Math.floor(i / 2) * 0.08, cz - 0.04 + (i % 2) * 0.06, 0.95);
          for (const sx of [-1.0, 1.0]) bananas(sx, 1.84, -1.05, 0, 1.3);   // hands of bananas on the back shelf
        }
        break;
      }
      case "keobong": {
        // cotton candy stood in a rack, rice paper on a tray raised and tipped to the path
        cube(0.5, 0.12, 0.14, -0.3, 0.95, 0.25, C.bamboo);
        for (let i = 0; i < 5; i++) model("env_dish_cotton_candy", -0.5 + i * 0.1, 1.07, 0.25 + (i % 2) * 0.03, i);
        cyl(0.04, 0.2, 0.42, 0.95, 0.2, C.darkwood, { tess: 6 });
        const P = sub(0.42, 1.15, 0.2, 0.55);
        cyl(0.36, 0.02, 0, 0, 0, C.bamboo, { tess: 14, pivot: P });
        for (let i = 0; i < 3; i++) cyl(0.3 - i * 0.02, 0.008, (i - 1) * 0.015, 0.02 + i * 0.008, 0, C.cream, { tess: 14, pivot: P });
        for (let i = 0; i < 9; i++) box(0.02, 0.006, 0.012, Math.sin(i * 2.1) * 0.09, 0.046, Math.cos(i * 2.1) * 0.09, i % 2 ? C.orange : C.leaf, { ry: i, pivot: P });
        for (const [sx, sz] of [[-1.35, 0.55], [1.35, 0.55]]) cube(0.3, 0.28, 0.3, sx, 0, sz, sx < 0 ? C.stool : C.red, 0.2);
        break;
      }
      case "tohe": {
        // tò he: dough animals on sticks in a block of straw, lit warm by a bulb hung over them; a few lying ready
        const top = 0.86;
        cube(0.6, 0.16, 0.22, -0.1, top, 0.08, C.bamboo);
        swing(-0.1, 2.0, 0.08, 3, () => {
          cyl(0.006, 0.3, -0.1, 1.7, 0.08, C.ink, { tess: 4 });
          ell(0.08, 0.1, 0.08, -0.1, 1.62, 0.08, "#ffd27a", { glow: 1.0 });
        });
        for (let i = 0; i < 5; i++) {
          const x = -0.36 + i * 0.13, h = 0.34 + (i % 2) * 0.08;
          tube(0.012, h, x, top + 0.1, 0.12, C.bamboo, { tess: 4 });
          figure(x, top + 0.1 + h, 0.12, i, 0.15 * (i - 2));
        }
        for (let i = 0; i < 3; i++) {
          const x = -0.28 + i * 0.16, h = 0.24;
          tube(0.012, h, x, top + 0.1, 0.02, C.bamboo, { tess: 4 });
          figure(x, top + 0.1 + h, 0.02, i + 5, 0.3);
        }
        for (let i = 0; i < 4; i++) ball(0.07, 0.05, 0.12, 0.35 + i * 0.12, top, 0.12, [C.red, C.yellow, C.green, C.pink][i], { k: 1.3 });
        break;
      }
    }
  }
  endThing();

  // ---- the text: one texture, its cells laid out in shelves (the size of each in pixels its size on the stall)
  const meshes: Mesh[] = [];
  let mat: StandardMaterial | null = null;
  if (quads.length) {
    const W = 2048, H = 2048, list = [...cells].sort((a, b) => b[1].h - a[1].h);
    const rects = new Map<string, [number, number, number, number]>();
    for (let ppm = 600; ppm > 50; ppm *= 0.9) {
      rects.clear();
      let x = 0, y = 0, row = 0, ok = true;
      for (const [k, c] of list) {
        const w = Math.min(W, Math.ceil(c.w * ppm)), h = Math.ceil(c.h * ppm);
        if (x + w > W) { x = 0; y += row + 2; row = 0; }
        if (y + h > H) { ok = false; break; }
        rects.set(k, [x, y, w, h]); x += w + 2; row = Math.max(row, h);
      }
      if (ok) break;
    }
    const tex = new DynamicTexture("market_signs", { width: W, height: H }, scene, true);
    const g = tex.getContext() as unknown as CanvasRenderingContext2D;
    for (const [k, [x, y, w, h]] of rects) { g.save(); g.translate(x, y); cells.get(k)!.draw(g, w, h); g.restore(); }
    tex.update();
    const P: number[] = [], N: number[] = [], U: number[] = [], I: number[] = [], HG: number[] = [];
    for (const s of quads) {
      const r = rects.get(s.cell);
      if (!r) continue;
      const u0 = r[0] / W, u1 = (r[0] + r[2]) / W, vt = 1 - r[1] / H, vb = 1 - (r[1] + r[3]) / H;
      const base = P.length / 3, m = s.frame.m;
      for (const [x, y, u, vv] of [[-s.w / 2, -s.h / 2, u0, vb], [s.w / 2, -s.h / 2, u1, vb], [s.w / 2, s.h / 2, u1, vt], [-s.w / 2, s.h / 2, u0, vt]]) {
        P.push(x * m[0] + y * m[4] + m[12], x * m[1] + y * m[5] + m[13], x * m[2] + y * m[6] + m[14]);
        N.push(m[8], m[9], m[10]);
        U.push(u, vv);
        HG.push(...s.hang);
      }
      I.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
    const mesh = new Mesh("market_signs", scene);
    const vd = new VertexData();
    vd.positions = P; vd.normals = N; vd.uvs = U; vd.indices = I;
    vd.applyToMesh(mesh, false);
    mesh.setVerticesData("aHang", HG, false, 4);
    mat = new StandardMaterial("market_signs", scene);
    new HangPlugin(mat);
    mat.disableLighting = true; mat.diffuseColor = Color3.Black(); mat.specularColor = Color3.Black(); mat.emissiveTexture = tex; tex.level = 0.9;   // (emissiveColor adds to the texture: left black)
    mat.backFaceCulling = false;   // each quad seen from its front (a board, a wall or a twin quad behind it); no winding to get wrong
    mesh.material = mat; mesh.isPickable = false; mesh.freezeWorldMatrix();
    meshes.push(mesh);
    const glowLayer = scene.effectLayers.find((l) => l.getClassName() === "GlowLayer") as { addExcludedMesh(m: Mesh): void } | undefined;
    glowLayer?.addExcludedMesh(mesh);
  }
  // the hanging things: lit like the stage's kit (stage.ts), their glowing parts unlit in the glow layer
  const mats: StandardMaterial[] = [];
  for (const [g, lit] of [[hangBody, true], [hangGlow, false]] as const) {
    if (!g.i.length) continue;
    const m = new StandardMaterial(lit ? "market_hang" : "market_hang_glow", scene);
    if (lit) { m.diffuseColor = Color3.White(); m.specularColor = Color3.Black(); m.emissiveColor = new Color3(0.15, 0.16, 0.2); }
    else { m.disableLighting = true; m.emissiveColor = Color3.White(); }
    new HangPlugin(m);
    mats.push(m);
    const one = g.mesh(m.name, scene, m, ["aHang"]);
    one.isPickable = false; one.alwaysSelectAsActiveMesh = false; one.refreshBoundingInfo(); one.freezeWorldMatrix();
    if (lit) (scene.effectLayers.find((l) => l.getClassName() === "GlowLayer") as { addExcludedMesh(m: Mesh): void } | undefined)?.addExcludedMesh(one);
    meshes.push(one);
  }

  return {
    obstacles, keepers, stalls, meshes,
    /** Each stall's footprint as a rectangle (strollers.ts keeps clear of it). */
    footprints: places.map((p) => ({ x: p.x, z: p.z, yaw: p.yaw, x0: -p.foot.w, x1: p.foot.w, z0: -p.foot.b, z1: p.foot.f })),
    /** The bare ground under the stalls and in front of them (marketLayout grounds), as paths for the grass. */
    ground: grounds(places, nodes, ctx.width),
    dispose() {
      for (const m of meshes) m.dispose();
      if (mat) { mat.emissiveTexture?.dispose(); mat.dispose(); }
      for (const m of mats) m.dispose();
    },
  };
}

// ------------------------------------------------------------------------------------------------ text cells
const FONT = "Georgia, 'Times New Roman', serif";
/** Sets the font at `size`, or smaller when the widest of `words` would not fit in `max` (never squeezed narrower). */
const fitFont = (g: CanvasRenderingContext2D, words: string[], style: string, size: number, max: number) => {
  g.font = `${style} ${Math.round(size)}px ${FONT}`;
  const wide = Math.max(...words.map((t) => g.measureText(t).width));
  if (wide > max) g.font = `${style} ${Math.floor((size * max) / wide)}px ${FONT}`;
};
/** A stall's name: gold on red, a gold border. */
const drawName = (t: string) => (g: CanvasRenderingContext2D, w: number, h: number) => {
  g.fillStyle = "#9e2a22"; g.fillRect(0, 0, w, h);
  g.strokeStyle = "#e8b33d"; g.lineWidth = Math.max(2, h * 0.05); g.strokeRect(h * 0.05, h * 0.05, w - h * 0.1, h * 0.9);
  g.fillStyle = "#ffe08a"; fitFont(g, [t], "800", h * 0.62, w - h * 0.4); g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText(t, w / 2, h / 2 + h * 0.03, w - h * 0.4);
};
/** A pennant: the short name a word a line, on the stall's colour, a gold border and a notched foot. */
const drawPennant = (words: string[], bg: string) => (g: CanvasRenderingContext2D, w: number, h: number) => {
  g.clearRect(0, 0, w, h);
  g.fillStyle = bg;
  g.beginPath(); g.moveTo(0, 0); g.lineTo(w, 0); g.lineTo(w, h); g.lineTo(w / 2, h * 0.9); g.lineTo(0, h); g.closePath(); g.fill();
  g.fillStyle = "#e8b33d"; g.fillRect(0, 0, w, w * 0.08);
  g.fillStyle = "#ffe08a"; g.textAlign = "center"; g.textBaseline = "middle";
  const line = (h * 0.82) / words.length, size = Math.min(line * 0.62, w * 0.5);
  fitFont(g, words, "800", size, w * 0.9);
  words.forEach((t, i) => g.fillText(t, w / 2, w * 0.1 + line * (i + 0.5), w * 0.9));
};
/** A scroll of red paper (câu đối, a single word): big black brush strokes, a word a line, flecks of gold. */
const drawScroll = (words: string[]) => (g: CanvasRenderingContext2D, w: number, h: number) => {
  g.fillStyle = "#b3261e"; g.fillRect(0, 0, w, h);
  g.fillStyle = "rgba(240, 200, 90, 0.55)";
  for (let i = 0; i < 40; i++) g.fillRect(((i * 37) % 97) / 97 * w, ((i * 61) % 89) / 89 * h, w * 0.02, w * 0.02);
  g.strokeStyle = "#e8b33d"; g.lineWidth = Math.max(2, w * 0.03); g.strokeRect(w * 0.06, w * 0.06, w * 0.88, h - w * 0.12);
  g.fillStyle = "#16110e"; g.textAlign = "center"; g.textBaseline = "middle";
  const line = (h - w * 0.2) / words.length, size = Math.min(line * 0.8, w * 0.62);
  fitFont(g, words, "italic 900", size, w * 0.84);
  words.forEach((t, i) => g.fillText(t, w / 2, w * 0.1 + line * (i + 0.5), w * 0.86));
};
/** A sheet of red paper with one word written big. */
const drawSheet = (t: string) => (g: CanvasRenderingContext2D, w: number, h: number) => {
  g.fillStyle = "#c22a22"; g.fillRect(0, 0, w, h);
  g.fillStyle = "#16110e"; g.textAlign = "center"; g.textBaseline = "middle";
  fitFont(g, [t], "italic 900", h * 0.5, w * 0.86);
  g.fillText(t, w / 2, h / 2, w * 0.86);
};

// ------------------------------------------------------------------------------------------------ the stall's back
/**
 * The market stall's back wall (its tall planks) cut down to the height of its middle shelf: from behind it read as a
 * dark block. The planks are found as the parts of its geometry that stand tall and thin at the back; their tops come
 * down and they lighten a little (market.ts adds a rail, braces across the opening and the stall's name).
 */
function lowerBack(p: Model["parts"][number]): Model["parts"][number] {
  const TOP = 1.55, n = p.p.length / 3;
  const par = Int32Array.from({ length: n }, (_, i) => i);
  const find = (i: number) => { while (par[i] !== i) i = par[i] = par[par[i]]; return i; };
  const join = (a: number, b: number) => { par[find(b)] = find(a); };
  for (let t = 0; t < p.i.length; t += 3) { join(p.i[t], p.i[t + 1]); join(p.i[t], p.i[t + 2]); }
  const at = new Map<string, number>();
  for (let v = 0; v < n; v++) {
    const k = `${Math.round(p.p[v * 3] * 1000)},${Math.round(p.p[v * 3 + 1] * 1000)},${Math.round(p.p[v * 3 + 2] * 1000)}`;
    const o = at.get(k);
    if (o === undefined) at.set(k, v); else join(o, v);
  }
  const bb = new Map<number, number[]>();
  for (let v = 0; v < n; v++) {
    const r = find(v), b = bb.get(r) ?? [Infinity, Infinity, -Infinity, -Infinity];
    b[0] = Math.min(b[0], p.p[v * 3 + 1]); b[1] = Math.min(b[1], p.p[v * 3 + 2]); b[2] = Math.max(b[2], p.p[v * 3 + 1]); b[3] = Math.max(b[3], p.p[v * 3 + 2]);
    bb.set(r, b);
  }
  const plank = (r: number) => { const b = bb.get(r)!; return b[2] - b[0] > 2 && b[3] < -1.28 && b[3] - b[1] < 0.1; };
  const pos = p.p.slice(), c = p.c.slice();
  for (let v = 0; v < n; v++) {
    if (!plank(find(v))) continue;
    if (pos[v * 3 + 1] > TOP) pos[v * 3 + 1] = TOP;
    for (let j = 0; j < 3; j++) c[v * 4 + j] = Math.min(1, c[v * 4 + j] * 1.3);
  }
  return { ...p, p: pos, c };
}

// ------------------------------------------------------------------------------------------------ the string lights
type Piece = ReturnType<typeof bulbs>[number] & { glow?: boolean };
type Item = { pieces: Piece[]; top: [number, number, number]; wire: boolean; lantern: boolean };
const STRUNG = new Map<string, Item[]>();
/** A string of things on a wire (a kit model, its parts as given), as items: the wire (the piece running the whole
 *  way), and each thing on it: its pieces (of any part: the lit paper and the cap, ribs and tassel of a lantern), stacked
 *  under one spot on the wire, with the middle of its top (where it meets the wire); a lantern if it hangs 0.25 m or more. */
function strung(name: string, parts: Model["parts"]) {
  const key = `${name}|${parts.map((p) => p.c[0]).join()}`;
  let out = STRUNG.get(key);
  if (out) return out;
  const wire: Piece[] = [], cols: { x: number; z: number; pieces: Piece[]; lo: number; hi: number }[] = [];
  for (const part of parts) for (const b of bulbs(part)) {
    const piece: Piece = { ...b, glow: part.glow };
    let x0 = Infinity, x1 = -Infinity, lo = Infinity;
    for (let v = 0; v < b.p.length / 3; v++) { x0 = Math.min(x0, b.p[v * 3]); x1 = Math.max(x1, b.p[v * 3]); lo = Math.min(lo, b.p[v * 3 + 1]); }
    if (x1 - x0 > 0.5) { wire.push(piece); continue; }
    const cx = (x0 + x1) / 2;
    let col = cols.find((c) => Math.abs(c.x - cx) < 0.12);
    if (!col) cols.push(col = { x: cx, z: b.top[2], pieces: [], lo, hi: b.top[1] });
    col.pieces.push(piece); col.lo = Math.min(col.lo, lo); col.hi = Math.max(col.hi, b.top[1]);
  }
  out = [
    { pieces: wire, top: [0, 0, 0], wire: true, lantern: false },
    ...cols.map((c) => ({ pieces: c.pieces, top: [c.x, c.hi, c.z] as [number, number, number], wire: false, lantern: c.hi - c.lo >= 0.25 })),
  ];
  STRUNG.set(key, out);
  return out;
}
const BULBS = new WeakMap<object, { p: number[]; n: number[]; c: number[]; i: number[]; top: [number, number, number] }[]>();
/** A glowing part split into its pieces (the bulbs of a string of lights), each with the middle of its top. */
function bulbs(p: Model["parts"][number]) {
  let out = BULBS.get(p);
  if (out) return out;
  const n = p.p.length / 3, par = Int32Array.from({ length: n }, (_, i) => i);
  const find = (i: number) => { while (par[i] !== i) i = par[i] = par[par[i]]; return i; };
  for (let t = 0; t < p.i.length; t += 3) { par[find(p.i[t + 1])] = find(p.i[t]); par[find(p.i[t + 2])] = find(p.i[t]); }
  const at = new Map<string, number>();
  for (let v = 0; v < n; v++) {
    const k = `${Math.round(p.p[v * 3] * 1000)},${Math.round(p.p[v * 3 + 1] * 1000)},${Math.round(p.p[v * 3 + 2] * 1000)}`;
    const o = at.get(k);
    if (o === undefined) at.set(k, v); else par[find(v)] = find(o);
  }
  const groups = new Map<number, { p: number[]; n: number[]; c: number[]; i: number[]; top: [number, number, number]; map: Map<number, number> }>();
  for (let t = 0; t < p.i.length; t += 3) {
    const r = find(p.i[t]);
    let g = groups.get(r);
    if (!g) groups.set(r, g = { p: [], n: [], c: [], i: [], top: [0, -Infinity, 0], map: new Map() });
    for (const v of [p.i[t], p.i[t + 1], p.i[t + 2]]) {
      let k = g.map.get(v);
      if (k === undefined) {
        k = g.p.length / 3; g.map.set(v, k);
        g.p.push(p.p[v * 3], p.p[v * 3 + 1], p.p[v * 3 + 2]); g.n.push(p.n[v * 3], p.n[v * 3 + 1], p.n[v * 3 + 2]);
        g.c.push(p.c[v * 4], p.c[v * 4 + 1], p.c[v * 4 + 2], p.c[v * 4 + 3]);
      }
      g.i.push(k);
    }
  }
  out = [...groups.values()].map((g) => {
    let x = 0, z = 0, y = -Infinity;
    for (let v = 0; v < g.p.length / 3; v++) { x += g.p[v * 3]; z += g.p[v * 3 + 2]; y = Math.max(y, g.p[v * 3 + 1]); }
    const k = g.p.length / 3;
    return { p: g.p, n: g.n, c: g.c, i: g.i, top: [x / k, y, z / k] as [number, number, number] };
  });
  BULBS.set(p, out);
  return out;
}
