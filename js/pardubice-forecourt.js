import { K, prism } from './landmarkskit.js';
import { Frame } from './landmarksframe.js';
import { PARDUBICE, definitions, prepare, worldAt } from './station-layout.js';
import { stops, forecourt } from './pardubice-square.js';

// Carry the stone just inside the two doors, leaving cutouts over the
// escalators. Those wells use the station axes, not the footprint axes.
function threshold(kit) {
  const s = prepare(definitions.find(d => d.name === 'Pardubice hl. n.'));
  const wells = s.flights.filter(f=>f.kind==='hall').map(f=>f.span);
  const {u0,u1,v0,v1}=PARDUBICE.hall;
  const grid=(a,b,key)=> {
    const stops=[a,b];
    for(let i=a+3;i<b;i+=3) stops.push(i);
    for(const w of wells) stops.push(w[key+'0']-.04,w[key+'1']+.04);
    return stops.sort((x,y)=>x-y);
  };
  const U=grid(u0,u1,'u'),V=grid(v0,v1,'v');
  kit.set(0xb9ae9d,K.paving);
  let prev;
  for(let j=0;j<V.length;j++) {
    const row=U.map(u=>{
      const {x,z}=worldAt(s,u,V[j]);
      return [x,kit.rel(x,z)+.171,z];
    });
    if (prev) for(let i=1;i<row.length;i++) {
      const u=(U[i-1]+U[i])/2,v=(V[j-1]+V[j])/2;
      if(wells.some(w=>u>w.u0-.04 && u<w.u1+.04 && v>w.v0-.04 && v<w.v1+.04)) continue;
      kit.quad(prev[i-1],prev[i],row[i],row[i-1],0,1,0);
    }
    prev=row;
  }
}

// Rectangles of light granite with paired dark inlays. Share edge samples
// between adjacent strips so the inlays follow the grade without floating.
function pavement(kit) {
  const {x,z,tilt,across,depth}=forecourt;
  const F = new Frame(kit,x,z,tilt,-1);
  function divisions(a,n,pitch) {
    const points=[];
    for (let i=0; i<n; i++) {
      const t=a+pitch*i;
      points.push([t,1],[t+.26,0],[t+.48,1],[t+.64,0],[t+pitch/2,0]);
    }
    points.push([a+n*pitch,0]);
    return points;
  }
  const X=divisions(forecourt.first*across,forecourt.columns,across), Z=divisions(0,forecourt.rows,depth);
  // Spare uv1.y identifies the field and the direction of each stone
  // inlay. Keep uv1.x (floodlight), the floor inside and the wells intact.
  const field=[0,.25], longitudinal=[0,.5], cross=[0,.75];
  let prev;
  for (let j=0; j<Z.length; j++) {
    const v=Z[j][0];
    const row=X.map(([u])=>{
      const [x,z]=F.xz(u,v);
      return [x,kit.rel(x,z)+forecourt.lift,z];
    });
    if (prev) for (let i=1;i<row.length;i++) {
      const finish=Z[j-1][1] ? cross : X[i-1][1] ? longitudinal : field;
      kit.set(finish===field ? 0x999b9b : 0x66696b,K.paving);
      kit.tri(prev[i-1],prev[i],row[i],0,1,0,finish,finish,finish);
      kit.tri(prev[i-1],row[i],row[i-1],0,1,0,finish,finish,finish);
    }
    prev=row;
  }
}

// The boards carry static LED rows, not a second timetable. Actual departures
// and player interaction belong to the transit simulation.
function departures(kit,F) {
  kit.set(0x282e34,K.metal);
  F.box(-.09,.09,-.09,.09,0,4.52);
  F.box(-1.11,1.11,-.16,.16,2.52,4.36,null,true,true);
  for(const s of [F,F.sub(0,0,0,Math.PI)]) {
    kit.set(0x14161b,K.metal);
    s.face('f',-1.05,1.05,.16,.17,2.6,4.28);
    kit.set(0xd0d5da,K.metal);
    s.face('f',-.6,.6,.16,.18,4.12,4.18);
    kit.set(0xff4626,K.metal);
    kit.gl=.78;
    for(let i=0; i<10; i++) {
      const y=3.96-.134*i;
      for(const [a,b] of [[-.94,-.77],[-.65,.05+(i*7%5)*.11],[.67,.95]])
        s.face('f',a,b,.16,.18,y,y+.056);
    }
  }
}

function treeGrate(kit,x,z) {
  const y=kit.rel(x,z)+.21;
  kit.set(0x494848,K.metal);
  kit.lathe(x,z,[[.68,y-.05],[.68,y],[.14,y]],12);
}

// Two cream parasols inside the existing low wall of the station café.
const patio = [-20,-33.5];
const table = (kit,x) => new Frame(kit,x,-110,.019,-1,kit?.rel(x,-110) ?? 0);
export function terraceSolids() {
  const solids=[];
  for(const x of patio) {
    const F=table(null,x);
    solids.push({ring:F.ring(-1.28,1.28,-1,1),bot:0,top:.89},
      {ring:F.ring(-.07,.07,-.07,.07),bot:.89,top:2.6},
      {ring:F.ring(-2.6,2.6,-2.6,2.6),bot:2.6,top:3.18});
  }
  return solids;
}

function terrace(kit) {
  for(const x of patio) {
    const F=table(kit,x);
    kit.set(0x46382e,K.metal);
    F.box(-.06,.06,-.06,.06,0,2.6);
    for (const u of [-.92,.92]) F.box(u-.08,u+.08,-.94,.94,0,.8);
    kit.set(0x915c3e,K.wood);
    F.box(-1.28,1.28,-.48,.48,.8,.89,null,true,true);
    for(const v of [-.8,.8]) F.box(-1.28,1.28,v-.2,v+.2,.48,.56);
    kit.set(0xf6e7c2,K.plaster);
    F.pyramid(-2.6,2.6,-2.6,2.6,2.64,3.18);
    F.box(-2.6,2.6,-2.6,2.6,2.54,2.64,null,false,true);
  }
  for(let i=0;i<12;i++) {
    const x=-15.3-i*2.08,z=-115.12-i*.04,y=kit.rel(x,z);
    const F=new Frame(kit,x,z,.019,-1,y);
    kit.set(0x644938,K.wood);
    F.box(-.96,.96,-.42,.42,0,.86);
    kit.set(i%2 ? 0x4d693c : 0x3f582f,K.plaster);
    F.pyramid(-.92,.92,-.4,.4,.86,1.3+.16*Math.sin(i),.66);
  }
}

export function pernerSquare(kit) {
  kit.lid=null;
  kit.floodFn=null;
  pavement(kit);
  threshold(kit);
  terrace(kit);
  for(const {at:[x,z]} of stops) {
    departures(kit,new Frame(kit,x+6.6,z,.018,-1,kit.rel(x+6.6,z)));
  }
  for(const [x,z] of [[54.9,-99.8],[50.1,-99.9],[42.5,-100],[37.7,-100],
    [30.4,-100.1],[25.6,-100.2],[25.6,-105.5],[30.7,-105.4],[37.7,-105.3],
    [42.5,-105.3],[50,-105.2],[54.9,-105.1],[7.1,-100.8],[2.1,-100.7],
    [2.1,-106.3],[7.1,-106.4]]) treeGrate(kit,x,z);
}

// The roof follows the centre of the concrete island, clear of the two bus
// lanes. It is below the trolley wires. Keep the existing island kiosk.
const islandFrame = kit => new Frame(kit,21,-139,.019,-1);
const supports = [-45,-36,-27,-18,-9,0,9,18,45];
const screens = [-40.5,-13.5,13.5];

function platform(kit,F) {
  // Shallow landing following the island grade. The tactile strips stay
  // inside the kerbs, clear of the stopping bays and pedestrian crossings.
  const across=[-5.22,-4.99,-4.59,0,4.59,4.99,5.22];
  let prev;
  for(let i=0;i<=26;i++) {
    const row=across.map(v=>{
      const [x,z]=F.xz((i-13)*3.92,v);
      return [x,kit.rel(x,z)+.185,z];
    });
    if(prev) for(let j=1;j<row.length;j++) {
      kit.set(j===2||j===5 ? 0xbfb5a4 : 0x888a89,K.paving);
      kit.quad(prev[j-1],prev[j],row[j],row[j-1],0,1,0);
    }
    prev=row;
  }
}

export const busIsland = {
  id:'pardubice-terminal-mhd',at:[21,-139],r:.5,area:933,tol:.02,kind:'roof',sky:true,top:4.42,
  solids(f) {
    const F=islandFrame(null);
    return [prism(f,f.h,f.y),
      ...supports.map(u=>({ring:F.ring(u-.22,u+.22,-.39,.39),bot:0,top:f.y})),
      ...screens.map(u=>({ring:F.ring(u-2.54,u+2.54,-.22,.22),bot:0,top:3.26}))];
  },
  build(kit) {
    const F=islandFrame(kit);
    platform(kit,F);
    for (const u of screens) {
      const y=kit.rel(...F.xz(u,0));
      kit.set(0x44464b,K.metal);
      F.box(u-2.54,u+2.54,-.22,.22,y,3.26);
      kit.set(0xb72332,K.metal);
      for (const side of ['f','b']) F.face(side,u-2.49,u+2.49,-.246,.246,y+.24,3.2);
    }
    kit.set(0x44464b,K.metal);
    F.box(-49,49,-4.76,4.76,4.12,4.42,null,false,true);
    kit.set(0xb9b8b2,K.metal);
    F.flat(-48.9,48.9,-4.67,4.67,4.42);
    kit.set(0x787777,K.metal);
    F.box(-49,49,-.18,.18,4.42,4.51);
    for(let a=-48;a<=48;a+=3) F.flat(a-.02,a+.02,-4.67,4.67,4.43);
    for(let u=-45; u<=45; u+=9) {
      const [x,z]=F.xz(u,0);
      kit.set(0x9b9b97,K.metal);
      if (supports.includes(u)) {
        F.box(u-.22,u+.22,-.39,.39,kit.rel(x,z),4.06);
        F.slab([[-2.8,4.12],[-.32,3.4],[.32,3.4],[2.8,4.12]],u-.16,u+.16,true);
      }
      kit.set(0xf9edd7,K.metal);
      kit.gl=.91;
      for(const v of [-2.4,2.4]) F.flat(u-2.2,u+2.2,v-.11,v+.11,4.105,false);
    }
  },
};
