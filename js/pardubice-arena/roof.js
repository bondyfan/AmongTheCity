import { K } from '../landmarkskit.js';
import { DRUM, HALL, RIDGES, worldRing } from './plan.js';
import { WHITE, RIM, STEEL, DARK, box, panel } from './detail.js';

export const roofHeight = x => 19.07-Math.abs(x)*.05;

function ridge(F,v) {
  const k=F.k;
  // Both raised cross-beams follow the pitch of the main span and
  // finish with a short hip above the mechanical galleries.
  const point=(x,d,y)=>F.P(x,v+d,roofHeight(x)+y);
  for (const s of [-1,1]) {
    const end=point(28.6*s,0,2.77),mid=point(0,0,2.77);
    for(const side of [-1,1]) {
      k.set(side>0?0xf9f7f0:0xc2cbd2,K.plaster);
      k.quad(point(31.3*s,side*2.7,-.03),point(0,side*2.7,-.03),mid,end,0,1,0);
    }
    k.tri(point(31.3*s,-2.7,-.03),point(31.3*s,2.7,-.03),end,0,1,0);
  }
}

function plant(F,far) {
  // Cooling plant is concentrated on the car park side. The two
  // sheet-metal return ducts run from it into the ends of the beams.
  for(const s of [-1,1]) {
    const v=s<0?-14.8:19.2;
    box(F,32,38,v-4.85,v+4.85,15.65,17.92,0xb6b9b9,K.plaster);
    box(F,31,35.6,v-1,v+1,17.85,18.75,STEEL,K.metal);
    const d=s<0?-8.6:13;
    box(F,29,35.6,d-1,d+1,16.3,18.78,0xc0c4c6,K.metal);
    box(F,33.6,35.55,Math.min(v,d),Math.max(v,d),16,18.76,0xc0c4c6,K.metal);
    if(far) continue;
    const A=F.sub(38,v,0,Math.PI/2);
    panel(A,-4.41,4.41,.03,16,17.48,0x646e77,K.slats);
    for(const t of [-2,0,2]) panel(A,t-.07,t+.07,.06,16,17.5,RIM,K.metal);
    const B=F.sub(38.9,s<0?-26:30,0,Math.PI/2);
    box(B,-3.93,3.93,-1.47,1.47,15.72,17.68,0xbec4c4,K.plaster);
    for(const x of [-2.92,-.98,.98,2.92]) {
      panel(B,x-.88,x+.88,1.49,16.13,17.5,DARK,K.slats);
      for(const z of [-.68,.68]){
        B.k.set(0x515960,K.metal);
        B.flat(x-.6,x+.6,z-.52,z+.52,17.72);
      }
    }
  }
  box(F,37.9,42.4,-1.3,5.9,15.65,18.26,WHITE);
  if (!far) {
    box(F,-39.2,-37.45,-16.3,15.5,15.15,16.18,STEEL,K.metal);
    box(F,-37.6,-31.2,-10,-8.6,15.2,16.36,STEEL,K.metal);
    box(F,-35.6,-31.3,10.5,16.2,15.17,17.23,0xcbcac8,K.plaster);
  }
}

export function roof(F,far) {
  const k=F.k;
  const drum=worldRing(DRUM);
  k.set(WHITE).ringWalls(drum,11.38,15.66);
  k.set(0xb4b9b8,K.metal).ringWalls(drum,15.66,15.78);
  k.set(RIM,K.plaster).ringWalls(drum,15.78,15.97);
  k.cap(drum,null,15.97);
  k.set(0xdddcd8,K.plaster).ringWalls(worldRing(HALL),11.35,17.51);
  k.set(0xf4f5f2,K.plaster);
  F.roof(-31.25,31.25,-31.8,37.3,17.51,19.07,{alongV:true,gableHex:0xe6e5e1,gableKind:K.plaster});
  for(const v of RIDGES) ridge(F,v);
  if(!far) {
    for(const v of [-23,-3.9,18.6,32.2]) for(const x of [-26,-18,-9,0,9,18,26]) {
      const y=roofHeight(x);
      box(F,x-.56,x+.56,v-.7,v+.7,y-.05,y+.28,0x919592,K.metal);
      k.set(0x52595d);
      F.flat(x-.48,x+.48,v-.6,v+.6,y+.31);
    }
    for (const side of [-1,1]) {
      const A=side>0?F.sub(0,37.3):F.sub(0,-31.8,0,Math.PI);
      for(let x=-30;x<31;x+=3) panel(A,x-.044,x+.044,.026,15.13,roofHeight(x),0xc7c8c7);
    }
  }
  plant(F,far);
}
