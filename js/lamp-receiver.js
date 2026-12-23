// Only enabled while drawing the main HDR target with deferred lamps.
export const lampCoverage = { value: false };
// Keep headroom on both sides. A feathered triangle can extrapolate
// slightly below zero at its MSAA edge. Negative alpha tags the pistol.
export const LAMP_GROUND_ALPHA = 0.5;

// Perspective depth is affine across a projected triangle. A raised stripe
// can be closer than the next road texel at a grazing angle, so choosing the
// smallest first difference alone would still stitch the two planes together.
export const LAMP_RECEIVER_GLSL = /* glsl */`
  const float groundAlpha = ${LAMP_GROUND_ALPHA};
  // Millimetre tangents give an upward normal without tripping the
  // discontinuity check, even for pavement next to the near plane.
  const vec3 groundDx = vec3(.001, 0., 0.);
  const vec3 groundDy = vec3(0., 0., -.001);

  float receiverSlope(vec2 stepUV, float d) {
    float left  = textureLod(tDepth, vUv - stepUV, 0.).r;
    float right = textureLod(tDepth, vUv + stepUV, 0.).r;
    float dl = d - left, dr = right - d;
    float el = abs(dl - (left - textureLod(tDepth, vUv - 2. * stepUV, 0.).r));
    float er = abs(dr - (textureLod(tDepth, vUv + 2. * stepUV, 0.).r - right));
    return el < er || (el == er && abs(dl) < abs(dr)) ? dl : dr;
  }

  void receiverTangents(float d, vec3 ray, float mask, inout vec3 dx, inout vec3 dy) {
    // Keep hardware derivatives across continuous ground. Only look up
    // neighbours when the quad tilts enough to affect the lamp response.
    vec3 n = cross(dx, dy);
    if (n.y * n.y > .92 * dot(n,n) &&
        max(dot(dx,dx),dot(dy,dy)) < .0009 * dot(ray,ray)) return;
    // A one-pixel stripe can lack a second sample on either side. When
    // every MSAA sample is marked level, the geometric normal is known.
    if (mask == groundAlpha) {
      dx = groundDx;
      dy = groundDy;
      return;
    }
    vec2 slope = vec2(receiverSlope(vec2(texel.x, 0.), d),
                      receiverSlope(vec2(0., texel.y), d));
    // Differentiate the perspective divide in camera-relative coordinates.
    // Subtracting two large world positions loses detail far from Pardubice.
    float z = 2. * atcViewDepth(d);
    dx = z * (uCamWorld[0].xyz * (texel.x * uInvProj[0].x) - ray * (slope.x * uInvProj[2].w));
    dy = z * (uCamWorld[1].xyz * (texel.y * uInvProj[1].y) - ray * (slope.y * uInvProj[2].w));
  }

  // MSAA resolves colour and coverage over all samples but retains only
  // one depth. For a partially covered road pixel, relight the ground
  // fraction at its own depth, even when the depth belongs to the car.
  vec3 resolveLampEdge(float alpha, vec3 lamp, vec3 p) {
    float mask = (alpha - groundAlpha) / (1. - groundAlpha);
    if (mask <= .001 || mask >= .999) return lamp;
    // The target resolves four samples (or two on limited hardware).
    // Ignore continuous opacity from tyre tracks, dust and glass.
    if (abs(mask * 4. - round(mask * 4.)) > .004) return lamp;
    vec2 uv = vUv + vec2(texel.x, 0.);
    vec4 ground = textureLod(tScene, uv, 0.);
    if (abs(ground.a - groundAlpha) > .001) { uv = vUv - vec2(texel.x, 0.); ground = textureLod(tScene, uv, 0.); }
    if (abs(ground.a - groundAlpha) > .001) { uv = vUv + vec2(0., texel.y); ground = textureLod(tScene, uv, 0.); }
    if (abs(ground.a - groundAlpha) > .001) { uv = vUv - vec2(0., texel.y); ground = textureLod(tScene, uv, 0.); }
    // Translucent geometry can have fractional alpha away from roads.
    if (abs(ground.a - groundAlpha) > .001) return lamp;
    vec3 g = worldAt(textureLod(tDepth, uv, 0.).r);
    vec3 floorLight = lampLight(ground.rgb, g, groundDx, groundDy, g - uCamPos, uCamPos.y);
    // The projected ground beam must not spill up a vertical kerb.
    // Keep the object's own lamp response when it stands above the road.
    vec3 upright = lamp * smoothstep(.04, .20, abs(p.y - g.y));
    return mix(floorLight, upright, mask);
  }`;
