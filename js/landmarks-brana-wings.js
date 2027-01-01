// Covered passages leading south of Zelená brána. The mouths follow the
// surveyed faces, including the oblique wall beside the tower. Build both
// the jambs and the collision rings from these cuts.
import { K, prism } from './landmarkskit.js';
import { fitFrame } from './landmarksframe.js';
import { gatePoint } from './zelena-brana.js';

const CEILING=3.45;
const along=([x,z],[a,b],t)=>[x+t*(a-x),z+t*(b-z)];
const plaster=0xd4cbb6, ashlar=0xb3a38b;

function plan(f) {
  const [a,b,c,d,e,g]=f.o;
  if (!f._gateCorner) {
    const l=along(a,b,.41), r=along(c,b,.41), u=along(g,e,.41), v=along(d,e,.41);
    return {walls:[[a,l,u,g],[c,r,v,d]], mouths:[[r,l],[u,v]]};
  }
  // The east passage turns under the house. Leave the recessed entrance
  // in the rear wall accessible from the turn.
  const l=along(b,c,.09), r=along(b,c,.78), u=along(a,e,.32), v=along(a,e,.86);
  return {
    walls:[[a,l,gatePoint(9.78,5.86),u],[r,c,d,gatePoint(12.32,8.43)],
      [v,gatePoint(6.39,8.36),gatePoint(6.36,9.03),e]],
    mouths:[[l,r],[v,u]],
  };
}

function arch(kit,a,b) {
  const dx=b[0]-a[0], dz=b[1]-a[1], length=Math.hypot(dx,dz);
  const x=dz/length, z=-dx/length;
  const point=(i,rise,depth)=>{
    const angle=Math.PI*i/12;
    const t=.5-(.5+rise/length)*Math.cos(angle);
    return [a[0]+t*dx+x*depth,2.38+(.82+rise)*Math.sin(angle),a[1]+t*dz+z*depth];
  };
  const top=p=>[p[0],CEILING,p[2]];
  for(let i=0;i<12;i++) {
    const p=point(i,0,0), q=point(i+1,0,0), r=point(i,0,-.3), s=point(i+1,0,-.3);
    kit.set(plaster);
    kit.quad(p,q,top(q),top(p),x,0,z);
    kit.quad(r,s,top(s),top(r),-x,0,-z);
    kit.set(ashlar,K.stone);
    kit.quad(p,q,s,r,0,-1,0);
    const depth=i===5 || i===6 ? .105 : .075;
    const l=point(i,0,depth), h=point(i+1,0,depth);
    const m=point(i,.16,depth), n=point(i+1,.16,depth);
    kit.quad(l,h,n,m,x,0,z);
    kit.quad(p,q,h,l,0,-1,0);
    kit.quad(m,n,point(i+1,.16,0),point(i,.16,0),0,1,0);
  }
  for(const [end,sign] of [[a,-1],[b,1]]) {
    const k=sign*.16/length;
    const p=[end[0]+k*dx,end[1]+k*dz], q=[p[0]+.075*x,p[1]+.075*z];
    kit.ringWalls([end,p,q,[end[0]+.075*x,end[1]+.075*z]],0,2.38);
  }
}

function build(kit,f) {
  const {walls,mouths}=plan(f);
  for(const ring of walls) {
    kit.set(0x958974,K.stone);
    kit.ringWalls(ring,-.2,.43);
    kit.set(plaster);
    kit.ringWalls(ring,.43,CEILING);
  }
  for(const [a,b] of mouths) arch(kit,a,b);
  kit.set(plaster);
  kit.cap(f.o,null,CEILING,false);
  // The street front keeps its two upper storeys. The house carries
  // the single gabled roof over both parts, including this corner.
  const windows={cols:1,rows:[.65,4].map(y=>({y,h:1.75,w:1.56,glow:.4,nx:2,ny:3}))};
  kit.ringWalls(f.o,CEILING,f.h,({i})=>f._gateCorner && (i===1 || i===4) ? windows : null);
  kit.cap(f.o,null,f.h);
  if(!f._gateCorner) {
    const {F,hu,hv}=fitFrame(kit,f.o, .89,-.45);
    kit.set(0x373f43,K.slate);
    F.roof(-hu,hu,-hv,hv,f.h,f.h+1.06,{over:.18,gableHex:plaster});
  }
}

export const gateWingModel={
  id:'brana-podloubi', build,
  solids(f) {
    return [...plan(f).walls.map(ring=>({ring,bot:0,top:CEILING})),prism(f,f.h,CEILING)];
  },
};
