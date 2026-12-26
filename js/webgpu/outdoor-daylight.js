import { clearDaylight } from './atmosphere.js';

// Use the solar disc, never the substituted moon light. Indoor eye adaptation
// and the woodland meter already have their own exposure response.
export function outdoorDaylight(sky, climate, baseToEye, inFlat, woodland) {
  if (inFlat || sky.nightK >= 1 || baseToEye <= .72) return 0;
  const clear = clearDaylight(sky, climate);
  if (!(clear > 0)) return 0;
  const t = Math.min(1, (baseToEye - .72) / .27);
  return clear * (1 - sky.nightK) * (1 - woodland)
    * (1 - .55 * (climate.snow ?? 0)) * t * t * (3 - 2 * t);
}

export const outdoorLight = /* wgsl */ `
// The probe grid and the distant hemisphere both assume a uniform sky.
// Add its broad sunward lobe to upright surfaces. Use the horizontal
// projection as-is so its influence vanishes with the sun at the zenith.
// Scale incident energy, leaving occluded probes dark and lamps untouched.
fn daylightFill(n:vec3f, L:vec3f) -> vec3f {
  let sky = .5 + .5*n.y;
  let side = 1. - n.y*n.y;
  let horizon = .16*side + .34*dot(n.xz,L.xz);
  let diffuse = mix(vec3f(1.17,1.15,1.12),vec3f(.96,1.035,1.15),sky);
  return mix(vec3f(1.),diffuse*(1.+horizon),frame.iris.w);
}
`;

export const daylightCurve = { contrast: 7.35, toe: .7, shoulder: 2.08 };
export const outdoorTone = /* wgsl */ `
// Linear HDR input in the working gamut. A positive slope at black keeps
// small differences below 2% exposure, without adding light at zero. The
// curve crosses middle grey close to the usual exposure and tends to white.
fn daylightTone(x:vec3f) -> vec3f {
  let q=${daylightCurve.contrast}*x;
  return x*(q+${daylightCurve.toe})/(x*(q+${daylightCurve.shoulder})+1.);
}
`;
