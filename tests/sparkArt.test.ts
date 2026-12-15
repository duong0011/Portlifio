// A13's picture shell (src/festival/sparkArt.ts): a portrait becomes a spark drawing of its lines, not its pixels.
import { test } from "node:test";
import assert from "node:assert/strict";
import { SPARK, SPARK_ART, sparkArt, subjectWindow } from "../src/festival/sparkArt.ts";

/** A plain portrait: a pale wall, dark hair round a skin-toned face with dark eyes and red lips, a white dress. */
function portrait(M = 256) {
  const d = new Uint8ClampedArray(M * M * 4);
  const put = (i: number, c: number[]) => { d[i * 4] = c[0]; d[i * 4 + 1] = c[1]; d[i * 4 + 2] = c[2]; d[i * 4 + 3] = 255; };
  for (let y = 0; y < M; y++) for (let x = 0; x < M; x++) {
    const u = x / M - 0.5, v = y / M;
    let c = [232, 221, 217];                                                                   // the wall
    if (v > 0.62 && Math.abs(u) < 0.12 + (v - 0.62) * 0.6) c = [246, 244, 248];                 // the dress
    if ((u * u) / 0.04 + ((v - 0.36) ** 2) / 0.06 < 1) c = [40, 30, 32];                      // the hair
    if ((u * u) / 0.018 + ((v - 0.4) ** 2) / 0.03 < 1) c = [222, 178, 150];                    // the face
    if (((u + 0.05) ** 2 + (v - 0.36) ** 2) < 0.0002 || ((u - 0.05) ** 2 + (v - 0.36) ** 2) < 0.0002) c = [35, 25, 25];   // the eyes
    if (Math.abs(u) < 0.04 && Math.abs(v - 0.47 - u * u * 3) < 0.008) c = [200, 70, 80];     // the smile
    put(y * M + x, c);
  }
  return d;
}

test("a portrait becomes a few thousand sparks along its lines, coloured by what they draw, none on the wall", () => {
  const M = 256, art = sparkArt(portrait(M), M);
  assert.ok(art.n >= 600 && art.n <= 3000, `sparks ${art.n}`);
  const kinds = new Set(art.kind);
  for (const k of [SPARK.face, SPARK.hair, SPARK.lips, SPARK.hairFill]) assert.ok(kinds.has(k), `kind ${k}`);
  for (let i = 0; i < art.n; i++) {
    const x = art.xy[i * 2], y = art.xy[i * 2 + 1];
    assert.ok(Math.abs(x) <= 0.5 && Math.abs(y) <= 0.5);
    assert.ok(!(Math.abs(x) > 0.38 && y > 0.25), "nothing in the wall's top corners");
    assert.ok(art.w[i] >= 0.5 && art.w[i] <= 1.5);
  }
  // a drawing, not a photo: far fewer sparks than the picture has pixels in the subject
  assert.ok(art.n < M * M * 0.06);
});

test("the eyes and the mouth are drawn on their own, with dark space round them", () => {
  const M = 256, art = sparkArt(portrait(M), M);
  const of = (k: number) => [...art.kind.keys()].filter((i) => art.kind[i] === k).map((i) => [art.xy[i * 2], art.xy[i * 2 + 1]]);
  const eyes = of(SPARK.eyes), lips = of(SPARK.lips), face = of(SPARK.face);
  // the eyes where they are (u ±0.05, v 0.36: y 0.14 on the picture), not on the mouth
  assert.ok(eyes.length >= 4, `eye sparks ${eyes.length}`);
  for (const [x, y] of eyes) assert.ok(Math.abs(Math.abs(x) - 0.05) < 0.04 && Math.abs(y - 0.14) < 0.05, `eye spark at ${x}, ${y}`);
  assert.ok(lips.length >= 4, `mouth sparks ${lips.length}`);
  // the face's own sparks keep off them
  const clear = SPARK_ART.features.clear * 0.9;
  for (const [x, y] of face) for (const [ex, ey] of [...eyes, ...lips]) assert.ok(Math.hypot(x - ex, y - ey) > clear - 0.01, `face spark at ${x}, ${y} next to a feature`);
});

test("the portrait is looked at closer: head to shoulders", () => {
  const w = subjectWindow(portrait(256), 256);
  assert.ok(w.size >= 0.5 && w.size < 1, `size ${w.size}`);
  assert.ok(w.x >= 0 && w.y >= 0 && w.x + w.size <= 1 && w.y + w.size <= 1);
  // the head (hair from v 0.11) is inside, near the top
  assert.ok(w.y < 0.11 && w.y > 0.03, `top ${w.y}`);
  assert.ok(Math.abs(w.x + w.size / 2 - 0.5) < 0.02, "centred");
});
