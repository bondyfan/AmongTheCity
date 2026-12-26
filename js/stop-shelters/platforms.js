// DPMP timetable by stand, checked 26 Dec 2026. A pole can move to the
// kerb, but the platform point is the identity used by the transit graph.
const stands = new Map([
  ['974.5,-638.1', ['1','3 4 7 14 16 17 23 30 33','square']],
  ['961.4,-618.8', ['2','1 2 3 4 5 6 7 8 9 12 13 14 16 17 20 22 23 27 28 30 33 88','square']],
  ['963.9,-686.1', ['3','1 2 5 6 8 9 12 13 22 27 28 88','square']],
  ['693.3,-2002.5', ['1','3 7 17 33','terminal']],
  ['677.1,-1955.2', ['2','3 7 17 33','terminal']],
  ['695.3,-1983.7', ['3','směr Hradec Králové','terminal']],
  ['673.8,-1976.4', ['4','směr Chrudim','terminal']],
  ['1028.4,-1885.4', ['','16 30','campus']],
  ['1057.3,-1872.7', ['','16 30','campus']],
  ['1028.3,-1886', ['','16 30','campus']],
  ['1056,-1872.1', ['','16 30','campus']],
]);
export const standInfo = ([x,z]) => x>670 && x<1060 && z<-610 && z>-2010
  ? stands.get(x+','+z) : undefined;

export function slabBounds(p) {
  return {half:p.w/2+.18, back:-p.d/2-.16, front:p.d/2+(p.terminal ? 1.58 : .32)};
}

export function slabRing(p) {
  const {half,back,front}=slabBounds(p);
  const at=(u,v)=>[p.x+p.nz*u+p.nx*v,p.z-p.nx*u+p.nz*v];
  return [at(-half,back),at(half,back),at(half,front),at(-half,front)];
}

export function stopRoad(roads,x,z) {
  let best=900, road=null, along=0, dx=0, dz=-1, qx=x, qz=z;
  for (const r of roads ?? []) {
    if (!r.d || !r.p) continue;
    let run=0;
    for (let i=1;i<r.p.length;i++) {
      const [a,b]=r.p[i-1], ex=r.p[i][0]-a, ez=r.p[i][1]-b;
      const len=Math.hypot(ex,ez);
      if (!len) continue;
      const s=Math.max(0,Math.min(len,((x-a)*ex+(z-b)*ez)/len));
      const u=a+ex*s/len, v=b+ez*s/len;
      const d=(x-u)**2+(z-v)**2;
      if (d<best) {
        best=d; road=r; along=run+s; dx=ex/len; dz=ez/len; qx=u; qz=v;
      }
      run+=len;
    }
  }
  const side=(z-qz)*dx-(x-qx)*dz>=0 ? 1 : -1;
  return {road,along,dx,dz,qx,qz,side,distance:Math.sqrt(best)};
}

// Masarykovo has kerbside lanes. The paired regional and urban stands on
// Hradecká share a single continuous recess on each side of the road.
export function bayPlan(poi,projection,flat,taper) {
  const {road:r,along,side}=projection;
  if (!r || r.br || !(r.w>=5.4) || poi._coverDistance<r.w/2+3.75) return null;
  const info=standInfo(poi.p);
  if (info?.[2]==='square') return null;
  let centre=along, owner=true;
  if (info?.[2]==='terminal' && r.n==='Hradecká' && r.p[0][0]===679.1) {
    centre=side===1 ? 43 : 25;
    flat=14.5;
    owner=info[0]==='1' || info[0]==='2';
  }
  if (centre<flat+taper || centre+flat+taper>(r._len??Infinity)) return null;
  return {centre,flat,owner};
}

// A nameplate and its post must agree even if the nearest traffic edge
// belongs to a different carriageway. Never shift the actual bus call.
export function markPole(poi,projection,bay) {
  const {road:r,dx,dz,qx,qz,distance,side}=projection;
  if (!r || r.br || distance<.1) return;
  const style=standInfo(poi.p)?.[2];
  const edge=r.w/2+bay;
  const off=style==='terminal' ? edge+1.05 : Math.max(edge+.78,distance);
  if (Math.abs(off-distance)>.001 || style)
    poi._post={x:qx-dz*side*off,z:qz+dx*side*off,dx,dz};
  // The mapped footway can be separated from the road by a lawn. Only
  // pave the boarding length, on the side served by this stop.
  const length=style==='terminal' ? 16 : 14;
  const reach=style==='terminal' ? 12 : (poi._coverDistance ?? off)+(poi._coverDepth ?? 0)+.16;
  const spans=(r._boarding ??= []);
  if (!spans.some(s=>s.along===projection.along && s.side===side)) {
    spans.push({along:projection.along,side,length,reach});
    r._vg=undefined;
  }
}
