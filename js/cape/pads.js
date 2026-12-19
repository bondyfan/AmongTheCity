import { iron, zinc, white, gold, red } from './kit.js';
import { APRON } from './site.js';

const dark=0x1d2630, steel=0x526372, slab=0xb3b3ab;
const both=[-1,1];

// The open lattice and cable trays on 40 read quite differently from
// the dark screen cladding on the repurposed shuttle structure at 39A.
function crewTower(k,p,heavy) {
  const x=p.tower.x-p.x, r=p.tower.width/2, level=p.seatY-p.groundY;
  const h=level+9, tint=heavy?iron:zinc;
  k.solid(x,0,10,10,h);
  k.box(x,h/2,-1.7,4.2,h,4.2,dark);
  k.box(x,1,0,10,2,10,steel);
  for(const a of both) for(const b of both) {
    const height=a===1 && b===1 ? level : h;
    k.box(x+a*r,height/2,b*r,.64,height,.64,tint);
  }
  for(let n=0;n<11;n++) {
    const y=n*level/10, dy=n===10?h-y:level/10;
    k.box(x,y-.19,0,11,.38,11,tint);
    for(const a of both) {
      if(n===10 && a===1) continue;
      k.beam(x+r*a,y,-r,x+r*a,y+dy,r,.37,tint);
      k.beam(x+r*a,y,r,x+r*a,y+dy,-r,.37,tint);
      if(n!==0 && n!==10) {
        k.beam(x-r,y,r*a,x+r,y+dy,r*a,.36,tint);
        k.beam(x+r,y,r*a,x-r,y+dy,r*a,.36,tint);
      }
    }
    if(heavy && n>1 && n<10) {
      k.box(x,y+dy*.5,0,10.6,dy-.55,10.6,n%3?0x2c333b:0x363e45);
      for(let j=-4;j<=4;j+=2) k.box(x+j,y+dy*.5,5.33,.115,dy-.6,.11,steel);
    } else if(n!==10) {
      k.beam(x-3.6,y,3,x+3.6,y+dy,3,.75,iron);
      k.beam(x-3.6,y+1,3.55,x+3.6,y+dy+1,3.55,.105,gold);
    }
    if(n===10) continue;
    if(n) k.box(x,y+1.1,5.42,11,.08,.08,gold);
    k.lamp(x-3.7,y+.65,5.44,1,.26,.23,0xffdb94);
  }
  for(const a of both) {
    k.tube(x-5.8,h*.5,a*2,.24,h,white);
    k.box(x+a*1.72,level/2,5.63,.19,level,.31,zinc);
    k.box(x+a*1.37,1.65,5.42,.19,3.3,.24,gold);
    k.box(x+a*2.7,2.1,10.65,.24,4.2,.24,iron);
    k.box(x+a*2.7,.74,10.65,.32,1.48,.32,gold);
    k.box(x+a*1.15,level*.5,7.85,.13,level,.14,zinc);
    k.solid(x+a*2.7,10.65,.32,.32,4.2);
  }
  k.box(x,1.6,5.15,2.7,3.2,.35,dark);
  k.lamp(x,3.15,5.37,2.7,.13,.2,0x68ffbd);
  k.box(x,4.12,10.65,6.7,1.35,.27,iron);
  k.sign(x,4.12,10.82,6.6,1.26,'CREW ACCESS',0x046752);
  k.sign(x,13,5.65,9.5,2.8,heavy?'LC-39A':'SLC-40',dark);
  k.box(x+2,level-.16,3.8,8,.32,8.5,zinc);
  k.box(x,h,0,12,.8,12,white);
  k.box(x,h+1.7,-1,7,3,7,steel);
  k.tube(x,h+8,0,.62,14,white);
  k.lamp(x,h+15,0,.8,1,.8,red);
  if(heavy) {
    k.box(x+1.5,h+4,0,22,1.25,1.5,iron);
    k.box(x-8,h+4,0,4,2.8,3,zinc);
  }
}

function table(k,p,heavy) {
  const h=p.baseY-p.groundY,w=heavy?19:12;
  k.solid(0,0,w,14,h);
  k.box(0,h-1,0,w,2,14,iron);
  k.box(0,.27,0,w,.5,14,dark);
  for(const a of both) {
    k.box(a*(w/2-1.6),1.5,0,2.6,3,13,slab);
    k.box(0,h-.3,a*7.04,w,.27,.12,gold);
    for(let i=1;i<6;i++) k.box(0,h-1.97+i*.25,a*7.04,w-.6,.08,.15,steel);
    for(const b of both) k.box(a*(w/2-.62),h*.5,b*6.4,1.25,h,1.25,iron);
  }
  for(let i=-1;i<=1;i++) {
    const x=i*(w*.5-2);
    k.tube(x,h-1.8,7.4,.32,2.7,zinc);
    k.beam(x,h-.46,7.4,x,h-.46,6.4,.61,zinc);
  }
}

export function lightning(k,x,z,h,r=1.5) {
  k.solid(x,z,2*r,2*r,h);
  const dy=h/12;
  for(const a of both) {
    for(const b of both) k.box(x+a*r,h/2-2,z+b*r,.24,h+4,.24,zinc);
    for(let i=0;i<12;i++) {
      const y=i*dy, end=(i%2?-1:1)*r;
      k.beam(x+end,y,z+r*a,x-end,y+dy,z+r*a,.17,zinc);
      k.beam(x+r*a,y,z+end,x+r*a,y+dy,z-end,.17,zinc);
    }
  }
  k.box(x,h,z,r*2.6,.65,r*2.6,iron);
  k.tube(x,h+5,z,.42,10,white);
  k.lamp(x,h+10,z,.65,.85,.65,red);
}

export function waterTower(k,x,z) {
  k.solid(x,z,14,14,85);
  for(let j=0;j<8;j++) {
    const t=j*Math.PI/4, dx=Math.sin(t)*6, dz=Math.cos(t)*6;
    k.tube(x+dx,34,z+dz,.48,74,white);
    for(let i=0;i<5;i++) {
      const y=i*14;
      k.beam(x+dx,y,z+dz,x+Math.sin(t+.7854)*6,y+14,z+Math.cos(t+.7854)*6,.21,zinc);
    }
  }
  k.tube(x,36,z,1.4,72,white);
  k.cap(x,71,z,10.6,16,white);
  k.tube(x,76,z,10.6,10,white);
  k.cap(x,81,z,10.6,5,white);
  k.tube(x,71,z,10.9,.75,zinc);
  k.lamp(x,84,z,.95,.8,.95,red);
}

function floodlight(k,x,z) {
  k.solid(x,z,.6,.6,13);
  k.tube(x,6,z,.19,13,zinc);
  k.box(x,12.6,z,3,1,.41,iron);
  k.lamp(x,12.6,z,2.8,.73,.47,0xffedc4);
}

export function launchSite(k,p) {
  const heavy=p.id==='lc39a', x=p.entry.x-p.x;
  crewTower(k,p,heavy);
  table(k,p,heavy);
  // A scored concrete apron, a clear path to the tower, and two rails
  // leading from the horizontal integration facility towards the table.
  k.box(0,APRON.top-.33,APRON.z,APRON.width,.66,APRON.length,slab);
  for(let i=-4;i<=4;i++) k.box(i*10,.116,30,.05,.009,149,0x777b79);
  for(let i=-4;i<=10;i++) k.box(0,.116,i*10,98,.009,.05,0x777b79);
  for(const a of both) {
    k.box(x+a*1.9,.14,54,.17,.035,94,gold);
    const track=heavy?12.2:3;
    k.box(a*track,.16,55,.24,.1,95,steel);
    k.box(a*track,.13,55,.96,.04,95,0x797977);
    for(const z of [21,86]) floodlight(k,a*32,z);
  }
  for(let z=18;z<99;z+=12) for(const side of both)
    k.box(x+side*.49,.14,z,.23,.04,1.64,white,-side*.61);
  // Trench, blast walls, pipe racks and a service gallery behind the mount.
  k.box(0,.15,-24,14,.12,33,dark);
  for(const a of both) {
    k.solid(a*8,-24,2,34,2.8);
    k.box(a*8,1.38,-24,2,2.84,34,0x898c8b);
    k.box(a*8,2.87,-24,2,.14,34,zinc);
    for(let i=0;i<8;i++) k.box(a*8,1.9,-9-i*4,2.28,2.1,.37,steel);
    k.box(a*7.1,3.33,-24,.06,.12,34,gold);
    for(let i=0;i<11;i++) k.box(a*7.1,3.1,-8-i*3.3,.1,.6,.1,gold);
  }
  k.solid(22,-6,25,2.5,2.8);
  for(let i=0;i<5;i++) {
    k.box(22,2.5,-7+i*.49,25,.32,.32,i%2?white:zinc);
    k.box(11+i*5.5,1.25,-6,.43,2.5,2.6,iron);
  }
  for(let i=0;i<5;i++) {
    const z=-36+6*i;
    k.box(-31,1.9,z,5,3.8,5.6,steel);
    k.box(-31,3.88,z,5.3,.28,5.8,zinc);
    for(let j=0;j<7;j++) k.box(-33.54,1.2+j*.24,z,.15,.13,4.4,iron);
  }
  k.solid(-31,-24,5,30,4);
  for(let i=0;i<9;i++) {
    k.tube(21+2.25*i,3.55,-19,.98,7,white);
    k.cap(21+2.25*i,7,-19,1,1,white);
  }
  k.solid(30,-19,20,2,7);
  for(let i=0;i<3;i++) {
    const z=-9+6*i;
    k.tube(37,4,z,2.55,8,white);
    k.cap(37,8,z,2.55,2,white);
    k.tube(37,7.3,z,2.58,.65,0x58889e);
    k.solid(37,z,5.1,5.1,8);
  }
  for(const z of [21,55,89]) {
    k.sign(x-5,1.86,z,4.4,.97,'↑  CREW',0x046752);
    k.box(x-5,1,z-.08,.12,2,.12,iron);
  }
  if(heavy) waterTower(k,82,-49);
  else for(const a of both) for(const b of both) lightning(k,a*54,b*53,84);
}
