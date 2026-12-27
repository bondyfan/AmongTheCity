import { INTERIOR } from '../config.js';
import { polygonArea } from '../geo.js';
import { hash32 } from '../seeded.js';
import { glassDepth } from '../typologycells.js';
import { fittings, pose } from './window-fittings.js';

const cloth=[0xe8e0cd,0xb5c7c3,0xe3d3b8,0xc4c5b8];
const officeCloth=[0xd4d9d4,0xb4c5ca,0xd1caba,0xbfc6c3];
const stops=[0,.09,.16,.23,.32,.44,.55];

// Project nearby partitions and furniture into this opening's coordinates.
// A low desk can clear a sash. A tall cabinet stops its sweep. Reject an
// interrupted opening altogether instead of bridging two neighbouring rooms.
function clearance(w,obstacles) {
  const {pane:b,c,s,depth}=w;
  let reach=w.span;
  for (const p of obstacles) {
    if (p.bot>=b.top-.03 || p.top<=b.bot+.03) continue;
    const dx=p.x-b.x, dz=p.z-b.z;
    const z=s*dx+c*dz, x=c*dx-s*dz;
    const co=Math.abs(Math.cos(w.yaw-p.yaw)), si=Math.abs(Math.sin(w.yaw-p.yaw));
    const hx=co*p.hx+si*p.hz, hz=co*p.hz+si*p.hx;
    if (Math.abs(x)>=b.hx+hx-.014 || z+hz<=.01) continue;
    const gap=z-hz;
    if (gap<depth-.01) return 0;
    if (p.bot<b.y+w.middle+w.height/2 && x+hx>0)
      reach=Math.min(reach,gap-.16);
  }
  return reach;
}

export function windowsFor(model,fi,pos,positions) {
  const {plan:p}=model, floor=p.floors[fi];
  const base=floor.y, top=(p.floors[fi+1]?.y??base+p.sH)-INTERIOR.slabT;
  const sign=polygonArea(p.ring)>0?1:-1, office=p.use==='office';
  const panes=[], obstacles=[...(model.entryLeaves??[])];
  for(const b of model.pieces) {
    if (b.dead || b.top<=base || b.bot>=top) continue;
    const d=(b.x-pos.x)**2+(b.z-pos.z)**2;
    if (b.kind==='glass' && b.leaf==='ext' && !b.screen && d<12**2 &&
        (!b.plain || office && b.bot>base+.22) && b.bot>=base+.04 &&
        b.hx>.38 && b.hx<1.6 && b.hy>.42 && b.top<=top+.03) panes.push({b,d});
    else if ((b.kind==='wall' || b.kind==='prop' || b.kind==='stair') && d<17**2) obstacles.push(b);
  }
  const picked=[];
  for (const {b} of panes.sort((a,b)=>a.d-b.d)) {
    const yaw=b.yaw+(sign<0?Math.PI:0), c=Math.cos(yaw), s=Math.sin(yaw);
    // On a deep masonry window the roller sits just proud of the wall,
    // leaving room for the tip of the closed lever underneath the fabric.
    const depth=Math.max(.245,INTERIOR.extT+INTERIOR.linT-glassDepth(p.rows)-b.hz);
    if ([-b.hx+.03,0,b.hx-.03].some(u=>
      !p._foot(b.x+c*u+s*(depth+.05),b.z-s*u+c*(depth+.05),.015))) continue;
    const key=[p.id,fi,Math.round(b.x*100),Math.round(b.z*100)].join('/');
    const seed=hash32(key);
    const initial=stops[seed%stops.length];
    const state=positions.get(key)??{open:false,drop:initial};
    const hinge=b.hx-.057, span=hinge-.035;
    const upper=b.plain?b.hy-.113:.36*b.hy-.032, lower=-b.hy+.056;
    const w={key,office,pane:b,x:b.x,y:b.y,z:b.z,yaw,c,s,depth,hinge,span,
      height:upper-lower,middle:(upper+lower)/2,leaf:{},bit:sign>0?2:1,
      trim:office?0x515e65:p.rows.joinery?.sash??0xedece2,
      lining:office?0xd4dbdb:0xeee7d9,cloth:(office?officeCloth:cloth)[(seed>>>8)%4],
      state,drop:state.drop,travel:state.open?1:0};
    const reach=clearance(w,obstacles);
    if (reach<.095) continue;
    w.limit=Math.min(1.19,Math.asin(Math.min(1,reach/span)));
    w.angle=w.travel*w.limit;
    pose(w);
    w.fixed=fittings(w,[]);
    picked.push(w);
    if (picked.length===16) break;
  }
  return picked;
}
