// The palace and the hotel remain interactive buildings. Only decorate
// the public elevations above the door heads. Plans are in metres from
// the north end of the facade, along the survey edges of tile -20_-2.
import { K } from '../landmarkskit.js';
import { Frame } from '../landmarksframe.js';
import { circle, GOLD } from '../landmarks-parts.js';
import { figure } from '../landmarks-gothic.js';
import { block, pane, round } from '../brno-centrum/detail.js';

const ivory=0xffeed1, pink=0xf5b6a1, shadow=0x9b7362;
const ash=0xaa957c, light=0xd6c4a4, dark=0x4e4641;

function trim(F,u,y,w,h,d,c=ivory,v=0) {
  block(F,u,v+d*.42,y,w,d,h,c,K.stone);
}

function pediment(F,u,y,w,h,coat) {
  const k=F.k;
  k.set(coat,K.plaster);
  F.slab([[u-w,y],[u,y+h],[u+w,y]],-.24,.23);
  for(const s of [-1,1]){
    k.set(ivory,K.stone);
    F.slab([[u,y+h],[u+s*w,y],[u+s*(w+.13),y+.15],[u,y+h+.21]],-.28,.39);
  }
  trim(F,u,y-.22,w*2+.48,.24,.43);
}

function palaceWindow(F,u,y,tall,ultra,roomLight) {
  const h=tall?3.16:2.38;
  trim(F,u,y-.14,1.97,h+.3,.16);
  trim(F,u,y-.03,1.67,h+.07,.205,shadow);
  pane(F,u,.222,y,1.47,h,0x293540,roomLight,3,tall?5:3,false);
  trim(F,u,y-.25,2.1,.22,.38);
  if(!tall)return;
  const Y=y+h+.2;
  F.k.set(ivory,K.stone);
  F.slab([[u-1.11,Y],[u-.75,Y+.34],[u-.33,Y+.39],[u,Y+.65],[u+.33,Y+.39],
    [u+.75,Y+.34],[u+1.11,Y]],.03,.33);
  if(ultra){
    F.k.set(shadow,K.stone);
    F.slab(circle(u,Y+.26,.215,8),.31,.38);
    F.k.set(GOLD,K.metal);
    F.slab(circle(u,Y+.26,.145,8),.373,.42);
    for(const s of [-1,1]) trim(F,u+s*.91,y+.14,.12,h-.12,.28);
  }
}

export function palace(k,ground,ultra) {
  const F=new Frame(k,-95620.6,-6272.6,-.966,.263,ground);
  // The two street lanterns light the projecting bays from below.
  // Keep the balcony, upper walls and cornices free of baked light.
  k.floodFn=null;
  // Two pairs of stone piers already project from the tile by 1.3 m.
  // Leave their original openings (including the playable middle door).
  // Neighbouring panes share a room. Keep the same lit rooms at every LOD.
  for(const [a,b,v,n,hall,upper] of [
    [-.35,6.1,.64,2,0,.043],
    [6.1,15.1,2.63,3,.114,0],
    [15.1,23.36,1.28,3,0,.026],
    [23.36,32.33,2.57,3,.055,0],
    [32.33,38.69,.82,2,0,0]
  ]){
    const R=F.sub((a+b)*.5,v),w=b-a;
    const depth=v>2?2.16:.91;
    block(R,0,-depth/2,3.54,w,depth,10.36,pink);
    for(const [y,h,d,c] of [[3.46,.27,.39,shadow],[3.73,.26,.45,ivory],[9.26,.15,.23,ivory],
      [13.19,.25,.32,shadow],[13.44,.37,.57,ivory],[13.85,.29,.43,ivory]])
      trim(R,0,y,w+.04,h,d,c);
    for(let i=0;i<n;i++){
      const u=(i+.5-n/2)*w/n;
      palaceWindow(R,u,4.64,true,ultra,hall);
      palaceWindow(R,u,9.98,false,ultra,upper);
    }
    for(const s of [-1,1]){
      const u=s*(w/2-.23);
      trim(R,u,3.99,.41,9.21,.23);
      trim(R,u,12.76,.62,.44,.32);
    }
    if(v<2)continue;
    pediment(R,0,14.11,w*.5,1.86,pink);
    k.set(0xcb9783,K.stone);
    R.slab(circle(0,14.81,.55,10),.22,.31);
    k.set(ivory,K.stone);
    R.slab(circle(0,14.81,.42,10),.3,.4);
    for(const s of [-1,0,1]){
      const u=s*(w*.5-.16),y=s?14.51:16.19;
      trim(R,u,y-.21,.87,.52,.67);
      figure(k,...R.xz(u,.32),ground+y+.31,s?1.82:2.14,light,K.stone,s);
    }
    for(const s of [-1,1]){
      const u=s*2.52;
      // The stone projection is on the outside of the original pier.
      trim(R,u,-.25,1.57,4.06,.37,light,-.24);
      trim(R,u,3.27,1.81,.52,.54,ivory,-.27);
      if(ultra) for(let j=0;j<6;j++)trim(R,u,.24+j*.49,1.48,.425,.26,ivory,-.08);
    }
  }
  const B=F.sub(19.2,3.43);
  block(B,0,-1.23,3.91,24.3,2.67,.37,ivory,K.stone);
  for(const y of [4.32,5.25])block(B,0,0,y,24.1,.1,.095,dark,K.metal);
  for(let i=0;i<=60;i++){
    const u=i*.4-12;
    block(B,u,0,4.36,.047,.066,.89,dark,K.metal);
    if(ultra&&i%2) {
      k.set(GOLD,K.metal);
      B.slab([[u-.21,4.83],[u,4.57],[u+.21,4.83],[u,5.09]],.03,.068);
    }
  }
}

function tracery(F,u,y,ultra) {
  const k=F.k;
  trim(F,u,y-.19,2.93,.23,.39,light);
  for(const s of [-1,1]){
    trim(F,u+1.19*s,y,.21,2.54,.34,light);
    const arc=[];
    for(const r of [1.32,1.08]){
      const side=[];
      for(let j=0;j<=5;j++){
        const a=j*Math.PI/12;
        side.push([u+s*r*(Math.cos(a)-.268*Math.sin(a)),y+2.52+r*1.41*Math.sin(a)]);
      }
      arc.push(...(arc.length?side.reverse():side));
    }
    k.set(light,K.stone);F.slab(arc,0,.37);
  }
  trim(F,u,y,.12,2.89,.23,light);
  for(const s of [-1,1]){
    k.set(light,K.stone);
    F.slab([[u,y+2.45],[u+s*.62,y+3.26],[u+s*.5,y+3.27],[u,y+2.72]],.08,.24);
  }
  if(ultra) for(const [dx,dy] of [[0,3.56],[-.26,3.34],[.26,3.34]]){
    k.set(light,K.stone); F.slab(circle(u+dx,y+dy,.25,8),.08,.24);
    k.set(dark,K.stone); F.slab(circle(u+dx,y+dy,.147,8),.23,.26);
  }
}

export function bellHouse(k,ground,ultra) {
  const F=new Frame(k,-95599.6,-6240.5,-.905,.425,ground);
  k.floodFn=null;
  // Carry the tower above the three-storey generic house, keeping
  // the south walk along Týnská and the door in the original street wall.
  const row=y=>({y,h:4.08,w:2.28,arch:2,nx:4,ny:6,dark:true,hex:0x263336,rev:.13,glow:.26});
  const wall={cols:3,inset:.62,rows:[row(.94),row(6.6)]};
  k.set(ash,K.stone);
  F.box(.03,12.84,-10.9,.48,3.6,15.36,{f:wall,l:false,b:false,r:wall});
  F.box(.03,12.84,-10.9,.48,10.45,15.36,{f:false,r:false},false);
  block(F,6.44,-5.24,15.18,13.43,11.87,.26,ash,K.stone);
  for(const R of [F.sub(.03,.48),F.sub(12.84,.48,0,Math.PI/2)]){
    const w=R.nx>0?11.38:12.81;
    for(const y of [3.48,9.28,14.98])trim(R,w/2,y,w,.29,.29,light);
    for(let i=0;i<3;i++){
      const u=.62+(i+.5)*(w-1.24)/3;
      for(const y of [4.54,10.2])tracery(R,u,y,ultra);
    }
    for(const x of [3.9,w-3.9]){
      trim(R,x,4.76,.39,8.94,.26,light);
      for(const y of [5.06,10.37]){
        trim(R,x,y,.68,.26,.56);
        R.k.set(light,K.stone);
        R.sub(x,.37).pyramid(-.37,.37,-.41,.4,y+2.06,y+3.35);
      }
    }
  }
  k.set(0x5b524c,K.slate);
  F.roof(-.23,13.11,-11.11,.65,15.44,22.64,{hip0:4.64,hip1:4.64});
  round(F,12.84,.5,[[0,3.41],[.38,3.42],[.43,3.53],[.31,3.67],[.25,4.04],[.18,4.16],[0,4.23]],light,10,K.stone);
  round(F,12.84,.5,[[0,3.24],[.085,3.31],[.05,3.49]],dark,6,K.metal);
}
