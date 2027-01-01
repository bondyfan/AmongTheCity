import { K } from '../landmarkskit.js';
import { Frame } from '../landmarksframe.js';
import { ORIGIN, SOUTH } from './placement.js';
import { BOWL, FOYER, SHOP, TICKETS, LINK, OFFICE, NORTH, worldRing, arenaSolids } from './plan.js';
import { WHITE, RIM, SHADE, box, bottom, sill, door, sign, pane, along, panel } from './detail.js';
import { west, east, north } from './stands.js';
import { entrance } from './entrance.js';
import { roof } from './roof.js';

function shell(F,marks,far) {
  const k=F.k;
  for(const [outline,top] of [[BOWL,11.55],[FOYER,12.4],[TICKETS,11.2],[SHOP,9.5],
    [OFFICE,10.7],[NORTH,13.7],[LINK,4.4]]) {
    const ring=worldRing(outline);
    const foot=outline===BOWL?3.7:outline===LINK?2.36:outline===SHOP?4.1:1.55;
    k.set(outline===BOWL?SHADE:0x867b73).ringWalls(ring,bottom(F),foot);
    k.set(WHITE).ringWalls(ring,foot,top);
    k.set(0xd0cec6,K.metal).cap(ring,null,top);
  }
  // Southwest returns and the link just short of the practice hall.
  const [S,w]=along(F,SHOP[1],SHOP[3]);
  box(S,-w,w,.02,.31,5.43,7.47,RIM,K.metal,true);
  sign(S,marks,'HC DYNAMO PARDUBICE',0,.36,6.45,w*1.94,1.66,0xa51429);
  const [side]=along(F,SHOP[0],SHOP[1]);
  door(side,-.19,.07,sill(side,-.19,.07),1.46,2.4,!far);
  if(!far) for (let i=0;i<4;i++) {
    const [A,r]=along(F,SHOP[i],SHOP[i+1]);
    panel(A,-r,r,.06,9.3,9.43,0x707a7f,K.metal);
    for (const x of [-r*.53,r*.53]) {
      box(A,x-.04,x+.04,-.04,.59,9.23,9.31,0x6a7579,K.metal,true);
      panel(A,x-.11,x+.11,.6,9.15,9.28,RIM,K.plaster,.3);
    }
  }
  box(F,30.75,46.94,59.94,60.09,4.26,4.53,RIM,K.metal);
  pane(F,32,42.4,60.04,2.95,3.8,7,1);
  door(F,44.7,60.07,sill(F,44.7,60.07),1.73,2.45,false);
}

function build(k,f,l,ctx,far=false) {
  const F=new Frame(k,...ORIGIN,...SOUTH);
  const marks=ctx?.marks;
  shell(F,marks,far);
  west(F,marks,far);
  east(F,marks,far);
  north(F,marks,far);
  roof(F,far);
  entrance(F,marks,far);
}

export const arena = {
  id:'pardubice-enteria-arena',name:'enteria arena',kind:'yes',
  at:[959.83,-949.76],area:9352.43,r:4,tol:.08,
  top:19.07,reach:10,wordmarks:true,build,solids:arenaSolids,
  shellModel:{build:(k,f,l)=>build(k,f,l,null,true)},
};
// Same foundation and collision as the arena. Suppress the tile's
// otherwise separate generic house at the foot of the southeast curve.
export const rinkLink = {
  id:'pardubice-enteria-link',kind:'yes',at:[992.70,-895.01],
  area:397.66,r:2.5,tol:.08,hide:true,
};
