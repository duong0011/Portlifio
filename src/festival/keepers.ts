// Someone minds each festival stall: a rigged character from the riverside's rigs (rig.ts, as the fair's keepers) stands
// behind the counter, idles, now and then serves (the vendors' Serve clip) and turns to the player coming up. Drawn by
// the festival's GPU crowd (crowd.ts: baked clips, one draw call per character), so a market full of keepers costs
// next to nothing on the CPU.
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Scene } from "@babylonjs/core/scene";
import type { RigAsset } from "../world/rig.ts";
import type { Crowd } from "./crowd.ts";

/** A keeper: who (a rig id, else whoever is left), where they stand and the way they face (yaw 0: +z). */
export interface KeeperSpot {
  who: string; x: number; z: number; yaw: number;
  /** Stands in the open (beside a stand), so blocks the way itself; one inside a stall has none: a circle within the
   *  stall's own would push a player who reaches it through the stall to its far side. */
  open?: boolean;
  /** Plays only this clip where they are and never turns (the scholar writing at his desk: SitWrite). */
  clip?: string;
}

/** The keepers at their spots, in `crowd` (added here; the caller builds the crowd once everyone is in it). */
export function createKeepers(scene: Scene, rigs: ReadonlyMap<string, RigAsset>, spots: KeeperSpot[], obstacles: { x: number; z: number; r: number }[], crowd: Crowd,
  player: { readonly state: { x: number; z: number } } | null = null) {
  const anyone = [...rigs.keys()].filter((k) => !/player|kid|calligrapher/.test(k));
  const keepers = spots.flatMap((s, i) => {
    const who = rigs.has(s.who) ? s.who : anyone[i % Math.max(1, anyone.length)];
    const id = who ? crowd.add(who, s.clip ? [s.clip] : ["Serve", "Talk"]) : -1;
    if (id < 0) return [];
    if (s.open) obstacles.push({ x: s.x, z: s.z, r: 0.3 });
    const serve = crowd.has(id, "Serve") ? "Serve" : crowd.has(id, "Talk") ? "Talk" : null;
    return [{ s, id, serve, yaw: s.yaw, want: s.yaw, spin: 0, t: i * 1.37, w: 0, next: 4 + (i * 2.3) % 6 }];
  });
  const at = new Vector3();
  const tick = () => {
    const dt = Math.min(0.1, scene.getEngine().getDeltaTime() / 1000);   // the frame's time (in step with the display)
    // the player (else, with none, where the camera looks)
    if (player) { const p = player.state; at.set(p.x, 0, p.z); }
    else { const cam = scene.activeCamera as { target?: Vector3 } | null; if (cam?.target) at.copyFrom(cam.target); }
    for (const k of keepers) {
      if (k.s.clip) { k.t += dt; crowd.set(k.id, k.s.x, 0, k.s.z, k.s.yaw, 1, { clip: k.s.clip, t: k.t }, null, 0); continue; }
      // turn toward the player within a few metres in front (no further round than a quarter turn off the counter; one
      // behind the counter is let be, so the clamp never flips from one side to the other)
      const dx = at.x - k.s.x, dz = at.z - k.s.z, d = Math.hypot(dx, dz);
      let want = k.s.yaw;
      let off = Math.atan2(dx, dz) - k.s.yaw; off = Math.atan2(Math.sin(off), Math.cos(off));
      if (d < 5 && d > 0.3 && Math.abs(off) < 2.0) want = k.s.yaw + Math.max(-1.2, Math.min(1.2, off));
      // eased: the aim follows smoothly, the turn speeds up and slows down (at most 2.5 rad/s), no snap
      k.want += (want - k.want) * Math.min(1, dt * 4);
      let dy = k.want - k.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      const spin = Math.max(-2.5, Math.min(2.5, dy * 4));
      k.spin += (spin - k.spin) * Math.min(1, dt * 8);
      k.yaw += k.spin * dt;
      // every few seconds a turn of serving (or talking), eased in and out
      k.t += dt; k.next -= dt;
      const serving = k.serve && k.next < 0 && k.next > -3.2;
      if (k.next < -3.2) k.next = 5 + Math.random() * 6;
      k.w += ((serving ? 1 : 0) - k.w) * Math.min(1, dt * 3);
      crowd.set(k.id, k.s.x, 0, k.s.z, k.yaw, 1, { clip: "Idle", t: k.t }, k.serve ? { clip: k.serve, t: k.t } : null, k.w);
    }
  };
  scene.onBeforeRenderObservable.add(tick);
  return {
    /** Stops them (the crowd that draws them is the caller's to dispose). */
    dispose() {
      scene.onBeforeRenderObservable.removeCallback(tick);
    },
  };
}
