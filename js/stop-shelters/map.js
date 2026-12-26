import { surveyed } from './survey.js';
import { standInfo, stopRoad } from './platforms.js';

const types=new Set(['commercial','civic','roof','transportation','shelter','shed','yes']);
const terminalWays=new Set(['670,-1952','696.9,-1965.2']); // OSM 1156164994/5
const onCampus=([x,z])=>x===1029.5 && z===-1889.2;

function matches(b,list,tx,tz) {
  if (!list) return false;
  const [x,z]=b.o[0], a=Math.round(x*10)-tx*48000, c=Math.round(z*10)-tz*48000;
  for(let i=0;i<list.length;i+=4) {
    if (list[i]!==a || list[i+1]!==c) continue;
    const [u,v]=b.o[b.o.length>>1];
    if (list[i+2]===Math.round(u*10)-tx*48000 && list[i+3]===Math.round(v*10)-tz*48000) return true;
  }
  return false;
}

// Fit the surveyed long edge. A stop's direction of travel and its
// shelter's open side are perpendicular, even across a divided avenue.
function footprint(ring) {
  let length=0, nx=0, nz=0;
  for (let i=0;i<ring.length;i++) {
    const [a,b]=ring[i], [c,d]=ring[(i+1)%ring.length], L=Math.hypot(c-a,d-b);
    if(L>length) {length=L; nx=(b-d)/L; nz=(c-a)/L;}
  }
  if (!length) return;
  let left=Infinity, right=-Infinity, back=Infinity, front=-Infinity;
  for (const [x,z] of ring) {
    const u=x*nz-z*nx, v=x*nx+z*nz;
    left=Math.min(left,u); right=Math.max(right,u);
    back=Math.min(back,v); front=Math.max(front,v);
  }
  const u=(left+right)/2, v=(back+front)/2;
  let w=right-left, d=front-back;
  const x=nz*u+nx*v,z=-nx*u+nz*v;
  if (d>w) { [nx,nz]=[nz,-nx]; [w,d]=[d,w]; }
  return {x,z,nx,nz,w,d};
}

function campusRoof(id) {
  const x=1029.5, z=-1889.2, c=1/Math.hypot(1,.165), s=.165*c;
  // OSM 10674500077 is a point at the bench. Match the local pole and
  // preserve the separate garage behind Studentská.
  const o=[[-2,-.55],[2,-.55],[2,1.3],[-2,1.3]].map(([u,v])=>[x+c*u+s*v,z-s*u+c*v]);
  return {_id:id,o,t:'roof',busShelter:true};
}

export function mapShelters(data,buildings,pointId) {
  const {tx,tz}=data, town=tx===0 && tz===-1;
  const list=surveyed[tx+'_'+tz];
  if (!town && !list && !buildings.some(b=>b.busShelter)) return;
  const stops=(data.pois??[]).filter(p=>p.t==='bus_stop' && p.p);
  if (!stops.length) return;
  if (town) {
    for(const poi of stops) if (standInfo(poi.p)) poi._shelterSite=true;
    if (data.furniture?.some(f=>f.k==='shelter' && onCampus(f.p)) &&
        !buildings.some(b=>b._id===pointId || b.o?.some(([x,z])=>Math.hypot(x-1029.5,z+1889.2)<2.35)))
      buildings.push(campusRoof(pointId));
  }
  for(const b of buildings) {
    if (b._stopShelter || b._pernerShelter!=null || b._lm || b.y || b.i || b.u ||
        !types.has(b.t) || !(b.o?.length>=3)) continue;
    const terminal=town && b.t==='roof' && terminalWays.has(b.o[0].join());
    if (!terminal && !b.busShelter && !matches(b,list,tx,tz)) continue;
    const p=footprint(b.o);
    if (!p || p.w<1.6 || p.w>85 || p.d<.8 || p.d>10) continue;
    // The three islands in front of Brno hlavní nádraží belong to the
    // station model (brno-nadrazi/registry). Six of its roofs also have
    // the public_transport tag. Keep their original match keys intact.
    if (p.x>61312 && p.x<61370 && p.z>93460 && p.z<93517) continue;
    let poi, distance=24;
    for(const stop of stops) {
      if (stop.uncovered) continue;
      const d=Math.hypot(stop.p[0]-p.x,stop.p[1]-p.z);
      if (d<distance) {distance=d;poi=stop;}
    }
    if (!poi) continue;
    const road=stopRoad(data.roads,p.x,p.z);
    const u=(road.road?road.qx:poi.p[0])-p.x, v=(road.road?road.qz:poi.p[1])-p.z;
    if (p.nx*u+p.nz*v<0) {p.nx=-p.nx;p.nz=-p.nz;}
    p.terminal=terminal;
    p.square=standInfo(poi.p)?.[2]==='square';
    p.wide=terminal || p.d>4.5;
    p.height=terminal ? 3.92 : p.wide ? 3.35 : 2.56;
    poi._shelterSite=true;
    // Keep an inferred bay out of the surveyed waiting area. The actual
    // kerb allowance is measured after geo.pave has widened the road.
    if (!p.wide && road.road) {
      poi._coverDistance=road.distance-p.d/2;
      poi._coverDepth=p.d;
    }
    b._stopShelter=p;
    if (b._lm==='') delete b._lm;
    b.t='roof'; b.y=p.height; b.h=p.height+(p.wide ? .35 : .14); b.r='flat';
  }
}
