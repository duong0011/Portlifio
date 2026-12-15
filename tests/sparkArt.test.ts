// A13's picture shell (src/festival/sparkArt.ts): a portrait's line-art becomes sparks along its strokes, each coloured
// by what the photo shows there.
import { test } from "node:test";
import assert from "node:assert/strict";
import { SPARK, SPARK_ART, alongSkeleton, sparkArt, strokes, thin } from "../src/festival/sparkArt.ts";

/** A plain portrait photo (P×P): a pale wall, dark hair round a skin-toned face with dark eyes and red lips, a white
 *  dress. u across from the middle, v down, both of the side. */
function photo(P: number) {
  const d = new Uint8ClampedArray(P * P * 4);
  for (let y = 0; y < P; y++) for (let x = 0; x < P; x++) {
    const u = x / P - 0.5, v = y / P;
    let c = [232, 221, 217];                                                                   // the wall
    if (v > 0.62 && Math.abs(u) < 0.12 + (v - 0.62) * 0.6) c = [246, 244, 248];                 // the dress
    if ((u * u) / 0.04 + ((v - 0.36) ** 2) / 0.06 < 1) c = [40, 30, 32];                      // the hair
    if ((u * u) / 0.018 + ((v - 0.4) ** 2) / 0.03 < 1) c = [222, 178, 150];                    // the face
    if (((Math.abs(u) - 0.05) ** 2 + (v - 0.36) ** 2) < 0.0002) c = [35, 25, 25];               // the eyes
    if (Math.abs(u) < 0.04 && Math.abs(v - 0.47 - u * u * 3) < 0.008) c = [200, 70, 80];      // the smile
    const i = (y * P + x) * 4;
    d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255;
  }
  return d;
}

/** Its line-art (M×M, white strokes `w` px wide on black): the outlines of the hair, the face, the eyes, the smile and
 *  the dress. */
function lineArt(M: number, w = 4) {
  const d = new Uint8ClampedArray(M * M * 4);
  const on = (x: number, y: number) => {
    for (let dy = -w / 2; dy < w / 2; dy++) for (let dx = -w / 2; dx < w / 2; dx++) {
      const X = Math.round(x + dx), Y = Math.round(y + dy);
      if (X >= 0 && Y >= 0 && X < M && Y < M) { const i = (Y * M + X) * 4; d[i] = d[i + 1] = d[i + 2] = 255; d[i + 3] = 255; }
    }
  };
  const ellipse = (cu: number, cv: number, ru: number, rv: number, from = 0, to = Math.PI * 2) => {
    for (let a = from; a <= to; a += 0.5 / (M * Math.max(ru, rv))) on((0.5 + cu + ru * Math.cos(a)) * M, (cv + rv * Math.sin(a)) * M);
  };
  ellipse(0, 0.36, 0.2, Math.sqrt(0.06), Math.PI * 0.95, Math.PI * 2.05);   // the hair, over the head
  ellipse(0, 0.4, Math.sqrt(0.018) - 0.006, Math.sqrt(0.03) - 0.006);     // the face, just inside its edge
  ellipse(-0.05, 0.36, 0.012, 0.007); ellipse(0.05, 0.36, 0.012, 0.007);  // the eyes
  for (let u = -0.04; u <= 0.04; u += 0.25 / M) on((0.5 + u) * M, (0.47 + u * u * 3) * M);   // the smile
  for (let v = 0.7; v <= 0.95; v += 0.25 / M) { on((0.5 - 0.12 - (v - 0.62) * 0.6 + 0.01) * M, v * M); on((0.5 + 0.12 + (v - 0.62) * 0.6 - 0.01) * M, v * M); }   // the dress
  return d;
}

test("strokes thin to a one-pixel skeleton along their middle", () => {
  const M = 64, d = new Uint8ClampedArray(M * M * 4);
  for (let y = 30; y < 35; y++) for (let x = 10; x < 50; x++) d[(y * M + x) * 4] = d[(y * M + x) * 4 + 1] = d[(y * M + x) * 4 + 2] = 255;
  const sk = thin(strokes(d, M), M);
  let n = 0;
  for (let y = 0; y < M; y++) {
    let row = 0;
    for (let x = 0; x < M; x++) row += sk[y * M + x];
    if (row) assert.ok(y >= 31 && y <= 33, `skeleton on row ${y}`);
    n += row;
  }
  assert.ok(n >= 34 && n <= 42, `skeleton ${n} px`);
  // and every pixel of it has at most two neighbours inside the bar (a line, not a blob)
  for (let y = 1; y < M - 1; y++) for (let x = 12; x < 48; x++) {
    if (!sk[y * M + x]) continue;
    let k = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (dx || dy) k += sk[(y + dy) * M + x + dx];
    assert.ok(k <= 2, `pixel ${x}, ${y} has ${k} neighbours`);
  }
});

test("sparks go along the skeleton evenly, a step apart, covering it", () => {
  const M = 256, sk = new Uint8Array(M * M);
  for (let a = 0; a < Math.PI * 2; a += 0.002) sk[Math.round(128 + 80 * Math.sin(a)) * M + Math.round(128 + 80 * Math.cos(a))] = 1;
  const sk1 = thin(sk, M), pts = alongSkeleton(sk1, M, 2.5), n = pts.length / 2;
  const length = 2 * Math.PI * 80;
  assert.ok(n > (length / 2.5) * 0.8 && n < (length / 2.5) * 1.25, `${n} sparks on ${length.toFixed(0)} px`);
  for (let k = 0; k < n; k++) for (let j = k + 1; j < n; j++) {
    assert.ok(Math.hypot(pts[k * 2] - pts[j * 2], pts[k * 2 + 1] - pts[j * 2 + 1]) >= 2.5 * 0.75 - 1e-6, "no two sparks nearer than most of a step");
  }
  for (let i = 0; i < M * M; i++) if (sk1[i]) {
    const x = (i % M) + 0.5, y = Math.floor(i / M) + 0.5;
    let best = Infinity;
    for (let k = 0; k < n; k++) best = Math.min(best, Math.hypot(pts[k * 2] - x, pts[k * 2 + 1] - y));
    assert.ok(best <= 3, `skeleton pixel ${x}, ${y} is ${best.toFixed(1)} px from a spark`);
  }
});

test("the drawing follows the line-art's strokes and the photo says what each spark draws", () => {
  const M = 1024, P = 512, lines = lineArt(M), art = sparkArt(lines, M, photo(P), P);
  assert.ok(art.n > 600 && art.n < 9000, `sparks ${art.n}`);
  // on the strokes: every spark within a pixel of a stroke pixel
  const st = strokes(lines, M);
  for (let k = 0; k < art.n; k++) {
    const x = (art.xy[k * 2] + 0.5) * M, y = (0.5 - art.xy[k * 2 + 1]) * M;
    let hit = false;
    for (let dy = -1; dy <= 1 && !hit; dy++) for (let dx = -1; dx <= 1 && !hit; dx++) hit = st[Math.floor(y + dy) * M + Math.floor(x + dx)] === 1;
    assert.ok(hit, `spark ${k} at ${x.toFixed(1)}, ${y.toFixed(1)} off the strokes`);
  }
  // what each part is drawn as (by where it is on the picture: u across, v down)
  const at = (k: number) => ({ u: art.xy[k * 2], v: 0.5 - art.xy[k * 2 + 1] });
  const share = (want: number, where: (u: number, v: number) => boolean) => {
    let n = 0, ok = 0;
    for (let k = 0; k < art.n; k++) { const { u, v } = at(k); if (where(u, v)) { n++; if (art.kind[k] === want) ok++; } }
    assert.ok(n > 0, "sparks there");
    return ok / n;
  };
  assert.ok(share(SPARK.eyes, (u, v) => Math.abs(Math.abs(u) - 0.05) < 0.02 && Math.abs(v - 0.36) < 0.015) > 0.7, "the eyes are eyes");
  assert.ok(share(SPARK.lips, (u, v) => Math.abs(u) < 0.03 && Math.abs(v - 0.47 - u * u * 3) < 0.01) > 0.6, "the smile is lips");
  assert.ok(share(SPARK.dress, (u, v) => v > 0.75) > 0.8, "the dress is the dress");
  const hair = (k: number) => art.kind[k] === SPARK.hair || art.kind[k] === SPARK.hairLight;
  let hn = 0, hok = 0;
  for (let k = 0; k < art.n; k++) { const { v } = at(k); if (v < 0.2) { hn++; if (hair(k)) hok++; } }
  assert.ok(hn > 0 && hok / hn > 0.8, "the hair over the head is hair");
  assert.ok(share(SPARK.face, (u, v) => v > 0.5 && v < 0.57 && Math.abs(u) < 0.08) > 0.6, "the chin is the face");
  // the features brighter
  for (let k = 0; k < art.n; k++) assert.ok(Math.abs(art.w[k] - (art.kind[k] === SPARK.eyes || art.kind[k] === SPARK.lips ? SPARK_ART.w.feature : SPARK_ART.w.line)) < 1e-6);
  // its box: the strokes' bounds
  assert.ok(art.box.y1 < 0.5 - 0.1 && art.box.y0 > -0.5 + 0.03, `box ${JSON.stringify(art.box)}`);
});

test("strokes outside the face's drawn contour are hair, even over skin in the photo", () => {
  const M = 1024, P = 512;
  // the photo: skin everywhere but dark hair at the top, red lips in the middle
  const ph = new Uint8ClampedArray(P * P * 4);
  for (let y = 0; y < P; y++) for (let x = 0; x < P; x++) {
    const u = x / P - 0.5, v = y / P, i = (y * P + x) * 4;
    let c = [222, 178, 150];
    if (v < 0.12) c = [40, 30, 32];
    if (Math.abs(u) < 0.04 && Math.abs(v - 0.5) < 0.012) c = [200, 70, 80];
    ph[i] = c[0]; ph[i + 1] = c[1]; ph[i + 2] = c[2]; ph[i + 3] = 255;
  }
  // the line-art: the face's contour (a circle round the mouth), the mouth, and a strand of hair outside the circle
  const d = new Uint8ClampedArray(M * M * 4);
  const on = (x: number, y: number) => { for (let dy = -2; dy < 2; dy++) for (let dx = -2; dx < 2; dx++) { const i = ((Math.round(y) + dy) * M + Math.round(x) + dx) * 4; d[i] = d[i + 1] = d[i + 2] = d[i + 3] = 255; } };
  for (let a = 0; a < Math.PI * 2; a += 0.001) on(M * (0.5 + 0.18 * Math.cos(a)), M * (0.45 + 0.18 * Math.sin(a)));
  for (let u = -0.04; u <= 0.04; u += 0.001) on(M * (0.5 + u), M * 0.5);
  for (let v = 0.3; v <= 0.55; v += 0.001) on(M * 0.27, M * v);
  const art = sparkArt(d, M, ph, P);
  let strand = 0, strandHair = 0, contour = 0, contourFace = 0;
  for (let k = 0; k < art.n; k++) {
    const x = art.xy[k * 2] + 0.5, y = 0.5 - art.xy[k * 2 + 1];
    if (Math.abs(x - 0.27) < 0.004) { strand++; if (art.kind[k] === SPARK.hair || art.kind[k] === SPARK.hairLight) strandHair++; }
    else if (Math.abs(Math.hypot(x - 0.5, y - 0.45) - 0.18) < 0.004 && y > 0.2 && y < 0.6) { contour++; if (art.kind[k] === SPARK.face) contourFace++; }
  }
  assert.ok(strand > 50 && strandHair / strand > 0.95, `strand: ${strandHair} of ${strand} hair`);
  assert.ok(contour > 50 && contourFace / contour > 0.95, `contour: ${contourFace} of ${contour} face`);
});
