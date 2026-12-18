// The kerbed verges are raised ribbons. Plant the existing turf instances
// on those triangles, where the terrain underneath is often 30 cm lower.
// Keep only indices, keyed by geometry, so streamed chunks can be collected.
const strips = new WeakMap();
function grassFaces(g) {
  let faces = strips.get(g);
  if (faces) return faces;
  const { surf, uv } = g.attributes;
  const index = g.index;
  faces = [];
  for (let i = 0, n = index?.count ?? surf.count; i < n; i += 3) {
    const v = index ? index.getX(i) : i;
    if (surf.getX(v) !== 0 || uv.getY(v) < .49) continue;
    faces.push(v, index ? index.getX(i+1) : i+1, index ? index.getX(i+2) : i+2);
  }
  strips.set(g, faces);
  return faces;
}

// Scan only the turf ring. Respect both the chunk origin and the scale
// and offset used by the worker codec for quantised positions.
export function vergeHeights(built, ring, spacing, heights, random) {
  heights.fill(NaN);
  const width = ring.i1 - ring.i0 + 1;
  for (const group of built.values()) {
    if (!group) continue;
    for (const mesh of group.children) {
      const g = mesh.geometry;
      if (!g?.attributes.surf || !g.attributes.uv) continue;
      const p = g.attributes.position, scale = mesh.scale;
      const x0 = group.position.x + mesh.position.x;
      const y0 = group.position.y + mesh.position.y;
      const z0 = group.position.z + mesh.position.z;
      // A long road can be owned by a cell beyond its immediate neighbours.
      // Test its actual bounding sphere rather than the owner's centre.
      const bounds = g.boundingSphere;
      if (bounds) {
        const reach = bounds.radius * Math.max(scale.x,scale.z) + width*spacing*.5;
        if (Math.abs(x0+bounds.center.x*scale.x-ring.cx) > reach ||
            Math.abs(z0+bounds.center.z*scale.z-ring.cz) > reach) continue;
      }
      const tri = grassFaces(g);
      for (let k=0; k<tri.length; k+=3) {
        const a=tri[k], b=tri[k+1], c=tri[k+2];
        const ax=x0+p.getX(a)*scale.x, az=z0+p.getZ(a)*scale.z;
        const bx=x0+p.getX(b)*scale.x, bz=z0+p.getZ(b)*scale.z;
        const cx=x0+p.getX(c)*scale.x, cz=z0+p.getZ(c)*scale.z;
        const i0=Math.max(ring.i0,Math.floor(Math.min(ax,bx,cx)/spacing));
        const i1=Math.min(ring.i1,Math.floor(Math.max(ax,bx,cx)/spacing));
        const j0=Math.max(ring.j0,Math.floor(Math.min(az,bz,cz)/spacing));
        const j1=Math.min(ring.j1,Math.floor(Math.max(az,bz,cz)/spacing));
        if (i0>i1 || j0>j1) continue;
        const ux=bx-ax, uz=bz-az, vx=cx-ax, vz=cz-az, det=ux*vz-uz*vx;
        if (Math.abs(det)<.001) continue;
        for (let j=j0; j<=j1; j++) for (let i=i0; i<=i1; i++) {
          const x=(i+random(i,j,1))*spacing-ax, z=(j+random(i,j,2))*spacing-az;
          const u=(x*vz-z*vx)/det, v=(z*ux-x*uz)/det;
          if (u<0 || v<0 || u+v>1) continue;
          heights[(j-ring.j0)*width+i-ring.i0] =
            y0+scale.y*((1-u-v)*p.getY(a)+u*p.getY(b)+v*p.getY(c));
        }
      }
    }
  }
}
