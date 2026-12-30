import { BufferAttribute, BufferGeometry } from 'three';

// Partition the actual indexed body, including glass, paint, badges and lights.
// Each cut vertex interpolates ALL channels at the same point on the edge. A
// triangle crossing the shut line leaves complementary pieces on both sides.
export function cutBody(source, spec, splitDoors=false) {
  const { hingeZ, sill, tail, width, topWidth, hingeY, belt } = spec;
  const taper = Math.max(0, width - topWidth) / Math.max(.12, hingeY - belt);
  const planes = splitDoors ? [x=>x] : [
    (x,y,z) => z - hingeZ,
    (x,y,z) => y - sill,
    (x,y,z) => width - x,
    (x,y,z) => width + x,
    (x,y,z) => width - x - taper * (y - belt),
    (x,y,z) => width + x - taper * (y - belt),
    // Keep the rear wheel wells and their liners in the fixed body.
    (x,y,z) => y - sill + .36 * (z - tail + .16),
  ];
  const {position, cfx} = source.attributes;
  const channels = Object.entries(source.attributes).map(([name, a]) =>
    ({ name, n:a.itemSize, src:a.array, extra:[] }));
  const points = channels.find(a => a.name === 'position');
  const count = position.count;
  function value(a, i, j) {
    return i < count ? a.src[i*a.n+j] : a.extra[(i-count)*a.n+j];
  }
  function crossing(i, j, t) {
    if (t <= 0) return i;
    if (t >= 1) return j;
    const index = count + points.extra.length/3;
    for (const a of channels) for (let k=0; k<a.n; k++) {
      const start = value(a,i,k);
      a.extra.push(start + (value(a,j,k) - start)*t);
    }
    return index;
  }
  const distance = (plane, i) => plane(value(points,i,0), value(points,i,1), value(points,i,2));
  const fixed = [], lid = [], edges = [];
  function fan(p, list) {
    for (let i=2; i<p.length; i++) list.push(p[0], p[i-1], p[i]);
  }
  const indices = source.index.array;
  for (let k=0; k<indices.length; k+=3) {
    const a=indices[k], b=indices[k+1], c=indices[k+2];
    if (!splitDoors && (Math.max(position.getZ(a),position.getZ(b),position.getZ(c)) < hingeZ ||
        Math.max(position.getY(a),position.getY(b),position.getY(c)) < sill)) {
      fixed.push(a,b,c);
      continue;
    }
    let polygon = [a,b,c];
    for (const plane of planes) {
      let prev = polygon.at(-1), d0 = distance(plane,prev);
      const inside = [], outside = [];
      for (const v of polygon) {
        const d = distance(plane,v);
        if ((d0 < 0) !== (d < 0)) {
          const cut = crossing(prev,v,d0/(d0-d));
          outside.push(cut);
          inside.push(cut);
        }
        (d < 0 ? outside : inside).push(v);
        prev = v;
        d0 = d;
      }
      fan(outside,fixed);
      polygon = inside;
      if (polygon.length < 3) break;
    }
    if (polygon.length < 3) continue;
    fan(polygon,lid);
    // Only the cut through the steel has a return. Decal and glass overlays
    // must not generate extra seals or faces underneath the open hatch.
    if (!splitDoors && cfx.getX(a) === 1) {
      for (let i=0; i<polygon.length; i++) {
        const u=polygon[i], v=polygon[(i+1)%polygon.length];
        const plane = planes.findIndex(p => Math.abs(distance(p,u)) < 1e-6 && Math.abs(distance(p,v)) < 1e-6);
        if (plane >= 0) edges.push({plane,ends:[u,v].map(id =>
          [value(points,id,0),value(points,id,1),value(points,id,2)])});
      }
    }
  }
  // Compact the pieces separately. WebGPU also reads lamp positions from
  // the vertex arrays directly, even for vertices outside an index range.
  function piece(list) {
    const remap = new Int32Array(count + points.extra.length/3).fill(-1);
    const vertices = [];
    for (let k=0; k<list.length; k++) {
      const v=list[k];
      if (remap[v] === -1) remap[v] = vertices.push(v)-1;
      list[k] = remap[v];
    }
    const geo = new BufferGeometry();
    for (const a of channels) {
      const out = new Float32Array(vertices.length*a.n);
      for (let i=0; i<vertices.length; i++)
        for (let j=0; j<a.n; j++) out[i*a.n+j] = value(a,vertices[i],j);
      geo.setAttribute(a.name, new BufferAttribute(out,a.n));
    }
    geo.setIndex(list);
    geo.computeBoundingSphere();
    return geo;
  }
  return { shell:piece(fixed), lid:piece(lid), edges };
}
