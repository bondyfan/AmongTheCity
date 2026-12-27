// All distances refer to the outside of the wall. The two render tiers
// consume the same boxes, including the depth of the painted faces.
import { INTERIOR } from '../config.js';
import { polygonArea } from '../geo.js';
import { edgeRoles } from '../typology.js';
import { balconyEdges } from '../households.js';
import { shopMark } from './shop-sign.js';
import { cornerBoards } from './alza/pardubice.js';
import { signQuad } from './signs.js';
import clothing from './clothing-data.js';

// Keep the interactive boutique portal and its cornice clear. Only street
// locations are indexed, never the floors inside a shopping centre.
const doors = new Map();
const cell = (x,z) => (Math.floor(x/32)*65536 + Math.floor(z/32));
for (const p of clothing.cz) {
  if (p[3] != null) continue;
  const k = cell(p[0],p[1]);
  if (!doors.has(k)) doors.set(k,[]);
  doors.get(k).push(p);
}

function freeRun(x,z,nx,nz,half) {
  let lo=-half, hi=half;
  // Only the central 14 metres can carry the shop sign. Crop away any
  // boutique on this face, allowing for the projecting hood on both ends.
  for (let i=-1;i<=1;i++) for (let j=-1;j<=1;j++) {
    const list = doors.get(cell(x,z)+65536*i+j);
    if (!list) continue;
    for (const [px,pz] of list) {
      const a=px-x, b=pz-z;
      if (Math.abs(a*nx+b*nz)>3.15) continue;
      const u=a*nz-b*nx;
      if (u+2.35<=lo || u-2.35>=hi) continue;
      if (u<(lo+hi)/2) lo=u+2.35;
      else hi=u-2.35;
    }
  }
  return [lo,hi];
}

// A panel block can have projecting loggias immediately above the shop.
// Follow the bays of emitBalconies and pick the widest clear gap.
function betweenBalconies(lo,hi,pattern,length,winding) {
  const n=Math.round(length/2.7), pitch=length/n;
  let start=lo, best=lo, end=lo;
  for (let j=0;j<n;j++) {
    const k=winding>0 ? n-1-j : j;
    if (!pattern[k%pattern.length]) continue;
    const u=(j+.5)*pitch-length/2;
    if (u+1.32<=lo || u-1.32>=hi) continue;
    if (u-1.32-start>end-best) { best=start; end=u-1.32; }
    start=Math.max(start,u+1.32);
  }
  return hi-start>end-best ? [start,hi] : [best,end];
}

export function shopBoards({ring, entrance, sign, y0, top, sH, storeys, upperRows=0, use, rows, entryRise=0}) {
  if (entrance?.pardubice) return cornerBoards({entrance,y0},shopMark);
  const {shop} = sign;
  storeys+=upperRows;
  let edge=entrance?.i, length=entrance?.len || 0;
  const party = rows?.party;
  if (length<2.1 || party?.[edge]) {
    length=0;
    for (let i=0;i<ring.length;i++) {
      if (party?.[i]) continue;
      const [x,z]=ring[i], [u,v]=ring[(i+1)%ring.length];
      const len=Math.hypot(u-x,v-z);
      if (len>length) { length=len; edge=i; }
    }
  }
  if (length<2.1) return [];
  const a=ring[edge], b=ring[(edge+1)%ring.length], winding=polygonArea(ring)>0 ? 1 : -1;
  const nx=winding*(b[1]-a[1])/length, nz=-winding*(b[0]-a[0])/length;
  const x=(a[0]+b[0])/2, z=(a[1]+b[1])/2;
  let [lo,hi]=freeRun(x,z,nx,nz,Math.min(7,length/2-.38));
  if (use==='flats' && storeys>2 && rows?.balc && length>=9 &&
      balconyEdges(ring,edgeRoles(ring,rows,entrance?.i)).some(e=>e.i===edge))
    [lo,hi]=betweenBalconies(lo,hi,rows.balc,length,winding);
  if (hi-lo<1.24) return [];

  // The door starts on the raised slab. Keep the lintel and stone cap
  // clear, as well as shop glazing, upstairs sills and the roof trim.
  const old=shop.historic;
  const door=INTERIOR.groundLift+INTERIOR.entryH+entryRise;
  const portal=use==='mall' && entrance?.i===edge;
  const head=use==='restaurant' ? sH-Math.min(1,sH*.2) :
    portal ? sH-Math.min(.35,sH*.1) : sH*(rows?.store?.band?.[1] ?? .8);
  const bottom=Math.max(door+(use==='restaurant' ? .48 : .31),head+(portal ? .035 : .115));
  // The mall's next pane starts only 5 cm above the floor line. Stay
  // under both that sill and the existing canopy, or omit the plaque.
  const hood=INTERIOR.groundLift+Math.max(2.62,Math.min(sH-.15,3.9));
  const limit=Math.min(top-y0-.17, portal ? Math.min(sH,hood-.14) : sH+(storeys>1 ? .39 : .28));
  const aspect=shop.logo ? 4 : 5.625;
  const height=Math.min(storeys>1 ? .69 : 1.03,limit-bottom,(hi-lo)/aspect);
  if (height<.26) return [];
  const w=height*aspect, y=y0+bottom+height/2;
  const u=Math.min(hi-w/2,Math.max(lo+w/2,0));
  const yaw=Math.atan2(nx,nz);
  const box=(at,d,cy,width,h,depth,col,turn=0)=>({
    x:x+nz*at+nx*d, y:cy, z:z-nx*at+nz*d,
    hx:width/2, hy:h/2, hz:depth/2, yaw:yaw+turn, col, k:1, kind:'ext', leaf:'ext',
  });
  const metal=old ? 0x393229 : 0x303437, lip=old ? 0xb2955d : 0x66696b;
  const depth=old ? .26 : .202;
  const fascia=box(u,depth/2,y,w,height,depth,sign.sign);
  fascia.mark=shopMark(sign);
  fascia.dress=[
    box(u,depth*.53,y+height/2+.022,w+.095,.044,depth*1.1,metal),
    box(u,depth*.51,y-height/2-.015,w+.058,.03,depth*1.04,lip),
  ];
  const parts=[fascia];
  const clearance=Math.max(hi-u-w/2,u-w/2-lo);
  if (height<.41 || clearance<.68 || !(old || shop.logo || shop.symbol==='cross' || shop.seed%3===0)) return parts;
  let side=shop.seed%2 ? -1 : 1;
  if ((side<0 ? u-lo : hi-u)-w/2<.68) side=-side;
  const at=u+side*(w/2+.43), size=Math.min(.68,height);
  const blade=box(at,.34+size/2,y,size,size,.106,sign.sign,Math.PI/2);
  blade.mark=shopMark(sign,true);
  blade.blade=true;
  blade.dress=[box(at,.04,y,.15,size*.96,.08,metal)];
  for (const k of [-1,1]) {
    blade.dress.push(box(at,.195,y+k*size*.3,.058,.049,.323,metal));
    blade.dress.push(box(at,.34+size/2,y+k*(size/2+.014),.125,.028,size+.031,lip));
  }
  parts.push(blade);
  return parts;
}

export function shopShell(out,plan,push) {
  for (const b of shopBoards(plan)) {
    const p=push(out,b.x,b.y,b.z,b.hx,b.hy,b.hz,b.yaw,b.col,'sign',true,1,1);
    p.signText=plan.sign.label;
    p.signBg=b.col;
    p.signFg=plan.sign.trim;
    p.shopMark=b.mark;
    p.dress=b.dress;
  }
}

export function shopChunk(plan,marks,solid) {
  for (const b of shopBoards(plan)) {
    // Recess the blank backing into the housing. 3 cm survives both the
    // chunk codec and floating-point conversion 96 km from the origin.
    if (b.blade) solid(b,b.hz-.03);
    else solid({...b,x:b.x-.015*Math.sin(b.yaw),z:b.z-.015*Math.cos(b.yaw)},b.hz-.015);
    for (const d of b.dress) solid(d,d.hz);
    const face=k=>{
      const nx=k*Math.sin(b.yaw), nz=k*Math.cos(b.yaw);
      signQuad(marks,b.mark,b.x+b.hz*nx,b.z+b.hz*nz,b.y,b.hx*2,b.hy*2,nx,nz);
    };
    face(1);
    if (b.blade) face(-1);
  }
}
