// Offline physics bench. One run at a time under atc-heavy. The observer
// follows the BMW to keep scheduled traffic and parking streamed in, or
// stays at the station to exercise the other end of the streaming radius.
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { stubVehicles } from './flow-harness.mjs';
import './car-canvas.mjs';
import { START, distance, FINISH } from '../server-city/races/course.js';
import { heightsFromBytes } from '../js/mapgrid.js';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
register(new URL('./three-alias.mjs',import.meta.url));
const read=name=>readFile(new URL('../public/'+name,import.meta.url));
globalThis.fetch=async name=>{
  assert.ok(!String(name).includes('://'));
  try { return new Response(await read(name)); }
  catch { return new Response(null,{status:404}); }
};
globalThis.requestAnimationFrame=fn=>setImmediate(()=>fn(0));
const { loadCity }=await import('../js/geo.js');
const { Terrain }=await import('../js/terrain.js');
const { CityWorld, conformTerrainTile }=await import('../js/city.js');
const { prepareRaceMap, prepareBuses, raceTraffic }=await import('../js/race/traffic.js');
const { Traffic, settlementFactor }=await import('../js/traffic.js');
const { wireCityLife }=await import('../js/citylife.js');
const { ParkingLots }=await import('../js/parkinglots.js');
const { KerbParking, inKerbStall, KERB_INTRUDES }=await import('../js/kerbparking.js');
const { Vehicles, kindOf }=await import('../js/vehicles.js');
const { Scene }=await import('three');
const { createOrganizerDriver }=await import('../js/race/organizer-driver.js');
const { organizerRoad }=await import('../js/race/organizer-road.js');

const root='data/regions/cz/';
const city=await loadCity(root+'manifest.json');
await city.ensureTiles(START.x,START.z);
assert.equal(await prepareRaceMap(city),true);
const terrain=new Terrain();
for (let x=-1;x<=1;x++) for (let z=-2;z<=0;z++) {
  const file=await read(root+'terrain/'+x+'_'+z+'.atg');
  terrain.grids.set(x+','+z,heightsFromBytes(gunzipSync(file),241));
}
conformTerrainTile(terrain,city,0,-1);
const world=Object.assign(Object.create(CityWorld.prototype),{
  city,terrain,ground:{classAt:()=>0},built:new Map(),interiors:{hidden:new Set()},
  damageBuilding:null,crashDebris:null,
});
const scene=new Scene(), fleet=new Vehicles(scene);
fleet.world=world;
// Ambient cars only need their collision bodies. Keep real meshes, wheels
// and damage geometry for the two race entrants.
const ambient=stubVehicles(), parked=[];
let spawningRacer=false;
const shells={...ambient,
  add(kind,x,z,h,...args) {
    if (spawningRacer) return fleet.add(kind,x,z,h,...args);
    const body=ambient.add(kind,x,z,h);
    const {len,wid,mass}=kindOf(kind);
    return Object.assign(body,{len,wid,mass,y:world.surfaceY(x,z).y});
  },
  remove(c) {
    if (fleet.cars.has(c)) fleet.remove(c);
    else ambient.remove(c);
  },
};
const flow=new Traffic(city,shells,world);
await flow.ready;
flow.urbanAt=(x,z)=>settlementFactor(city,x,z);
const life=wireCityLife({city,traffic:flow});
assert.ok(await prepareBuses(life.buses));
life.kerb=new KerbParking(city,shells,world,parked);
flow.kerbOf=r=>life.kerb.sideOf(r);
flow.kerbIntrudes=KERB_INTRUDES;
flow.parkedHulls=parked;
world.carHulls=()=>parked;
const lots=new ParkingLots(city,shells,world,parked);
const traffic=raceTraffic(flow,life,lots,()=>parked.filter(c=>!inKerbStall(c)));
const driver=createOrganizerDriver({scene,world,traffic});
const road=organizerRoad(city);
const player=fleet.add('octavia',START.x,START.z,START.heading,0x2061aa);
const runs=process.argv.slice(2);
let failed=0;
for (const spec of runs.length ? runs : ['20','30','60','60:far']) {
  const [fps,mode,seed]=spec.split(':');
  const dt=1/Number(fps);
  traffic.reset();
  const random=Math.random;
  try {
    spawningRacer=true;
    if (seed!=null) Math.random=()=>Number(seed)/20;
    driver.reset(player);
  } finally { Math.random=random; spawningRacer=false; }
  const car=driver.car;
  assert.deepEqual(flow.actors,[player,car]);
  const focus=mode==='far' ? player : car;
  traffic.advance(0,focus);
  let s=0, peak=0, metres=0, close=0, hits=0, lastDamage=0, worst=0, idle=0;
  for (let i=1;i<=360*fps && driver.finishMs==null;i++) {
    const ms=i*1000/fps;
    const {x,z}=car;
    traffic.advance(ms,focus);
    driver.step(dt,ms,player);
    const travel=Math.hypot(car.x-x,car.z-z);
    assert.ok(travel<70*dt+1);
    metres+=travel;
    const foot=road.project(car,s-14,s+14);
    s=foot.s;
    peak=Math.max(peak,car.speed);
    idle=car.speed<.5 ? idle+dt : 0;
    worst=Math.max(worst,idle);
    if (car.impactV>1) hits++;
    if (i%fps===0 && [...flow.cars].some(c=>Math.hypot(c.x-x,c.z-z)<35)) close++;
    if (process.env.TRACE && (i%fps===0 || car.damage>lastDamage)) {
      console.log([ms/1000,s,foot.side,car.x,car.z,car.speed,car.steer,car.heading,
        car.damage||0,car.impactV,car.offroad].map(x=>x.toFixed(2)).join(' '));
      if (idle>.6 && idle<1.6) {
        const nearby=[];
        for (const o of [...flow.cars,...parked]) {
          if (Math.hypot(o.x-x,o.z-z)>14) continue;
          const q=road.project(o,s-20,s+20);
          const across=q.p.dz*Math.sin(o.heading)-q.p.dx*Math.cos(o.heading);
          nearby.push([o.ai ? o.kind : 'parked-'+o.kind,
            ...[q.s-s,q.side,across,o.speed].map(v=>v.toFixed(1))].join('/'));
        }
        console.log('Blocked',Math.round(s),nearby.join(' '));
      }
    }
    lastDamage=car.damage||0;
    if (car.damage>=1 || idle>16) break;
  }
  console.log({spec,ms:driver.finishMs,metres:Math.round(metres),s:Math.round(s),
    peak:Math.round(peak*3.6),hits,damage:car.damage||0,close,stopped:worst.toFixed(2)});
  if (!driver.finishMs || distance(car.x,car.z)>FINISH.radius) failed++;
}
driver.dispose();
assert.equal(failed,0);
