import { CONTACT, FIELD, townUniforms } from './street-light.js';
import { streetScans } from './miru-material.js';
import { GRASS_GROUND } from './grass-colour.js';
import { grassBedUniforms, ROOT_SPAN } from './grass-bed.js';
import { weatherGround } from './weather-material.js';
import { patchesGL, soilUniform } from './soil-patches.js';
import { snowUniforms } from './snow-fields.js';
import { looseSnowGL } from './snow-relief.js';
import { directCanopy } from './canopy-light.js';
// ---- the aerial photograph, seen from the ground --------------------------
// The ČÚZK orthophoto is 20 cm a pixel, which is superb from a rooftop and a
// smear at your feet: on Staroměstské náměstí the player stood on a grey haze
// with the dark blots of the tourists the plane photographed one morning. Two
// things are wrong with it up close, and the photograph cannot fix either:
//
//   · it has no detail finer than its pixel, so nothing is sharp;
//   · what detail it does have is of the wrong things: people, umbrellas,
//     parked cars and their shadows, enlarged to a metre of blur each.
//
// So close to the camera the photo is asked for less and given more. Its
// COLOUR is kept (the photo knows that this square is pale granite and that
// courtyard dark tarmac, which no map does), but a half-blurred version of it
// is used, read further down its own mip chain, which takes the tourists out
// and keeps the square. The SHARPNESS comes from the same synthesised stone
// js/surfaces.js lays on every mapped street: setts where the photo is a pale
// grey, chippings where it is dark, mown grass where it is green, blended by
// the photo's own colour so the transitions follow what was photographed. It
// fades out by pixel footprint, so beyond a few tens of metres the ground is
// the photograph alone, exactly as before.
//
// Up close it also takes the stone's RELIEF: the same normal arrays tilt the
// photo's shading, so a low sun rakes across the setts it now shows.
//
// What it must not do is touch the view from the air, where the photograph is
// at its native 20 cm and every blot really is a person: the calming is held
// to a camera within a few tens of metres of the ground, the stone to pixels
// under 25 cm.
//
// Cost: five array reads, two more reads of the photo and some arithmetic per
// photo pixel. No geometry, no draw call, one program shared by every
// supertile (the cache key is fixed). GROUND_DETAIL turns it off.

import { woodlandUniforms } from './forest-litter.js';
import { WOOD_GLSL, WOOD_NORMAL, NOISE_GLSL, WRAP_GLSL, GROUND_DETAIL, SNOW_GLSL, SNOW_NORMAL } from './groundglsl.js';
import { surfaceTextures, SURF } from './surfaces.js';
import { ORTHO } from './config.js';

const LUM = 'vec3(0.2126, 0.7152, 0.0722)';

const FRAG = `
  // (outside the map block: the relief pass after normal_fragment_begin reads them)
  float atcNearK = 0.0, atcSettK = 0.0, atcGrassK = 0.0;
  #ifdef USE_MAP
    vec4 sampledDiffuseColor = texture2D( map, vMapUv );
    // Sample both published rings once. Use the unwrapped world position
    // for the disc bounds so a teleport cannot repeat the old lawn.
    vec2 groundXZ = (cameraPosition - vViewPosition * mat3(viewMatrix)).xz;
    vec2 roots = texture2D(uRootDensity,vGroundXZ/${ROOT_SPAN.toFixed(1)}).rg;
    roots.r *= uRootCentre.z*(1.-smoothstep(27.,39.,distance(groundXZ,uRootCentre.xy)));
    roots.g *= uTuftCentre.z*(1.-smoothstep(134.,150.,distance(groundXZ,uTuftCentre.xy)));
    float rootDistance = length(vViewPosition);
    float foreground = smoothstep(.025,.52,roots.r)*(1.-smoothstep(17.,29.,rootDistance));
    // A shadow baked into the photo is often almost blue-black and fails
    // the green test. Recover its albedo under actual grass until the last
    // clumps fade. Do this before contact, sun, canopy and ambient shading.
    float darkPhoto = 1.-smoothstep(.022,.068,dot(sampledDiffuseColor.rgb,${LUM}));
    float shadowBed = smoothstep(.005,.15,max(roots.r,roots.g))*darkPhoto;
    float cover = max(foreground,shadowBed*(1.-smoothstep(92.,132.,rootDistance)));
    float grain = 1.;
    atcGrassK = greenCover(sampledDiffuseColor.rgb);
    if (uGroundDetail > 0.5) {
      vec2 gw = vGroundXZ;
      vec2 gfw = fwidth(gw);
      float gpx = max(gfw.x, gfw.y), gmin = min(gfw.x, gfw.y);
      // full detail while a pixel is under 4 cm, none past 25 cm (~40 m away
      // at street level, sooner at a grazing angle)
      atcNearK = 1.0 - smoothstep(0.04, 0.25, gpx);
      // The photo blurred to ~1.6 m, the scale of a person or a parasol, so
      // those go and the square stays; and to ~4 m, for the blots below. Read
      // at an EXPLICIT level: a bias is added to the level the hardware picks,
      // and up close the photo is magnified, that level is below zero and
      // clamps to the sharp one whatever the bias, so where it mattered most
      // nothing was blurred at all. The level is in metres, not mips, because
      // the near tier is 20 cm a texel and the mid one 94 cm. Never sharper
      // than the hardware's own pick, or it would sparkle further off.
      vec2 tsz = vec2(textureSize(map, 0));
      vec2 tdx = dFdx(vMapUv) * tsz, tdy = dFdy(vMapUv) * tsz;
      float lod0 = 0.5 * log2(max(max(dot(tdx, tdx), dot(tdy, tdy)), 1e-8));
      float mPerTexel = @TILE@ / tsz.x;
      vec3 coarse = textureLod(map, vMapUv, max(lod0, log2(1.6 / mPerTexel))).rgb;
      vec3 wide = textureLod(map, vMapUv, max(lod0, log2(4.0 / mPerTexel))).rgb;
      // (the stone is read here, unconditionally: a read with implicit
      // derivatives may not sit in a branch that differs between pixels)
      vec3 dA = texture(uDetailAlb, vec3(gw / @SA@, @LA@.0)).rgb;
      vec3 dC = texture(uDetailAlb, vec3(gw / @SC@, @LC@.0)).rgb;
      vec3 dG = texture(uDetailAlb, vec3(gw / @SG@, @LG@.0)).rgb;
      grain += (dot(dG,${LUM})-.5)*atcNearK;
      // The blots: what is much darker than the ground four metres round it
      // is a person, a parasol or its shadow, and it is lifted toward that
      // ground. A building's shadow is wider than that, darkens the wide read
      // too, and stays. Measured along the SHARP axis of the pixel (at a
      // grazing angle the long axis says "far" while the photo is still
      // visibly magnified), and only for a camera near the ground: from a
      // helicopter the photo is at its native sharpness and a blot is a man.
      float hCam = cameraPosition.y - vGroundY;
      float calmK = (1.0 - smoothstep(0.15, 0.6, gmin)) * (1.0 - smoothstep(20.0, 60.0, hCam));
      vec3 fine = sampledDiffuseColor.rgb;
      float lf = dot(fine, ${LUM}), lw = dot(wide, ${LUM});
      vec3 lifted = fine * clamp(lw * 0.82 / max(lf, 1e-3), 1.0, 2.5);
      sampledDiffuseColor.rgb = mix(fine, mix(lifted, coarse, 0.5), calmK);
      // green: a lawn; pale grey: setts or slabs; dark grey: tarmac. Linear
      // values: tarmac photographs at ~0.05-0.1, a granite square ~0.2-0.4.
      float lum = dot(coarse, ${LUM});
      atcGrassK = greenCover(coarse);
      // Resolve grassy verges before reading the pale paving class.
      // Retain the photographed hue of clay, sand and playing surfaces.
      float green = (fine.g - max(fine.r,fine.b)) / max(.035,lf);
      atcGrassK = max(atcGrassK,smoothstep(.04,.18,green)*calmK);
      float mineral = 1.-smoothstep(.12,.45,(coarse.r-coarse.b)/max(.04,lum));
      atcSettK = smoothstep(.09,.17,lum)*mineral;
      // Pale soil on a steep bank is not a paved square. Use the actual
      // terrain slope, smoothed across triangles, for colour and relief.
      #ifndef FLAT_SHADED
        float groundUp = abs(dot(normalize(vNormal), viewMatrix[1].xyz));
        atcSettK *= smoothstep(.90, .98, groundUp);
      #endif
      if (atcNearK > 0.001) {
        vec3 photo = sampledDiffuseColor.rgb;
        vec3 d = mix(mix(dA, dC, atcSettK), dG, atcGrassK) * 2.0;
        // stone keeps the photo's hue and takes only the light; grass takes a
        // little of the synthesised hue shift too
        float dl = dot(d, ${LUM});
        vec3 m = mix(vec3(dl), d, atcGrassK * 0.6);
        // every sett its own shade from its world index (see atcUnit)
        float unitK = (1.0 - smoothstep(0.015, 0.05, gpx)) * atcSettK * (1.0 - atcGrassK);
        float u = atcUnit(gw / @SC@, 16.0, 16.0, 0.5);
        m *= mix(1.0, 0.8 + 0.4 * u, unitK);
        m *= 0.94 + 0.12 * atcNoise(gw * 0.6 + 4.0);
        float lawn = smoothstep(.01,.12,green)*atcGrassK;
        vec3 sod = vec3(.115,.16,.057)*(.6+.74*atcNoise(gw*.4));
        photo = mix(photo,sod,.68*lawn*calmK);
        sampledDiffuseColor.rgb = photo * mix(vec3(1.0), m, atcNearK * 0.9);
      }
    }
    atcGrassK = max(atcGrassK,cover);
    vec3 bed = vec3(.098,.161,.037)*(.68+.62*atcNoise(vGroundXZ*.85))*grain;
    sampledDiffuseColor.rgb = mix(sampledDiffuseColor.rgb,bed,cover*.83);
    diffuseColor *= sampledDiffuseColor;
  #else
    // A pending or failed photo can leave this material on a live chunk.
    // Give the exposed bed the same grass grain as the non-photo terrain.
    atcGrassK = 1.;
    vec3 grass = texture(uDetailAlb, vec3(vGroundXZ / @SG@, @LG@.0)).rgb;
    diffuseColor.rgb *= grass * 2. * (.82 + .36 * atcNoise(vGroundXZ * .033));
  #endif
  vec3 turf = grassBed(diffuseColor.rgb,vGroundXZ);
  #ifdef USE_MAP
    // Keep the photographed shadows and field boundaries from altitude.
    float close = 1.-smoothstep(45.,175.,abs(cameraPosition.y-vGroundY));
    turf = mix(diffuseColor.rgb,turf,.78*close);
  #endif
  diffuseColor.rgb = mix(diffuseColor.rgb,turf*grassSeason(uWeather),atcGrassK)*(1.-.18*uWeather.y);
  vec2 woodSlope;
  float woodCover=woodlandFloor(diffuseColor.rgb, vGroundXZ, vViewPosition * mat3(viewMatrix), uGroundDetail, woodSlope);
  float natural=woodCover;
  #ifdef USE_MAP
    natural=max(natural,smoothstep(.33,.85,atcGrassK));
  #endif
  if (natural>.01 && uGroundDetail>.5) {
    vec2 site=(cameraPosition-vViewPosition*mat3(viewMatrix)).xz;
    vec4 loam=soilPatch(site,vGroundXZ,length(vViewPosition),.11*woodCover,uSoilWet,uWeather.x);
    diffuseColor.rgb=mix(diffuseColor.rgb,loam.rgb,loam.a*natural);
  }
  vec2 snowSlope = vec2(0.);
  if (uWeather.x > .001) {
    vec4 bank = texture2D(uBanks, vGroundXZ / 24.);
    vec4 ripple = texture2D(uBanks, vGroundXZ.yx / 8.);
    float blanket = atcLooseCover * atcSnowDepth(atcSnowGrit(mix(bank.rg, ripple.rg, .28)));
    float snowUp = 1.;
    #ifndef FLAT_SHADED
      snowUp = dot(normalize(vNormal), viewMatrix[1].xyz);
      blanket *= smoothstep(.48, .93, snowUp);
    #endif
    vec4 snowDust;
    vec3 powder = atcPowder(vGroundXZ, bank, ripple, snowSlope, snowDust);
    ${looseSnowGL(true)}
    diffuseColor.rgb = mix(diffuseColor.rgb, powder, blanket);
    snowSlope *= blanket;
    atcNearK *= 1. - .86 * blanket;
  }`;

// The relief, after three has worked out the plain normal. Same tangent frame
// as js/surfaces.js (screen derivatives of the world position: the ground is
// near enough flat for it to be stable), same guard where it degenerates.
const NORMAL = `
  #ifdef USE_MAP
  if (uGroundDetail > 0.5) {
    vec2 gst = vGroundXZ;
    vec3 nA = texture(uDetailNrm, vec3(gst / @SA@, @LA@.0)).xyz;
    vec3 nC = texture(uDetailNrm, vec3(gst / @SC@, @LC@.0)).xyz;
    vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition);
    vec2 st0 = dFdx(gst), st1 = dFdy(gst);
    // chippings at half strength, as surfaces.js keeps them; grass none: a
    // photographed lawn is the one place the stone must not show
    float bumpK = atcNearK * (1.0 - atcGrassK) * mix(0.45, 0.9, atcSettK);
    vec3 Tc = q0 * st1.y - q1 * st0.y;
    if (bumpK > 0.001 && dot(Tc, Tc) > 1e-10) {
      vec3 mapN = mix(nA, nC, atcSettK) * 2.0 - 1.0;
      mapN.xy *= bumpK;
      vec3 N = normal;
      vec3 T = normalize(Tc);
      vec3 B = -normalize(cross(N, T));
      normal = normalize(mat3(T, B, N) * mapN);
    }
  }
  #endif
  ${WOOD_NORMAL}
  ${SNOW_NORMAL}`;

const fill = (src, tx) => src
  .replaceAll('@TILE@', ORTHO.tile.toFixed(1))
  .replaceAll('@SA@', tx.scale[SURF.asphalt].toFixed(2)).replaceAll('@LA@', String(SURF.asphalt))
  // setts at 2.4 m a tile: sixteen to the tile is 15 cm granite, the size
  // of the old-town squares, not the 10 cm mosaic of a pavement
  .replaceAll('@SC@', '2.40').replaceAll('@LC@', String(SURF.cobble))
  .replaceAll('@SG@', tx.scale[SURF.grass].toFixed(2)).replaceAll('@LG@', String(SURF.grass));

/** Teach one ortho supertile material the street-level detail. Idempotent. */
export function orthoDetail(mat) {
  if (mat.userData.orthoDetail) return mat;
  mat.userData.orthoDetail = true;
  const tx = surfaceTextures();
  const frag = fill(FRAG, tx), nrm = fill(NORMAL, tx);
  mat.onBeforeCompile = (shader) => {
    weatherGround(shader);
    shader.uniforms.uSoilWet=soilUniform;
    Object.assign(shader.uniforms,snowUniforms);
    directCanopy(shader);
    Object.assign(shader.uniforms,woodlandUniforms);
    Object.assign(shader.uniforms,grassBedUniforms);
    Object.assign(shader.uniforms, townUniforms);
    shader.uniforms.uDetailAlb = { value: tx.albedo };
    shader.uniforms.uDetailNrm = { value: tx.normal };
    shader.uniforms.uGroundDetail = GROUND_DETAIL;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        varying vec2 vGroundXZ;
        varying float vGroundY;
        ${WRAP_GLSL}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vGroundXZ = atcWrapXZ(transformed);
        vGroundY = (modelMatrix * vec4(transformed, 1.0)).y;`);
    streetScans(shader, true);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        ${FIELD}
        uniform sampler2DArray uDetailAlb;
        uniform sampler2DArray uDetailNrm;
        uniform float uGroundDetail;
        uniform sampler2D uRootDensity;
        uniform vec3 uRootCentre;
        uniform vec3 uTuftCentre;
        varying vec2 vGroundXZ;
        varying float vGroundY;
        ${NOISE_GLSL}
        ${patchesGL}
        ${GRASS_GROUND}
        ${SNOW_GLSL}
        ${WOOD_GLSL}`)
      .replace('#include <map_fragment>', frag + `
        if (uMiru > .001) {
          vec2 pos = (cameraPosition - vViewPosition * mat3(viewMatrix)).xz;
          vec2 st = miruST(pos);
          float k = miruZone(st)*uMiru;
          if (k > .001) diffuseColor.rgb = mix(diffuseColor.rgb, granite(st,st/vec2(4.65,3.34))*(1.-.4*uWeather.y), k*(1.-uWeather.x));
        }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        ${CONTACT}`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + nrm);
  };
  // every supertile shares the one program (per USE_MAP variant)
  mat.customProgramCacheKey = () => 'ortho-detail-v4';
  return mat;
}
