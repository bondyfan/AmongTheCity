// Store exposure, never today's weather, in the existing species atlas.
// In particular a twig is often narrower than a texel. Filter its coated
// fraction, since averaging its opposing normals first would erase the snow.
export const BRANCH_EXPOSURE = /* glsl */ `
  float barkShelf(float up, vec2 clump, vec2 grain) {
    float breaks = .48 * (clump.g - .5) + .36 * (grain.r - .4);
    return smoothstep(.16, .37, up) * smoothstep(.19, .51, up + breaks);
  }
  float needleSlope(float up, vec2 clump, vec2 grain) {
    float scatter = .66 * (clump.r - .4) + .32 * (clump.g - .5)
                  + .42 * (grain.r - .4) + .19 * (grain.g - .5);
    return clamp(up + scatter * smoothstep(-.16, .16, up), -1., 1.);
  }`;

export const TREE_SNOW = /* glsl */ `
  // Use the exposed shoulders first. The thinner fringe loads only under
  // deeper cover. Shaded folds stay dark even when neighbouring tips fill.
  float treeLoad(float leaf, float slope, float wood, float shade, float depth) {
    float rim = .32 * (1. - depth);
    float cap = smoothstep(.07 + rim, .51 + rim, slope) * smoothstep(.27, .73, shade);
    return mix(wood, cap, leaf) * smoothstep(.0, .86, depth);
  }
  vec3 treePowder(vec3 base, float loadK, float shade, float depth) {
    float light = smoothstep(.14, 1.15, shade);
    vec3 snow = mix(vec3(.32,.405,.49), vec3(.79,.84,.89), light);
    return mix(base * (1. - .32 * depth * (1. - light)), snow, loadK);
  }`;
