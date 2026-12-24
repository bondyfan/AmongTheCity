import { weatherField } from './weather-material.js';
import { smooth, gutterAt } from './ground-contact.js';
import { trackedLayer } from './forest-track.js';
import { wheelBand } from './forest-track-weather.js';

// Exclude the wet sheen due to snow or fog alone. Recent rain can
// still leave standing water as the street dries.
export function hasPuddles(climate) {
  return climate.wet - .43 * climate.snow > .32;
}

// The first two octaves already exist in the ground material. A much
// wider oblique depression joins some of the little pools into long ones.
// Both axes advance whole texture repeats at the 4800 m origin wrap.
export function basin(x, z, wet) {
  const broad = weatherField((3*x + 4*z) / 320, (3*z - 4*x) / 240);
  return .47 * weatherField(x / 24, z / 24) + .21 * weatherField(z / 8, x / 8)
    + .32 * broad + .21 * (wet - 1);
}

export function filmDepth(level, p, wet, snow) {
  if (p.id>=4 && p.id<=6 && trackedLayer(p.v) && p.up>.96) {
    const bank=weatherField(p.x/24,p.z/24), fine=weatherField(p.z/8,p.x/8);
    const g=.72*weatherField(p.x/24,p.z/24,1)+.28*weatherField(p.z/8,p.x/8,1);
    const rut=wheelBand(p.u,p.v,bank,fine,g);
    const pool=smooth(.552,.624,level+.09*rut)*(.08+.92*rut);
    return (.61+.39*rut)*wet*(1-snow)*(.54+.46*pool)*pool*smooth(.96,.998,p.up);
  }
  if (p.id < 6 || p.id === 10 || p.up <= .96) return 0;
  const gutter = p.id === 6 ? gutterAt(p.across, p.v) : 0;
  const pool = smooth(.552, .624, level + .09 * gutter) * (p.id === 6 && p.v < -.25 ? .48 : 1);
  return wet * (1 - snow) * (.54 + .46 * pool) * pool * smooth(.96, .998, p.up);
}

export const PUDDLES = /* glsl */ `
  uniform float uDropRate;
  uniform bool uStandingWater;
  float standingWater(vec2 p, float bank, float fine, float gutter, float wet) {
    vec2 uv = vec2(dot(p,vec2(3.,4.))/320., dot(p,vec2(-4.,3.))/240.);
    float broad = texture2D(uBanks,uv).r;
    float level = .47 * bank + .21 * fine + .32 * broad + .21 * (wet - 1.);
    return smoothstep(.552, .624, level + .09 * gutter);
  }

  // A fresh centre, impact flash and pair of travelling crests per drop.
  // Randomise each site's clock as well as each successive landing. The
  // second, offset population lets fronts cross without a neighbour search.
  vec3 dropWave(vec2 grid, float time, float pixel) {
    vec2 cell = floor(grid);
    float seed = atcHash(cell);
    float phase = time * (.75 + .64 * seed) + 71. * seed;
    vec3 hash = fract(vec3(cell, floor(phase)) * vec3(.1031,.103,.0973));
    hash += dot(hash, hash.yzx + 33.33);
    vec3 rnd = fract((hash.xxy + hash.yzz) * hash.zyx);
    if (rnd.z > uDropRate) return vec3(0.);
    float age = fract(phase);
    vec2 d = fract(grid) - .5 + .37 * (rnd.xy - .5);
    float r = length(d);
    float radius = (.245 + .055*seed) * age * (1.55 - .55*age);
    float width = .009 + .009*age + .44*pixel;
    float x = r - radius;
    vec3 dist = (x + vec3(0., .023, .047)) / width;
    vec3 wave = max(vec3(0.), 1. - dist*dist);
    float crest = dot(wave*wave, vec3(1.,-.78,.46));
    float hit = (1.-smoothstep(.0,.13,age)) * (1.-smoothstep(.01,.048+pixel,r));
    if (age < .14) {
      // A tiny broken crown surrounds the point of impact, then falls
      // back well before the outer ring has finished propagating.
      float beads = fract(dot(floor(d * 88.), vec2(.37,.73)) + rnd.y);
      hit += .75 * (1.-smoothstep(.0,.14,age)) * wave.x * beads;
    }
    float fade = (1.-smoothstep(.19,1.,age)) * (.68 + .32*rnd.x)
               * (1.-smoothstep(.016,.095,pixel));
    return vec3(d/max(.002,r) * crest, crest + 2.4*hit) * fade;
  }
`;
