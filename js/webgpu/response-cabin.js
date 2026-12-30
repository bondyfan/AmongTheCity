import { seatX } from '../seating.js';
export const RESPONSE_DETAIL_SQ = 35*35;

// Reuse the two cabin matrices consumed by cabinColor. Only the side
// and front panes see the pair. No extra opaque meshes, poses or portraits.
function rows(army) {
  return [
    army ? .91 : .86, .59, 1.416, army?2.12:2.36,
    -1.215, -.66, 2.46, -.16,
    seatX(.66), 1.04, .232, 2, // second compartment behind the front row
    .058, .065, .071, -1,
    0,0,0,0, 0,0,0,0, 0,0,0,0,
    ...(army ? [.118,.137,.072] : [.024,.035,.049]), 0,
  ];
}
const cabins={army:rows(true), tactical:rows(false)};
export function packResponseCabin(draws,k,role,state,reserve) {
  const out=draws.instances, offset=draws.boneCount;
  if (!state || out[k+12]**2+out[k+13]**2+out[k+14]**2>RESPONSE_DETAIL_SQ) return;
  const stock=state.driver===undefined && state.lit;
  out[k+28]=stock || state.driver ? -2 : -1;
  out[k+29]=stock || state.passenger ? -2 : -1;
  out[k+30]=-1;
  out[k+31]=0;
  out[k+36]=1+offset/16;
  draws.bones=reserve(draws.bones,offset+32);
  draws.bones.set(cabins[role],offset);
  // Only the original crew wears the specialist helmets. A player at
  // the wheel, or an empty vehicle, uses ordinary seat silhouettes.
  if (!stock) draws.bones[offset+15]=0;
  draws.boneCount+=32;
}
