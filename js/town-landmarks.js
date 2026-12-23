// Reusable civic silhouettes. Explicit footprint overrides are checked first.
// Only well-proportioned footprints are eligible. Wall rings and courtyard
// holes remain the source of truth for both the mesh and collisions.
import { K, prism, ringArea, ringCentroid, obbOf } from './landmarkskit.js';
import { Frame, fitFrame } from './landmarksframe.js';
import { archTrim, circle, GOLD, needle, onion, storeys } from './landmarks-parts.js';
import { towerClock } from './tower-dial.js';
import { lancetTrim } from './tower-stone.js';
import { region } from './regions.js';

const limestone=0xcaba9f, light=0xe0d4bc, slate=0x42494d, bronze=0x565746;
const wallHeight = f => Math.min(24, Math.max(f.t==='church'?10:8.3, f.h||0));
function frame(kit,f,nave=false) {
  const box=obbOf(f.o);
  let dx=f._sq ? f._sq[0]-box.cx : -1, dz=f._sq ? f._sq[1]-box.cz : -.12;
  if (nave) {
    // Church towers go on the short end facing the square or facing west.
    const u=box.hl>=box.hw?[box.ux,box.uz]:[-box.uz,box.ux];
    const sign=dx*u[0]+dz*u[1]<0 ? -1 : 1;
    dx=sign*u[0];dz=sign*u[1];
  }
  return fitFrame(kit,f.o,dx,dz);
}

function cross(kit,F,y,s) {
  kit.set(GOLD,K.metal);
  F.box(-.055,.055,-.05,.05,y-.12,y+s);
  F.box(-s*.27,s*.27,-.052,.052,y+s*.64,y+s*.64+.095);
}

function bellTower(kit,S,r,y,h,twin) {
  const bells={cols:r>2.5?2:1,rows:[{y:h-y-5.8,h:4.7,w:1.25,arch:2,hex:0x1e1b19,kind:K.wood,rev:.41}]};
  kit.set(twin?0xb7aa97:0xe6d6b3,K.stone);
  S.box(-r,r,-r,r,y,h,{f:bells,l:bells,r:bells,b:bells});
  kit.set(light,K.stone);
  for (const [at,w] of [[h-6.25,.17],[h-.53,.16],[h-.2,.34]])
    S.box(-r-w,r+w,-r-w,r+w,at,at+w);
  for(const u of [-r,r]) for(const v of [-r,r]){
    kit.set(limestone,K.stone);
    S.box(u-.29,u+.29,v-.29,v+.29,y,h+.8);
    if(twin) needle(kit,...S.xz(u,v),h+.8,.67,.36,h+4.4,slate);
  }
  towerClock(S.sub(0,r),h-8.6,Math.min(1.48,r*.54));
  for (let side=0; side<4; side++) {
    const face=S.sub(0,0,0,side*Math.PI/2).sub(0,r);
    for (let bay=0; bay<bells.cols; bay++) {
      const x=r*((2*bay+1)/bells.cols-1);
      lancetTrim(face,x,h-5.8,.625,4.7,true);
    }
  }
  if(!twin) return onion(kit,...S.xz(0,0),h,r*.88,0x557268);
  const tip=h+5.25*r;
  kit.set(slate,K.slate);
  S.pyramid(-r-.22,r+.22,-r-.22,r+.22,h,tip,.06);
  cross(kit,S,tip,1.8);
}

function walls(kit,f,H,rows,wall) {
  kit.set(wall,K.plaster);
  kit.ringWalls(f.o,0,H, e=>e.len<2.8?null:{cols:Math.max(1,Math.round(e.len/4.15)),rows,seed:e.i});
  for(const hole of f.i??[]) kit.ringWalls(hole,0,H,null,true);
  kit.set(slate,K.slate);
  kit.cap(f.o,f.i,H);
}

function buildChurch(kit,f) {
  const {F,hu,hv}=frame(kit,f,true), H=wallHeight(f), twin=hu>=9 && hv>=18;
  const r=Math.min(3.35,hu*.295), ridge=H+hu*.84;
  walls(kit,f,H,[{y:3.45,h:H-5.4,w:1.68,arch:2,hex:0x34414b,rev:.24}],twin?0xb8ac9a:0xdfd5c1);
  // A steep nave roof with a hipped sanctuary and a smaller ridge lantern.
  kit.set(twin?slate:0x994a34,twin?K.slate:K.tile);
  F.roof(-hu*.87,hu*.87,-hv*.88,hv-.45,H-.1,ridge,{alongV:true,hip0:hu*.8,over:.22});
  needle(kit,...F.xz(0,-hv*.32),ridge-.4,1.6,.6,ridge+6.6,0x566564);
  if (!twin) {
    bellTower(kit,F.sub(0,hv-r-.35),Math.max(1.65,r),H-.65,H+11,false);
    return;
  }
  const span=hu-2*r-.5;
  for (const side of [-1,1]) {
    const S=F.sub(side*(span+r),hv-r-.34);
    kit.set(limestone,K.stone);
    S.box(-r,r,-r,r,0,H+.05,{f:{cols:1,rows:[{y:5,h:H-7,w:2,arch:2,hex:0x323838}]}});
    bellTower(kit,S,r,H,H+13,true);
    for(const u of [-r,r]) {
      kit.set(0xab9b82,K.stone);
      S.box(u-.37,u+.37,r-.22,r+.62,0,H);
      for(const y of [.7,H*.39,H*.77]) S.box(u-.44,u+.44,r-.25,r+.69,y,y+.23);
    }
  }
  const G=F.sub(0,hv-.13);
  kit.set(limestone,K.stone);
  G.slab([[-span,0],[span,0],[span,H],[0,ridge+.65],[-span,H]],-1,.25);
  kit.set(0x44332b,K.wood);
  G.slab([[-1.42,0],[1.42,0],[1.42,3.8],[0,5.25],[-1.42,3.8]],.25,.3);
  for(let j=0;j<3;j++){
    kit.set(j===1?0x948671:light,K.stone);
    archTrim(G,0,3.8,1.43+j*.21,.28,.22,.16+j*.13);
  }
  // Recesses in the gable above the rose and the courses over the door.
  for(const [y,w] of [[6.5,.18],[H-.4,.26],[H,.15]]) {
    kit.set(light,K.stone);
    G.box(-span,span,.22,.52,y,y+w);
  }
  for(let i=-2;i<=2;i++){
    const u=i*span*.255, bottom=H+.65, top=ridge-(Math.abs(i)*.23+.14)*(ridge-H);
    kit.set(0x696159,K.stone);
    G.slab([[u-.36,bottom],[u+.36,bottom],[u+.36,top-.9],[u,top],[u-.36,top-.9]],.25,.285);
    kit.set(light,K.stone);
    G.box(u-.047,u+.047,.28,.35,bottom,top-.36);
  }
  const yc=H*.65, radius=span*.53;
  kit.set(light,K.stone);G.slab(circle(0,yc,radius,24),.24,.55);
  kit.set(0x38414a,K.glassDark);G.slab(circle(0,yc,radius-.27,24),.55,.59);
  kit.set(limestone,K.stone);
  for(let i=0;i<12;i++){
    const a=i*Math.PI/6, x=Math.cos(a),y=Math.sin(a);
    const pt=(t,w)=>[t*x-w*y,yc+y*t+w*x];
    G.slab([pt(0,-.045),pt(radius-.22,-.09),pt(radius-.22,.09),pt(0,.045)],.58,.65);
  }
  G.slab(circle(0,yc,.52,12),.6,.68);
  cross(kit,G,ridge+.65,1.6);
}

function buildHall(kit,f) {
  const H=wallHeight(f), n=Math.max(2,Math.floor(H/3.6));
  walls(kit,f,H,storeys(n,.93,H/n,2.1,1.46,{arch:1,rev:.18}),0xd8bc8a);
  // Anchor the turret to a real street wall, never to the centre of
  // a bounding rectangle which may be an open courtyard.
  const sign=Math.sign(ringArea(f.o));
  let best=-Infinity, S, r;
  for(let i=0;i<f.o.length;i++){
    const [x,z]=f.o[i], [a,b]=f.o[(i+1)%f.o.length], L=Math.hypot(a-x,b-z);
    if(L<2.6) continue;
    const px=(x+a)/2, pz=(z+b)/2, W=new Frame(kit,px,pz,sign*(b-z),sign*(x-a));
    const score=f._sq ? Math.min(L,17)-Math.hypot(f._sq[0]-px,f._sq[1]-pz) : L;
    if(score>best) {
      best=score;
      r=Math.min(2.12,L*.28);
      S=W.sub(0,-r+.13);
    }
    kit.set(light,K.stone);
    for(const [y,w] of [[.36,.1],[H-.55,.12],[H-.29,.25],[H/n,.16]])
      W.box(-L/2,L/2,-.08,w,y,y+w);
    for(const u of [-L/2+.24,L/2-.24]) W.box(u-.16,u+.16,-.05,.14,0,H);
    kit.set(0x8c4a34,K.tile);
    W.roof(-L/2,L/2,-1.55,0,H,H+.7,{over:.07,hip0:.5,hip1:.5});
  }
  if(!S) return;
  kit.set(light,K.plaster);
  S.box(-r,r,-r,r,H-.16,H+4.8);
  S.box(-r-.28,r+.28,-r-.28,r+.28,H+4.5,H+4.86);
  for (const [y,reach,hex] of [[.38,.11,0xac8d69],[4.25,.12,0x806344],[4.39,.18,limestone]]) {
    kit.set(hex,K.stone);
    S.box(-r-reach,r+reach,-r-reach,r+reach,H+y,H+y+.12,null,true,true);
  }
  for(let i=0;i<4;i++) towerClock(S.sub(0,0,0,i*Math.PI/2).sub(0,r),H+2.5,r*.67,true);
  onion(kit,...S.xz(0,0),H+4.86,r*.91,0x476259);
}

function buildMonument(kit,f,model) {
  const [x,z]=ringCentroid(f.o), r=Math.sqrt(Math.abs(ringArea(f.o))/Math.PI);
  const lathe=(profile,n=16)=>kit.lathe(x,z,profile,n,Math.PI/n);
  kit.set(0xa19788,K.stone);
  lathe([[r,0],[r,.18],[r*.92,.18],[r*.92,.32],[0,.32]]);
  kit.set(0xbdae95,K.stone);
  lathe([[r*.8,.32],[r*.85,.77],[r*.9,.83],[r*.9,.96],[r*.76,.96],[r*.75,.39]]);
  kit.set(0x507874,K.glass);
  lathe([[r*.78,.74],[0,.74]],24);
  if(model===fountain) {
    kit.set(bronze,K.metal);
    lathe([[.27,.45],[.16,1.2],[r*.38,1.58],[r*.38,1.69],[.15,1.69],[0,1.97]]);
    return;
  }
  const top=Math.max(8,Math.min(17,r*5.2));
  kit.set(limestone,K.stone);
  lathe([[1.03,.62],[1.03,1.26],[.81,1.41],[.76,2.8],[.97,2.98],[.97,3.22],
    [.62,3.24],[.51,3.63],[.39,3.66],[.29,top-1.6],[.51,top-1.45],[.64,top-1.13],[0,top-1.13]]);
  for(let j=0;j<6;j++){
    const a=j*Math.PI/3, px=x+Math.sin(a)*r*.56,pz=z+Math.cos(a)*r*.56;
    kit.set(0xafa28d,K.stone);
    kit.lathe(px,pz,[[.42,.61],[.29,1.28],[.39,1.5],[.36,1.72],[0,1.72]],8);
    kit.set(light,K.stone);
    kit.lathe(px,pz,[[.26,1.72],[.17,2.42],[.25,2.73],[.1,2.85],[.154,3.03],[0,3.2]],7);
  }
  kit.set(GOLD,K.metal);
  lathe([[.28,top-1.14],[.41,top-.84],[.27,top-.53],[0,top-.43]]);
  cross(kit,frame(kit,f).F,top-.46,1.2);
}

const civicSolids=f=>[prism(f,wallHeight(f))];
const church={id:'town-church',build:buildChurch,solids:civicSolids};
const townhall={id:'town-hall',build:buildHall,solids:civicSolids};
const fountain={id:'town-fountain',build:buildMonument,top:.97};
const column={id:'town-column',build:buildMonument,solids(f){
  const [x,z]=ringCentroid(f.o);
  return [prism(f,.97),{ring:f.o.map(([a,b])=>[x+(a-x)*.35,z+(b-z)*.35]),bot:.97,top:Math.max(8,Math.min(17,5.2*Math.sqrt(Math.abs(ringArea(f.o))/Math.PI)))}];
}};
export const townModels=[church,townhall,fountain,column];

export function townModel(f) {
  if(!region().czech || f.y>.5 || f.sky || !f.o || f.o.length<3) return null;
  let m;
  if(f.t==='church') m=church;
  else if(f.u==='townhall'||/^(stará |nová )?radnice( |$)/i.test(f.n)) m=townhall;
  else if(f.n && /^(morový|mariánský|trojiční) sloup|^sloup nejsvětější/i.test(f.n)) m=column;
  else if(f.n && /(?:^| )(kašna|fontána)( |$)/i.test(f.n)) m=fountain;
  else return null;
  const area=Math.abs(ringArea(f.o));
  if(m===church||m===townhall) {
    if(area<95||area>2900||f.h>36) return null;
    const {hw,hl}=obbOf(f.o);
    if(Math.min(hw,hl)<3.8||area<4*hw*hl*.47) return null;
  } else if(area<(m===column?10:4)||area>110||f.i?.length) return null;
  return m;
}
