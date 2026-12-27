// Match the walk surface and the terrain cut to installed ground slabs.
// Adjacent slab tiles merge without filling concavities or courtyards.
export const MAX_SLAB_RUNS=16;
const snap=x=>Math.round(x*1000)/1000;

function merge(rects,u,v) {
  const rows=[];
  rects.sort((a,b)=>a[v]-b[v] || a[v+2]-b[v+2] || a[u]-b[u]);
  for (const r of rects) {
    const last=rows.at(-1);
    if (last && last[v]===r[v] && last[v+2]===r[v+2] && last[u+2]===r[u]) last[u+2]=r[u+2];
    else rows.push(r);
  }
  return rows;
}

export function groundSlabs(model,tiles,focus) {
  if (!tiles.length) return;
  const {fr,floors}=model.plan, y=floors[0].y;
  const rows=merge(merge(tiles.map(r=>r.map(snap)),0,1),1,0);
  if (rows.length>MAX_SLAB_RUNS) {
    const dx=focus.x-fr.cx,dz=focus.z-fr.cz;
    const u=dx*fr.ux+dz*fr.uz,v=dx*fr.vx+dz*fr.vz;
    const d=r=>Math.max(0,r[0]-u,u-r[2])**2+Math.max(0,r[1]-v,v-r[3])**2;
    rows.sort((a,b)=>d(a)-d(b));
    rows.length=MAX_SLAB_RUNS;
  }
  return {rows,y,level(x,z,h,maxY) {
    if (model.damaged || model.roomsHidden || h<=y || h>y+.55 || maxY<y) return h;
    const dx=x-fr.cx,dz=z-fr.cz;
    const u=dx*fr.ux+dz*fr.uz,v=dx*fr.vx+dz*fr.vz;
    for (const r of rows)
      if (u>=r[0] && u<=r[2] && v>=r[1] && v<=r[3]) return y;
    return h;
  }};
}
