// The kerbed verges are raised ribbons. Plant the existing turf instances
// on those triangles, where the terrain underneath is often 30 cm lower.
// The turf ring moves every few metres. Cache the grid bounds of each
// triangle with the geometry so dropping a streamed chunk releases them.
const strips = new WeakMap();
function grassFaces(g, x0, z0, scale, spacing) {
  const cached = strips.get(g);
  const { position:p, surf, uv } = g.attributes;
  const index = g.index;
  if (cached && cached.x0 === x0 && cached.z0 === z0 && cached.spacing === spacing &&
      cached.sx === scale.x && cached.sy === scale.y && cached.sz === scale.z &&
      cached.p === p && cached.positionVersion === p.version && cached.index === index && cached.indexVersion === index?.version &&
      cached.surf === surf && cached.surfVersion === surf.version && cached.uv === uv && cached.uvVersion === uv.version)
    return cached.faces;
  const data = [];
  let bands;
  for (let i = 0, n = index?.count ?? surf.count; i < n; i += 3) {
    const v = index ? index.getX(i) : i;
    // Graded backs of kerbs have no lane UV. A paved back is still
    // paving, even where it slopes down into the lawn.
    const material = surf.getX(v);
    if (material !== 0 && material !== 1 && material !== 12) continue;
    const lane = uv.getY(v);
    if (lane < .49 && lane !== 0) continue;
    const b = index ? index.getX(i+1) : i+1, c = index ? index.getX(i+2) : i+2;
    // The ground quad also has a grass surface id. Only sample an
    // unmarked sloping face in a mesh that actually contains road bands.
    if (lane === 0 && material !== 12) {
      if (!(bands ??= hasBands(g))) continue;
      const dy=Math.max(Math.abs(p.getY(b)-p.getY(v)),Math.abs(p.getY(c)-p.getY(v)));
      if (dy*scale.y<.08) continue;
    }
    const ax=x0+p.getX(v)*scale.x, az=z0+p.getZ(v)*scale.z;
    const bx=x0+p.getX(b)*scale.x, bz=z0+p.getZ(b)*scale.z;
    const cx=x0+p.getX(c)*scale.x, cz=z0+p.getZ(c)*scale.z;
    data.push(Math.floor(Math.min(ax,bx,cx)/spacing),Math.floor(Math.max(ax,bx,cx)/spacing),
              Math.floor(Math.min(az,bz,cz)/spacing),Math.floor(Math.max(az,bz,cz)/spacing),
              v,b,c,material === 12 ? 1 : 0);
  }
  const faces = new Int32Array(data);
  strips.set(g, {faces,x0,z0,spacing,sx:scale.x,sy:scale.y,sz:scale.z,
    p,positionVersion:p.version,index,indexVersion:index?.version,
    surf,surfVersion:surf.version,uv,uvVersion:uv.version});
  return faces;
}

function hasBands(g) {
  const {surf}=g.attributes;
  for(let i=0;i<surf.count;i++) {
    const s=surf.getX(i);
    if (s===6 || s===12 || s===11) return true;
  }
  return false;
}

// Scan only the turf ring. Respect both the chunk origin and the scale
// and offset used by the worker codec for quantised positions.
export function vergeHeights(built, ring, spacing, heights, random, hard = null) {
  heights.fill(NaN);
  hard?.fill(0);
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
      const tri = grassFaces(g,x0,z0,scale,spacing);
      for (let k=0; k<tri.length; k+=8) {
        if (tri[k]>ring.i1 || tri[k+1]<ring.i0 || tri[k+2]>ring.j1 || tri[k+3]<ring.j0) continue;
        const i0=Math.max(ring.i0,tri[k]), i1=Math.min(ring.i1,tri[k+1]);
        const j0=Math.max(ring.j0,tri[k+2]), j1=Math.min(ring.j1,tri[k+3]);
        const a=tri[k+4], b=tri[k+5], c=tri[k+6], paved=tri[k+7];
        if (paved && !hard) continue;
        const ax=x0+p.getX(a)*scale.x, az=z0+p.getZ(a)*scale.z;
        const bx=x0+p.getX(b)*scale.x, bz=z0+p.getZ(b)*scale.z;
        const cx=x0+p.getX(c)*scale.x, cz=z0+p.getZ(c)*scale.z;
        const ux=bx-ax, uz=bz-az, vx=cx-ax, vz=cz-az, det=ux*vz-uz*vx;
        if (Math.abs(det)<.001) continue;
        for (let j=j0; j<=j1; j++) for (let i=i0; i<=i1; i++) {
          const x=(i+random(i,j,1))*spacing-ax, z=(j+random(i,j,2))*spacing-az;
          const u=(x*vz-z*vx)/det, v=(z*ux-x*uz)/det;
          if (u<0 || v<0 || u+v>1) continue;
          const slot=(j-ring.j0)*width+i-ring.i0;
          if (paved) { hard[slot]=1; continue; }
          const height=y0+scale.y*((1-u-v)*p.getY(a)+u*p.getY(b)+v*p.getY(c));
          if (!(heights[slot]>=height)) heights[slot]=height;
        }
      }
    }
  }
}
