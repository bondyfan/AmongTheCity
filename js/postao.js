import { CANOPY_LIGHT } from './canopy-light.js';

// ---- postao.js: the post stack's half-resolution occlusion pass ------------
// Half-resolution SSAO stores occlusion and eye depth in RG. Canopy light
// uses the full-resolution depth in the composite. On a slope even the next
// row of pixels can be metres away, so an AO depth rejection must not open
// a bright gap in a shaded hillside.
// Now the kernel is EIGHT samples, and the rotation that turns it is not a
// hash but a 4 x 4 interleave (a Bayer order of sixteen angles), so any 4 x 4
// block of AO pixels holds every rotation exactly once. The composite reads
// four bilinear taps that cover precisely such a block (AO_UPSAMPLE_GLSL):
// sixteen rotations of eight samples averaged, 128 directions a pixel, with no
// blur pass at all and four fetches instead of twenty-five. The taps are
// weighted by how close their depth lies to the pixel's own, so a dark crease
// does not bleed over the silhouette in front of it (the old blur knew nothing
// about depth, which is where the grey halo round a lamp post came from).
//
// The kernel is a fixed table, not Math.random() at boot: two players see the
// same shading, and a screenshot of one spot matches the next one.

// Eight points in the +Z hemisphere, unit length times a radius share that
// bunches samples toward the centre (a crease is mostly near) while two reach
// right out to the full radius (what puts shade under a car and along a kerb).
// Directions spread on a spiral so no two share a quadrant and elevation.
const KERNEL = (() => {
  const k = [];
  for (let i = 0; i < 8; i++) {
    const a = i * 2.39996323;                  // golden angle
    const z = 0.18 + 0.78 * ((i * 5) % 8) / 7; // elevation mixed, not sorted
    const r = Math.sqrt(1 - z * z);
    let s = (i + 1) / 8; s = i < 3 ? .045 + .102 * i : .15 + .85 * s * s;
    k.push([Math.cos(a) * r * s, Math.sin(a) * r * s, z * s]);
  }
  return k;
})();
export const aoKernel = (THREE) => KERNEL.map(([x, y, z]) => new THREE.Vector3(x, y, z));

export const AO_FRAG = /* glsl */`
  uniform sampler2D tDepth;
  uniform mat4 uProj;
  uniform mat4 uInvProj;
  uniform mat4 uCamWorld;
  uniform vec2 uRes;          // this (half-res) target's size in px
  uniform float uRadius;
  uniform float uBias;
  uniform vec4 uContactSun;
  uniform vec4 uTownOrigin;
  uniform sampler2D uTownField;
  uniform vec3 uKernel[8];
  varying vec2 vUv;

  vec3 viewPos(vec2 uv, float d) {
    vec4 v = uInvProj * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
    return v.xyz / v.w;
  }
  // Estimate the sky lost behind the neighbouring roofs. Each direction
  // contributes at most once even when both taps fall inside one building.
  float roof(vec3 p, vec2 dir, float reach) {
    vec2 uv=.5+(p.xz+dir*reach)*uTownOrigin.w;
    vec2 h=texture2D(uTownField,uv).gb*127.5-32.;
    return step(h.y+1.,h.x)*smoothstep(.0,1.25,(h.x-p.y)/reach);
  }
  float enclosure(vec3 eyePos, vec3 N) {
    vec3 p=(uCamWorld*vec4(eyePos,1.)).xyz-uTownOrigin.xyz;
    float reach=1.-smoothstep(.31,.43,max(abs(p.x),abs(p.z))*uTownOrigin.w);
    if (reach<=0.) return 0.;
    vec2 n=(mat3(uCamWorld)*N).xz;
    vec2 dir=vec2(.924,.383);
    float shade=0.;
    for (int i=0;i<4;i++) {
      float weight=clamp(1.+1.45*dot(n,dir),0.,2.);
      shade+=weight*max(roof(p,dir,3.8),.8*roof(p,dir,12.));
      dir=vec2(-dir.y,dir.x);
    }
    return .25*shade*reach;
  }
  // 4 x 4 Bayer order: neighbours get angles far apart, and every 4 x 4 block
  // holds all sixteen
  float bayer2(vec2 p) { return mod(p.x * 2.0 + p.y * 3.0, 4.0); }
  float bayer4(vec2 p) { return 4.0 * bayer2(mod(p, 2.0)) + bayer2(mod(floor(p * 0.5), 2.0)); }

  void main() {
    float d = texture2D(tDepth, vUv).x;
    if (d >= 0.9999) { gl_FragColor = vec4(1.0, 1e4, 0.0, 1.0); return; }   // sky
    vec3 P = viewPos(vUv, d);
    // silhouette-safe normal: on each axis take the neighbour with the
    // SMALLER view-Z step, so an edge cannot fabricate a tilted normal
    vec2 tx = vec2(1.0 / uRes.x, 0.0);
    vec2 ty = vec2(0.0, 1.0 / uRes.y);
    vec3 Pr = viewPos(vUv + tx, texture2D(tDepth, vUv + tx).x);
    vec3 Pl = viewPos(vUv - tx, texture2D(tDepth, vUv - tx).x);
    vec3 Pu = viewPos(vUv + ty, texture2D(tDepth, vUv + ty).x);
    vec3 Pd = viewPos(vUv - ty, texture2D(tDepth, vUv - ty).x);
    vec3 ddx = (abs(Pr.z - P.z) < abs(P.z - Pl.z)) ? (Pr - P) : (P - Pl);
    vec3 ddy = (abs(Pu.z - P.z) < abs(P.z - Pd.z)) ? (Pu - P) : (P - Pd);
    vec3 N = normalize(cross(ddx, ddy));   // faces the camera (+Z)

    float ang = (bayer4(floor(gl_FragCoord.xy)) + 0.5) * (6.2831853 / 16.0);
    vec3 rv = vec3(cos(ang), sin(ang), 0.0);
    vec3 T = normalize(rv - N * dot(rv, N));
    mat3 TBN = mat3(T, cross(N, T), N);
    // depth-scaled bias: grazing self-occlusion and depth precision error
    // both grow with distance
    float bias = .44 * uBias + abs(P.z) * .0035;
    // the radius shrinks a little with distance in SCREEN terms by itself;
    // past 60 m it also shrinks in metres, so far facades do not get a
    // two-metre grey apron where they meet the street
    float rad = uRadius * mix(1.0, 0.5, smoothstep(60.0, 220.0, -P.z));
    float occ = 0.0;
    for (int i = 0; i < 8; i++) {
      vec3 sp = P + (TBN * uKernel[i]) * rad;          // +N hemisphere sample
      vec4 clip = uProj * vec4(sp, 1.0);
      vec2 suv = (clip.xy / clip.w) * 0.5 + 0.5;
      if (suv.x < 0.0 || suv.x > 1.0 || suv.y < 0.0 || suv.y > 1.0) continue;
      float sd = texture2D(tDepth, suv).x;
      if (sd >= 0.9999) continue;                       // sky is not an occluder
      vec3 Ps = viewPos(suv, sd);                        // real geometry there
      float above = dot(N, Ps - P);                      // > bias only if it rises off the plane
      // Reject distant silhouettes in all three axes. Give short rays
      // more weight so shoes and kerbs meet the ground without a halo.
      vec3 delta = Ps - P;
      float range = dot(delta,delta) / (rad * rad);
      float contact = 1. - smoothstep(.015,.23,range);
      float rc = (1. - smoothstep(.21,1.,range)) * (.87 + .79*contact);
      occ += rc * smoothstep(bias, 2.*bias, above)
        * smoothstep(0., bias, Ps.z - sp.z);
    }
    // Prefer upward occluders at a recess or soffit. Roll off the
    // darkest samples instead of multiplying an already deep contact.
    float up = (uCamWorld * vec4(N,0.)).y;
    float cavity = occ * .125 * (1. + .28*(1.-smoothstep(-.4,.46,up)));
    float ao = 1. - cavity/(1. + .53*cavity);
    if (uContactSun.w>.001 && uTownOrigin.w>0. && P.z > -78.) {
      float skyLoss=enclosure(P,N)*(1.-smoothstep(54.,78.,-P.z));
      ao*=1.-skyLoss*uContactSun.w*(.57-.36*max(0.,dot(N,uContactSun.xyz)));
    }
    float direct = uContactSun.w * smoothstep(.08,.38,dot(N,uContactSun.xyz))
      * (1.-smoothstep(13.,35.,-P.z));
    if (direct > .005) {
      float blocked = 0.;
      for (int i=1;i<=5;i++) {
        float s = float(i);
        vec3 ray = P + N*(.009-.001*P.z) + uContactSun.xyz*(s*(.026+.014*s));
        vec4 clip = uProj*vec4(ray,1.);
        vec2 st = clip.xy/clip.w*.5+.5;
        if (clip.w<=0. || any(lessThan(st,vec2(0.))) || any(greaterThan(st,vec2(1.)))) break;
        float stepZ = viewPos(st,texture2D(tDepth,st).x).z-ray.z;
        float hit = smoothstep(.008,.028,stepZ)*(1.-smoothstep(.085,.29,stepZ));
        blocked = max(blocked,hit*(1.-.085*s));
      }
      ao *= 1.-.57*direct*blocked;
    }
    gl_FragColor = vec4(ao, -P.z, 0., 1.);
  }`;

// These samples only filter screen-space contact. Crown cover is read
// directly at the receiver even where none of the four taps match.
export const AO_UPSAMPLE_GLSL = /* glsl */`
  uniform bool useCanopy;
  uniform sampler2D tCanopy;
  uniform sampler2D tCanopyMeta;  // weighted ground, tree height, weight
  uniform vec3 uCanopyCenter;     // map centre x, z, reference height
  uniform float uCanopyInvSize;   // 1 / metres covered by the map
  uniform float uCanopyStrength;
  ${CANOPY_LIGHT}
  float canopyShade(vec3 world) {
    vec2 delta = (world.xz - uCanopyCenter.xy) * uCanopyInvSize;
    // Measure fade from the eye so recentering the map cannot move it.
    float reach = canopyReach((world.xz - uCamWorld[3].xz) * uCanopyInvSize);
    if (reach <= 0.) return 1.;
    vec2 uv = delta + .5;
    vec3 tr = texture2D(tCanopy, uv).rgb;
    if (canopyLight(tr, 1.) > .999) return 1.;
    vec3 meta = texture2D(tCanopyMeta, uv).rgb;
    if (meta.z < .0001) return 1.;
    vec2 heights = meta.xy / meta.z;
    float h = world.y - uCanopyCenter.z - heights.x;
    float top = max(1., heights.y);
    // Keep snow at the crown tops bright and avoid shading tunnels below.
    float under = 1. - smoothstep(.10 * top, .62 * top, h);
    under *= smoothstep(-8., -3., h);
    tr.b = mix(tr.b, 1., smoothstep(.3, 1.8, h));
    return canopyLight(tr, reach * under * uCanopyStrength);
  }
  uniform vec2 uAoRes;
  uniform vec2 uProjZ;            // projectionMatrix elements 10 and 14
  float atcViewDepth(float d) { return uProjZ.y / ((d * 2.0 - 1.0) + uProjZ.x); }
  vec2 atcAoW(vec2 uv, float dc, float tol) {
    vec2 s = texture2D(tAO, uv).rg;
    // Bilinear taps on a depth boundary may all miss. In that case
    // prefer open air to a dark outline on the background.
    float w = max(0.0, 1.0 - abs(s.g - dc) / tol);
    return vec2(s.r * w, w);
  }
  float atcAoUpsample(float dc) {
    vec2 t = 1.0 / uAoRes;
    vec2 q = floor(vUv * uAoRes + 0.5);
    float tol = dc * 0.04 + 0.08;
    vec2 a = atcAoW((q + vec2(-1.0, -1.0)) * t, dc, tol)
           + atcAoW((q + vec2( 1.0, -1.0)) * t, dc, tol)
           + atcAoW((q + vec2(-1.0,  1.0)) * t, dc, tol)
           + atcAoW((q + vec2( 1.0,  1.0)) * t, dc, tol);
    return (a.x + .014) / (a.y + .014);
  }`;
