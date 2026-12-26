import { K } from '../landmarkskit.js';
import { paving } from '../landmarks-passage.js';
import { rows, pitch, point, rowDepth } from './plan.js';
import { blue, label, steel, white, yellow } from './details.js';

// Shared by the grass mask, the draped paving below and the solid furniture.
const strips=[
  [-30,32,4.36,6.66], [-8,10,-1.37,4.36],
  [-17,23,10.83,12.15], [-17,23,18.18,19.65],
];
export const pavingPlan=strips.map(([l,r,a,b])=>({
  layer:'ground', ring:[point(l,a),point(r,a),point(r,b),point(l,b)],
}));
const benches=[-12.9,14.4,26.35], terminals=[-3.96,3.96];
export function forecourtSolids(solid) {
  solid(-7.6,-5.42,4.77,4.94,2.44);
  for(const u of benches) solid(u-1.11,u+1.11,4.97,5.51,1.02);
  for(const u of terminals) solid(u-.34,u+.34,2.01,2.48,1.94);
}

function directory(F) {
  const k=F.k;
  k.set(steel,K.metal);
  F.box(-1.09,1.09,-.16,0,0,2.38);
  k.set(blue);
  F.face('f',-1,1,0,.03,.69,2.29);
  k.set(0xdc722b);
  F.face('f',-1,-.58,0,.045,.69,2.29);
  for(const [i,[num,to]] of [['1','URGENT'],['11','LÉKÁRNA'],['13','INFO'],['','VÝJEZD']].entries()) {
    const y=1.98-i*.399;
    label(F,num,-.79,.072,y,.165);
    label(F,to,.035,.071,y,.145);
    label(F,i===0?'→':'←',.78,.07,y,.17);
    k.set(white); F.face('f',-1,1,0,.066,y-.104,y-.095);
  }
  k.set(0xfff8d3); k.gl=.62;
  F.box(-1.08,1.08,-.14,.07,2.39,2.44);
}

// Hospital blue accessible bays, marked with a wheelchair stencil at
// the head. All painted points use the same height field as the parked cars.
function accessible(F,u) {
  const k=F.k;
  const flat=(x,z)=>F.P(x,z,k.rel(...F.xz(x,z))+.17);
  function stroke(a,b,c,d,w=.045) {
    const n=w/Math.hypot(c-a,d-b), dx=(d-b)*n, dz=(a-c)*n;
    k.quad(flat(a+dx,b+dz),flat(c+dx,d+dz),flat(c-dx,d-dz),flat(a-dx,b-dz),0,1,0);
  }
  k.set(0x235f9c);
  paving(k,F,u-1.29,u+1.29,12.28,17.92,.133);
  k.set(0xffffff);
  const x=u-.12, z=rowDepth+.16;
  for(let i=0;i<13;i++) {
    const a=i*.38+.45, b=a+.39;
    stroke(x+.43*Math.cos(a),z+.43*Math.sin(a),x+.43*Math.cos(b),z+.43*Math.sin(b));
  }
  stroke(x-.1,z-.54,x+.01,z-.03);
  stroke(x,z-.03,x+.45,z-.03);
  stroke(x+.45,z-.03,x+.63,z+.36);
  stroke(x+.63,z+.36,x+.8,z+.32);
  stroke(x-.16,z-.79,x-.16,z-.64,.106);
}

function seating(F) {
  const k=F.k;
  k.set(steel,K.metal);
  for (const x of [-.88,.88]) F.box(x-.04,x+.04,-.26,.26,0,.54);
  k.set(0xb58960,K.wood);
  for(let i=-1;i<=1;i++) F.box(-1.11,1.11,i*.16-.073,i*.16+.073,.54,.595);
  for(const y of [.72,.88]) F.box(-1.11,1.11,-.28,-.225,y,y+.14);
}

export function forecourt(F) {
  const k=F.k;
  const onGround=(u,v,turn=0)=>F.sub(u,v,k.rel(...F.xz(u,v)),turn);
  // Narrow draped strips follow the slope down to the Kyjevská exit.
  // The edges tuck below the road surface and leave the zebra unobstructed.
  for (const [n,[l,r,a,b]] of strips.entries()) {
    for(let i=l;i<r;i+=2) {
      const tone=n===0 ? (i%4===0 ? 0xb9b8ae:0xc2c0b9) : n===1 ? 0xb1b1aa : 0x989d99;
      k.set(tone,K.flagstone);
      paving(k,F,i,i+2,a,b,.08);
    }
  }
  k.set(0xe6bc57);
  for(const s of [-1,1]) {
    const x=s*1.7;
    paving(k,F,x-.067,x+.067,0,6.51,.11);
    paving(k,F,x-.067,x+.067,11.9,18.3,.14);
  }
  for(const [n,row] of rows.entries()) {
    for(let i=0;i<row.count;i++) {
      const x=row.start+2+i*pitch;
      if(n===1 && i<3) accessible(F,x);
      k.set(0xfaf8eb);
      for(const u of i ? [x+pitch/2] : [x-pitch/2,x+pitch/2])
        paving(k,F,u-.052,u+.052,12.21,17.99,.171);
      paving(k,F,x-pitch/2,x+pitch/2,17.94,18.035,.176);
    }
  }
  directory(onGround(-6.51,4.93));
  for (const u of benches) seating(onGround(u,5.25));
  for(const u of terminals) {
    const D=onGround(u,2.23);
    k.set(steel,K.metal);
    D.box(-.34,.34,-.22,.22,0,1.94);
    k.set(0x24728c); D.face('f',-.285,.285,.23,.25,1.07,1.68);
    k.set(white); D.face('f',-.26,.26,.25,.27,1.48,1.56);
    for(let i=0;i<3;i++) D.face('f',-.22,.15,.25,.27,1.16+i*.095,1.188+i*.095);
    k.set(yellow); D.box(-.24,.24,.22,.29,.88,.94);
  }
}
