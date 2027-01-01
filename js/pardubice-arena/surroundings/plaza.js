import { K, hash2 } from '../../landmarkskit.js';
import { rod } from '../../brno-centrum/detail.js';
import { eachStep, handrails, landing, skater, tread, riser, ramp, rampLevel } from './plan.js';
import { THRESHOLD_Y } from '../placement.js';
import { fittings } from './monuments.js';

const granite=0xa7a6a4, edging=0x777777, drain=0x656663;

function stairs({F,own}) {
  if (!own(1,63)) return;
  const k=F.k;
  eachStep((l,r,b,f,y,isLanding)=>{
    k.set(0xa19788,K.flagstone);
    F.box(l,r,b,f,THRESHOLD_Y-1.42,y,null,false);
    k.set(isLanding?0xc2b6a3:0xd3c6b1,K.paving);
    F.flat(l,r,b,f-.055,y);
    k.set(0xe4ddca,K.stone);
    F.flat(l,r,f-.055,f,y);
  });
  // Railings beside the outer jambs. Keep both leaves and till queues free.
  k.set(0x5e6263,K.metal);
  for (const [x,n] of handrails) {
    const top=THRESHOLD_Y+.97,z=landing+tread*n,low=top-riser*n;
    for(const [a,b] of [[60.5,top],[landing,top],[z,low]]) rod(k,F.P(x,a,b-1.21),F.P(x,a,b),.038);
    for(const d of [0,.49]){
      rod(k,F.P(x,60.5,top-d),F.P(x,landing,top-d),.039);
      rod(k,F.P(x,landing,top-d),F.P(x,z,low-d),.039);
    }
  }
  // Step-free path approaching the same landing from the western stop.
  const {start,end,back,front}=ramp;
  k.set(0xb9b4a9,K.paving);
  F.slab([[start,THRESHOLD_Y-.9],[end,THRESHOLD_Y-.9],[end,THRESHOLD_Y],[start,rampLevel(start)]],back,front);
  k.set(0x74797b,K.metal);
  for(const z of [back,front]){
    for(let x=start;x<=end;x+=2)rod(k,F.P(x,z,rampLevel(x)),F.P(x,z,rampLevel(x)+.94),.037);
    for(const d of [.12,.52,.94])rod(k,F.P(start,z,rampLevel(start)+d),F.P(end,z,THRESHOLD_Y+d),.037);
  }
}

function walkOfFame({F,own,rect,strip,P}) {
  const k=F.k;
  // A pale pair of inserts every other course down the central walk.
  // Large expansion joints, narrow granite borders and two linear drains.
  rect(-6.95,6.6,71.8,107,.113,granite,K.stone);
  rect(-1.01,2.88,71.8,107,.188,0xaaa9a5,K.plaster);
  // 60 cm square granite courses. Carry the expansion joints across
  // the two rows of inserts, stopping short of the silver display.
  for(let i=0;i<50;i++) {
    const z=72.485+i*.63;
    rect(-1.01,2.88,z,z+.012,.197,0x696b69,K.plaster);
  }
  for(let i=0;i<6;i++) {
    const x=-.405+i*.63;
    strip(x,72,x,103.6,.012,.2,0x767572,K.plaster);
  }
  rect(-.3,3.54,103.55,106.34,.214,0x888785,K.slate);
  for(const x of [-4.6,-1.23,3.15,6.21]) {
    strip(x,71.8,x,107,.18,.152,edging,K.stone);
    strip(x+.15,71.8,x+.15,107,.066,.164,drain,K.metal);
  }
  for(let i=0;i<10;i++)rect(-6.95,6.6,72+i*3.79,72.145+i*3.79,.215,edging,K.stone);
  for(let row=0;row<24;row++) {
    const v=72.8+1.26*row;
    for(const u of [-.08,1.81]) {
      if(!own(u,v)) continue;
      const shade=hash2(row,u<0?0:1);
      rect(u-.302,u+.302,v-.3,v+.3,.212,shade>.56?0xe9e5e0:0xe1dfd9,K.stone);
      for(const [width,start] of [[.18,-.116],[.14,-.066],[.062,.026],[.115,.115]])
        rect(u-width/2,u+width/2,v+start,v+start+.024,.219,0x948266,K.metal);
    }
  }
  // The park curls around a round sett apron, open on its western side.
  if(own(...skater)) {
    const point=(r,t)=>P(skater[0]+r*Math.cos(t),skater[1]+r*Math.sin(t),.143);
    const mid=point(0,0);
    for(let i=0;i<24;i++) {
      const t=i*Math.PI/12,b=t+Math.PI/12;
      k.set(0xa7a29a,K.paving);
      k.tri(mid,point(4.27,t),point(4.27,b),0,1,0);
      k.set(0x797976,K.stone);
      k.quad(point(4.27,t),point(4.27,b),point(4.57,b),point(4.57,t),0,1,0);
    }
  }
  rect(-6.95,6.95,107,117.7,.116,granite,K.stone);
  strip(.23,107,-1.98,121.57,6.7,.189,granite);
  strip(-6.74,107,6.65,107,.15,.2,edging);
  // Northern edge of the crossing over Sukova and the branch to the
  // cycleway. The painted crossing and the kerb belong to the street.
  strip(.1,121.7,1.69,127.6,3.9,.127,granite);
  strip(-17.8,70.3,-4.75,119.7,2.62,.118,0xaba9a4);
}

export function plaza(s) {
  const {rect,strip}=s;
  // A T-shaped apron. Its crossbar also carries the east-west footway.
  rect(-21.8,46.84,59.9,66.4,.109,0xa9a6a3,K.stone);
  rect(-21.8,46.84,66.4,71.8,.12,granite,K.stone);
  strip(-26.5,66.56,27,70,3,.179,granite);
  strip(27,70,83,70.26,3.35,.174,granite);
  strip(83,70.26,122.4,68.25,3.35,.174,granite);
  rect(46.84,109.05,63.85,68.5,.117,0xa7a7a4);
  rect(46.84,55.78,50.53,63.85,.115,0xafada8);
  strip(83,70.25,106,92.75,3.1,.132,granite);
  // West, from the bridge and the stop towards the shop corner.
  // Stay behind the carriageway and the live boarding edge.
  strip(-45.65,-27,-41.15,19.5,6.12,.128,0xaba9a4,K.stone);
  strip(-41.15,19.5,-35,39.4,5.25,.127,0xaba9a4,K.stone);
  strip(-35,39.4,-23.9,64,5.55,.116,0xaba9a4);
  strip(-24.4,62.9,-12.1,62.7,6.34,.132,0xaba9a4);
  strip(-50.25,-6.57,-39,-6.57,3.2,.144,granite);
  rect(-28.5,-15.8,55.7,61.92,.1,granite);
  walkOfFame(s);
  stairs(s);
  fittings(s);
}
