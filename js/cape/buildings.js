import { iron, zinc, white, gold, red } from './kit.js';
import { lightning, waterTower } from './pads.js';

const blue=0x203f74, aluminum=0xd0d5d5, concrete=0x9ea5a4;
const sides=[-1,1];

export function assembly(k) {
  // East and west high bays open onto the paired crawler tracks. Low
  // assembly hall and the field of stars face the southern approach.
  k.solid(0,0,158,137,160);
  k.box(0,79,0,158,162,137,aluminum);
  k.solid(0,108,136,79,64);
  k.box(0,31,108,136,66,79,concrete);
  for(const a of sides) {
    for(let i=-75;i<=75;i+=5) k.box(i,81,a*68.56,.54,158,.43,white);
    for(const z of [-32,32]) {
      k.box(a*79.2,69,z,.7,140,44,iron);
      for(let j=0;j<7;j++) {
        const y=8+19.7*j;
        k.box(a*79.6,y,z,.7,19,41,j%2?white:aluminum);
        k.box(a*80,y-4,z,.15,1.9,40,0x3e5361);
      }
      for(const b of sides) k.box(a*80,71,z+b*22,2.1,143,1.8,zinc);
      k.lamp(a*80,140,z,.7,.63,39,0xffd98e);
    }
    for(const z of [-65,65]) k.lamp(a*76,161,z,1.1,1.7,1.1,red);
    for(let j=0;j<7;j++) k.box(a*68,31,75+10*j,1.3,64,.9,white);
    for(let j=0;j<5;j++) k.box(33*a,6+j*12,147.55,65,2,.4,iron);
    for(let j=0;j<7;j++) {
      k.box(a*(9+j*8),64.3,108,2,.75,72,zinc);
      k.box(a*(9+j*8),65.1,129,4,1.8,5,aluminum);
      k.box(a*79.42,150,-57+j*19,1,7,14,concrete);
      for(let n=0;n<5;n++) k.box(a*80,147+n*1.3,-57+j*19,.35,.4,13,iron);
    }
    for(let i=0;i<6;i++) k.box(a*(6+i*11),31,148,.84,64,.67,zinc);
  }
  for(let i=-60;i<=60;i+=15) k.box(i,161,0,6,2,114,zinc);
  for(let i=0;i<13;i++) k.box(-39+i*2.6,112,69,2.61,64,.52,i%2?white:0xb72d37);
  k.box(-33.8,130,69.5,13,28,.62,blue);
  for(let i=0;i<9;i++) for(let j=0;j<(i%2?5:6);j++)
    k.box(-39+j*2.05+(i%2)*1.02,142-i*3,70,1.08,1.18,.44,white);
  k.disk(31,115,69,54,blue);
  k.sign(31,115,69.8,57,18,'NASA',null,white);
  k.sign(0,55,148.7,60,8,'VEHICLE ASSEMBLY BUILDING',blue);
}

export function hangar(k,p) {
  const w=p.width,d=p.length;
  k.solid(0,0,w,d,21);
  k.box(0,9.5,0,w,23,d,aluminum);
  k.box(0,21,0,w+1,.63,d+1,white);
  for(const s of sides) {
    k.box(0,9,d/2*s,w*.58,18,.3,iron);
    for(let i=0;i<12;i++) k.box(0,.8+i*1.41,d/2*s,w*.54,1.31,.45,zinc);
    k.box(0,18.6,d/2*s,w,1.7,.58,blue);
    k.sign(0,17,d/2*s+s*.35,21,4,'SPACEX',white,blue,s===1?0:Math.PI);
    for(let i=0;i<18;i++) k.box(s*w/2,10,(i-8.5)*d/18,.58,21,.55,white);
    k.lamp(w*.48,21.8,d*.48*s,.63,.94,.63,red);
  }
}

export function auxiliary(k,b) {
  if(b) {
    for(const [x,z] of [[-74,65],[74,65],[0,-82]]) lightning(k,x,z,151,3);
    waterTower(k,87,-61);
  } else {
    for(const a of sides) for(const b of sides) lightning(k,a*44,b*44,92,2);
  }
  k.box(0,1.8,0,28,4,36,iron);
  k.solid(0,0,28,36,3.8);
  k.box(0,3.9,0,28,.3,36,zinc);
  k.box(0,4.1,0,11,.12,29,0x171d1f);
  for(const x of sides) k.box(x*13,4.3,0,.4,.7,36,gold);
  k.sign(0,2,18.1,12,2.8,b?'LC-39B':'SLC-41');
}

export function stackedTower(k) {
  // Standalone tower under construction at the eastern side of LC-39A.
  k.solid(0,0,15,15,145);
  k.box(0,72,0,8,147,8,iron);
  for(const a of sides) for(const b of sides) {
    k.box(7*a,72,7*b,1.3,147,1.3,0x353942);
    for(let j=0;j<9;j++) {
      const y=j*16;
      k.beam(a*7,y,b*7,-a*7,y+16,b*7,.82,zinc);
      k.beam(a*7,y,b*7,a*7,y+16,-b*7,.82,zinc);
    }
    k.lamp(a*7,146,b*7,.8,.9,.8,red);
  }
  for(let i=0;i<=9;i++) k.box(0,i*16,0,16,1.5,16,iron);
}
