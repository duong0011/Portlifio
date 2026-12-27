// The boats on the river: wooden sampans rowed up and down it past the promenade and the pier, their hulls lofted here
// (planked, an eye painted on each side of the bow), their loads from the kit and from simple shapes: one with a bamboo
// roof, one full of Tết flowers, one of fruit. A rower stands at the stern of each (crowd.ts) and pushes two oars (rowing.ts).
// They keep two lanes, one for each way, each at one pace, so no boat ever meets another; the lanes draw together past the
// pier's head and the lanterns set on the water there (festival.ts), and the near one comes in toward the promenade
// elsewhere. Each kind of boat is one mesh drawn with thin instances (one more for its lantern), the oars one mesh; only the
// boats in view are drawn. Their waterlines, wakes and the reflections of their lanterns are the water's (riverWater.ts).
import type { Scene } from "@babylonjs/core/scene";
import type { GlowLayer } from "@babylonjs/core/Layers/glowLayer";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Frustum } from "@babylonjs/core/Maths/math.frustum";
import { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import "@babylonjs/core/Meshes/thinInstanceMesh";
import { CreateBoxVertexData } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreateCylinderVertexData } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreateSphereVertexData } from "@babylonjs/core/Meshes/Builders/sphereBuilder";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Crowd } from "../festival/crowd.ts";
import { Geo } from "./riverside";
import { inWater, OAR, oarDir, POST, ROWER, STROKE, withRowing } from "./rowing";
import type { Rigs } from "./rig";
import type { Kit } from "./kit";

type RGBA = [number, number, number, number];
/** A display colour, as the kits' vertex colours are. */
const paint = (hex: string, k = 1): RGBA => {
  const v = parseInt(hex.slice(1), 16);
  return [((v >> 16) / 255) * k, (((v >> 8) & 255) / 255) * k, ((v & 255) / 255) * k, 1];
};

/** The hull (m): bow at +z, its waterline at y 0. */
const HULL = { half: 3.3, beam: 0.74, keel: -0.24, side: 0.4, bow: 0.5, stern: 0.34, floor: 0.08 };
/** How much lower than HULL's own waterline a loaded boat sits. */
const DRAFT = 0.05;
/** The two lanes: `dir` 1 goes to +x. Every boat on a lane goes at its pace, `gap` m from the next. */
const REACH = 168, PER_LANE = 6, GAP = (2 * REACH) / PER_LANE;
const LANES = [{ dir: 1, speed: 0.85, from: 4 }, { dir: -1, speed: 0.7, from: -14 }] as const;
/** Past the pier (|x| < PIER_FROM) the lanes keep to these distances off the far waterline; clear of it, the near lane
 *  comes `IN` m nearer to the promenade. */
const NARROW = [4.5, 2.0], PIER_FROM = 11, PIER_TO = 30, IN = 6.2;
/** Drawn within this distance of the camera (m); past it a boat is a few pixels in the fog. */
const FAR = 120;
const ROWERS = ["worker", "woman_jacket"];
const KINDS = ["roof", "flowers", "fruit"] as const;
/** Where each boat's lantern hangs (z; its reflection on the water is riverWater.ts's). */
const LAMP_Z = 2.45;

const smooth = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const halfBeam = (u: number) => 0.07 + (HULL.beam - 0.07) * Math.pow(1 - Math.pow(Math.abs(u), 2.5), 0.8);
const keelY = (u: number) => HULL.keel + 0.5 * Math.pow(Math.abs(u), 3.2);
const rimY = (u: number) => HULL.side + (u > 0 ? HULL.bow : HULL.stern) * Math.pow(Math.abs(u), 2.8);
/** The skin at station u (−1 stern … 1 bow), t from the keel (0) to the rim (1), on side s: (x, y, z). */
const skin = (u: number, t: number, s: number, inset = 0): [number, number, number] =>
  [s * Math.max(0.01, halfBeam(u) * Math.pow(Math.sin((t * Math.PI) / 2), 0.62) - inset), keelY(u) + (rimY(u) - keelY(u)) * Math.pow(t, 1.35), u * (HULL.half - inset)];

function hull(g: Geo) {
  const NU = 22, STRAKES = 6;
  const quad = (a: number[], b: number[], c: number[], d: number[], out: Vector3, col: RGBA) => {
    // flat-shaded: each plank its own tone, its normal turned to `out`
    const n = Vector3.Cross(new Vector3(c[0] - a[0], c[1] - a[1], c[2] - a[2]), new Vector3(d[0] - b[0], d[1] - b[1], d[2] - b[2])).normalize();
    if (Vector3.Dot(n, out) < 0) n.scaleInPlace(-1);
    const o = g.p.length / 3;
    for (const q of [a, b, c, d]) { g.p.push(q[0], q[1], q[2]); g.n.push(n.x, n.y, n.z); g.c.push(...col); }
    g.i.push(o, o + 1, o + 2, o, o + 2, o + 3);
  };
  for (const s of [-1, 1]) for (let i = 0; i < NU; i++) {
    const u0 = -1 + (2 * i) / NU, u1 = -1 + (2 * (i + 1)) / NU;
    for (let k = 0; k < STRAKES; k++) {
      const t0 = k / STRAKES, t1 = (k + 1) / STRAKES, tone = 0.82 + 0.1 * ((k * 7 + 3) % 4) + 0.05 * ((i >> 2) % 2);
      const top = k === STRAKES - 1;   // the top strake painted red
      quad(skin(u0, t0, s), skin(u1, t0, s), skin(u1, t1, s), skin(u0, t1, s), new Vector3(s, 0, 0), paint(top ? "#a8382a" : "#7d5232", top ? 1 : tone));
      if (t1 > 0.35) quad(skin(u0, t0, s, 0.05), skin(u1, t0, s, 0.05), skin(u1, t1, s, 0.05), skin(u0, t1, s, 0.05), new Vector3(-s, 0.4, 0), paint("#6a4429", tone));
    }
    // the rim: a pale board over the two skins
    const a = skin(u0, 1, s), b = skin(u1, 1, s), c = skin(u1, 1, s, 0.11), d = skin(u0, 1, s, 0.11);
    for (const q of [a, b, c, d]) q[1] += 0.015;
    a[0] += s * 0.03; b[0] += s * 0.03;
    quad(a, b, c, d, Vector3.Up(), paint("#b98a55"));
  }
  // the floor, boards across, and the decks fore and aft
  const board = (z: number, y: number, d: number, tone: number) => {
    const u = z / HULL.half, t = Math.pow(Math.max(0.02, (y - keelY(u)) / (rimY(u) - keelY(u))), 1 / 1.35);
    const w = Math.abs(skin(u, Math.min(1, t), 1, 0.05)[0]) * 2;
    if (w > 0.1) g.shape(CreateBoxVertexData({ width: w, height: 0.04, depth: d }), Matrix.Translation(0, y, z), paint("#94683f", tone));
  };
  for (let z = -1.6; z <= 2.0; z += 0.3) board(z, HULL.floor, 0.28, 0.85 + 0.12 * (Math.round(z * 10) % 2 ? 1 : 0));
  for (let z = -2.75; z <= -1.75; z += 0.2) board(z, ROWER.y - 0.02, 0.18, 0.95 + 0.1 * (Math.round(z * 5) % 2 ? 1 : 0));
  for (let z = 2.2; z <= 2.9; z += 0.2) board(z, 0.4, 0.18, 0.95 + 0.1 * (Math.round(z * 5) % 2 ? 1 : 0));
  // the eyes that look out for the river: a white almond and a black pupil on each side of the bow
  const ball = CreateSphereVertexData({ diameter: 1, segments: 6 });
  for (const s of [-1, 1]) {
    const e = skin(0.74, 0.74, s), f = skin(0.8, 0.74, s), yaw = Math.atan2(f[0] - e[0], f[2] - e[2]);
    const at = (w: number, h: number, d: number, dz: number) => Matrix.Scaling(d, h, w).multiply(Matrix.Translation(0, 0, dz)).multiply(Matrix.RotationY(yaw)).multiply(Matrix.Translation(e[0], e[1], e[2]));
    g.shape(ball, at(0.36, 0.17, 0.05, 0), paint("#f3ead6"));
    g.shape(ball, at(0.13, 0.13, 0.08, 0.02), paint("#1b1512"));
  }
}

/** A bamboo roof over the middle: a barrel of matting on hoops. */
function roof(g: Geo) {
  const N = 14, R = 0.7, z0 = -1.15, z1 = 1.05, lift = 0.36, H = 0.95;
  const at = (k: number, r: number): [number, number] => { const a = Math.PI * (k / N); return [Math.cos(a) * r, lift + Math.sin(a) * (H - (R - r))]; };
  const BANDS = 8;
  for (let b = 0; b < BANDS; b++) for (let k = 0; k < N; k++) {
    const za = z0 + ((z1 - z0) * b) / BANDS, zb = z0 + ((z1 - z0) * (b + 1)) / BANDS, col = paint("#c39a5c", 0.8 + 0.2 * ((b + k) % 2) + 0.06 * (b % 3));
    for (const [r, s] of [[R, 1], [R - 0.05, -1]] as const) {
      const [xa, ya] = at(k, r), [xb, yb] = at(k + 1, r), n = new Vector3((xa + xb) / 2, (ya + yb) / 2 - lift, 0).normalize().scale(s), o = g.p.length / 3;
      for (const q of [[xa, ya, za], [xb, yb, za], [xb, yb, zb], [xa, ya, zb]]) { g.p.push(...q); g.n.push(n.x, n.y, n.z); g.c.push(...(s > 0 ? col : paint("#6e5231"))); }
      g.i.push(o, o + 1, o + 2, o, o + 2, o + 3);
    }
  }
  // the hoops, one at each mouth and one round the middle
  for (const z of [z0, (z0 + z1) / 2, z1]) for (let k = 0; k < N; k++) {
    const [xa, ya] = at(k, R + 0.02), [xb, yb] = at(k + 1, R + 0.02), l = Math.hypot(xb - xa, yb - ya);
    g.shape(CreateBoxVertexData({ width: l + 0.02, height: 0.045, depth: 0.07 }), Matrix.RotationZ(Math.atan2(yb - ya, xb - xa)).multiply(Matrix.Translation((xa + xb) / 2, (ya + yb) / 2, z)), paint("#7a5a30"));
  }
}

/** A boat as the water sees it: its place and heading, and the swirl its blades leave on each side (`along` the boat from
 *  its middle, `across` from its keel line, its radius and how strong it is, 0…1). */
export interface BoatMark { x: number; z: number; dx: number; dz: number; along: number; across: number; r: number; swirl: number }
export interface BoatWater { setBoats(list: BoatMark[]): void; boats: number }

/** Puts the boats on the river: `farZ` its far waterline, `water` told each frame where the nearest ones are. */
export function createBoats(scene: Scene, kit: Kit, rigs: Rigs, water: BoatWater, farZ: (x: number) => number) {
  const owned: { dispose(): void }[] = [];
  const glow = scene.effectLayers.find((l) => l.getClassName() === "GlowLayer") as GlowLayer | undefined;
  // "crowd…": the field's light paints no grain on what moves (fieldLight.ts), it would swim over it
  const wood = new StandardMaterial("crowd_boats", scene);
  wood.diffuseColor = Color3.White(); wood.specularColor = Color3.Black(); wood.emissiveColor = new Color3(0.15, 0.16, 0.2); wood.backFaceCulling = false;
  const light = new StandardMaterial("boats_glow", scene);
  light.disableLighting = true; light.emissiveColor = Color3.White();
  owned.push(wood, light);

  // ------------------------------------------------------------ the three kinds
  const lantern = kit.get("env_tet_lantern_red"), stick = CreateCylinderVertexData({ diameter: 1, height: 1, tessellation: 8 }), ball = CreateSphereVertexData({ diameter: 1, segments: 6 });
  const rod = (g: Geo, d: number, a: Vector3, b: Vector3, col: RGBA) => {
    const v = b.subtract(a), l = v.length(), q = Quaternion.Identity();
    Quaternion.FromUnitVectorsToRef(Vector3.Up(), v.scale(1 / l), q);
    g.shape(stick, Matrix.Compose(new Vector3(d, l, d), q, a.add(b).scale(0.5)), col);
  };
  const boatOf = (kind: (typeof KINDS)[number]) => {
    const g = new Geo(), lit = new Geo();
    const put = (name: string, x: number, y: number, z: number, scale = 1, yaw = 0) => {
      const m = kit.get(name);
      if (!m) { console.error(`boats: the kit has no ${name}`); return; }
      const at = Matrix.Scaling(scale, scale, scale).multiply(Matrix.RotationY(yaw)).multiply(Matrix.Translation(x, y, z));
      for (const part of m.parts) (part.glow ? lit : g).add(part, at);
    };
    hull(g);
    // the oars' posts, lashed to the hull's sides
    for (const s of [-1, 1]) {
      rod(g, 0.055, new Vector3(s * 0.57, 0.3, POST.z), new Vector3(s * POST.x, POST.y + 0.05, POST.z), paint("#6e4a2c"));
      rod(g, 0.085, new Vector3(s * (POST.x - 0.004), POST.y - 0.05, POST.z), new Vector3(s * POST.x, POST.y + 0.01, POST.z), paint("#c9a86a"));
    }
    const F = HULL.floor + 0.02;
    // the lantern on a bent pole at the bow
    rod(g, 0.05, new Vector3(0, 0.4, 2.62), new Vector3(0, 1.55, 2.6), paint("#8a6a3a"));
    rod(g, 0.04, new Vector3(0, 1.54, 2.62), new Vector3(0, 1.68, LAMP_Z - 0.06), paint("#8a6a3a"));
    if (lantern) put("env_tet_lantern_red", 0, 1.66, LAMP_Z - 0.04, 0.75);
    if (kind === "roof") {
      roof(g);
      put("env_pot_kumquat_axis", 0, F, 1.62, 0.85);
      put("env_flower_cluster_a", -0.3, F, -1.45, 1.2); put("env_flower_cluster_c", 0.3, F, -1.45, 1.2, 1);
    } else if (kind === "flowers") {
      [["env_pot_mai_small", 0.28, 1.65], ["env_pot_dao_small", -0.27, 1.2], ["env_pot_mai_small", -0.3, 0.1], ["env_pot_dao_small", 0.3, -0.45]].forEach(([n, x, z], k) => put(n as string, x as number, F, z as number, 1.35, k * 1.9));
      ([[-0.3, 1.85], [0.34, 0.95], [0.3, 0.35], [-0.34, 0.65], [-0.32, -0.55], [0.05, -0.95], [-0.3, -1.3], [0.36, -1.25]] as const).forEach(([x, z], k) => put(`env_flower_cluster_${"abc"[k % 3]}`, x, F, z, 1.45, k * 2.1));
    } else {
      // round baskets heaped with fruit, watermelons rolling between them
      const heap = (x: number, z: number, r: number, hex: string, d: number) => {
        g.shape(CreateCylinderVertexData({ diameterTop: r * 2, diameterBottom: r * 1.5, height: 0.24, tessellation: 14 }), Matrix.Translation(x, F + 0.12, z), paint("#a97d42"));
        g.shape(CreateCylinderVertexData({ diameter: r * 2.08, height: 0.04, tessellation: 14 }), Matrix.Translation(x, F + 0.23, z), paint("#7a5426"));
        for (const [n, rr, y] of [[7, r * 0.68, 0.27], [4, r * 0.34, 0.27 + d * 0.62], [1, 0, 0.27 + d * 1.15]] as const) for (let k = 0; k < n; k++) {
          const a = (k / n) * Math.PI * 2 + n;
          g.shape(ball, Matrix.Scaling(d, d, d).multiply(Matrix.Translation(x + Math.cos(a) * rr, F + y, z + Math.sin(a) * rr)), paint(hex, 0.9 + 0.12 * (k % 3)));
        }
      };
      heap(0.3, 1.45, 0.27, "#e8862a", 0.16); heap(-0.3, 1.05, 0.3, "#c9cf4a", 0.2); heap(0.32, 0.5, 0.3, "#d6306e", 0.17); heap(-0.32, 0.1, 0.29, "#f0b030", 0.16); heap(0.3, -0.5, 0.3, "#e8862a", 0.16);
      for (const [x, z] of [[-0.35, -0.55], [-0.12, -0.9], [0.24, -1.15], [-0.36, -1.2], [-0.02, 1.8]] as const) g.shape(ball, Matrix.Scaling(0.3, 0.29, 0.36).multiply(Matrix.RotationY(x * 5)).multiply(Matrix.Translation(x, F + 0.15, z)), paint("#3f7a34"));
    }
    return { g, lit };
  };

  // ------------------------------------------------------------ the fleet
  const rowers = ROWERS.filter((r) => rigs.has(r));
  if (rowers.length !== ROWERS.length) console.error(`boats: no rig for ${ROWERS.filter((r) => !rigs.has(r)).join(", ")}`);
  const crowd = new Crowd(scene, new Map(rowers.map((r) => [r, withRowing(rigs.get(r)!)])), "crowd_boat_people", FAR);
  const boats = LANES.flatMap((lane, l) => Array.from({ length: PER_LANE }, (_, k) => {
    const who = rowers.length ? rowers[(k + l) % rowers.length] : null;
    // spaced along the lane, each a little off its even place
    return { lane, l, x0: lane.from + k * GAP + 7 * Math.sin(k * 2.4 + l), kind: (k + l) % KINDS.length, phase: k * 1.9 + l * 0.8, who, person: who ? crowd.add(who, ["Row"]) : -1 };
  }));
  crowd.build();

  type Batch = { mesh: Mesh; buf: Float32Array; n: number };
  const batch = (g: Geo, name: string, mat: StandardMaterial, max: number): Batch => {
    const mesh = g.mesh(name, scene, mat), buf = new Float32Array(max * 16);   // (always "active": its instances are culled below)
    mesh.thinInstanceSetBuffer("matrix", buf, 16, false);
    mesh.thinInstanceCount = 0; mesh.isVisible = false;
    if (mat === wood) glow?.addExcludedMesh(mesh);
    owned.push(mesh);
    return { mesh, buf, n: 0 };
  };
  const kinds = KINDS.map((kind, i) => {
    const { g, lit } = boatOf(kind), n = boats.filter((b) => b.kind === i).length;
    return { body: batch(g, `riverside_boats_${kind}`, wood, n), lit: lit.i.length ? batch(lit, `riverside_boats_glow_${kind}`, light, n) : null };
  });
  // the oar, its post at the origin: the handle back along −z, the blade out along +z (thin along y, wide along x)
  const oarGeo = new Geo();
  rod(oarGeo, 0.045, new Vector3(0, 0, -OAR.grip - 0.1), new Vector3(0, 0, OAR.blade - 0.1), paint("#c08d52"));
  oarGeo.shape(CreateBoxVertexData({ width: 0.17, height: 0.03, depth: 0.5 }), Matrix.Translation(0, 0, OAR.blade), paint("#b27d48"));
  oarGeo.shape(CreateBoxVertexData({ width: 0.174, height: 0.034, depth: 0.09 }), Matrix.Translation(0, 0, OAR.blade - 0.17), paint("#a8382a"));
  const oars = batch(oarGeo, "riverside_boats_oars", wood, boats.length * 2);
  const all = [oars, ...kinds.flatMap((k) => (k.lit ? [k.body, k.lit] : [k.body]))];

  // ------------------------------------------------------------ where they are
  const laneZ = (l: number, x: number) => farZ(x) + NARROW[l] + (l === 0 ? IN : 1.6) * smooth(PIER_FROM, PIER_TO, Math.abs(x));
  const planes = Frustum.GetPlanes(Matrix.Identity()), c = new Vector3(), m = new Matrix(), o = new Matrix(), dir = new Vector3(), side = new Vector3(), up = new Vector3();
  let time = 0;
  const near: (BoatMark & { d: number })[] = [];
  const tick = () => {
    time += Math.min(0.1, scene.getEngine().getDeltaTime() / 1000);
    const cam = scene.activeCamera;
    if (!cam) return;
    Frustum.GetPlanesToRef(cam.getTransformationMatrix(), planes);
    const eye = cam.globalPosition;
    for (const b of all) b.n = 0;
    near.length = 0;
    for (const b of boats) {
      const { dir: way, speed } = b.lane, s = b.x0 + way * speed * time;
      const x = ((((s + REACH) % (2 * REACH)) + 2 * REACH) % (2 * REACH)) - REACH, z = laneZ(b.l, x);
      // along the lane's own curve, rocking a little; small at the lane's two ends, so none appears all at once
      const yaw = Math.atan2(way, way * (laneZ(b.l, x + 0.5) - laneZ(b.l, x - 0.5))), stroke = ((time / STROKE) * 2 * Math.PI + b.phase) % (2 * Math.PI);
      const grown = Math.max(0.001, smooth(0, 6, REACH - Math.abs(x)));
      const y = 0.025 * Math.sin(time * 1.1 + b.phase) - DRAFT;
      Matrix.RotationYawPitchRollToRef(yaw, 0.014 * Math.sin(time * 0.9 + b.phase * 2) + 0.01 * Math.sin(stroke), 0.015 * Math.sin(time * 0.75 + b.phase), m);
      if (grown < 1) m.scaleToRef(grown, m);
      m.setRowFromFloats(3, x, y, z, 1);
      // the rower on the tilted deck, set by their hands' height (the crowd stands them upright), so the grips stay true
      if (b.person >= 0) {
        Vector3.TransformCoordinatesFromFloatsToRef(0, ROWER.y + 1, ROWER.z, m, c);
        crowd.set(b.person, c.x, c.y - grown, c.z, yaw, grown, { clip: "Row", t: (stroke / (2 * Math.PI)) * STROKE }, null, 0);
      }
      c.set(x, 0.8, z);
      const d = Vector3.Distance(c, eye);
      if (d > FAR) continue;
      // the swirl round the blades while they pull; let go at the stroke's end, it is left behind, widens and fades
      const pull = inWater(stroke), gone = Math.max(0, (stroke / Math.PI - 1) * 0.5 * STROKE);
      oarDir(Math.min(stroke, Math.PI), 1, dir);
      const wet = Math.min(OAR.blade + 0.2, (POST.y - DRAFT) / -dir.y);   // along the oar, where it goes through the surface
      near.push({
        x, z, dx: Math.sin(yaw), dz: Math.cos(yaw), d, along: POST.z + dir.z * wet - speed * gone, across: POST.x + dir.x * wet,
        r: 0.1 + 0.3 * gone, swirl: b.who ? (gone > 0 ? Math.max(0, 1 - gone / 1.2) : pull) : 0,
      });
      let inside = true;
      for (let p = 0; p < 6 && inside; p++) inside = planes[p].dotCoordinate(c) > -4;
      if (!inside) continue;
      const k = kinds[b.kind];
      for (const q of k.lit ? [k.body, k.lit] : [k.body]) m.copyToArray(q.buf, q.n++ * 16);
      if (!b.who) continue;
      // the oars turn about their posts, the blade's flat across the pull
      for (const s of [-1, 1]) {
        oarDir(stroke, s, dir);
        up.set(0, 0, 1).subtractInPlace(dir.scaleToRef(dir.z, side)).normalize();
        Vector3.CrossToRef(up, dir, side);
        Matrix.FromValuesToRef(side.x, side.y, side.z, 0, up.x, up.y, up.z, 0, dir.x, dir.y, dir.z, 0, s * POST.x, POST.y, POST.z, 1, o);
        o.multiplyToRef(m, o);
        o.copyToArray(oars.buf, oars.n++ * 16);
      }
    }
    for (const b of all) {
      b.mesh.thinInstanceCount = b.n; b.mesh.isVisible = b.n > 0;
      if (b.n) b.mesh.thinInstanceBufferUpdated("matrix");
    }
    near.sort((a, b) => a.d - b.d);
    water.setBoats(near.slice(0, water.boats));
  };
  // before the crowd's own tick, which packs the rowers in view
  scene.onBeforeRenderObservable.add(tick, undefined, true);
  if (import.meta.env.DEV) (window as unknown as { __boats: unknown }).__boats = { boats, near, laneZ, time: () => time, skip: (s: number) => { time += s; } };
  return { dispose() { scene.onBeforeRenderObservable.removeCallback(tick); crowd.dispose(); water.setBoats([]); for (const x of owned) x.dispose(); } };
}
