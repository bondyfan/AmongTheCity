import { CHUNK, INTERIOR, WALK } from '../config.js';
import { chunkKey, pointInPolygon } from '../geo.js';
import { hasInterior, streetPlan } from '../interiors.js';
import { landmarkOf } from '../landmarks.js';
import { tilesReady } from '../startplace.js';
import { nearestSeg } from '../roadsegments.js';
import { bayAt, vergeAt } from '../streets.js';
import { stations } from './stations.js';
import { atFront, stationId } from './site.js';

const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const cellAt=(world,x,z)=>world.city.chunkIndex.get(chunkKey(x,z));

// The streamed list is a presence check only. Distance is always from the
// original arrest, including when a second station needs to be loaded.
export function nearestStations(origin, region) {
  return (stations[region]??[]).map(([x,z,name])=>({x,z,name}))
    .sort((a,b)=>distance(a,origin)-distance(b,origin));
}

function surface(cell,x,z) {
  const seg={};
  let walk=false;
  for (const r of cell.roads) {
    if (r.br || r.tunnel || !r.p?.length) continue;
    const s=nearestSeg(r,x,z,r.w/2+5,seg);
    if (!Number.isFinite(seg.d)) continue;
    if (!r.d) {
      if (seg.d<=r.w/2+.1 && !['steps','cycleway','track'].includes(r.t)) walk=true;
      continue;
    }
    const edge=seg.d-r.w/2-(r._bays?bayAt(r,s,seg.e):0);
    if (edge<WALK.radius+.2) return -1;
    const verge=vergeAt(r,s,seg.e>0?1:0);
    if (verge.t===1 && edge<=verge.w+.1) walk=true;
  }
  if (!walk) walk=cell.paved?.some(p=>p.t!=='parking' && p.o && pointInPolygon(x,z,p.o));
  return walk?1:0;
}

// Use the same height band as the player's walking capsule, including live
// vehicle hulls. Check every stride, not just the two ends of the route.
export function safeFoot(world,x,z) {
  const cell=cellAt(world,x,z);
  if (!cell || !world.terrain.ready(x,z)) return null;
  const y=world.walkY(x,z);
  if (!Number.isFinite(y) || world.buildingHitAt(x,y+1.4,z) || world.collide({x,z},WALK.radius+.07,{
    interior:true,remoteProbe:true,aboveY:y+.3,yLo:y+INTERIOR.stepUp-.06,yHi:y+INTERIOR.headroom,
  })) return null;
  const kind=surface(cell,x,z);
  return kind<0?null:{x,z,y,paved:!!kind};
}

export function walkRoute(world,door,end,custom=false) {
  const length=distance(door,end), n=Math.ceil(length/.24);
  let prev=null, last=null;
  for(let i=0;i<=n;i++) {
    const p=safeFoot(world,door.x+(end.x-door.x)*i/n,door.z+(end.z-door.z)*i/n);
    if (!p || (prev && Math.abs(p.y-prev.y)>.32)) break;
    prev=p;
    if (i*length/n>=1.15 && (custom || p.paved)) last=p;
  }
  if (!last || (custom && distance(last,end)>.01)) return null;
  // The lens lands vertically above the pavement. An arcade can be safe
  // for walking but would put its roof right through the descent.
  if (world.roofY(last.x,last.z,Infinity)>last.y+1) return null;
  return {door,outside:last,heading:Math.atan2(door.x-last.x,door.z-last.z)};
}

// A walkable alley can be narrower than the frontal shot. In that case
// prefer walking along the pavement with the camera looking down the street.
function frontClear(world,{outside:p,heading}) {
  for(let d=.3;d<=5.7;d+=.3) {
    const x=p.x-d*Math.sin(heading), z=p.z-d*Math.cos(heading);
    if (world.roofY(x,z,Infinity)>p.y+1 || world.buildingHitAt(x,p.y+1.6,z) ||
        world.interiors.occupied(x,p.y+1.6,z,.36)) return false;
  }
  return true;
}

function stationRoute(world,p) {
  const building=world.buildingAt(p.x,p.z);
  if (!building || building.t==='roof') return null;
  const model=landmarkOf(building);
  if (model?.id===stationId) {
    for(const u of [-1.59,1.59]) {
      const route=walkRoute(world,atFront(u,1.08),atFront(u,6.85),true);
      if (route) return {...route,name:'Policie ČR · Pardubice 1 · Na Spravedlnosti 2516'};
    }
    return null;
  }
  if (model || !hasInterior(building)) return null;
  // Same street-facing doorway as the streamed facade, including long blocks
  // with several lobbies. Never treat a POI centroid as an outdoor spawn.
  const cell=cellAt(world,...building.o[0]);
  const plan=building._plan ?? streetPlan(building,cell?.roads,cell?.buildings,0);
  const doors=plan.block?.entrances ?? (plan.entrance?[plan.entrance]:[]);
  let shortView=null;
  for (const e of [...doors].sort((a,b)=>distance(p,a)-distance(p,b))) {
    const at=(d,u=0)=>({x:e.x+e.nx*d+e.nz*u,z:e.z+e.nz*d-e.nx*u});
    for (const [d,u] of [[6.5,0],[1.95,4.8],[1.95,-4.8],[2.5,3],[2.5,-3],[1.3,3],[1.3,-3]]) {
      const route=walkRoute(world,at(.91),at(d,u));
      if (!route) continue;
      if (frontClear(world,route)) return {...route,name:p.name};
      shortView??={...route,name:p.name};
    }
  }
  return shortView;
}

function built(world,p,ring) {
  const x=Math.floor(p.x/CHUNK), z=Math.floor(p.z/CHUNK);
  for (let i=-ring;i<=ring;i++) for (let j=-ring;j<=ring;j++) {
    const key=(x+i)+','+(z+j);
    if (!world.built.has(key) || world._stale?.has(key) ||
        (Math.abs(i)<=1 && Math.abs(j)<=1 && world._detail && world._detail.get(key)!=='full')) return false;
  }
  return true;
}

function nearbyPavement(world,origin) {
  for (const r of [3,5,8,11,15,20,26,34,43,54]) for (let i=0;i<24;i++) {
    const x=origin.x+r*Math.cos(i*Math.PI/12), z=origin.z+r*Math.sin(i*Math.PI/12);
    const cell=cellAt(world,x,z);
    if (!cell || surface(cell,x,z)!==1) continue;
    const p=safeFoot(world,x,z);
    if (p) return {outside:p};
  }
  return null;
}

// While the card is opaque, stream around the candidate without ever
// placing the body on guessed terrain. No asynchronous callback moves it.
export function stationTransfer(origin, region) {
  const queue=nearestStations(origin,region).slice(0,4);
  let target=queue.shift(), wait=0, total=0, requested=false;
  return {
    get focus() { return target??origin; },
    step(dt,world,pois,canLeave=true) {
      const p=this.focus;
      if (!requested) {
        requested=true;
        world.city.ensureTiles?.(p.x,p.z)?.catch?.(()=>{});
        world.terrain.ensure(p.x,p.z);
      }
      wait+=dt;
      total+=dt;
      if (!canLeave) return null;
      const local=world.terrain.ready(p.x,p.z) && tilesReady(world.city,p.x,p.z,90) && built(world,p,1);
      if (!target) {
        if (local) return nearbyPavement(world,origin)??{};
        return wait>=4?{}:null;
      }
      if (local) {
        const skyline=tilesReady(world.city,p.x,p.z,250) && built(world,p,2);
        if (!skyline && wait<3.2) return null;
        const found=pois.some(s=>s.t==='police' && Math.hypot(s.p[0]-p.x,s.p[1]-p.z)<1);
        const route=found && stationRoute(world,p);
        if (route) return {...route,compact:!skyline};
      } else if (wait<8 && total<20) return null;
      target=total<20?queue.shift():null;
      wait=0;
      requested=false;
      return null;
    },
  };
}
