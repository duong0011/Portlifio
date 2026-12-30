// Soft sun shadows: Babylon's contact hardening filter (sharp where a thing stands on the floor, wider the further the
// shadow falls), with its own function in place of Babylon's, which lets sunlight into a shadow in step with that distance
// (a third of the sun, across this room) and shades slanted surfaces with themselves once the blur is wide.
import { ShaderStore } from "@babylonjs/core/Engines/shaderStore";
import "@babylonjs/core/Shaders/ShadersInclude/shadowsFragmentFunctions";
import { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";
import type { DirectionalLight } from "@babylonjs/core/Lights/directionalLight";

const NAME = "float computeShadowWithPCSS(", END = "#define inline\nfloat computeShadowWithCSMPCSS16(", INLINE = "#define inline";

// A thing r to the side only hides part of the sun if it is far enough up for the sun's cone to be that wide there:
// comparing with a depth raised by r / cone leaves the surface itself, however slanted, out of it.
// A few taps tell full sun and full shade apart, most of the room; only the soft edge between takes the rest. (Babylon's
// also hands its table of 64 tap positions over by value, for every pixel: the slowest part of it.)
const ARGS = "vec4 vPositionFromLight,float depthMetric,sampler2D depthSampler,highp sampler2DShadow shadowSampler,float shadowMapSizeInverse,float lightSizeUV,float darkness,float frustumEdgeFalloff";
const quality = (name: number, search: number, edge: number) => `float computeShadowWithPCSS${name}(${ARGS})
{ return softSun(vPositionFromLight, depthMetric, depthSampler, shadowSampler, shadowMapSizeInverse, lightSizeUV, darkness, frustumEdgeFalloff, ${search}, ${edge}); }
`;
const SOFT = `float softSun(${ARGS},int searchTapCount,int pcfTapCount)
{
  vec3 clipSpace = vPositionFromLight.xyz / vPositionFromLight.w, uvDepth = vec3(0.5 * clipSpace.xyz + vec3(0.5));
  uvDepth.z = ZINCLIP;
  if (depthMetric < 0.0 || depthMetric > 1.0 || uvDepth.x < 0.0 || uvDepth.x > 1.0 || uvDepth.y < 0.0 || uvDepth.y > 1.0) return 1.0;
  float cone = lightSizeUV * shadowMapSizeInverse, texel = shadowMapSizeInverse, reach = cone * 0.4 + 2.0 * texel, up = 0.6 / cone;
  float turn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831853;
  float sum = 0.0, n = 0.0, taps = float(searchTapCount);
  const mat2 GOLDEN = mat2(-0.7373688, 0.6754902, -0.6754902, -0.7373688);   // each tap a golden angle on from the last
  vec2 way = vec2(1.0, 0.0);   // the same for every pixel: turned at random, neighbours share no texels and this costs three times as much
  for (int i = 0; i < searchTapCount; i++) {
    float r = i == 0 ? 0.0 : reach * sqrt((float(i) + 0.5) / taps);
    float z = TEXTUREFUNC(depthSampler, uvDepth.xy + r * way, 0.0).r;
    way = GOLDEN * way;
    if (z < depthMetric - max(r - 2.0 * texel, 0.0) * up) { sum += z; n += 1.0; }
  }
  if (n < 1.0) return 1.0;
  if (n > taps - 0.5) return darkness;
  float blur = (depthMetric - sum / n) * cone + texel, lit = 0.0;
  taps = float(pcfTapCount); way = vec2(cos(turn), sin(turn));   // at the edge it is worth it: grain instead of bands
  for (int i = 0; i < pcfTapCount; i++) {
    float r = blur * sqrt((float(i) + 0.5) / taps);
    lit += TEXTUREFUNC(shadowSampler, uvDepth + vec3(r * way, -max(r - texel, 0.0) * up), 0.0);
    way = GOLDEN * way;
  }
  return computeFallOff(mix(darkness, 1.0, lit / taps), clipSpace.xy, frustumEdgeFalloff);
}
${quality(16, 8, 16)}${quality(32, 12, 24)}${quality(64, 12, 32)}`;

/**
 * @param width the sun's apparent size: metres of blur per metre between a thing and its shadow (the real sun: 0.005 each
 *              side of the edge; a hazy morning more)
 */
export function softenShadows(shadows: ShadowGenerator, sun: DirectionalLight, width: number, phone: boolean) {
  const store = ShaderStore.IncludesShadersStore, code = store.shadowsFragmentFunctions;
  if (!code.includes(SOFT)) {
    // from the marker before it to the one after: ours returns early, so it is not for Babylon's inliner
    const at = code.indexOf(NAME), from = code.lastIndexOf(INLINE, at), to = code.indexOf(END, at);
    if (at < 0 || from < 0 || to < 0) throw new Error("softShadow: Babylon's shadow functions have changed, computeShadowWithPCSS is not where it was");
    store.shadowsFragmentFunctions = code.slice(0, from) + SOFT + code.slice(to);
  }
  shadows.useContactHardeningShadow = true;
  shadows.filteringQuality = phone ? ShadowGenerator.QUALITY_LOW : ShadowGenerator.QUALITY_HIGH;
  // Babylon wants it as a share of the map's width, per whole depth range
  shadows.contactHardeningLightSizeUVRatio = (width * (sun.shadowMaxZ - sun.shadowMinZ)) / sun.shadowFrustumSize;
}
