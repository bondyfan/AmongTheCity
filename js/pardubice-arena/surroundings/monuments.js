import { K } from '../../landmarkskit.js';
import { cast } from '../../liege/atelier.js';
import { rod, round } from '../../brno-centrum/detail.js';
import { sign, panel } from '../detail.js';
import { drum, poles, seats, skater, stopBin } from './plan.js';

// An original faceted bronze in a low skating turn. The two blades carry
// the pose, the blade of the raised stick reaches back towards the walk.
function player(F) {
  const k=F.k, bronze=0x433e37, worn=0x685946;
  round(F,0,0,[[.95,-.15],[.94,.04],[.74,.22],[.72,.52]],0x787874,20,K.stone);
  round(F,0,0,[[.76,.49],[.76,.75],[0,.75]],0xb5ab9a,20,K.flagstone);
  round(F,0,0,[[.5,.75],[.49,.81],[0,.81]],bronze,16,K.metal);
  k.set(bronze,K.metal);
  for (const i of [-1,1]) {
    const u=i*.147,v=i*.09;
    F.box(u-.026,u+.026,v-.23,v+.31,.8,.93);
    cast(F,[[u,v+.03,.9,.09,.28],[u,v+.02,1.02,.124,.29],
      [u,v-.07,1.14,.11,.14],[u+.03,v-.1,1.54,.158,.17],
      [u-.09,v+.045,1.85,.145,.16],[u-.12,v+.095,1.97,.16,.17],
      [u+.21,v-.04,2.18,.19,.22],[u+.35,v-.15,2.38,.21,.23]],8);
  }
  cast(F,[[.34,-.16,2.17,.23,.22],[.36,-.14,2.37,.39,.3],[.29,-.06,2.58,.33,.23],
    [.15,.02,2.9,.45,.26],[.12,.06,3.04,.47,.23],[.07,.08,3.17,.174,.133],[.04,.09,3.27,.103,.12]]);
  cast(F,[[.04,.16,3.18,.085,.11],[.03,.15,3.26,.15,.17],[.04,.14,3.45,.16,.18],
    [.05,.115,3.52,.17,.19],[.04,.11,3.59,.07,.07],[.04,.11,3.61,0]]);
  k.set(worn,K.metal);
  cast(F,[[.04,.11,3.4,.188,.217],[.04,.11,3.53,.174,.19],[.04,.1,3.63,.092,.116],[.04,.10,3.65,0]]);
  rod(k,F.P(.075,.303,3.34),F.P(.07,.338,3.3),.038,.017);
  const lower=[-.25,.36,2.22],upper=[.63,.28,2.63];
  k.set(bronze,K.metal);
  for (const [shoulder,elbow,hand] of [
    [[-.21,0,2.99],[-.23,.055,2.53],lower],
    [[.48,-.01,3.05],[.91,-.14,2.94],upper],
  ]) {
    rod(k,F.P(...shoulder),F.P(...elbow),.205,.14,8);
    rod(k,F.P(...elbow),F.P(...hand),.145,.096,8);
    const [u,v,y]=hand;
    cast(F,[[u,v,y-.125,.077],[u,v,y-.02,.13],[u,v,y+.11,.108],[u,v,y+.14,0]],7);
  }
  k.set(worn,K.metal);
  rod(k,F.P(-1.04,.44,1.85),F.P(.91,.26,2.76),.034,.03,6);
  F.slab([[-1.42,2.05],[-1.06,1.81],[-.97,1.86],[-1.4,2.16]],.41,.47);
}

// Silver photo cylinder with three steel feet and an athlete on each
// segment. Small reliefs replace the photographic wraps.
function cylinder(F,marks) {
  const k=F.k;
  for(let i=0;i<3;i++) {
    const G=F.sub(0,0,0,i*2*Math.PI/3);
    rod(k.set(0x989d9e,K.metal),G.P(0,.39,-.08),G.P(0,.39,.95),.038);
  }
  round(F,0,0,[[.55,.84],[.55,2.14],[0,2.14]],0xc5c9c7,24,K.metal);
  for(const y of [.86,1.31,1.85,2.12])round(F,0,0,[[.558,y],[.558,y+.014]],0x474b4d,24,K.metal);
  for(let i=0;i<3;i++) {
    const G=F.sub(0,0,0,i*2*Math.PI/3);
    k.set(0x26292a,K.metal);
    G.face('f',-.213,.213,0,.562,.89,1.37);
    rod(k,G.P(0,.55,1.35),G.P(0,.56,1.46),.17,.077,8);
    rod(k,G.P(0,.53,1.58),G.P(0,.577,1.58),.149,.148,12);
    G.face('f',-.11,.11,0,.565,1.48,1.69);
    rod(k,G.P(-.14,.52,1.3),G.P(-.25,.515,1.07),.06);
    rod(k,G.P(.14,.52,1.3),G.P(.25,.515,1.12),.06);
    const colour=[0x9c5e33,0x5d686c,0xa07918][i];
    sign(G,marks,['BRONZ','STŘÍBRO','ZLATO'][i],0,.56,1.993,.48,.175,0xc5c9c7,colour);
    k.set(colour,K.metal);
    G.face('f',-.04,.04,0,.57,1.09,1.18);
    for(let n=0;n<12;n++){
      const t=n*Math.PI/6,x=.11*Math.cos(t),y=1.135+.11*Math.sin(t);
      panel(G,x-.013,x+.013,.569,y-.013,y+.013,0xc7c8c0,K.metal);
    }
  }
}

function clock(F) {
  const k=F.k;
  k.set(0x50545a,K.metal);
  F.box(-.07,.07,-.07,.07,-.22,2.18);
  F.box(-.375,.375,-.375,.375,2,4.07,null,true,true);
  round(F,0,0,[[.48,4.07],[.325,4.24],[.055,4.31],[.05,4.45],[0,4.47]],0x939894,8,K.metal);
  for (let i=0;i<4;i++) {
    const G=F.sub(0,0,0,i*Math.PI/2);
    k.set(0xf4f3e7,K.metal).gl=.3;
    G.face('f',-.337,.337,0,.388,3.35,4.027);
    G.face('f',-.337,.337,0,.388,2.06,3.29);
    k.set(0xa32a26,K.metal);
    G.face('f',-.27,.27,0,.401,3,3.13);
    k.set(0x32363c,K.metal);
    for(let j=0;j<12;j++) {
      const t=j*Math.PI/6,x=.28*Math.cos(t),y=3.686+.28*Math.sin(t);
      G.face('f',x-.016,x+.016,0,.401,y-.016,y+.016);
    }
    for (const [x,y] of [[-.16,3.77],[.18,3.85]])rod(k,G.P(0,.41,3.685),G.P(x,.41,y),.021,.009,4);
  }
}

export function fittings({F,level,own,marks}) {
  const k=F.k;
  const place=(p,angle,fn)=>{if(own(...p))fn(F.sub(...p,level(...p,.136),angle));};
  place(skater,-.77,player);
  place(stopBin,-Math.PI/2,G=>{
    k.set(0x323d40,K.metal);
    G.box(-.23,.23,-.196,.196,-.144,.79,null,true);
    panel(G,-.17,.17,.201,.56,.73,0x151b1c,K.metal);
    k.set(0x878d88,K.metal);
    G.box(-.257,.257,-.22,.22,.79,.855,null,true,true);
  });
  place(drum,-.1,G=>cylinder(G,marks));
  place([-8.5,102.4],0,G=>{
    clock(G);
    sign(G,marks,'PARDUBICE',0,.409,2.87,.59,.185,0xf4f3e7,0xa32a26);
    for(let i=0;i<4;i++) panel(G,-.22,.22,.405,2.26+i*.113,2.29+i*.113,0x92918a);
  });
  for (const p of seats) place(p,Math.PI/2,G=>{
    k.set(0x494d4f,K.metal);
    for(const x of [-.88,.88])G.box(x-.04,x+.04,-.085,.085,-.14,.385);
    for(const z of [-.15,0,.15])G.box(-1.17,1.17,z-.066,z+.066,.37,.45,null,true,true);
  });
  for (const [i,p] of poles.entries()) place(p,-.23,G=>{
    round(G,0,0,[[.175,-.23],[.175,.095],[.096,.15],[.045,8.05],[0,8.13]],0xecebe6,8,K.metal);
    // Lightweight stitched pennants on the court side of the mast.
    const corners=[[.05,0],[.44,.095],[.87,-.085],[1.32,-.02]];
    for(let j=0;j<3;j++) {
      const [x,z]=corners[j],[a,b]=corners[j+1];
      for(const [lo,hi,c] of [[4.46,4.72,0xf5f2ea],[4.72,7.83,i%2?0xa8212c:0xde3035],[7.83,7.95,0xfcf7ed]]) {
        k.set(c,K.clad);
        for(const s of [-1,1]) k.quad(G.P(x,z,lo),G.P(a,b,lo),G.P(a,b,hi),G.P(x,z,hi),0,0,s);
      }
    }
  });
}
