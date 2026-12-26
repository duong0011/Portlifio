// The last touch on the field's picture, over the finished (tone mapped) frame: colours gathered into flat brushed
// patches with crisp borders (a Kuwahara filter: each pixel takes the calmest of the four patches round it), and a thin
// dark line drawn where a form ends, like ink under the paint. One full-screen pass.
import type { Camera } from "@babylonjs/core/Cameras/camera";
import { Effect } from "@babylonjs/core/Materials/effect";
import { PostProcess } from "@babylonjs/core/PostProcesses/postProcess";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";

Effect.ShadersStore.fieldPaintFragmentShader = `precision highp float;
varying vec2 vUV; uniform sampler2D textureSampler; uniform vec2 uPx; uniform vec2 uAmount;   // paint, ink
vec3 at(vec2 o) { return texture2D(textureSampler, vUV + o * uPx).rgb; }
float lum(vec3 c) { return dot(c, vec3(0.3, 0.55, 0.15)); }
void main() {
  vec3 own = at(vec2(0.0)), best = own; float calm = 1e9;
  for (int q = 0; q < 4; q++) {
    vec2 s = vec2(q == 0 || q == 2 ? 1.0 : -1.0, q < 2 ? 1.0 : -1.0);
    vec3 m = vec3(0.0), v = vec3(0.0);
    for (int j = 0; j < 3; j++) for (int i = 0; i < 3; i++) { vec3 c = at(vec2(float(i), float(j)) * s * 1.15); m += c; v += c * c; }
    m /= 9.0; v = abs(v / 9.0 - m * m);
    float t = v.r + v.g + v.b; if (t < calm) { calm = t; best = m; }
  }
  vec3 c = mix(own, best, uAmount.x);
  // ink: where the light drops across two pixels, drawn on the dark side
  float l = lum(own), a = lum(at(vec2(1.6, 0.0))), b = lum(at(vec2(-1.6, 0.0))), d = lum(at(vec2(0.0, 1.6))), e = lum(at(vec2(0.0, -1.6)));
  float top = max(max(a, b), max(d, e)), low = min(min(a, b), min(d, e));
  float edge = smoothstep(0.07, 0.3, top - low) * smoothstep(0.75, 0.3, l) * smoothstep(0.02, 0.1, top - l);
  // only where the dark side goes on beyond the line: a small light on an even ground (a star, a firefly) gets none
  float round = max(min(abs(a - l), abs(b - l)), min(abs(d - l), abs(e - l))), blue = smoothstep(0.03, 0.12, own.b - max(own.r, own.g)) * smoothstep(0.2, 0.3, l);
  edge *= (1.0 - blue) * (1.0 - 0.5 * smoothstep(0.05, 0.2, round));
  c *= 1.0 - uAmount.y * edge;
  // and the paint's own contrast brought back between the patches
  c += (c - (at(vec2(4.0, 0.0)) + at(vec2(-4.0, 0.0)) + at(vec2(0.0, 4.0)) + at(vec2(0.0, -4.0))) * 0.25) * 0.16;
  gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}`;

export function paintOver(camera: Camera) {
  const engine = camera.getEngine(), p = new PostProcess("fieldPaint", "fieldPaint", ["uPx", "uAmount"], null, 1, camera, Texture.BILINEAR_SAMPLINGMODE, engine);
  p.onApply = (e) => {
    // strokes of the same size on the page whatever the screen's density
    const k = Math.max(1, Math.min(2, p.width / Math.max(1, engine.getRenderingCanvas()?.clientWidth ?? p.width)));
    e.setFloat2("uPx", k / p.width, k / p.height); e.setFloat2("uAmount", 0.72, 0.5);
  };
  return p;
}
