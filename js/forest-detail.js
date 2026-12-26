import { treeRange } from './settings-distance.js';

// Material tags share the existing woodland instance path in both renderers.
// Small debris recedes first, the silhouettes of broken trunks last.
export const bedRanges={30:31,31:39,32:42,33:23,34:16};

export function forestRange(s) {
  const tier=s?.preset==='custom'?s.customBase:s?.preset;
  if(tier!=='ultra' || s.trees===false || s.grass===false || s.groundDetail===false)return 0;
  return Math.min(42,treeRange(s));
}

export const bedTypes={fern:30,berry:30,beech:31,stump:32,log:32,moss:33,fall:34,caps:34};
