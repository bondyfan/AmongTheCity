import { BufferAttribute, BufferGeometry, Vector3 } from 'three';

// One curved midpoint per shared edge. Retain the atlas seams, feature
// islands and the four strongest skin influences. This gives the shoulders,
// cheeks and cuffs enough vertices to take bends without faceted outlines.
function refine(src) {
  const dst = new BufferGeometry();
  const attr = src.attributes, n = attr.position.count, idx = src.index.array;
  const out = {}, edges = new Map();
  const cuts = new (n+idx.length<=65535 ? Uint16Array : Uint32Array)(4*idx.length);
  for (const [key, a] of Object.entries(attr)) {
    const data = new a.array.constructor((n+idx.length)*a.itemSize);
    data.set(a.array);
    out[key] = data;
  }
  const a = new Vector3(), b = new Vector3(), along = new Vector3(), normal = new Vector3();
  const point = new Vector3();
  const ids = new Uint16Array(8), weights = new Float32Array(8);
  function skin(i,j,m) {
    let count = 0;
    for (let k=0;k<8;k++) {
      const o = k<4 ? i*4+k : j*4+k-4;
      const bone = out.skinIndex[o], w = out.skinWeight[o];
      if (!w) continue;
      let slot = 0;
      while (slot<count && ids[slot]!==bone) slot++;
      if (slot===count) {
        ids[count] = bone;
        weights[count++] = w;
      } else weights[slot] += w;
    }
    let sum=0;
    for (let k=0;k<Math.min(4,count);k++) {
      let best = 0;
      for (let o=1;o<count;o++) if (weights[o]>weights[best]) best=o;
      out.skinIndex[4*m+k] = ids[best];
      out.skinWeight[4*m+k] = weights[best];
      sum += weights[best];
      weights[best] = 0;
    }
    for (let k=0;k<4;k++) out.skinWeight[4*m+k]/=sum;
  }
  function half(i,j) {
    const key = i<j ? i*n+j : j*n+i;
    let m = edges.get(key);
    if (m!==undefined) return m;
    m = n+edges.size;
    edges.set(key,m);
    a.fromBufferAttribute(attr.normal,i);
    b.fromBufferAttribute(attr.normal,j);
    normal.addVectors(a,b).normalize().toArray(out.normal,m*3);
    const pos = attr.position;
    along.fromBufferAttribute(pos,j);
    point.fromBufferAttribute(pos,i);
    along.sub(point);
    point.addScaledVector(along,.5);
    // Project on both tangent planes. Avoid inflating sharp garment edges,
    // hair cards or the fine details around the eyes.
    if (a.dot(b)>.48 && out.feature[i]!==2) {
      const curve = out.feature[i]===1 ? .085 : .064;
      point.addScaledVector(a,-curve*along.dot(a)).addScaledVector(b,curve*along.dot(b));
    }
    point.toArray(out.position,m*3);
    out.feature[m] = out.feature[i];
    for (let k=0;k<2;k++) out.uv[m*2+k] = (out.uv[i*2+k]+out.uv[j*2+k])*.5;
    skin(i,j,m);
    return m;
  }
  // Mixed heads, hat trims and salon cuts share the full index buffer.
  // Translate their draw range as each triangle becomes one or four.
  const first=src.drawRange.start, end=first+src.drawRange.count;
  let used=0, start=0, stop;
  for (let o=0;o<idx.length;o+=3) {
    if (o===first) start=used;
    if (o===end) stop=used;
    const i=idx[o], j=idx[o+1], k=idx[o+2];
    if (out.feature[i]===2) { cuts[used++]=i; cuts[used++]=j; cuts[used++]=k; continue; }
    const ab=half(i,j), bc=half(j,k), ca=half(k,i);
    cuts.set([i,ab,ca,ab,j,bc,ca,bc,k,ab,bc,ca],used);
    used+=12;
  }
  for (const [key, array] of Object.entries(out)) {
    const a=attr[key];
    dst.setAttribute(key,new BufferAttribute(array.slice(0,(n+edges.size)*a.itemSize),a.itemSize,a.normalized));
  }
  dst.setIndex(new BufferAttribute(cuts.slice(0,used),1));
  dst.setDrawRange(start,(stop ?? used)-start);
  dst.computeBoundingBox();
  return dst;
}

const cache = new WeakMap();
export function tailored(mesh) {
  const src = mesh.geometry;
  if (!src.index || src.attributes.color || !src.attributes.normal || !src.attributes.uv) return;
  let shape = cache.get(src);
  if (!shape) {
    shape = { users:0, geo:refine(src) };
    cache.set(src,shape);
  }
  shape.users++;
  return {
    show(on) {
      // The winter wardrobe can exchange this mesh for a cropped one.
      if (on && mesh.geometry===src) mesh.geometry=shape.geo;
      if (!on && mesh.geometry===shape.geo) mesh.geometry=src;
    },
    dispose() {
      this.show(false);
      if (--shape.users===0) {
        cache.delete(src);
        shape.geo.dispose();
      }
    },
  };
}
