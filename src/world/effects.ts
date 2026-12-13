// Particle effects from the Particles Library, played by babylon-unity-particles.
// Each role has one psId slot. They are empty on purpose: Duong picks the effects himself.
// To add one:
//   1. Export it:  PP_API_KEY_FILE=<key file> node node_modules/babylon-unity-particles/tools/export-effects.mjs --out public/assets/effects <psId>
//   2. Put the psId in the slot below.
// An empty slot plays nothing.

import type { Scene } from "@babylonjs/core/scene";
import type { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { RoomName } from "./world";

export const EFFECTS = {
  pickup: "",     // one-shot, where an item is picked up
  confetti: "",   // one-shot, when the build ships
  fireflies: "",  // loop in the field at dusk
  dust: "",       // loop in the studio (dust in the lamp light)
  hologram: "",   // loop above the arcade prize counter
};
type Role = keyof typeof EFFECTS;

const LOOPS: Record<RoomName, { role: Role; at: [number, number, number] }[]> = {
  studio: [{ role: "dust", at: [-0.4, 1.2, -1.8] }],
  arcade: [{ role: "hologram", at: [3.8, 1.4, -0.8] }],
  field: [{ role: "fireflies", at: [0, 0.8, -8] }],
};

const url = (id: string) => `assets/effects/${id}.json`;

async function load(role: Role, scene: Scene, autoplay: boolean) {
  const id = EFFECTS[role];
  if (!id) return null;
  const { loadUnityEffect } = await import("babylon-unity-particles");   // only downloaded when a slot is set
  try { return await loadUnityEffect(url(id), scene, { autoplay }); }
  catch (e) { console.warn(`effect ${role} (${id})`, e); return null; }
}

/** One-shot at a world position; disposed when finished. */
export async function playEffect(role: Role, scene: Scene, at: Vector3) {
  const fx = await load(role, scene, true);
  if (!fx?.root) return;
  fx.root.position.copyFrom(at);
  const obs = scene.onBeforeRenderObservable.add(() => {
    if (fx.finished) { scene.onBeforeRenderObservable.remove(obs); fx.dispose(); }
  });
}

/** Ambient loops of a room; they go away with the scene. */
export function startLoop(room: RoomName, scene: Scene) {
  for (const { role, at } of LOOPS[room]) {
    void load(role, scene, true).then((fx) => fx?.root?.position.set(...at));
  }
}
