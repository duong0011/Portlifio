import { test } from "node:test";
import assert from "node:assert/strict";
import { ZOOM, zoomAt, type ZoomGoal, type ZoomView } from "../src/world/roomZoom.ts";

const home: ZoomGoal = { radius: 10, target: [0, 1, 0] };
const view: ZoomView = { alpha: 1.2, beta: 1.1, tanH: 0.51, tanV: 0.29 };
const near = (a: number[], b: number[]) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 1e-9, `${a} != ${b}`));

/** Where a world point is on screen (-1…1), by the plain look-at projection. */
function screen(g: ZoomGoal, p: number[]) {
  const { alpha: a, beta: b } = view, cross = (u: number[], v: number[]) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const dir = [Math.cos(a) * Math.sin(b), Math.cos(b), Math.sin(a) * Math.sin(b)], fwd = dir.map((v) => -v);
  const c = cross(fwd, [0, 1, 0]), l = Math.hypot(...c), right = c.map((v) => v / l), up = cross(right, fwd);
  const d = p.map((v, i) => v - (g.target[i] + dir[i] * g.radius)), dot = (u: number[]) => u[0] * d[0] + u[1] * d[1] + u[2] * d[2];
  return [dot(right) / dot(fwd) / view.tanH, dot(up) / dot(fwd) / view.tanV];
}

test("zooming keeps the point under the pointer still", () => {
  const g = zoomAt(home, home, view, 0.6, 0.6, -0.4);
  // that point lies in the plane through the target: the one the view moved towards
  const p = home.target.map((v, i) => v + (g.target[i] - v) / (1 - g.radius / home.radius));
  near(screen(home, p), [0.6, -0.4]);
  near(screen(g, p), [0.6, -0.4]);
});
test("it stops at both ends", () => {
  let g = home;
  for (let i = 0; i < 40; i++) g = zoomAt(g, home, view, 0.8, 0.9, 0.9);
  assert.equal(g.radius, home.radius * ZOOM.near);
  for (let i = 0; i < 40; i++) g = zoomAt(g, home, view, 1.25, -0.9, 0.2);
  assert.equal(g.radius, home.radius * ZOOM.far);
});
test("pulling back ends at the room's own framing, wherever the pointer is", () => {
  let g = zoomAt(home, home, view, 0.4, 1, 1);
  while (g.radius < home.radius) g = zoomAt(g, home, view, 1.1, -1, 0.5);
  near(g.target, home.target);
});
