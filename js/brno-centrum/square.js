// Survey anchors from OSM (clock, way 249113470, Velká fontána,
// drinking fountain). Dimensions and profiles from GoToBrno and Urban
// centrum Brno. The water depicts the low jet phase of the fountain.
import { K, prism } from '../landmarkskit.js';
import { X, Z, floor, frame, block, round, rod, tau, stone, gold, sheen } from './detail.js';

const clock = [80.65,89.9], column = [23.05,36.67], pool = [74.45,42.15], fountain = [4.7,40.8];
const circle = ([x,z],r) => Array.from({length:20},(_,i)=>
  [X+x+r*Math.cos(tau*i/20), Z+z+r*Math.sin(tau*i/20)]);
const fence = [[18.2,32.3],[18.8,41.7],[27.9,41],[27.2,31.7]].map(([x,z])=>[X+x,Z+z]);

// CityWorld queries the building list of the current cell. The north corner
// house is indexed on BOTH sides of x=61080, which bisects the clock's
// footprint. All four objects stand in those two cells. Heights include
// the measured ground differences from the house's foundation.
export function squareSolids(f, l) {
  return [prism(f,l.top),prism({o:fence},16.6),
    prism({o:circle(clock,.86)},6.77),prism({o:circle(pool,2.77)},.54),
    prism({o:circle(fountain,.48)},1.64)];
}

export const replaced = [
  [...clock,1.1],[...fountain,.6],[77.6,75.5,.4],[101,144.8,.4],
  ...[107.6,112,116.1,120].map(z=>[100.1,z,.55]),
].map(([x,z,r])=>[X+x,Z+z,X+x,Z+z,r]);

function orloj(F) {
  const k=F.k;
  round(F,0,0,[[1.54,-.22],[1.54,.085],[1.49,.12],[0,.12]],0x625e5a,44);
  const start=k.s.uv1.length;
  // Polished granite, segmented time drums and recessed dark joints.
  const profile=[[.85,.12],[.85,1.44],[.835,2.78],[.795,3.7],[.718,4.46],
    [.609,5.04],[.44,5.48],[.285,5.7],[.16,5.78],[0,5.81]];
  for(let i=1;i<profile.length;i++) {
    const [r,y]=profile[i-1],[s,h]=profile[i];
    round(F,0,0,[[r-.025,y],[r,y+.014],[s,h-.014],[Math.max(0,s-.025),h]],
      i%2 ? 0x19191c : 0x232225,44,K.metal);
    if(i>1 && i<7) round(F,0,0,[[r-.027,y-.025],[r-.027,y+.025]],0x08070b,44);
  }
  sheen(k,start);
  for(let i=0;i<4;i++) {
    const A=F.sub(0,0,0,i*tau/4+.34);
    block(A,0,.837,1.37,.41,.054,.14,0x0b0b10);
    block(A,0,.851,1.37,.43,.045,.02,0x636060);
    block(A,0,.839,1.79,.075,.026,.076,0xdac59a,K.metal,.3);
    for(const [h,r] of [[2.72,.84],[3.68,.806],[4.43,.725],[5,.617]]) {
      const B=A.sub(0,0,0,h*.72);
      B.k.set(0x0c0b10);
      B.slab([[-.23,h+.018],[.22,h+.016],[.1,h-.071]],r-.036,r+.012);
      block(B,.01,r+.014,h+.02,.087,.014,.026,0xd9c899,K.metal);
    }
  }
}

function saint(F, mary) {
  const color=mary?0xb7a586:0xafa694;
  round(F,0,0,[[.35,0],[.31,.24],[.24,.8],[.31,1.24],[.14,1.42],[0,1.46]],color,9);
  round(F,0,.04,[[.094,1.35],[.17,1.51],[.152,1.66],[.065,1.73],[0,1.74]],color,8);
  F.k.set(color);
  for(const s of [-1,1]) {
    const pt=F.P(s*.38,.09,1.01);
    rod(F.k,F.P(s*.19,0,1.3),pt,.137,.103);
    rod(F.k,pt,F.P(s*.11,.28,mary?1.31:1.04+s*.21),.106,.063);
    rod(F.k,F.P(s*.25,.23,.04),F.P(-s*.1,.26,.95),.07,.042);
  }
  if(mary) {
    const mark=F.k.s.uv1.length;
    F.k.set(gold,K.metal);
    for(let i=0;i<18;i++) {
      const p=r=>F.P(Math.cos(i*tau/18)*r,-.15,1.45+Math.sin(i*tau/18)*r);
      rod(F.k,p(.12),p(i%2 ? .54:.68),.044,.007,4);
    }
    sheen(F.k,mark,true);
  }
}

function plague(F) {
  const k=F.k;
  k.floodFn=(_x,y)=>.92-.028*y;
  for(const [w,y,h,c] of [[10.5,-.4,.51,0x877f71],[9.55,.11,.13,0xaba395],
    [9.18,.24,.14,stone],[5.3,.38,2.5,0xc1b6a4],[5.65,2.88,.18,stone],
    [5.4,3.06,.21,0xc9bdab],[2.25,3.27,1.92,stone],[2.53,5.19,.24,0xb7a890]]) {
    block(F,0,0,y,w,w,h,c,K.stone);
  }
  for(let i=0;i<4;i++) {
    const S=F.sub(0,0,0,i*tau/4);
    block(S,0,4.38,1.19,9.12,.34,.15,stone);
    for(let j=-10;j<=10;j++) {
      const u=j*.421;
      if(j%5===0) block(S,u,4.38,.38,.32,.3,.81,0xd3cbbb);
      else round(S,u,4.38,[[.112,.38],[.13,.53],[.065,.81],[.108,1.19]],0xccc2ae,5);
    }
    block(S,-2.14,2.14,3.27,.91,.91,.82,0xd2c7af,K.stone);
    block(S,-2.14,2.14,4.09,1.01,1.01,.12,stone);
    saint(S.sub(-2.14,2.14,4.21,-.67),false);
    for(const u of [-2.16,2.16]) {
      block(S,u,2.66,.48,.6,.16,2.38,0xcabfaa,K.stone);
      S.k.set(stone);
      S.slab([[u-.21,1.83],[u,2.15],[u+.21,1.83],[u,1.51]],2.72,2.8);
    }
    if(i%2===0) {
      const arch=Array.from({length:15},(_,j)=>[1.05*Math.cos(j*Math.PI/14),1.82+.87*Math.sin(j*Math.PI/14)]);
      k.set(0x242126);
      S.slab([[1.05,.44],...arch,[-1.05,.44]],2.65,2.68);
      for(let j=-6;j<=6;j++) block(S,j*.16,2.7,.45,.036,.05,1.36+.84*Math.sqrt(1-(j/6.6)**2),0x726652,K.metal);
    } else {
      block(S,0,2.66,1.22,2.2,.11,1.26,0xa69884,K.stone);
      for(let j=0;j<5;j++) block(S,0,2.727,1.42+j*.18,1.42,.02,.026,gold,K.metal);
    }
  }
  round(F,0,0,[[1,5.43],[1,5.58],[.72,5.73],[.72,5.94],[.56,6],[.42,12.41],[.57,12.48],
    [.68,12.93],[.86,13],[.86,13.2],[0,13.2]],0xd7ccb3,20);
  const mark=k.s.uv1.length;
  for(let i=0;i<12;i++){
    const S=F.sub(0,0,0,i*tau/12);
    round(S,0,.54,[[.041,12.42],[.163,12.81],[.141,13.03],[0,13.09]],gold,6,K.metal);
  }
  sheen(k,mark,true);
  round(F,0,0,[[.5,13.2],[.67,13.49],[.46,13.78],[0,13.8]],0x938569);
  saint(F.sub(0,0,13.78),true);
  k.floodFn=null;
}

function water(F,small) {
  const k=F.k, r=small ? .43:2.73, h=small?1.01:.88, bronze=0x665342;
  // Bronze annular grating follows the square's slope. The basin stays level.
  const point=(a,d)=>{
    const [x,z]=F.xz(d*Math.cos(a),d*Math.sin(a));
    return [x,k.rel(x,z)+floor+.041,z];
  };
  const n=small?32:72, bands=small?5:13,step=((small?1.59:7.47)-r)/bands;
  for(let i=0;i<bands;i++) {
    const d=r+step*i;
    for(let j=0;j<n;j++){
      const a=j*tau/n, b=(j+1)*tau/n;
      for(const [l,u,c] of [[0,.77,(i+j)%3?0x9c835c:0xb29b73],[.77,1,0x373534]]) {
        k.set(c,K.metal);
        k.quad(point(a,d+l*step),point(b,d+l*step),point(b,d+u*step),point(a,d+u*step),0,1,0);
      }
    }
  }
  const mark=k.s.uv1.length;
  round(F,0,0,[[r,-.4],[r,h-.04],[r-.04,h],[r-.14,h],[r-.16,h-.07],[0,h-.07]],bronze,n,K.metal);
  sheen(k,mark);
  round(F,0,0,[[r-.15,h-.042],[0,h-.042]],0x60828a,n,K.metal,.16);
  for(let i=0;i<(small?4:32);i++){
    const S=F.sub(0,0,0,tau*i/(small?4:32));
    const a=small ? .28:.65+.19*Math.sin(i*3.1);
    k.set(0xb8dbe0,K.metal).gl=.39;
    const P=t=>S.P(0,r-.36+t*(small ? .22:.65),h-.042+4*a*t*(1-t));
    for(let j=0;j<6;j++) rod(k,P(j/6),P((j+1)/6),.017,.014,4);
  }
}

const items = [
  [clock,orloj], [column,plague],[pool,F=>water(F,false)],[fountain,F=>water(F,true)],
];
export function monuments(k, ctx) {
  for(const [[x,z],draw] of items) {
    if(ctx.chunkOf(X+x,Z+z)!==ctx.key) continue;
    k.ground=k.terrain?.heightAt(X+x,Z+z) ?? 0;
    draw(frame(k,x,z,x===column[0] ? .07:0,1,floor));
  }
}
