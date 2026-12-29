import { BufferAttribute, BufferGeometry } from 'three';

// V4 exports tapered fibres at one pigment texel. In the close mesh
// each fibre is a contiguous strip of indexed quads. Coarser meshes
// keep the pigment only on eyebrows and use textured hair cards.
export const scalpStrip = (first,end) => end-first >= 6*6;
export function fibreEnd(ix, uv, first) {
  let at = ix[first];
  if (Math.abs(uv.getX(at)-26500/65535) > .00001) return -1;
  let i = first;
  while (i+5<ix.length && ix[i]===at && ix[i+1]===at+1 && ix[i+2]===at+2
    && ix[i+3]===at+2 && ix[i+4]===at+1 && ix[i+5]===at+3) {
    i+=6;
    at+=2;
  }
  return i;
}

const trimmed = new WeakMap();

// Run after motion and face selection. Only the triangle list changes,
// so the face bank, dental inserts, garment weights and joint indices
// stay attached to the same vertices, even across a streamed LOD change.
export function trimHG(source) {
  let g = trimmed.get(source);
  if (g) return g;
  const {feature,uv} = source.attributes;
  const ix = source.index.array, kept = new ix.constructor(ix.length);
  let n = 0;
  for (let i=0; i<ix.length;) {
    const vertex = ix[i];
    if (feature.getX(vertex) === 2) {
      const end = fibreEnd(ix,uv,i);
      if (end < 0 || scalpStrip(i,end)) {
        i=end < 0 ? i+3 : end; // scalp overlay, hair card or long lock
        continue;
      }
      if (end > i) {
        kept.set(ix.subarray(i,end),n);
        n+=end-i;
        i=end;
        continue;
      }
    }
    kept[n++]=ix[i++];
    kept[n++]=ix[i++];
    kept[n++]=ix[i++];
  }
  g = new BufferGeometry();
  for (const [k,v] of Object.entries(source.attributes)) g.setAttribute(k,v);
  g.setIndex(new BufferAttribute(kept.subarray(0,n),1));
  g.userData = source.userData;
  trimmed.set(source,g);
  source.addEventListener('dispose',function release() {
    source.removeEventListener('dispose',release);
    trimmed.delete(source);
    g.dispose();
  });
  return g;
}
