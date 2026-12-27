import { Frame } from '../landmarksframe.js';
import { K, prism } from '../landmarkskit.js';
import { arch, archSolids, block, edge, windowAt, rubble, stone, patina, limestone, oak } from './masonry.js';

// Portal, inner court and SE corner surveyed on tile 0_-2. The ridge follows
// the four wings round the open yard. There is no roof across its centre.
const west=k=>new Frame(k,4069,-5379,-1,-.025);
const passage=[-14.2,17.9,6.65,3.8,7.35,18.3];
const southWing=F=>[[13.3,7.9],[30.1,7.9],[30.1,14.1],[13.3,16.9]].map(([u,v])=>F.xz(u,v));
function wings(k) {
  const W=west(k);
  return [W,W.sub(0,6.65,0,Math.PI/2)];
}
export function palaceSolids() {
  const [W,F]=wings(null);
  return [...archSolids(W,passage),block(F,13.3,30.1,-14.2,-1.7,18.3),
    {ring:southWing(F),top:18.3,bot:0},block(F,26.1,30.1,-1.7,7.9,18.3),
    block(F,5,9.3,17.85,19.2,9.2),block(W,6.7,14.6,6.65,8.04,6.91,2.69)];
}
function roof(F,detail) {
  const k=F.k;
  const outer=[[-.82,-15],[30.9,-15],[30.9,14.7],[12.6,17.5],[-.82,18.8]];
  const ridge=[[6.6,-7.95],[28.1,-7.95],[28.1,11.35],[13.2,12.25],[6.6,12.75]];
  const court=[[13,-1.9],[26.5,-1.9],[26.5,8.35],[16,8.35],[13,8.35]];
  for(let i=0;i<5;i++) {
    const j=(i+1)%5;
    const P=(r,m,y)=>F.P(r[m][0],r[m][1],y);
    for(const r of [outer,court]) {
      const a=P(r,i,18.24),b=P(r,j,18.24),c=P(ridge,j,22.55),d=P(ridge,i,22.55);
      k.set(patina,K.copper);
      k.quad(a,b,c,d,0,1,0);
      const sign=r===outer?1:-1;
      k.set(0x463d33,K.wood);
      k.quad(P(r,i,17.94),P(r,j,17.94),P(ridge,j,17.94),P(ridge,i,17.94),0,-1,0);
      k.quad(a,b,P(r,j,17.94),P(r,i,17.94),(b[2]-a[2])*sign,0,(a[0]-b[0])*sign);
    }
  }
  if(!detail) return;
  // Triangular vents and the patinated little covers on the hipped roof.
  for (const [x,z,turn] of [[-.8,-6,-1],[-.8,6,-1],[-.8,12,-1],[9,-15,2],[21,-15,2]]) {
    const S=F.sub(x,z,18.26,turn*Math.PI/2);
    k.set(0x282926,K.wood);
    S.slab([[-.72,0],[.72,0],[0,.74]],-1.24,-1);
    k.set(0x4f706f,K.copper);
    S.roof(-.82,.82,-2.35,-.91,0,.84,{alongV:true});
  }
}

export function palace(k,detail) {
  const [W,F]=wings(k);
  arch(W,passage,detail,-7);
  k.set(stone,rubble);
  F.box(13.3,30.1,-14.2,-1.7,-9,18.3,{l:false});
  F.box(26.1,30.1,-1.7,7.9,-8,18.3,{b:false,f:false});
  // The river-facing front recedes towards the tower.
  const south=southWing(F);
  k.ringWalls(south,-8,18.3);
  k.cap(south,null,18.3);
  const S=edge(k,F.xz(0,17.9),F.xz(13.3,17.9));
  // The shallow oriel below the four hall windows.
  k.set(0xa3937a,rubble);
  S.box(5,9.3,-.05,1.3,-6,9.2);
  k.set(patina,K.copper);
  S.roof(4.85,9.45,-1.32,1.55,9.15,10.36,{hip0:.84,hip1:.84});
  roof(F,detail);
  if(!detail) return;
  const D=edge(k,south[3],south[2]);
  for(const x of [3.7,8.7]) {
    windowAt(S,x,10.35,2.4,2.7);
    windowAt(S,x,14.45,2.55,2.56,3);
  }
  for(const x of [1.5,5.5]) windowAt(D,x,5.35,1.35,2);
  windowAt(S.sub(0,1.3),7.15,5.55,1.78,2.35);
  const front=W.sub(0,6.65);
  for(const x of [-10.2,-5.7,4.6,10.2,14.2]) windowAt(front,x,13.35,x===4.6?1:2.1,2.85);
  for(const x of [-9.7,5.4,11]) windowAt(front,x,7.8,1.23,2.16);
  // Projecting pair of windows looking towards the chapel.
  k.set(limestone,K.stone);
  front.box(6.7,14.6,0,1.39,3.22,6.91,null,true,true);
  for(const x of [8.52,12.84]) windowAt(front.sub(0,1.39),x,4.12,1.85,2.01,2);
  k.set(patina,K.copper);
  front.roof(6.5,14.8,-1.67,1.64,6.9,8.15,{hip0:1.55,hip1:1.55});
  k.set(0x95816a,K.stone);
  for(const x of [7,9,12.6,14.3]) front.box(x-.19,x+.19,0,1.1,2.69,3.24);
  k.set(limestone,K.stone);
  front.box(-2.2,2.2,0,.3,8.55,8.81);
  front.box(-.74,.74,0,.29,9.15,10.65);
  k.set(0x513733,K.wood);
  front.slab([[-.55,10.46],[.55,10.46],[.5,9.75],[0,9.32],[-.5,9.75]],.292,.32);
  // High recess on the almost blind east wall, on stone corbels.
  const E=F.sub(30.1,-8.25,0,Math.PI/2);
  k.set(0x322c27,K.wood);
  E.slab([[-1.42,9.25],[1.42,9.25],[1.42,15.2],[1,16],[0,16.4],[-1,16],[-1.42,15.2]],0,.12);
  k.set(limestone,K.stone);
  for(const u of [-1.6,1.6]) E.box(u-.17,u+.17,-.03,.38,9,15.3);
  for(let i=-1;i<=1;i++) E.box(i-.28,i+.28,0,.75,8.55,9.3);
  k.set(oak,K.wood);
  E.box(-1.57,1.57,.1,.76,9.28,10.67);
  const N=F.sub(20,-14.2,0,Math.PI);
  for(const u of [-2,5,14]) windowAt(N,u,11.8,1.23,2.5);
  for (const a of [F.sub(20,-1.7),F.sub(20,7.9,0,Math.PI)]) {
    for(const u of [-4.3,0,4.3]) for(const y of [6.8,12.6]) windowAt(a,u,y,1.55,2.5);
  }
  k.set(0xb4a080,K.flagstone);
  F.flat(13.25,26.2,-1.8,8,312.38-k.ground);
}

export const towerSolids=f=>[prism(f,23.9)];
export function tower(k,detail) {
  const x=4090.71,z=-5365.24,N=detail?36:18;
  const spin=(u,y,r)=>new Frame(k,x+r*Math.sin(u),z+r*Math.cos(u),Math.sin(u),Math.cos(u),y);
  const lathe=(col,kind,profile)=>k.set(col,kind).lathe(x,z,profile,N);
  lathe(0xbdae98,rubble,[[5.67,-8],[5.53,1.8],[5.31,2.3],[5.11,21.3],[5.22,21.7],[5.54,21.92]]);
  lathe(oak,K.wood,[[5.54,21.92],[5.63,22.1],[5.63,24.38]]);
  lathe(0x342820,K.wood,[[5.63,24.38],[6.18,24.42],[6.19,24.72]]);
  lathe(0x62827f,K.copper,[[6.19,24.72],[4.92,26.12],[3.22,28.6]]);
  lathe(0x344c50,K.copper,[[3.22,28.6],[1.84,31.4],[.59,34.66],[.12,36],[0,36.3]]);
  if(!detail) return;
  for(let i=0;i<18;i++) {
    const A=spin(i*Math.PI/9,0,5.6);
    k.set(0x211d17,K.wood);
    A.box(-.27,.27,-.06,.07,22.59,23.62);
    k.set(0x6d5037,K.wood);
    A.box(-.4,.4,.01,.16,22.48,22.6);
  }
  for(const [angle,y] of [[-.52,8],[.27,12.35],[1.05,6.45],[1.61,15.3],[2.12,9.65],[.15,18.4]]) {
    const S=spin(angle,y,5.32-y*.01);
    windowAt(S,0,0,y>17?.42:1.04,y>17?1:1.78);
  }
  k.set(0x403628,K.metal);
  k.lathe(x,z,[[.066,35],[.045,37.25],[0,37.3]],7);
  k.set(0xc1994f,K.metal);
  k.lathe(x,z,[[0,36.1],[.21,36.3],[0,36.58]],9);
}
