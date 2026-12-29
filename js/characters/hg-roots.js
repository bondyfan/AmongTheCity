import { fibreEnd, scalpStrip } from './hg-hair.js';

// Coarse triangles cut through the more rounded skin between vertices.
// Lift only the solid underlayer, never the brows or transparent cards.
// Negative values request a lift in tenths of a millimetre at upload.
// Face banks validate the original positions, including on the far LOD.
export function coarseRoots(uv,feature,level) {
  const mask = new Int8Array(feature.length);
  const lift = level===1 ? -52 : -84;
  for (let i=0; i<feature.length; i++) {
    if (feature[i]!==2) continue;
    const u=uv[2*i], v=uv[2*i+1];
    if (u<24576 || u>=28672 || v<49152 || (u===26500 && v===55900)) continue;
    mask[i]=lift;
  }
  return mask;
}

// HGN1 stores the scalp in the face half of the atlas. The other hair
// geometry is a mix of textured cards, tapered locks, brows and lashes.
// Encode 1..126 for distance inside the hairline, 127 for hair above it.
// Keep all source indices, UVs and feature IDs intact for trim and motion.
export function hairRoots(g) {
  const { position:p, uv, feature } = g.attributes;
  const ix = g.index.array, mask = new Int8Array(p.count);
  const links = new Map(), points = new Map(), perimeter = new Set();
  const link = i => {
    if (links.has(i)) return links.get(i);
    // Weld the split UV seam with the original 1/16000 m position key.
    const key = Math.round(p.getX(i)*16000) + 65536*Math.round(p.getY(i)*16000)
      + 4294967296*Math.round(p.getZ(i)*16000);
    if (!points.has(key)) points.set(key,i);
    const id = points.get(key);
    links.set(i,id);
    return id;
  };
  const edge = (a,b) => {
    const key = Math.min(a,b)*65536+Math.max(a,b);
    if (!perimeter.delete(key)) perimeter.add(key);
  };
  for (let t=0; t<ix.length;) {
    const i=ix[t], j=ix[t+1], k=ix[t+2];
    if (feature.getX(i)===2) {
      if (uv.getX(i)>.5) {
        const a=link(i), b=link(j), c=link(k);
        edge(a,b); edge(b,c); edge(c,a);
      } else {
        const end=fibreEnd(ix,uv,t);
        if (end>t) {
          if (scalpStrip(t,end)) mask.fill(127,i,i+2+(end-t)/3);
          t=end;
          continue;
        }
        if (end<0) mask[i]=mask[j]=mask[k]=127;
      }
    }
    t+=3;
  }
  // Compute once per loaded close mesh. A short physical fade works across
  // different head sizes and stays fixed when the head turns.
  const border = new Set();
  for (const e of perimeter) { border.add(e%65536); border.add(Math.floor(e/65536)); }
  const rim = Array.from(border);
  const width = .025;
  for (const i of links.keys()) {
    const x=p.getX(i), y=p.getY(i), z=p.getZ(i);
    let d=width*width;
    for (const j of rim) {
      const dy=y-p.getY(j);
      if (dy*dy>=d) continue;
      const dx=x-p.getX(j), dz=z-p.getZ(j);
      d=Math.min(d,dx*dx+dy*dy+dz*dz);
    }
    mask[i]=1+Math.round(125*Math.sqrt(d)/width);
  }
  return mask;
}
