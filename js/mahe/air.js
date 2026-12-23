// The clear-day fog in sky.js gets very thin above sea level. The last
// stretch of a ray to low land still crosses the humid marine layer.
// In-scatter in linear light, using the current sky, sun and time of day.
export const MARINE_AIR = /* glsl */ `
  #if defined(USE_FOG) && defined(ATC_FOG_PARS)
    if (atcFogAir.w > .5) {
      float rangeKm = max(0., length(vAtcRay) * .001 - .42);
      float coast = 1. - .48 * smoothstep(25., 650., cameraPosition.y + vAtcRay.y);
      float scatter = .43 * (1. - exp(-.041 * rangeKm * rangeKm)) * coast;
      gl_FragColor.rgb = mix(gl_FragColor.rgb, atcFogColour(.22), scatter);
    }
  #endif
`;

export function marineLight(shader) {
  shader.fragmentShader = shader.fragmentShader.replace('#include <tonemapping_fragment>',
    MARINE_AIR + '\n#include <tonemapping_fragment>');
}
