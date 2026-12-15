// People strolling the festival's dirt paths: they walk the path graph (layout.ts pathGraph, the hub rounded about Cây
// Nêu), each in a lane on its right of the path at its own pace, a few in pairs side by side; passing a stall
// (market.ts) some step over to its counter, stand looking a few seconds (a pair chats) and walk on. Drawn by the
// festival's GPU crowd (crowd.ts), their feet in step with their pace (the Walk clip's stride). They never block the
// player (no obstacle circles); they keep clear of the obstacles (circles), of the stalls' and props' footprints
// (rectangles), of each other (passing to the side) and of the player; one stuck for a while turns back.
import type { Scene } from "@babylonjs/core/scene";
import type { RigAsset } from "../world/rig.ts";
import type { Crowd } from "./crowd.ts";
import type { XZ } from "./layout.ts";
import type { Stall } from "./market.ts";
import { BROWSE_SPREAD } from "./marketLayout.ts";

type Obstacle = { x: number; z: number; r: number };
/** What stands on the ground as a rectangle: at (x, z) turned by yaw (its +z to (sin yaw, cos yaw)), from x0 to x1 and
 *  z0 to z1 in its own frame (a stall's footprint, a kit prop's bounds). */
export type Footprint = { x: number; z: number; yaw: number; x0: number; x1: number; z0: number; z1: number };
/** A walker's body, as a circle round its middle (m). */
export const BODY = 0.35;

// ------------------------------------------------------------------------------------------------ the walks
/** The strollers' paths (pathGraph's nodes): the ring, the hub's cross paths and its axis south of the gate; the
 *  promenade, the pier, the footbridge and the paths by the gate are left out (the riverside's crowd walks the
 *  promenade; the gate is where the camera starts). Cây Nêu stands on node H: the hub is walked round it (Hs, Hw, He,
 *  Hn, 4 m out). Half widths: the ring 2, the axis 2.5, the cross paths 1.5, the paths into the side zones 1.25. */
const EDGES: [string, string, number][] = [
  ["RS", "Hs", 2.5], ["Hs", "Hw", 1.5], ["Hs", "He", 1.5], ["Hw", "Hn", 1.5], ["He", "Hn", 1.5], ["Hw", "XW", 1.5], ["He", "XE", 1.5],
  ["RS", "W1", 2], ["W1", "W2", 2], ["W2", "W3", 2], ["W3", "XW", 2], ["XW", "RW", 2], ["XW", "W", 1.5], ["RW", "W", 1.25],
  ["RS", "E1", 2], ["E1", "E2", 2], ["E2", "E3", 2], ["E3", "XE", 2], ["XE", "RE", 2], ["XE", "E", 1.5], ["RE", "E", 1.25],
];
/** Who strolls (rig ids): alone, and in pairs walking side by side. */
const SINGLES = ["woman_dress", "man_tshirt", "woman_jacket", "man_hoodie", "office_man", "grandpa", "hijab_woman", "worker", "teen_girl", "grandma", "couple_woman", "kid_boy", "man_tshirt", "woman_jacket", "office_man", "couple_man"];
const PAIRS: [string, string][] = [["couple_man", "couple_woman"], ["grandpa", "grandma"], ["woman_dress", "kid_girl"], ["man_tshirt", "kid_boy"], ["teen_girl", "woman_jacket"], ["office_man", "hijab_woman"]];
const PAIR_GAP = 0.34;   // each of a pair this far either side of their middle
const LOOK = 1.0;        // the point walked toward: this far ahead along the lane (rounds the corners)

type Edge = { a: XZ; b: XZ; len: number; d: XZ; hw: number; ends: [number, number]; stalls: { stall: Stall; s: number; slots: (Agent | null)[] }[] };
type Member = { model: string; id: number; scale: number; stride: number; dur: number; phase: number; t: number; talking: boolean };
type Agent = {
  /** lane: its own; laneT: the one it is going to (round someone); laneNow: where it is on the way there. */
  members: Member[]; lane: number; laneT: number; laneNow: number; pace: number; speed: number;
  edge: number; fwd: boolean; s: number; next: { edge: number; fwd: boolean };
  /** Its place, velocity, facing and turn rate; the point it walks toward (eased). */
  x: number; z: number; vx: number; vz: number; yaw: number; spin: number;
  /** The way the pair stands side by side (the walking way; at a stall, along its front), eased. */
  form: number; gx: number; gz: number; still: number;
  /** Where it was a while ago, and when (the stuck watchdog). */
  /** The stuck watchdog: where it was when the 2 s began, and how far it has got from there since. */
  wd: { x: number; z: number; t: number; far: number };
  state: "walk" | "approach" | "browse";
  visit: { e: Edge["stalls"][number]; slot: number; to: XZ; face: number; until: number } | null;
  passed: Set<Stall>;
};

/** The strollers, in `crowd` (added here; the caller builds the crowd once everyone is in it). */
export function createStrollers(scene: Scene, rigs: ReadonlyMap<string, RigAsset>, nodes: Record<string, XZ>, stalls: Stall[], allObstacles: Obstacle[], crowd: Crowd,
  player: { readonly state: { x: number; z: number } } | null = null, allFootprints: Footprint[] = []) {
  // ---- the graph
  let seed = 11;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  const H = nodes.H, at = (to: XZ, r: number): XZ => { const l = Math.hypot(to[0] - H[0], to[1] - H[1]); return [H[0] + ((to[0] - H[0]) / l) * r, H[1] + ((to[1] - H[1]) / l) * r]; };
  const N: Record<string, XZ> = { ...nodes, Hs: at(nodes.RS, 4), Hw: at(nodes.XW, 4), He: at(nodes.XE, 4), Hn: [H[0], H[1] - 4] };
  const names = new Map<string, number>();
  const id = (k: string) => { if (!names.has(k)) names.set(k, names.size); return names.get(k)!; };
  const edges: Edge[] = EDGES.filter(([a, b]) => N[a] && N[b]).map(([a, b, hw]) => {
    const A = N[a], B = N[b], len = Math.hypot(B[0] - A[0], B[1] - A[1]);
    return { a: A, b: B, len, d: [(B[0] - A[0]) / len, (B[1] - A[1]) / len], hw, ends: [id(a), id(b)], stalls: [] };
  });
  // the footprints near the walks (with their sines), and the circles not inside one (a stall's own row of circles:
  // its rectangle is exact)
  const segD = (p: XZ, e: Edge) => { const t = Math.max(0, Math.min(e.len, (p[0] - e.a[0]) * e.d[0] + (p[1] - e.a[1]) * e.d[1])); return Math.hypot(p[0] - e.a[0] - e.d[0] * t, p[1] - e.a[1] - e.d[1] * t); };
  const footprints = allFootprints.map((f) => ({ ...f, c: Math.cos(f.yaw), s: Math.sin(f.yaw), r: Math.hypot(Math.max(-f.x0, f.x1), Math.max(-f.z0, f.z1)) }))
    .filter((f) => edges.some((e) => segD([f.x, f.z], e) < e.hw + f.r + 1.5));
  const local = (f: (typeof footprints)[number], px: number, pz: number): XZ => { const dx = px - f.x, dz = pz - f.z; return [dx * f.c - dz * f.s, dx * f.s + dz * f.c]; };
  const world = (f: (typeof footprints)[number], lx: number, lz: number): XZ => [f.x + lx * f.c + lz * f.s, f.z - lx * f.s + lz * f.c];
  /** p pushed out of footprint f grown by r, along its nearest face (p itself when outside). */
  const outOf = (f: (typeof footprints)[number], px: number, pz: number, r: number): XZ | null => {
    const [lx, lz] = local(f, px, pz);
    const dx0 = lx - (f.x0 - r), dx1 = f.x1 + r - lx, dz0 = lz - (f.z0 - r), dz1 = f.z1 + r - lz;
    if (dx0 <= 0 || dx1 <= 0 || dz0 <= 0 || dz1 <= 0) return null;
    const m = Math.min(dx0, dx1, dz0, dz1);
    return m === dx0 ? world(f, f.x0 - r, lz) : m === dx1 ? world(f, f.x1 + r, lz) : m === dz0 ? world(f, lx, f.z0 - r) : world(f, lx, f.z1 + r);
  };
  const obstacles = allObstacles.filter((o) => !footprints.some((f) => { const [lx, lz] = local(f, o.x, o.z); return lx > f.x0 && lx < f.x1 && lz > f.z0 && lz < f.z1; }));
  const adj = new Map<number, number[]>();
  edges.forEach((e, i) => { for (const n of e.ends) adj.set(n, [...(adj.get(n) ?? []), i]); });
  // each stall on the edge its front is on (two browse spots along the path, a pair takes both)
  for (const st of stalls) {
    let best: { e: Edge; s: number; dist: number } | null = null;
    for (const e of edges) {
      const px = st.front[0] - e.a[0], pz = st.front[1] - e.a[1], s = px * e.d[0] + pz * e.d[1];
      if (s < 0.5 || s > e.len - 0.5) continue;
      const dist = Math.abs(px * e.d[1] - pz * e.d[0]);
      if (dist < e.hw + 0.6 && (!best || dist < best.dist)) best = { e, s, dist };
    }
    if (best) best.e.stalls.push({ stall: st, s: best.s, slots: [null, null] });
  }

  // ---- the people
  const agents: Agent[] = [];
  const member = (model: string, small: boolean): Member | null => {
    const id = crowd.add(model, ["Walk", "Talk"]);
    if (id < 0 || !crowd.has(id, "Walk")) return null;
    const meta = crowd.meta(id).clips.Walk;
    return { model, id, scale: small ? 1 : 0.96 + rnd() * 0.08, stride: meta.stride ?? meta.speed ?? 1, dur: meta.frames / meta.fps, phase: rnd(), t: rnd() * 10, talking: false };
  };
  const natural = (m: Member) => (rigs.get(m.model)!.meta.clips.Walk.speed ?? 1.1) * m.scale;
  // spread them along the walks (by length), facing either way, apart from each other
  const total = edges.reduce((n, e) => n + e.len, 0);
  const place = (ms: Member[]) => {
    if (!ms.length) return;
    const pair = ms.length > 1;
    for (let tries = 0; tries < 40; tries++) {
      let u = rnd() * total, ei = 0;
      while (u > edges[ei].len && ei < edges.length - 1) u -= edges[ei].len, ei++;
      const e = edges[ei], fwd = rnd() < 0.5, s = Math.min(e.len - 0.1, u);
      const p = point(ei, fwd, s, 0);
      if (agents.some((o) => Math.hypot(o.x - p[0], o.z - p[1]) < 4) && tries < 39) continue;
      const pace = Math.min(...ms.map(natural)) * (0.85 + rnd() * 0.2);
      const lane = Math.min(pair ? 0.6 + rnd() * 0.25 : 0.35 + rnd() * 0.5, e.hw - (pair ? 0.75 : 0.75));
      const a: Agent = {
        members: ms, lane, laneT: lane, laneNow: lane, pace, speed: pace, edge: ei, fwd, s, next: { edge: ei, fwd },
        x: 0, z: 0, vx: 0, vz: 0, yaw: 0, spin: 0, form: 0, gx: 0, gz: 0, still: 0, state: "walk", visit: null, passed: new Set(), wd: { x: 0, z: 0, t: 0, far: 0 },
      };
      a.next = choose(a);
      const q = point(ei, fwd, s, lane), g = point(ei, fwd, Math.min(e.len, s + LOOK), lane);
      const d = dir(ei, fwd);
      a.x = q[0]; a.z = q[1]; a.gx = g[0]; a.gz = g[1]; a.vx = d[0] * pace; a.vz = d[1] * pace; a.yaw = a.form = Math.atan2(d[0], d[1]);
      agents.push(a);
      return;
    }
  };
  /** The edge's direction as walked. */
  function dir(ei: number, fwd: boolean): XZ { const d = edges[ei].d; return fwd ? d : [-d[0], -d[1]]; }
  /** The point s metres along edge ei as walked, `lane` to the walker's right. */
  function point(ei: number, fwd: boolean, s: number, lane: number): XZ {
    const e = edges[ei], d = dir(ei, fwd), o = fwd ? e.a : e.b;
    return [o[0] + d[0] * s + d[1] * lane, o[1] + d[1] * s - d[0] * lane];
  }
  /** Where to go from the end of the current edge: any other edge there (rather those with stalls), back if none. */
  function choose(a: Agent): { edge: number; fwd: boolean } {
    const end = edges[a.edge].ends[a.fwd ? 1 : 0];
    const out = (adj.get(end) ?? []).filter((i) => i !== a.edge);
    if (!out.length) return { edge: a.edge, fwd: !a.fwd };
    // (rather on than back: a hairpin onto a path at a sharp angle only now and then)
    const din = dir(a.edge, a.fwd);
    const w = out.map((i) => {
      const o = dir(i, edges[i].ends[0] === end), c = din[0] * o[0] + din[1] * o[1];
      return (1 + edges[i].stalls.length * 0.8) * (c < -0.5 ? 0.08 : 1);
    });
    let u = rnd() * w.reduce((x, y) => x + y, 0), k = 0;
    while (u > w[k] && k < out.length - 1) u -= w[k], k++;
    return { edge: out[k], fwd: edges[out[k]].ends[0] === end };
  }
  for (const m of SINGLES) { const x = member(m, m.startsWith("kid")); if (x) place([x]); }
  for (const [p, q] of PAIRS) { const x = member(p, p.startsWith("kid")), y = member(q, q.startsWith("kid")); place([x, y].filter((v): v is Member => !!v)); }

  // ---- each frame: steering by velocity, everything eased (no pops): the point walked toward (along the lane, or the
  // browse spot) is low-passed; the walker's velocity eases toward that way at the pace wanted (a bounded
  // acceleration), bent away from the obstacles, the other walkers and the player; the facing follows the velocity
  // with a bounded turn rate; the feet step with the actual speed (each member's clip time runs on, whatever the state)
  let stuck = 0;   // times one was found stuck (for tests and the dev console)
  let now = 0;   // ms, on the frames' clock (the engine's frame time: in step with the display, as the walkers move)
  const ahead = (a: Agent, by: number): XZ => {
    const e = edges[a.edge], s = a.s + by;
    if (s <= e.len) return point(a.edge, a.fwd, s, a.laneNow);
    return point(a.next.edge, a.next.fwd, Math.min(edges[a.next.edge].len, s - e.len), a.laneNow);
  };
  const ppl: XZ = [0, 0];
  const wrap = (x: number) => Math.atan2(Math.sin(x), Math.cos(x));
  const half = (a: Agent) => (a.members.length > 1 ? PAIR_GAP + 0.25 : 0.25);   // how wide a walker (group) is, either side
  const tick = () => {
    const dt = Math.min(0.1, scene.getEngine().getDeltaTime() / 1000);
    now += dt * 1000;
    const P = player?.state ?? null;
    for (const a of agents) {
      const e = edges[a.edge], ed = dir(a.edge, a.fwd);
      // its frame for the others: the way it is going (at a node or turning in, not the edge's)
      const d: XZ = a.speed > 0.25 ? [a.vx / a.speed, a.vz / a.speed] : ed, right: XZ = [d[1], -d[0]];
      let want = a.pace;
      if (a.state === "walk") {
        // who is in the way ahead: the slower or the standing in this lane (go round them: another lane), the player
        // (step aside), the same pace ahead (keep a distance behind)
        let dodge: number | null = null;
        const lim = e.hw - 0.35 - half(a);
        /** Someone at (ox, oz), ow wide either side, moving (ovx, ovz). */
        const consider = (ox: number, oz: number, ow: number, ovx: number, ovz: number, standing: boolean) => {
          const rx = ox - a.x, rz = oz - a.z, f = rx * d[0] + rz * d[1], lat = rx * right[0] + rz * right[1];
          if (f < -0.3 || f > 3.2) return;
          const sep = half(a) + ow + 0.35;
          if (Math.abs(lat) >= sep) return;
          const ovf = ovx * d[0] + ovz * d[1];   // their speed along this walker's way
          // never closing in on one just ahead going this way (nor on one standing at a stall, nor the player): at most
          // their speed (two walkers stopped face to face would wait for each other: they go round instead)
          if (f > 0 && f < half(a) + ow + 0.45 && Math.abs(lat) < half(a) + ow + 0.1 && (ovf > 0.1 || standing)) want = Math.min(want, Math.max(0, ovf));
          // this way at this pace or quicker: keep a distance behind
          if (ovf > a.pace * 0.9) { if (f > 0 && f < 1.6) want = Math.min(want, ovf * (f < 1.1 ? 0.6 : 0.95)); return; }
          // slower, standing or coming the other way: round them, to whichever side has room (rather the right)
          const olane = a.laneNow + lat, r1 = olane + sep, l1 = olane - sep;
          // (one coming the other way: keep right; anyone else: pass on the side already free, so the choice holds)
          const [p1, p2] = ovf < -0.1 || lat < 0 ? [r1, l1] : [l1, r1];
          const pick = Math.abs(p1) <= lim ? p1 : Math.abs(p2) <= lim ? p2 : null;
          if (pick === null) { if (f > 0 && ovf > 0) want = Math.min(want, Math.max(ovf, 0.3)); return; }
          if (dodge === null || Math.abs(pick - a.lane) > Math.abs(dodge - a.lane)) dodge = pick;
        };
        for (const o of agents) if (o !== a) consider(o.x, o.z, half(o), o.vx, o.vz, o.state === "browse");
        if (P) consider(P.x, P.z, 0.55, 0, 0, true);
        // (and the posts, pots and lamps standing on the way: round them in good time)
        for (const o of obstacles) if (Math.abs(o.x - a.x) < 3.4 && Math.abs(o.z - a.z) < 3.4) consider(o.x, o.z, o.r, 0, 0, false);
        a.laneT = dodge ?? a.lane;
        // a stall coming up on this edge: now and then turn in to it
        for (const st of e.stalls) {
          const ss = a.fwd ? st.s : e.len - st.s;
          if (a.passed.has(st.stall) || ss - a.s > 3.2 || ss - a.s < 1.4) continue;
          a.passed.add(st.stall);
          if (rnd() > 0.45) continue;
          const pair = a.members.length > 1;
          const free = pair ? (st.slots[0] || st.slots[1] ? -1 : 0) : st.slots[0] ? (st.slots[1] ? -1 : 1) : st.slots[1] ? 0 : rnd() < 0.5 ? 0 : 1;
          if (free < 0) continue;
          if (pair) st.slots[0] = st.slots[1] = a; else st.slots[free] = a;
          const off = pair ? 0 : free ? BROWSE_SPREAD : -BROWSE_SPREAD, f = st.stall.front, al = st.stall.along;
          const to: XZ = [f[0] + al[0] * off, f[1] + al[1] * off], k = st.stall.keeper;
          a.visit = { e: st, slot: free, to, face: Math.atan2(k[0] - to[0], k[1] - to[1]), until: 0 };
          a.state = "approach";
          break;
        }
      }
      a.laneNow += Math.max(-0.6 * dt, Math.min(0.6 * dt, a.laneT - a.laneNow));
      // where to: along the lane, or to the browse spot; there, a look of a few seconds facing the keeper
      let goal: XZ;
      if (a.state === "browse") {
        want = 0;
        goal = a.visit!.to;
        if (now > a.visit!.until) {
          const v = a.visit!;
          v.e.slots[0] === a && (v.e.slots[0] = null); v.e.slots[1] === a && (v.e.slots[1] = null);
          a.s = Math.min(e.len, (a.fwd ? v.e.s : e.len - v.e.s) + 0.4);
          a.visit = null; a.state = "walk";
          for (const m of a.members) m.talking = false;
        }
      } else if (a.state === "approach") {
        goal = a.visit!.to;
        const dd = Math.hypot(goal[0] - a.x, goal[1] - a.z);
        want = Math.min(a.pace * 0.8, dd * 1.2 + 0.05);
        if (dd < 0.08 && a.speed < 0.2) {
          a.state = "browse"; a.visit!.until = now + 4000 + rnd() * 4000;
          if (a.members.length > 1) a.members[Math.floor(rnd() * 2)].talking = true;
        }
      } else {
        goal = ahead(a, LOOK);
        // keep the lane point moving on as they go (s: how far along, from the walker's own progress)
        const along = (a.x - (a.fwd ? e.a : e.b)[0]) * ed[0] + (a.z - (a.fwd ? e.a : e.b)[1]) * ed[1];
        a.s = Math.max(a.s, Math.min(along, e.len + 0.5));
        // (round a corner the lane point on the next edge can sit level with the walker: keep it ahead regardless)
        if (Math.hypot(goal[0] - a.x, goal[1] - a.z) < LOOK * 0.7) a.s += a.pace * dt;
        if (a.s >= e.len) { a.s -= e.len; a.edge = a.next.edge; a.fwd = a.next.fwd; a.next = choose(a); a.passed.clear(); }
      }
      // a goal inside a footprint (a lane past a stall's corner) is moved out of it first
      for (const f of footprints) {
        if (Math.abs(goal[0] - f.x) > f.r + 1 || Math.abs(goal[1] - f.z) > f.r + 1) continue;
        const o = outOf(f, goal[0], goal[1], BODY + (a.state === "walk" ? 0.1 : 0));
        if (o) goal = o;
      }
      // the goal eased (a lane's corner, a new lane, a stall turned into: no jump in the way walked)
      const kg = a.state === "walk" ? Math.min(1, dt * 5) : 1;
      a.gx += (goal[0] - a.gx) * kg; a.gz += (goal[1] - a.gz) * kg;
      let wx = a.gx - a.x, wz = a.gz - a.z;
      const wl = Math.hypot(wx, wz);
      if (wl > 1e-4) { wx /= wl; wz /= wl; } else { wx = 0; wz = 0; }
      // bent away from what is close: obstacles, the other walkers, the player (within 0.8 m)
      if (a.state !== "browse") {
        const pad = a.state === "approach" ? 0.15 : 0.28 + (a.members.length > 1 ? PAIR_GAP : 0);
        let px = 0, pz = 0;
        for (const o of obstacles) {
          const ox = a.x - o.x, oz = a.z - o.z, r = o.r + pad + 0.45;
          if (Math.abs(ox) > r || Math.abs(oz) > r) continue;
          const dd = Math.hypot(ox, oz);
          if (dd < r && dd > 1e-4) {
            const k = ((r - dd) / 0.45) * 1.2;
            // a walker is turned aside (one dead ahead pushed straight back would stand there)
            if (a.state === "walk") { const lat = ox * right[0] + oz * right[1], sg = lat < -0.02 ? -1 : 1; px += (right[0] * sg * 0.8 + (ox / dd) * 0.4) * k; pz += (right[1] * sg * 0.8 + (oz / dd) * 0.4) * k; }
            else { px += (ox / dd) * k; pz += (oz / dd) * k; }
          }
        }
        const br = BODY + (a.state === "walk" && a.members.length > 1 ? PAIR_GAP : 0);
        for (const f of footprints) {
          if (Math.abs(a.x - f.x) > f.r + 1.2 || Math.abs(a.z - f.z) > f.r + 1.2) continue;
          const [lx, lz] = local(f, a.x, a.z), cx = Math.max(f.x0, Math.min(f.x1, lx)), cz = Math.max(f.z0, Math.min(f.z1, lz));
          const dd = Math.hypot(lx - cx, lz - cz), reach = br + (a.state === "walk" ? 0.5 : 0.15);
          if (dd >= reach || dd < 1e-4) continue;
          const k = ((reach - dd) / reach) * 2.0, ux = (lx - cx) / dd, uz = (lz - cz) / dd;
          px += (ux * f.c + uz * f.s) * k; pz += (-ux * f.s + uz * f.c) * k;
        }
        // the other walkers: each person kept about 0.6 m from anyone else's (middle to middle 0.85); a walker is
        // pushed only sideways (never back: two pushing each other back would stand still), so they pass
        const ca0 = Math.cos(a.form), sa0 = Math.sin(a.form);
        let sx = 0, sz = 0;   // (people: a velocity of their own, not bent into the way walked, so no one is stopped by it)
        for (const o of agents) {
          if (o === a || Math.abs(a.x - o.x) > 2.2 || Math.abs(a.z - o.z) > 2.2) continue;
          const cb = Math.cos(o.form), sb = Math.sin(o.form);
          let best = 9, bx = 0, bz = 0;
          for (let i = 0; i < a.members.length; i++) for (let j = 0; j < o.members.length; j++) {
            const oa = a.members.length > 1 ? (i ? PAIR_GAP : -PAIR_GAP) : 0, ob = o.members.length > 1 ? (j ? PAIR_GAP : -PAIR_GAP) : 0;
            const dx = a.x + ca0 * oa - (o.x + cb * ob), dz = a.z - sa0 * oa - (o.z - sb * ob), dd = Math.hypot(dx, dz);
            if (dd < best) { best = dd; bx = dx; bz = dz; }
          }
          const r = 0.85;
          if (best >= r) continue;
          const k = ((r - best) / r) * (o.state === "browse" ? 2.2 : 1.8);
          if (a.state === "walk") {
            const lat = bx * right[0] + bz * right[1], sg = Math.abs(lat) > 0.05 ? Math.sign(lat) : agents.indexOf(a) < agents.indexOf(o) ? 1 : -1;
            sx += right[0] * sg * k; sz += right[1] * sg * k;
          } else if (best > 1e-4) {
            sx += (bx / best) * k; sz += (bz / best) * k;
            // (one in the way of a walker turning in: step to the right of them, not into them)
            if (bx * d[0] + bz * d[1] < 0) { sx += right[0] * k * 0.8; sz += right[1] * k * 0.8; }
          }
        }
        if (P) {
          const ox = a.x - P.x, oz = a.z - P.z, r = 0.8 + half(a), dd = Math.hypot(ox, oz);
          if (dd < r && dd > 1e-4) { const k = ((r - dd) / r) * 2.5; sx += (ox / dd) * k; sz += (oz / dd) * k; if (dd < r * 0.7) want = Math.min(want, a.pace * 0.5); }
        }
        wx += px; wz += pz;
        const l2 = Math.hypot(wx, wz);
        if (l2 > 1) { wx /= l2; wz /= l2; }
        const sl = Math.hypot(sx, sz);
        if (sl > 1) { sx /= sl; sz /= sl; }
        ppl[0] = sx * 0.7; ppl[1] = sz * 0.7;
      } else { ppl[0] = 0; ppl[1] = 0; }
      // the velocity eased toward that (and the step aside from people), its change bounded (no stutter in the feet)
      let tx = wx * want + ppl[0], tz = wz * want + ppl[1];
      const tl = Math.hypot(tx, tz), top = a.pace * 1.15;
      if (tl > top) { tx *= top / tl; tz *= top / tl; }
      const ax = tx - a.vx, az = tz - a.vz, al = Math.hypot(ax, az), amax = 1.6 * dt;
      if (al > amax) { a.vx += (ax / al) * amax; a.vz += (az / al) * amax; } else { a.vx = tx; a.vz = tz; }
      a.x += a.vx * dt; a.z += a.vz * dt;
      a.speed = Math.hypot(a.vx, a.vz);
    }
    // nobody walks into anybody: people of different groups at least 0.5 m apart, middle to middle (each of two too
    // close moved half the shortfall, half of it a frame; a last resort, the steering above keeps them apart)
    for (let i = 0; i < agents.length; i++) for (let j = i + 1; j < agents.length; j++) {
      const a = agents[i], o = agents[j];
      if (Math.abs(a.x - o.x) > 1.4 || Math.abs(a.z - o.z) > 1.4) continue;
      const ca = Math.cos(a.form), sa = Math.sin(a.form), cb = Math.cos(o.form), sb = Math.sin(o.form);
      for (let p = 0; p < a.members.length; p++) for (let q = 0; q < o.members.length; q++) {
        const oa = a.members.length > 1 ? (p ? PAIR_GAP : -PAIR_GAP) : 0, ob = o.members.length > 1 ? (q ? PAIR_GAP : -PAIR_GAP) : 0;
        const dx = a.x + ca * oa - (o.x + cb * ob), dz = a.z - sa * oa - (o.z - sb * ob), dd = Math.hypot(dx, dz);
        if (dd >= 0.5) continue;
        const ux = dd > 1e-4 ? dx / dd : 1, uz = dd > 1e-4 ? dz / dd : 0, k = (0.5 - dd) * 0.5 * 0.5;
        // a browser stands its ground (the walker goes round)
        const wa = a.state === "browse" ? 0 : o.state === "browse" ? 2 : 1, wo = 2 - wa;
        a.x += ux * k * wa; a.z += uz * k * wa; o.x -= ux * k * wo; o.z -= uz * k * wo;
      }
    }
    for (const a of agents) {
      const e = edges[a.edge];
      // facing: the way walked (when walking), the keeper (when looking at a stall); the turn eased and bounded
      const face = a.state === "browse" || (a.state === "approach" && a.speed < 0.25) ? a.visit!.face : a.speed > 0.15 ? Math.atan2(a.vx, a.vz) : a.yaw;
      const spin = Math.max(-3, Math.min(3, wrap(face - a.yaw) * 5));
      a.spin += (spin - a.spin) * Math.min(1, dt * 10);
      a.yaw = wrap(a.yaw + a.spin * dt);
      // a pair walks side by side, and turning in to a stall falls in side by side along its front (where it will stand)
      const form = a.state === "walk" ? a.yaw : a.visit!.face, fd = wrap(form - a.form);
      a.form = wrap(a.form + Math.sign(fd) * Math.min(Math.abs(fd), dt * 2.5));
      // never inside an obstacle (a last resort: the bending above keeps them out)
      const hard = a.state === "approach" || a.state === "browse" ? 0.12 : 0.2;
      for (const o of obstacles) {
        const ox = a.x - o.x, oz = a.z - o.z, r = o.r + hard;
        if (Math.abs(ox) > r || Math.abs(oz) > r) continue;
        const dd = Math.hypot(ox, oz);
        if (dd < r && dd > 1e-4) { a.x = o.x + (ox / dd) * r; a.z = o.z + (oz / dd) * r; }
      }
      // and never into a footprint: each member's body out of every one (pushing the group)
      const cy = Math.cos(a.form), sy = Math.sin(a.form);
      for (const f of footprints) {
        if (Math.abs(a.x - f.x) > f.r + 1.2 || Math.abs(a.z - f.z) > f.r + 1.2) continue;
        for (let j = 0; j < a.members.length; j++) {
          const off = a.members.length > 1 ? (j ? PAIR_GAP : -PAIR_GAP) : 0, mx = a.x + cy * off, mz = a.z - sy * off;
          const o = outOf(f, mx, mz, BODY);
          if (o) { a.x += o[0] - mx; a.z += o[1] - mz; }
        }
      }
      // stuck (hardly moved in 2 s while walking): turn back, in its own lane
      if (a.state !== "walk") a.wd = { x: a.x, z: a.z, t: now, far: 0 };
      else if ((a.wd.far = Math.max(a.wd.far, Math.hypot(a.x - a.wd.x, a.z - a.wd.z))), now - a.wd.t > 2000) {
        if (a.wd.far < 0.2) {
          stuck++;
          a.fwd = !a.fwd; a.s = Math.max(0, e.len - a.s); a.next = choose(a); a.laneT = a.lane; a.passed.clear();
        }
        a.wd = { x: a.x, z: a.z, t: now, far: 0 };
      }
      // pose: walking (feet in step with the speed) blended with standing (idle, or talking)
      const ca = Math.cos(a.form), sa = Math.sin(a.form), still = Math.max(0, Math.min(1, 1 - a.speed / Math.max(0.3, a.pace * 0.5)));
      a.still += (still - a.still) * Math.min(1, dt * 6);
      a.members.forEach((m, j) => {
        const off = a.members.length > 1 ? (j ? PAIR_GAP : -PAIR_GAP) : 0;
        m.phase = (m.phase + (dt * a.speed) / (m.stride * m.scale)) % 1;
        m.t += dt;
        crowd.set(m.id, a.x + ca * off, 0, a.z - sa * off, a.yaw, m.scale, { clip: "Walk", t: m.phase * m.dur }, { clip: m.talking ? "Talk" : "Idle", t: m.t }, a.still);
      });
    }
  };
  scene.onBeforeRenderObservable.add(tick);
  return {
    agents, footprints,
    /** How many times one got stuck and turned back. */
    get stuck() { return stuck; },
    /** Where everyone is (for tests and the dev console). */
    positions: () => agents.flatMap((a) => a.members.map((m, j) => {
      const off = a.members.length > 1 ? (j ? PAIR_GAP : -PAIR_GAP) : 0;
      return { model: m.model, x: a.x + Math.cos(a.form) * off, z: a.z - Math.sin(a.form) * off, state: a.state };
    })),
    /** Stops them (the crowd that draws them is the caller's to dispose). */
    dispose() {
      scene.onBeforeRenderObservable.removeCallback(tick);
    },
  };
}
export type Strollers = ReturnType<typeof createStrollers>;
