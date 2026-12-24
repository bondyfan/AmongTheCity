// Crown coordinates follow the instance, before wind. The billboard carries
// the same horizontal and vertical radii as its source model. Reconstruct the
// visible shell from those coordinates instead of lighting a flat rectangle.
export const CROWN_VERTEX = /* glsl */`
  #if defined(ATC_CZECH_WOOD) && !defined(TREE_DEPTH)
    vCrown = vec3(0.);
    #if defined(TREE_NEAR) && defined(USE_INSTANCING)
      float radius = length(instanceMatrix[0].xyz);
      float halfHeight = length(instanceMatrix[1].xyz);
      vCrown = tRel / max(vec3(radius, halfHeight, radius), vec3(.01));
    #elif defined(TREE_CROWN)
      if (tQuad) {
        vec4 cell = uTreeImpCell[int(tCellI + .5)];
        vec2 p = (uv * 2. - 1.) * cell.x;
        vCrown = vec3(viewMatrix[0].x * p.x, cell.y + p.y, viewMatrix[2].x * p.x);
      }
    #endif
  #endif`;

// The same small gaps and sunlit tips survive the transition to the atlas.
export const LEAF_DETAIL = /* glsl */`
  float leafCoverage(vec2 grain, vec2 leaf, vec2 branch) {
    return .87 * grain.r + .27 * grain.g + .42 * leaf.g + .32 * branch.r
      + .26 * (smoothstep(.2, .54, leaf.r) - .16);
  }
  float leafContrast(float cut) {
    return clamp(1.7 * (cut - .90), -.53, .70);
  }
  float leafEdge(float rim, float cut, float amount, float autumn) {
    float edge = rim + amount * (.31 * (cut - .94) - .13 - .09 * autumn);
    return min(edge, cut + 1. - amount * (1.64 + .09 * autumn));
  }`;

export const FOLIAGE_PARS = /* glsl */`
  #ifdef ATC_CZECH_WOOD
    ${LEAF_DETAIL}
    varying vec3 vCrown;
    uniform float uTreeDay;
    vec2 leafTilt = vec2(0.);
    // At a tier change, reveal small clusters attached to the tree. A
    // screen-space threshold is particularly visible against a bright sky.
    float clusterFade(float amount) {
      vec3 p = vTreePos;
      #ifdef TREE_CROWN
        p.xy += vImp.zw * 7.;
      #endif
      float group = textureLod(uLeafTex, p * .46, 0.).g;
      return smoothstep(group - .09, group + .09, amount * 1.18 - .09);
    }
  #endif`;

// The single directional light has already gone through three's shadow
// lookup in lights_fragment_begin. Only a small fraction of scattered light
// can reach a branch in shade. Keep the existing lamp and snow responses.
export const FOLIAGE_LIGHT = /* glsl */`
  #ifdef ATC_CZECH_WOOD
    float foliage = uTreeDay * (1. - uWeather.x) * min(1., treeThru * 1.57);
    if (foliage > .001) {
      vec3 p = vCrown;
      vec3 eye = normalize(vViewPosition) * mat3(viewMatrix);
      #ifdef TREE_CROWN
        float shell = sqrt(max(0., .86 - dot(p, p)));
        p.xz += eye.xz * (.76 * shell);
      #endif
      vec3 sun = directionalLights[0].direction * mat3(viewMatrix);
      // Distance through a unit crown along the incoming ray. A negative
      // projection puts the leaf behind the dense core even at the rim.
      float side = dot(p, sun);
      float depth = max(0., sqrt(max(0., 1. - dot(p, p) + side*side)) - side);
      float openSky = smoothstep(-.85, .86, p.y + .40 * (dot(p,p) - .55));
      float through = exp2(-2.85 * depth) * (.42 + .58 * openSky);
      float forward = smoothstep(.22, .97, -dot(eye, sun));
      vec3 lit = directionalLights[0].color;
      #if NUM_DIR_LIGHTS == 1
        lit = mix(lit, directLight.color, .78);
      #endif
      float scatter = .038 + through *
        (.13 + tBack * (.35 + .52 * forward)) * (.46 + .54 * vDeciduous);
      // Multiple scattering keeps detail on the underside even when the
      // visible leaf is fully shadowed by its own upper branches.
      float bounce = (.135 + .15 * tBack) * (1. - .62 * through);
      vec3 transmit = (lit * scatter + directionalLights[0].color * bounce)
        * diffuseColor.rgb * vec3(1.05, 1., .64) * RECIPROCAL_PI;
      vec3 front = reflectedLight.directDiffuse * (.42 + .68 * through);
      // In shade the blue sky matters more than the warm transmitted sun.
      vec3 sky = reflectedLight.indirectDiffuse * mix(vec3(.79,.92,1.28), vec3(1.), openSky);
      float grey = dot(front + transmit + sky, vec3(.25,.65,.10));
      float soft = .13 * (1. - through);
      vec3 tint = vec3(.89, .97, 1.05);
      backlight = mix(backlight, transmit * tint * (1. - soft), foliage);
      reflectedLight.directDiffuse = mix(reflectedLight.directDiffuse, front * tint * (1. - soft), foliage);
      reflectedLight.indirectDiffuse = mix(reflectedLight.indirectDiffuse, mix(sky, vec3(grey), soft) * tint, foliage);
    }
  #endif`;
