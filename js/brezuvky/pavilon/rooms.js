import { FLIGHT, LEVEL, DEPTH, RAIL } from './layout.js';
import { RUG, METAL, OAK, LINEN, WEAVE, SIGN, GLASS } from './materials.js';
import { wall, wood, frame, gold, tree, lamp, picture, windowX, windowZ, bed, bedside, bath, sitting, desk, ivy } from './fittings.js';

export function staircase(b, flight, z0, z1, double=false) {
  const {box,obstacle}=b;
  const {low,high,steps}=flight;
  const length=Math.abs(high-low), mid=(high+low)/2, w=z1-z0;
  const turn=Math.atan(LEVEL/(high-low));
  const beam=Math.hypot(length,LEVEL);
  for(let i=0;i<steps;i++) {
    const x=low+(high-low)*(i+.5)/steps;
    box(x,LEVEL*(i+1)/steps-.032,(z0+z1)/2,length/steps+.026,.064,w,wood,OAK);
  }
  for(const z of [z0,z1]) {
    box(mid,LEVEL/2,z,beam,.19,.076,wood,OAK,[0,0,turn]);
    if(z===z1 && !double)continue;
    for(const delta of [.41,.69,.97]) {
      box(mid,LEVEL/2+delta,z,beam,delta===.97?.107:.063,.079,wood,OAK,[0,0,turn]);
    }
    for(let i=0;i<=4;i++) {
      box(low+(high-low)*i/4,LEVEL*i/4+.48,z,.055,1.02,.054,frame,METAL);
    }
    obstacle(mid,z,length,.08,0,LEVEL+1);
  }
  // No entry under the low end or through the back of a stair.
  obstacle(high,(z0+z1)/2,.068,w,0,LEVEL-.22);
}

function gallery(b,r) {
  const {box,obstacle,block}=b;
  const {stair,span}=r;
  const y=LEVEL;
  box(RAIL/2,y-.085,stair/2,RAIL,.17,stair,wall);
  box(FLIGHT.high/2,y-.085,(stair+span)/2,FLIGHT.high,.17,span-stair,wall);
  box(RAIL/2,y-.003,stair/2,RAIL,.018,stair,0x535b68,RUG);
  box(FLIGHT.high/2,y-.003,(stair+span)/2,FLIGHT.high,.018,span-stair,0x535b68,RUG);
  // Overhead slabs stop the third-person camera passing into the bedroom.
  obstacle(RAIL/2,stair/2,RAIL,stair,3.15,y);
  obstacle(FLIGHT.high/2,(stair+span)/2,FLIGHT.high,span-stair,3.15,y);
  for(const h of [.4,.68,.962]) {
    box(RAIL,y+h,stair/2,.081,h>.9?.131:.066,stair,wood,OAK);
  }
  for(const z of [.12,stair*.48,stair]) box(RAIL,y+.48,z,.058,1,.062,frame,METAL);
  obstacle(RAIL,stair/2,.086,stair,y,y+1);
  staircase(b,FLIGHT,stair,span-.115);
  if(r.z0===-11.2) {
    bed(b,1.29,y,.205,0x8e3542,r.duvet,1.68);
    for(const x of [.294,2.27])bedside(b,x,y,.656);
    windowZ(b,1.42,4.35,.106);
  } else {
    bed(b,.086,y,1.63,0x963442,r.duvet,1.764,true);
    for(const z of [.512,2.748])bedside(b,.43,y,z);
    picture(b,1.28,y+1.79,.11,1.35);
  }
  tree(b,2.354,y,stair-.427,.71);
  b.toggle(.435,y,3.54);
  box(.109,y+1.15,3.54,.063,.151,.143,0xf5ebdf);
  ivy(b,.152,y+1.824,2.835);
  lamp(b,1.41,6.1,2.7);
  block(.026,4.73,span/2,.091,3.06,span,wall);
  box(1.71,6.175,span/2,3.42,.15,span,wall);
  // Follow the underside of the roof at the eaves.
  box(4.44,5.63,span/2,2.43,.135,span,wall,0,[0,0,-.478]);
  const roofZ = [-10,-5.7,-1.3,3.9].find(z=>z>r.z0+.61 && z<r.z1-.61);
  if (roofZ!=null) {
    const z=roofZ-r.z0;
    box(3.986,5.723,z,1.31,.132,1.006,frame,OAK,[0,0,-.478]);
    box(3.943,5.639,z,1.167,.061,.853,0xc0e1fe,GLASS,[0,0,-.478]);
    b.sun(3.66,5.65,z,.59,.403);
  }
}

function partitions(b,r) {
  const {box,block,obstacle}=b;
  const {entry,span,loft}=r;
  const h=loft?6.18:3.15;
  for(const z of [.04,span-.04]) {
    block(1.68,h/2,z,3.36,h,.08,wall);
    b.rake(3.36,DEPTH,z,.08,0,h,Math.min(h,5.12),wall);
    box(DEPTH/2,.061,z<1?.09:span-.09,DEPTH,.121,.023,wood,OAK);
  }
  box(5.47,Math.min(h,5.14)/2,span/2,.059,Math.min(h,5.14),span,wall);
  box(5.42,.058,span/2,.036,.116,span,wood,OAK);
  for(const [a,end] of [[0,entry-.64],[entry+.64,span]]) {
    block(.01,1.575,(a+end)/2,.14,3.15,end-a,wall);
    box(-.069,.061,(a+end)/2,.036,.122,end-a,frame,OAK);
  }
  box(.01,2.745,entry,.14,.81,1.28,wall);
  for(const d of [-.61,.61])block(0,1.17,entry+d,.232,2.34,.08,frame,OAK);
  box(0,2.34,entry,.235,.096,1.31,frame,OAK);
  // Dark open door leaf with mouldings, peephole and brass lever.
  box(.69,1.143,entry+.635,1.17,2.285,.058,0x3c353b,OAK);
  obstacle(.69,entry+.635,1.17,.064,0,2.3);
  box(.69,1.34,entry+.601,.914,1.54,.02,0x353037,OAK);
  box(1.11,1.063,entry+.565,.091,.215,.066,gold,METAL);
  box(1.042,1.118,entry+.492,.204,.036,.048,gold,METAL);
  box(-.093,1.62,entry-.967,.052,.203,.411,gold,SIGN+r.id-1);
  box(.103,1.18,entry-.757,.054,.14,.115,0xfaf2df);
  box(.137,1.18,entry-.757,.021,.092,.084,0xd1c6b7);
  b.toggle(.38,0,entry);
  block(2.057,1.575,1.28,.102,3.15,2.56,wall);
  block(.32,1.575,2.518,.64,3.15,.095,wall);
  block(1.917,1.575,2.518,.284,3.15,.095,wall);
  box(1.207,2.711,2.518,1.135,.883,.095,wall);
  box(1.06,2.59,1.27,1.98,.135,2.48,wall);
  for(const u of [.64,1.78])box(u,1.14,2.514,.046,2.28,.135,wood,OAK);
  box(1.21,2.262,2.514,1.185,.061,.14,wood,OAK);
  if(!loft)box(DEPTH/2,3.221,span/2,DEPTH,.142,span,wall);
}

function flat(b,r) {
  const {box,block}=b;
  const z=r.span-.54;
  bed(b,3.69,0,.1,r.fabric,r.duvet,r.id===7?1.52:1.88);
  picture(b,3.66,1.845,.108,1.56);
  for(const x of [2.474,4.91]) {
    block(x,.288,.55,.57,.576,.64,r.fabric,LINEN);
    tree(b,x,.576,.523,r.id===7?.65:.92);
    b.light(x,1.92,.516,.51);
  }
  desk(b,r.id===8?4.05:3.12,z,0);
  block(.477,1.15,r.span-.829,.78,2.3,1.412,wood,OAK);
  for(const dz of [-.31,.31]) {
    box(.884,1.155,r.span-.829+dz,.052,2.11,.591,0x925432,OAK);
    box(.928,1.148,r.span-.829+dz*.31,.041,.19,.038,gold,METAL);
  }
  ivy(b,2.136,1.77,1.68);
  if(r.z1===18)windowZ(b,2.788,1.65,r.span-.117,-1);
  if(r.id===7 || r.id===8) {
    b.put('cushion',4.69,.294,z-.56,.92,.58,.98,r.fabric,WEAVE);
    b.put('cushion',4.998,.64,z-.56,.36,.91,.98,r.fabric,WEAVE);
    b.obstacle(4.69,z-.56,.83,.94,0,.92);
  }
  lamp(b,3.35,3.15,2.89);
}

export function makeRoom(batch,r) {
  const b=batch.zone(r.id,(r.loft?'Mezonet ':'Pokoj ')+(200+r.id),r.x,r.z0,r.side);
  partitions(b,r);
  b.box(DEPTH/2,-.024,r.span/2,DEPTH,.048,r.span,r.id===3?0x4c494f:0x425069,RUG);
  windowX(b,5.44,1.605,r.windowZ-r.z0,r.id%2?0x9e444d:0x6083ad);
  lamp(b,1.035,3.15,3.31);
  bath(b,0,0,0);
  if(r.loft) {
    gallery(b,r);
    sitting(b,r);
  } else flat(b,r);
  b.finish();
}
