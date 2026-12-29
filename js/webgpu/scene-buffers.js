import { geometryBuffers } from './geometry.js';

// Use the uploader's own snapshot. No frame stamp: a visibility hook can
// change a shared geometry between two draws in the same frame.
function matches(list, versions, slot, attr) {
  return list[slot] === attr && (!attr || versions[slot] === (attr.data ?? attr).version);
}

// Direct property loads keep the common unchanged case out of the dynamic
// name lookup loop. The upload path still owns all packing and invalidation.
export function sceneBuffers(device, entry, g) {
  const a=g.attributes, s=entry.attributes, v=entry.versions;
  if (entry.vertices && s && v && entry.index===g.index && entry.indexVersion===g.index?.version &&
      matches(s,v,0,a.position) && matches(s,v,1,a.normal) && matches(s,v,2,a.color) &&
      matches(s,v,3,a.tint) && matches(s,v,4,a.uv) && matches(s,v,5,a.surf) &&
      matches(s,v,6,a.aSurvey) && matches(s,v,7,a.surface) && matches(s,v,8,a.profile) &&
      matches(s,v,9,a.finish) && matches(s,v,10,a.tex) && matches(s,v,11,a.skinIndex) &&
      matches(s,v,12,a.skinWeight) && matches(s,v,13,a.cfx) && matches(s,v,14,a.cpbr) &&
      matches(s,v,15,a.duv) && matches(s,v,16,a.up01) && matches(s,v,17,a.laid) &&
      matches(s,v,18,a.sprayUV) && matches(s,v,19,a.uv1) && matches(s,v,20,a.pbr) &&
      matches(s,v,21,a.aGeoN) && matches(s,v,22,a.aWing) && matches(s,v,23,a.feature) &&
      matches(s,v,24,a.sigLens) && matches(s,v,25,a.sigOn) && matches(s,v,26,a.sigGlow) &&
      matches(s,v,27,a.hgRoot)) return entry;
  return geometryBuffers(device,entry,g);
}
