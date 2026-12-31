import { distPointToSegment, forEachChunkInRadius } from '../geo.js';
import { tilesReady } from '../startplace.js';
import { mapFootprintClear } from '../parkspot.js';
import { parkingLevel, settleParking } from '../parking-level.js';
import { bodyGap } from '../traffic-clearance.js';
import { sameLevel } from '../levelsep.js';
import { setDriver } from '../cardoor.js';
import { lockDraw } from '../carlocks.js';
import { setCarState } from '../carmesh.js';
import { forgetParts, rememberParts, recallParts } from '../shot-car.js';
import { stationBays } from './site.js';

const KEEP = 420, LIMIT = 6, SEARCH = 70;
// Some desks are in pedestrian precincts. Only if the near kerbs fail,
// look a block farther for a safe road instead of parking inside the square.
export const OUTER_KERB = 155;
const LENGTH = 5, WIDTH = 1.9; // conservative box for both regional patrol models

// The POI survives deep eviction. A fresh copy of the tile can give us a
// different JS object for it. Keep the key even when its driver leaves town.
export const stationCarId = (x,z) => 'u:station:'+Math.round(x*10)+':'+Math.round(z*10);
export const isStationCarId = id => /^u:station:-?\d+:-?\d+$/.test(id);

export function spawnStationCar(traffic,id,x,z,h) {
  const car = traffic.spawnPatrol(x,z,h);
  car.cid = id;
  car.stationPatrol = true;
  // Use the office coordinates for the normal lock draw. A different free
  // bay or a collision reported from a peer must never reroll the lock.
  const [,,sx,sz]=id.split(':');
  car._lockDraw=lockDraw({kind:car.kind,x:sx/10,z:sz/10});
  car.ignition = 'off';
  setDriver(car,null);
  setCarState(car.mesh,false,false);
  return car;
}

// Keep the full carriageway free, including perpendicular roads at a
// junction. Only survey the static map once. A blocked door or a temporary
// obstruction must not permanently consume a station's place in the pool.
function candidates(city,x,z,outer=false) {
  const fixed = stationBays(x,z);
  // Na Spravedlnosti is widened from 5.5 to 8 m at load time, including
  // the parking strip. The surveyed bays straddle its southern kerb.
  if (fixed) return fixed.map(({x,z,heading:h})=>({x,z,h,dedicated:true}));
  const roads = new Set(), segments = [], radius=outer ? OUTER_KERB : SEARCH;
  forEachChunkInRadius(x,z,outer ? 2 : 1,key=>{
    for (const r of city.chunkIndex.get(key)?.roads ?? []) {
      if (roads.has(r) || !r.d || r.br || r.tunnel || r.l>0 || !r.p ||
          r.t==='motorway' || r.t==='motorway_link') continue;
      roads.add(r);
      for (let i=1;i<r.p.length;i++) {
        const [ax,az]=r.p[i-1], [bx,bz]=r.p[i], p={};
        const d=distPointToSegment(x,z,ax,az,bx,bz,p);
        if (d>radius) continue;
        const len=Math.hypot(bx-ax,bz-az);
        if (len<1) continue;
        const dx=(bx-ax)/len, dz=(bz-az)/len;
        const side=(z-p.z)*dx-(x-p.x)*dz>=0 ? 1 : -1;
        segments.push({ ...p, d, dx, dz, len, offset:side*((r.w ?? 6)/2+1.35) });
      }
    }
  });
  segments.sort((a,b)=>a.d-b.d || a.x-b.x || a.z-b.z || a.dx-b.dx || a.dz-b.dz);
  const out=[];
  for (const s of segments.slice(0,outer ? 120 : 12)) {
    const {dx,dz,offset}=s;
    for (const shift of outer ? [0,6,-6,12,-12,18,-18] : [0,6,-6]) {
      if (shift < -s.t*s.len || shift > (1-s.t)*s.len) continue;
      for (const side of [offset,-offset]) {
        const px=s.x+dx*shift-dz*side, pz=s.z+dz*shift+dx*side;
        if (Math.hypot(px-x,pz-z)>radius) continue;
        out.push({x:px,z:pz,h:Math.atan2(-dx,-dz)});
      }
    }
  }
  return out;
}

function overlaps(st,len,wid,car) {
  return Math.abs(car.x-st.x)<20 && Math.abs(car.z-st.z)<20 &&
    bodyGap(st.x,st.z,st.h,len,wid,car.x,car.z,car.heading,car.len,car.wid)<.3;
}

// Lamp posts stream with the detailed street, sometimes after its map tile.
function mastInBay(world,st,y) {
  const poles=world.poles;
  if (!poles) return false;
  for (const p of poles.near(st.x,st.z,3.3)) {
    if (poles.atLevel(p,y) && bodyGap(st.x,st.z,st.h,LENGTH,WIDTH,p.x,p.z,st.h,0,0)<.42) return true;
  }
  return false;
}

export class StationParking {
  constructor(world,traffic,vehicles,parked) {
    this.world=world;
    this.traffic=traffic;
    this.vehicles=vehicles;
    this.parked=parked;
    this.stations=[]; // also used to confirm the station after an arrest
    this.sites=new Map();
    this.live=new Map();
  }

  index(pois) {
    for (const poi of pois ?? []) {
      if (poi.t!=='police' || !poi.p) continue;
      const [x,z]=poi.p;
      if (!Number.isFinite(x) || !Number.isFinite(z)) continue;
      const id=stationCarId(x,z);
      if (this.sites.has(id)) continue;
      this.sites.set(id,{id,x,z});
      this.stations.push(poi);
    }
  }

  // This includes cars the player or a peer moved and then parked again.
  blocks(st,len,wid) {
    for (const car of this.parked) if (car.stationPatrol && overlaps(st,len,wid,car)) return true;
    return false;
  }

  remove(site) {
    const {car}=site;
    const i=this.parked.indexOf(car);
    if (i>=0) this.parked.splice(i,1);
    rememberParts(this,site.id,car);
    this.vehicles.remove(car);
    this.live.delete(site.id);
    site.car=null;
  }

  // Keep the map index for when policing resumes, including streamed tiles.
  clearPatrols() {
    for (const site of this.live.values()) {
      const {car}=site;
      if (this.parked.includes(car) && !car.owned && !car.unlocked && !car.theftAccess &&
          !car.seats?.some(Boolean) && !car.gone && !car.sinking && !car.rocketWreck) this.remove(site);
    }
  }

  reset() {
    for (const site of this.live.values()) {
      if (this.parked.includes(site.car) && !site.car.owned && !site.car.unlocked) this.remove(site);
    }
    this.live.clear();
    this.sites.clear();
    this.stations.length=0;
    forgetParts(this);
  }

  update(x,z,outside,moved) {
    const {world,vehicles,traffic,parked}=this;
    for (const site of this.live.values()) {
      const {car,id}=site;
      // Theft, room handoff, destruction and ownership all outlive a tile.
      // Once handed off, only the normal vehicle lifecycle may remove this car.
      if (car.unlocked || car.theftAccess || car.owned ||
          car.gone || car.sinking || car.rocketWreck || !vehicles.cars.has(car) ||
          !parked.includes(car) || moved?.has(id)) {
        this.live.delete(id);
        site.taken=true;
        site.car=null;
        continue;
      }
      // The first press of E reserves the seat even at a locked door.
      // An interrupted approach or a failed tug leaves the bay in service.
      if (car.seats?.some(Boolean)) continue;
      if (Math.hypot(site.x-x,site.z-z)>=KEEP) { this.remove(site); continue; }
      if (car._parkKick || car.speed || car.x!==site.spot.x || car.z!==site.spot.z) continue;
      const level=parkingLevel(world.city,world,site.spot,car.len,car.wid);
      if (level===null || mastInBay(world,site.spot,level ?? car.y)) this.remove(site);
      else settleParking(car,level);
    }
    if (this.live.size>=LIMIT) return;
    const nearby=[];
    for (const site of this.sites.values()) {
      if (site.car || site.taken || moved?.has(site.id) ||
          Math.hypot(site.x-x,site.z-z)>KEEP*.7 ||
          !tilesReady(world.city,site.x,site.z,(site.extended ? OUTER_KERB : SEARCH)+20)) continue;
      nearby.push(site);
    }
    if (nearby.length+this.live.size>LIMIT)
      nearby.sort((a,b)=>Math.hypot(a.x-x,a.z-z)-Math.hypot(b.x-x,b.z-z));
    for (const site of nearby) {
      site.spots ??= candidates(world.city,site.x,site.z);
      if (site.exhausted && !site.extended && !site.spots[0]?.dedicated &&
          tilesReady(world.city,site.x,site.z,OUTER_KERB+20)) {
        const known=new Set(site.spots.map(st=>st.x+','+st.z+','+st.h));
        for (const st of candidates(world.city,site.x,site.z,true)) {
          if (!known.has(st.x+','+st.z+','+st.h)) site.spots.push(st);
        }
        site.extended=true;
      }
      // Spread rare searches through many short street segments across ticks.
      // A late terrain tile is still pending, not a reason to park farther away.
      let budget=16;
      site.exhausted=true;
      for (const st of site.spots) {
        if (st.clear===false) continue;
        if (!world.terrain.ready(st.x,st.z)) { site.exhausted=false; continue; }
        if (st.clear==null && --budget<0) { site.exhausted=false; break; }
        if (!(st.clear ??= mapFootprintClear(world.city,st.x,st.z,st.h,LENGTH,WIDTH,
          {lanes:!st.dedicated,paths:false,rails:true}))) continue;
        if (Math.hypot(st.x-x,st.z-z)<3.6 || (outside && Math.hypot(st.x-outside.x,st.z-outside.z)<4)) continue;
        const level=parkingLevel(world.city,world,st,LENGTH,WIDTH);
        if (level===null) continue;
        const y=level ?? world.surfaceY(st.x,st.z).y;
        if (mastInBay(world,st,y)) continue;
        let blocked=false;
        for (const c of vehicles.cars) {
          if (c.mesh?.visible!==false && sameLevel(y,c.y) && overlaps(st,LENGTH,WIDTH,c)) { blocked=true; break; }
        }
        if (blocked) continue;
        const car=spawnStationCar(traffic,site.id,st.x,st.z,st.h);
        settleParking(car,level);
        recallParts(this,site.id,car);
        parked.push(car);
        site.spot=st;
        site.car=car;
        site.exhausted=false;
        this.live.set(site.id,site);
        break;
      }
      if (this.live.size>=LIMIT) break;
    }
  }
}
