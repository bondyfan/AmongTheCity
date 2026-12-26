import { reliefGL } from './snow-relief.js';

// ---- GLSL the two ground materials share --------------------------------
// The world's floor is drawn by two materials: the synthesised surfaces of
// js/surfaces.js (every carriageway, pavement, kerb and lawn in one merged
// mesh) and the aerial photograph of js/ortho.js (one Lambert per supertile).
// Both want the same things from the shader: a world position that keeps its
// precision 95 km from the origin, a small lattice noise, and one switch that
// turns the street-level detail off for an A/B. They live here so the two
// cannot drift apart.

/**
 * The street-level detail switch. ONE uniform object, handed by reference to
 * every ground program, so flipping `.value` changes every chunk in the next
 * frame without a recompile. 1 = on (the default), 0 = the old flat look.
 * From the console: (await import('/js/groundglsl.js')).GROUND_DETAIL.value = 0
 */
export const GROUND_DETAIL = { value: 1 };

// ---- a world position that is still precise in Prague ---------------------
// Prague sits at x ≈ −95 000 m, where a float32 has a step of 8 mm. Fed raw
// world coordinates, a 1.6 m texture tile is addressed in steps of one texel
// (its 256 px are 6 mm each), so up close every texture in the city was a
// quarter-pixel-jittered mosaic, and fwidth(), which everything here uses to
// fade fine detail before it can alias, measured that 8 mm staircase instead
// of the pixel. The chunk ORIGIN is the big number and it is a whole multiple
// of 60 m, so it is wrapped on its own, exactly, and the small local position
// is added after. 4 800 m is a multiple of every tile period on the ground
// (1.6, 2, 2.4, 2.5, 3, 4, 5, 6, 8, 12 m), so the textures never notice the
// wrap; only the slow noises restart, on a chunk border, once every 4.8 km.
export const WRAP_GLSL = `
  vec2 atcWrapXZ(vec3 local) {
    return mod(modelMatrix[3].xz, 4800.0) + (modelMatrix * vec4(local, 0.0)).xz;
  }`;

// Keep coverage separate: road clearing, foot traffic and slope belong to
// the surface. The two materials meet at verges, so sample the exact same
// snow in world metres. The rotated 3 m repeat wraps by (960,1280) tiles.
export const SNOW_GLSL = /* glsl */ `
  ${reliefGL}
  // Use one field across the edge of a dirt track and the aerial terrain.
  // The cut end of a path must not become a separate patch of fresh snow.
  float atcSnowGrit(vec2 field) {
    return dot(field, vec2(.82, .18));
  }
  float atcSnowDepth(float grit) {
    return smoothstep(.0, .56 + .48 * (1. - grit), uWeather.x);
  }
  const float atcLooseCover = .97;

  vec3 atcPowder(vec2 p, vec4 bank, vec4 ripple, out vec2 slope, out vec4 dust) {
    const mat2 turn = mat2(.6, .8, -.8, .6);
    const vec2 zero = vec2(128. / 255.);
    dust = texture2D(uBanks, turn * p / 3.);
    // BA is the slope in texture axes, so undo each rotation or reflection.
    slope = .136 * (bank.ba - zero) + .106 * (ripple.ab - zero)
          + .083 * ((dust.ba - zero) * turn);
    float ridge = .61 * bank.r + .39 * ripple.r;
    float hollow = 1. - smoothstep(.19, .48, ridge + .16 * (dust.r - .5));
    float grain = .18 * (dust.r - .5) + .15 * (ripple.g - .5) + .19 * (dust.g - .5);
    // Recesses have less reflected light and a slightly cooler tint. This
    // is albedo, still shaded by the lamps, the headlights and the forest.
    return vec3(.79, .845, .904) * clamp(.82 + .25 * ridge + grain, .62, 1.08)
         * (1. - vec3(.26, .21, .155) * hollow);
  }`;

export const SNOW_NORMAL = /* glsl */ `
  if (uWeather.x > .001) {
    normal = normalize(normal + mat3(viewMatrix) * vec3(snowSlope.x, 0., snowSlope.y));
  }`;

// ---- noise -----------------------------------------------------------------
// Lattice hash on coordinates wrapped to 4096 first: every lattice point is a
// small exact integer wherever it is, so the pattern does not come out in bands.
export const NOISE_GLSL = `
  float atcHash(vec2 p) {
    p = mod(p, 4096.0);
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }
  float atcNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(atcHash(i), atcHash(i + vec2(1.0, 0.0)), f.x),
      mix(atcHash(i + vec2(0.0, 1.0)), atcHash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  // Which laid unit (slab, paver, sett) a point is in, for a texture tile of
  // nu x nv units with every other row shifted by half a unit when 'bond' is
  // 0.5. Returned as a hash in 0..1: the texture repeats every tile, so its
  // own per-stone shades repeat too, and on a square of a thousand stones a
  // repeat every two metres is exactly the "clean tile" the eye catches. A
  // shade drawn from the stone's WORLD index has no period at all.
  float atcUnit(vec2 st, float nu, float nv, float bond) {
    float row = floor(st.y * nv);
    float col = floor(st.x * nu + bond * mod(row, 2.0));
    return atcHash(vec2(col, row) + 17.0);
  }`;

// Cut stone outdoors. The layout is in metres relative to the entrance,
// small enough to preserve a mortar joint even on the far side of the map.
export const STONE_FLOOR_GLSL = `
  vec3 atcFlagstones(vec3 base, vec2 st, vec2 weather, float detail) {
    vec2 q = st / vec2(.94, .64);
    vec2 w = max(fwidth(q), vec2(.0001));
    float pixel = max(w.x,w.y);
    float nearK = 1. - smoothstep(.08,.52,pixel);
    vec2 edge = abs(fract(q + .5) - .5);
    vec2 seam = 1. - smoothstep(vec2(.001), vec2(.006,.009) + .62*w, edge);
    float joint = max(seam.x,seam.y) * nearK;
    float slab = atcHash(floor(q));
    float coarse = atcNoise(st * .29);
    float shade = .91 + .12*(coarse-.5) + .16*(slab-.5)*nearK;
    if (detail > .5 && pixel < .12) {
      float chips = atcNoise(st*13.);
      float grain = atcHash(floor(st*130.));
      float relief = (chips-.5)*.10 + (grain-.5)*.11;
      shade += relief * (1.-smoothstep(.012,.12,pixel));
      shade += .055*nearK*(1.-smoothstep(.01,.033,min(edge.x,edge.y)));
    }
    vec3 stone = base * shade * (1. - .43*joint);
    if (weather.x + weather.y > .001) {
      float damp = .16 + .28*coarse + .22*joint;
      stone *= 1. - weather.y*damp;
      float cleared = smoothstep(.85,2.4,abs(st.x)+.58*(coarse-.5));
      float cover = mix(.09,.88,cleared) * (.8+.34*coarse);
      stone = mix(stone,vec3(.75,.81,.89),clamp(cover*weather.x,0.,1.));
    }
    return stone;
  }`;

// Pigment, folds and the diffuse light from gaps all follow world metres.
// Fade using eye distance, independent of which streaming cell is central.
export const WOOD_GLSL = /* glsl */ `
  uniform sampler2D uLitter, uWoodMask;
  uniform vec3 uWoodCentre;
  float woodlandFloor(inout vec3 base, vec2 p, vec3 ray, float enabled, out vec2 slope) {
    slope=vec2(0.);
    vec2 dx=dFdx(p),dy=dFdy(p);
    if(uWoodCentre.z==0. || enabled<.5 || uWeather.x>.995) return 0.;
    float dist=length(ray);
    if(dist>112.) return 0.;
    vec2 st=(cameraPosition.xz-uWoodCentre.xy-ray.xz)*uWoodCentre.z+.5;
    float wood=textureLod(uWoodMask,st,0.).r;
    if(wood<.002)return 0.;
    const mat2 turn=mat2(.6,.8,-.8,.6);
    vec4 a=textureGrad(uLitter,p/3.,dx/3.,dy/3.);
    vec4 b=textureGrad(uLitter,turn*p/4.,turn*dx/4.,turn*dy/4.);
    float bank=atcNoise(p*.24);
    float soil=atcNoise(p*1.17);
    float k=smoothstep(.26,.72,.56*bank+.44*soil);
    vec2 leaf=mix(a.rg,b.rg,k);
    float pigment=leaf.g+.17*(bank-.5);
    float fall=uWeather.z;
    vec3 litter=mix(vec3(.127,.094,.069),vec3(.32,.176,.085),
      smoothstep(.27,.75,pigment)*(.49+.51*fall));
    float clump=.45*atcNoise(p*.53+18.)+.31*soil+.24*b.r;
    float moss=smoothstep(.46+.06*fall,.63+.07*fall,clump);
    vec3 bed=mix(litter,vec3(.106,.132,.052),moss);
    float light=.76+.65*bank+.36*soil+.27*smoothstep(18.,58.,dist);
    float speck=mix(.26+3.45*leaf.r,.65+1.50*leaf.r,moss);
    float cover=wood*(1.-smoothstep(74.,112.,dist))*(1.-smoothstep(15.,52.,abs(ray.y)));
    base=mix(base,bed*speck*light*(1.-.32*uWeather.y),cover);
    slope=mix(a.ba-.5,(b.ba-.5)*turn,k)*.96*cover*(1.-uWeather.x);
    return cover;
  }`;
export const WOOD_NORMAL = /* glsl */ `
  if(dot(woodSlope,woodSlope)>.000001)
    normal=normalize(normal+mat3(viewMatrix)*vec3(woodSlope.x,0.,woodSlope.y));`;
