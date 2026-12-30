// The studio graded like a print from film, over the finished (tone mapped) frame: a soft S curve whose blacks do not
// reach black nor whites white, shade leaning teal and light leaning cream, colour held back a little, the corners
// falling off, and a fine moving grain. No glow: bright things stay as they are. One full-screen pass.
import type { Camera } from "@babylonjs/core/Cameras/camera";
import { Effect } from "@babylonjs/core/Materials/effect";
import { PostProcess } from "@babylonjs/core/PostProcesses/postProcess";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";

export const FILM = {
  curve: 0.32,        // how much of a full S curve
  black: 0.03, white: 0.98,
  shade: [-0.02, 0.006, 0.026], light: [1.02, 1.0, 0.97],   // added in the shade; multiplied in the light
  colour: 0.94,
  corners: 0.07, grain: 0.015, rate: 12,   // grain: new pattern so many times a second
};

const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const v3 = (c: number[]) => `vec3(${c.map((x) => x.toFixed(4)).join(", ")})`;

Effect.ShadersStore.studioFilmFragmentShader = `precision highp float;
varying vec2 vUV; uniform sampler2D textureSampler; uniform vec4 uFrame;   // uFrame: size in grains, aspect, frame
float hash(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
void main() {
  vec4 src = texture2D(textureSampler, vUV);
  vec3 own = clamp(src.rgb, 0.0, 1.0), c = mix(own, own * own * (3.0 - 2.0 * own), ${FILM.curve.toFixed(3)});
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(vec3(l), c, ${FILM.colour.toFixed(3)});
  c += ${v3(FILM.shade)} * (1.0 - l) * (1.0 - l);
  c *= mix(vec3(1.0), ${v3(FILM.light)}, smoothstep(0.35, 0.95, l));
  c = mix(vec3(${FILM.black.toFixed(4)}), vec3(${FILM.white.toFixed(4)}), clamp(c, 0.0, 1.0));
  vec2 q = (vUV - 0.5) * vec2(min(uFrame.z, 1.0), min(1.0 / uFrame.z, 1.0)) * 1.25;
  c *= 1.0 - ${FILM.corners.toFixed(3)} * smoothstep(0.38, 0.85, length(q));
  vec2 g = floor(vUV * uFrame.xy);
  c += (hash(vec3(g, uFrame.w)) + hash(vec3(g + 71.0, uFrame.w)) - 1.0) * ${FILM.grain.toFixed(4)} * (1.0 - 0.7 * l);
  gl_FragColor = vec4(c, src.a);
}`;

export function filmLook(camera: Camera) {
  const engine = camera.getEngine(), p = new PostProcess("studioFilm", "studioFilm", ["uFrame"], null, 1, camera, Texture.BILINEAR_SAMPLINGMODE, engine);
  p.onApply = (e) => {
    // grains of the same size on the page whatever the screen's density
    const k = Math.max(1, p.width / Math.max(1, engine.getRenderingCanvas()?.clientWidth ?? p.width));
    e.setFloat4("uFrame", p.width / k, p.height / k, p.width / p.height, reduced ? 0 : Math.floor((performance.now() / 1000) * FILM.rate) % 1000);
  };
  return p;
}
