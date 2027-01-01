// Survey in metres. The partly built parking house in the ČÚZK orthophoto
// is superseded by the completed outline and the four lanes in tile 0_-1.
import { Frame } from '../../landmarksframe.js';
import { ORIGIN, SOUTH, FRONT_V, THRESHOLD_Y, arenaPoint } from '../placement.js';

export const frame = kit => new Frame(kit, ...ORIGIN, ...SOUTH);
export const skater = [8.70,91.49]; // mapped sculpture, 956.8, -854.1
export const drum = [2.28,104.25];
export const stopBin = [-39.87,25.54];
export const poles = [[5.5,77.1],[7.25,74.18],[9.46,71.8],[12.25,69.92],[15.65,68.6],[19.4,68.1]];
export const seats = [[-6.43,87.74],[-6.37,91.45],[-6.39,95.37],[9.97,86.94],[10.04,95.98]];
export const garageLanes = [158.03,162.06,166.67,170.69];
export const islands = [160,168.7];
export const handrails = [[-5.15,4],[11.18,5],[16.4,6],[30.4,6]];

// The practice hall sits between the two forecourts. Use its mapped
// footprint as the shared terrain-plan owner, across all chunk edges.
const F=frame(null);
export const paving = [
  F.ring(-6.95,6.6,71.8,117.7),
  F.ring(-21.8,46.84,59.9,71.8), F.ring(-28.5,-15.8,55.7,66),
  F.ring(46.84,109.05,63.85,68.5), F.ring(46.84,55.78,50.53,63.85),
  F.ring(43,124.4,-25.1,15.92), F.ring(128,179,-24,13.43),
  F.ring(41.8,57.7,-53,-25.1), F.ring(42.15,52.4,15.92,31),
  Array.from({length:24},(_,i)=>arenaPoint(skater[0]+4.57*Math.cos(i*Math.PI/12),
    skater[1]+4.57*Math.sin(i*Math.PI/12))),
  ...[[27,70,83,70.26,3.35],[83,70.26,122.4,68.25,3.35],[83,70.25,106,92.75,3.1],
    [-45.65,-27,-41.15,19.5,6.12],[-41.15,19.5,-35,39.4,5.25],[-35,39.4,-23.9,64,5.55]]
    .map(([u,v,a,b,w])=>F.sub(u,v,0,-Math.atan2(b-v,a-u)).ring(0,Math.hypot(a-u,b-v),-w/2,w/2)),
].map(ring=>({ring,layer:'ground'}));

// Four separate riser counts follow the fall towards the practice rink.
// Treads are wider than the walking capsule's radius so each step can
// support the player before the following lip reaches the capsule.
export const flights = [
  {from:-12.25,to:-5.2,back:FRONT_V-.12,count:3},
  {from:-5.2,to:11.2,back:FRONT_V-.12,count:4},
  {from:11.2,to:16.5,back:FRONT_V-.12,count:5},
  {from:16.5,to:30.55,back:57.35,count:6},
];
export const landing = 62.32, riser = .145, tread = .435;
export const ramp = {start:-20.25,end:-12.25,back:60.32,front:62.32,rise:.4};
export const rampLevel = u=>THRESHOLD_Y-ramp.rise*(ramp.end-u)/(ramp.end-ramp.start);
export function eachStep(visit) {
  for (const {from,to,back,count} of flights) {
    visit(from,to,back,landing,THRESHOLD_Y,true);
    for (let i=0;i<count;i++)
      visit(from,to,landing+i*tread,landing+(i+1)*tread,THRESHOLD_Y-(i+1)*riser,false);
  }
}

// Raised slabs participate in CityWorld.roofY just like an exterior stair.
// bot is above the walk collision cutoff so the leading edge of a slab
// cannot push a walker back down. Heights are relative to the main hall.
export function approachSolids() {
  const F=frame(null), out=[], datum=THRESHOLD_Y-3.05;
  eachStep((l,r,b,f,y)=>out.push({ring:F.ring(l,r,b,f),bot:1.55,top:y-datum}));
  // The roof query accepts horizontal prisms. A metre per sample stays
  // within 2.5 cm of the continuously sloping deck.
  for(let u=ramp.start;u<ramp.end;u++)
    out.push({ring:F.ring(u,u+1,ramp.back,ramp.front),bot:1.55,top:rampLevel(u+.5)-datum});
  for(const z of [ramp.back,ramp.front])
    out.push({ring:F.ring(ramp.start,ramp.end,z-.032,z+.032),bot:0,top:3.83});
  for(const [x,n] of handrails)
    out.push({ring:F.ring(x-.039,x+.039,60.5,landing+tread*n),bot:0,top:4.02});
  const post = ([u,v],r,h) => out.push({ring:F.ring(u-r,u+r,v-r,v+r),bot:0,top:h});
  post(skater,.62,5.9);
  post(drum,.54,4.35);
  post([-8.5,102.4],.09,6.6);
  post(stopBin,.235,4.12);
  for (const p of poles) post(p,.075,10.6);
  for (const [u,v] of seats) out.push({ring:F.ring(u-.22,u+.22,v-1.16,v+1.16),bot:0,top:2.99});
  return out;
}

const capsule=(u,v,a,b,r)=>[...arenaPoint(u,v),...arenaPoint(a,b),r];
export const clear = [
  capsule(.7,69,.15,113,6.45), capsule(8,79,8.8,96,5.1),
  capsule(-23,62,-17,63,4.6), capsule(-17,63,40,64,5.4), capsule(30,70,111,70,2.4),
  capsule(45.4,-32,45.4,27,3), capsule(58,-5.7,118,-5.7,14),
  capsule(133,-5.7,174,-5.7,12), capsule(157,9,172,10,5.8),
  capsule(-44,-27,-43,20,2.7),
];
// Replace only specific pieces. The real stop furniture, street lamps,
// racks and bins along U Stadionu remain owned by the city's systems.
export const replace = [
  capsule(...skater,...skater,.65), ...seats.map(p=>capsule(...p,...p,.43)),
  capsule(-10,61.76,21,61.34,.73),
  [911.3,-925.9,911.3,-925.9,.26], // survey point on the bus bay, refitted at stopBin
];
