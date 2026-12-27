// Cut only the conflicting part of a partition. Preserve gaps in the
// surviving runs, in their new parameter space. Core walls are added later.
function trim(walls, rect) {
  return walls.flatMap(w => {
    const horizontal = w.v0 === w.v1;
    const axis = horizontal ? 'u' : 'v', cross = horizontal ? 'v' : 'u';
    const a=axis+'0', b=axis+'1', start=w[a], len=w[b]-start;
    const fixed=w[cross+'0'];
    if (len<=0 || fixed<rect[cross+'0'] || fixed>rect[cross+'1'] ||
        w[b]<=rect[a] || start>=rect[b]) return w;
    const kept=[];
    for (const [lo,hi] of [[start,rect[a]],[rect[b],w[b]]]) {
      if (hi-lo<.15) continue;
      const t = x => Math.max(0,Math.min(1,(start+x*len-lo)/(hi-lo)));
      const gaps = w.gaps.map(([x,y])=>[t(x),t(y)]).filter(([x,y])=>y>x);
      kept.push({...w,[a]:lo,[b]:hi,gaps});
    }
    return kept;
  });
}

// Keep the stair volume, its landing and the inside face of the entrance
// clear even when recursive subdivision places a partition on the threshold.
export function clearAccess(p, floor, fi) {
  const {core,fr,entrance:e}=p;
  if (core && p.use==='house') {
    const s=core.shaft;
    const box={u0:s.u0-.14,u1:s.u1+.14,v0:s.v0-.14,v1:s.v1+.14};
    floor.walls=trim(floor.walls,box);
    const v=core.runSide?s.v0:s.v1, u=(s.u0+s.u1)/2;
    floor.walls=trim(floor.walls,{u0:u-.73,u1:u+.73,v0:v-1.08,v1:v+1.08});
  }
  if (fi || !e || (p.use==='flats' && p.storeys>=3)) return;
  const u=(e.x-fr.cx)*fr.ux+(e.z-fr.cz)*fr.uz;
  const v=(e.x-fr.cx)*fr.vx+(e.z-fr.cz)*fr.vz;
  const du=e.nx*fr.ux+e.nz*fr.uz, dv=e.nx*fr.vx+e.nz*fr.vz;
  const wide=Math.min(1.34,e.w/2+.27);
  const passage=Math.abs(dv)>.94 && floor.corridorV!=null;
  const endU=passage ? u : u-du*1.52;
  const endV=passage ? floor.corridorV : v-dv*1.52;
  floor.entryPath={u0:Math.min(u,endU)-wide,u1:Math.max(u,endU)+wide,
    v0:Math.min(v,endV)-wide,v1:Math.max(v,endV)+wide};
  floor.walls=trim(floor.walls,floor.entryPath);
}
