import test from "node:test";
import assert from "node:assert/strict";
import { covering, crownCovers, solidGrid, type Triangles } from "../src/world/solidGrid.ts";
import { endThing, resetThings, startThing, thingNow, thingOf } from "../src/world/things.ts";

const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
/** An upright rectangle across the z axis: x0 … x1, y0 … y1 at z, of thing o. */
const wall = (o: number, x0: number, x1: number, y0: number, y1: number, z: number, m = I): Triangles =>
  ({ p: [x0, y0, z, x1, y0, z, x1, y1, z, x0, y1, z], i: [0, 1, 2, 0, 2, 3], m, o: [o, o, o, o] });
const feet = { x: 0.1, y: 0, z: -20 }, eye = { x: 0.1, y: 5, z: -12 };   // the field's framing: 8 m behind, 5 m up
const covers = (...w: Triangles[]) => [...covering(solidGrid(w), eye, feet)].sort();

test("a house between the eye and the player covers them, one beside or behind does not", () => {
  assert.deepEqual(covers(wall(7, -3, 3, 0, 6, -16.1)), [7]);
  assert.deepEqual(covers(wall(7, 4, 9, 0, 6, -16.1)), []);
  assert.deepEqual(covers(wall(7, -3, 3, 0, 6, -22.1)), []);
});

test("every thing in the way is found, and only those", () => {
  assert.deepEqual(covers(wall(1, -3, 3, 0, 6, -16.1), wall(2, -3, 3, 0, 6, -14.1), wall(3, 5, 8, 0, 6, -16.1)), [1, 2]);
});

test("what is no thing (the ground, the quay) never covers", () => {
  assert.deepEqual(covers(wall(0, -3, 3, 0, 6, -16.1)), []);
});

test("a low fence and a wire overhead do not cover the player", () => {
  assert.deepEqual(covers(wall(1, -3, 3, 0, 0.9, -16.1)), []);
  assert.deepEqual(covers(wall(1, -9, 9, 3.1, 3.13, -16.1)), []);
});

test("a counter the player stands at does not cover them", () => {
  assert.deepEqual(covers(wall(4, -1, 1, 0, 1.4, -19.4)), []);
});

test("a low bush right before the player, or round them, covers their legs; one behind or beside them does not", () => {
  const bush = (x: number, z: number) => crownCovers([{ x, y: 0.6, z, r: 0.8, h: 0.6 }], eye, feet);
  assert.equal(bush(0.1, -19), true);
  assert.equal(bush(0.1, -20), true);
  assert.equal(bush(0.1, -21.2), false);
  assert.equal(bush(1.6, -19), false);
  assert.equal(bush(0.1, -16), false);   // four metres before them the eye looks over it
});

test("a crown over the way to the eye covers the player, and so does one the eye is in", () => {
  const crown = (x: number, y: number, z: number) => crownCovers([{ x: 9, y: 4, z: 9, r: 1, h: 1 }, { x, y, z, r: 1.2, h: 1 }], eye, feet);
  assert.equal(crown(0.1, 3.4, -15), true);
  assert.equal(crown(0.9, 5.3, -11.6), true);
  assert.equal(crown(1.7, 5.3, -11.6), true);   // right beside the lens
  assert.equal(crown(3, 5.3, -11.6), false);
  assert.equal(crown(0.1, 6, -17), false);
});

test("big triangles leave no gaps, and the world matrix is applied", () => {
  const g = solidGrid([wall(1, -10, 10, 0, 10, 0, [...I.slice(0, 12), 0, 0, -16.1, 1])]);
  for (let x = -9; x < 9; x += 0.7) for (let y = 0; y < 5; y += 0.7) assert.equal(covering(g, { x, y: y + 1, z: -12 }, { x, y, z: -20 }).size, 1, `gap at ${x}, ${y}`);
});

test("things outside the field are left out", () => {
  assert.equal(solidGrid([wall(1, 300, 310, 0, 5, 200)]).cells.size, 0);
});

test("a model's parts are one thing, and so is all that is drawn in a group", () => {
  resetThings();
  const a = { m: [...I] }, b = { m: [...I.slice(0, 12), 5, 0, 0, 1] };
  assert.equal(thingOf(a), thingOf(a));
  assert.notEqual(thingOf({ m: [...I] }), thingOf({ m: [...I] }));   // two models at one place
  const first = thingOf(a);
  assert.notEqual(first, thingOf(b));
  const again = { m: [...I] }, one = thingOf(again);
  again.m[12] = 9;   // the same matrix, moved on for the next model
  assert.notEqual(thingOf(again), one);
  const g = startThing();
  assert.equal(thingOf(a), g); assert.equal(thingOf(b), g); assert.equal(thingNow(), g);
  endThing();
  assert.equal(thingNow(), 0);
  assert.notEqual(thingOf(b), g);
});

test("a stall with its corner near the player does not cover them, though it is in the same half metre", () => {
  assert.deepEqual(covers(wall(6, 0.2, 3, 0, 4, -16.1)), []);
  assert.deepEqual(covers(wall(6, -0.3, 3, 0, 4, -16.1)), [6]);
});

test("the edge of a stall over one side of the player does not fade it, but one already faded stays so", () => {
  const g = solidGrid([wall(9, -3, -0.01, 0, 4, -16.1)]);
  assert.equal(covering(g, eye, feet).size, 0);
  assert.deepEqual([...covering(g, eye, feet, (t) => t === 9)], [9]);
});
