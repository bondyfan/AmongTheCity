import { K, hash2 } from '../../landmarkskit.js';
import { garageLanes, islands } from './plan.js';
import { sign } from '../detail.js';

// Open-air stalls between the two stadiums. The two aisles and the
// north-south access at either end stay exactly on the mapped centre lines.
const white=0xe6e1d3;
export const rows = [
  [58,-22.5,22],[58,-10.65,22],
  [58,-5.64,22],[56.5,4.76,23],
  [132,-22.5,14],[132,-10.65,14],
];

// The city owns the trees, paving and seats between the two buildings.
// Only the beds, low planting and timber supports are local to the square.
function planting({F,own,level,rect}) {
  const k=F.k;
  for(const [x,v] of [[124.38,36.12],[126.89,49.54]]) {
    rect(x-.81,x+.81,v-.81,v+.81,.148,0x948f88,K.stone);
    rect(x-.72,x+.72,v-.72,v+.72,.16,0x544732,K.plaster);
    if(!own(x,v))continue;
    const G=F.sub(x,v,level(x,v,.16));
    k.set(0xbe9f71,K.wood);
    for (const u of [-.46,.46]) {
      for(const z of [-.46,.46]) G.box(u-.036,u+.036,z-.036,z+.036,-.018,1.52);
      G.box(u-.037,u+.037,-.51,.51,1.32,1.41);
      G.box(-.51,.51,u-.037,u+.037,1.42,1.51);
    }
  }
  for(const [x,v] of [[129.4,29.8],[130.4,38.2]]) {
    if(!own(x,v))continue;
    const G=F.sub(x,v,level(x,v,.16),.14);
    k.set(0xb2b1ab,K.stone);
    G.box(-1.22,1.22,-2.36,2.36,-.24,.088);
    k.set(0x514735,K.plaster);
    G.flat(-1.08,1.08,-2.21,2.21,.092);
    for(let i=0;i<3;i++)for(let j=0;j<7;j++){
      const shade=hash2(i,j,x);
      const u=(i-1)*.65,z=(j-3)*.61,h=.24+.095*shade;
      k.set([0x455b2e,0x3e5127,0x566637][Math.floor(shade*3)],K.plaster);
      G.box(u-.34,u+.34,z-.32,z+.32,.1,h);
    }
  }
}
export function yard(s,marks) {
  const {rect,strip,F,level,own}=s,k=F.k;
  planting(s);
  rect(43,124.4,-25.1,15.92,.106,0x797b7c,K.plaster);
  rect(128,179,-24,13.43,.105,0x797b7c,K.plaster);
  rect(41.8,57.7,-53,-25.1,.106,0x858686,K.plaster);
  rect(42.15,52.4,15.92,31,.109,0x8e8d8a,K.plaster);
  rect(41.76,47.3,-29.4,-4.15,.122,0xb7b6b2);
  strip(46.5,10.96,121,11.23,2.53,.125,0xb7b5af);
  strip(121,11.23,121.3,59,3.24,.127,0xb7b5af);
  strip(122.4,68.25,192.74,69.65,3,.124,0xb7b5af);
  strip(122.4,68.25,121.3,59,3.24,.127,0xb7b5af);
  for (const [x,v,count] of rows) {
    const w=2.57;
    rect(x,x+count*w,v,v+4.94,.126,0x9e766c,K.slate);
    for(let i=0;i<=count;i++) {
      const u=x+i*w;
      rect(u-.045,u+.045,v,v+4.94,.15,white,K.plaster);
    }
    strip(x,v,x+count*w,v,.095,.15,white,K.plaster);
    strip(x,v+4.94,x+count*w,v+4.94,.095,.15,white,K.plaster);
  }
  for(let i=0;i<=7;i++)rect(52.22,57.48,-51+i*2.59,-50.9+i*2.59,.142,white,K.plaster);
  for(const [x,v] of [[56.5,-20.4],[116.9,-7.3],[131.1,-19.8]]) {
    if(!own(x,v))continue;
    const G=F.sub(x,v,level(x,v,.11),-Math.PI/2);
    k.set(0x666d71,K.metal);
    G.box(-.041,.041,-.044,.044,-.1,2.64);
    G.box(-.35,.35,-.052,.052,2.05,2.82);
    sign(G,marks,'P',0,.067,2.44,.68,.73,0x20539c);
  }
  // One tower per pair of gates. A raised arm never crosses the lane.
  for(const u of islands) {
    if(!own(u,8.5))continue;
    const G=F.sub(u,8.5,level(u,8.5,.14),Math.PI);
    k.set(0xb1b2af,K.stone);
    G.box(-.338,.338,-1.82,1.82,-.19,.13);
    k.set(0x373d40,K.metal);
    G.box(-.222,.222,-.27,.27,.12,1.23);
    k.set(0xe4e4dd,K.metal);
    G.box(-.055,.055,-.05,.05,1.22,4.08);
    for(let n=0;n<5;n++){
      k.set(0xc02328,K.metal);
      G.face('f',-.057,.057,0,.058,1.33+n*.58,1.58+n*.58);
    }
  }
  for (const [i,u] of garageLanes.entries()) {
    const d=i<2?-1:1;
    strip(u,7-d*1.14,u,7+d*1.14,.155,.251,white,K.plaster);
    for(const x of [-.44,.44])strip(u+x,7+d*.38,u,7+d*1.16,.145,.254,white,K.plaster);
  }
}
