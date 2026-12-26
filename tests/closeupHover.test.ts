// Hover motion in a room (src/world/closeup.ts): Duong (kind "person") and the chair under his node stay put, a pick-up
// still lifts. Runs on Babylon's NullEngine; bundled first, since node cannot strip closeup.ts's parameter properties.
import { test } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";

const load = async () => {
  const src = new URL("../src/world/closeup.ts", import.meta.url).pathname;
  const out = await build({
    stdin: {
      contents: `export { CloseUp } from ${JSON.stringify(src)};
        export { NullEngine } from "@babylonjs/core/Engines/nullEngine";
        export { Scene } from "@babylonjs/core/scene";
        export { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
        export { TransformNode } from "@babylonjs/core/Meshes/transformNode";
        export { Vector3 } from "@babylonjs/core/Maths/math.vector";`,
      resolveDir: new URL("..", import.meta.url).pathname,
    },
    bundle: true, write: false, format: "esm", platform: "node", logLevel: "error",
  });
  return import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].contents).toString("base64"));
};

test("hover: Duong and his chair do not move, a pick-up lifts", async () => {
  Object.assign(globalThis, { matchMedia: () => ({ matches: false }), addEventListener: () => {} });
  const { CloseUp, NullEngine, Scene, ArcRotateCamera, TransformNode, Vector3 } = await load();
  const engine = new NullEngine();
  const scene = new Scene(engine);
  const cam = new ArcRotateCamera("cam", 0, 1, 5, Vector3.Zero(), scene);
  const spots = new Map(["duong", "phone"].map((id) => [id, { node: new TransformNode("hs_" + id, scene), meshes: [] }]));
  const chair = new TransformNode("chair", scene);
  chair.parent = spots.get("duong")!.node; chair.position.set(0, 0.5, 0.2);
  const canvas = Object.assign(new EventTarget(), { clientWidth: 800, clientHeight: 600 });
  const close = new CloseUp(scene, cam, canvas, spots, (id: string) => (id === "duong" ? "person" : "pick"),
    { freeRect: () => ({ left: 0, top: 0, width: 800, height: 600 }), onMode() {}, viewOf: () => null });

  /** How far a node strays from where it stood while `id` is hovered for half a second. */
  const stray = async (id: string, node: InstanceType<typeof TransformNode>) => {
    const from = node.computeWorldMatrix(true).asArray().slice();
    close.setHovered(id);
    let most = 0;
    for (let i = 0; i < 30; i++) {
      await new Promise((r) => setTimeout(r, 16));
      engine.beginFrame(); scene.render(); engine.endFrame();
      node.computeWorldMatrix(true).asArray().forEach((v: number, k: number) => { most = Math.max(most, Math.abs(v - from[k])); });
    }
    close.setHovered(null);
    return most;
  };
  assert.ok(await stray("phone", spots.get("phone")!.node) > 0.02, "the phone lifts");
  assert.equal(await stray("duong", chair), 0, "the chair stays put");
  assert.equal(await stray("duong", spots.get("duong")!.node), 0, "Duong stays put");
  scene.dispose(); engine.dispose();
});
