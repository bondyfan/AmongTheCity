import { PIN_U, PIN_V, rnd, roofPin } from './typologycells.js';
import { styleSeed } from './czech-districts.js';
import { clearRoof } from './prague-deck.js';
import { ridgeRoof } from './roofridge.js';
import { ridgeTrim, chimney, windowOnSlope } from './prague-roof.js';

// simplifyRing retains vertex references. On retry a run of collinear
// party edges must still meet its neighbour as a gable. Do not merge a
// shared wall into the next street face to recover a pitch.
export function simpleParties(f, ring) {
  if (!f._pw) return null;
  const factors=[];
  let j=f.o.indexOf(ring[0]);
  if (j<0) return false;
  for (let i=0,steps=0; i<ring.length; i++) {
    const shared=f._pw[j]>0;
    do {
      if (++steps>f.o.length || (f._pw[j]>0)!==shared) return false;
      j=(j+1)%f.o.length;
    } while (f.o[j]!==ring[(i+1)%ring.length]);
    factors.push(shared ? 0 : 1);
  }
  return factors.some(Boolean) ? factors : false;
}

// The two light wells and the narrow projections on the facade of
// Kinsky Palace constrain the common inset to 60 cm. Keep that lower
// mansard and its courtyards, then build the shallower roofs of its
// wings up to the mapped height. All dimensions below are in metres.
export function palaceWings(sink, f, roof, top, lower, rgb, opts, box) {
  if (f.i?.length!==2 || !(roof.rise>lower+1) ||
      !f.o.some(([x,z]) => Math.hypot(x+95620.6,z+6272.6)<.12)) return false;
  const dx = .263, dz = Math.sqrt(1-dx*dx);
  // From the north corner of the square frontage, u into the block,
  // v along the row of windows. Stay inside the actual two yard rims.
  function wing(u,v,length,width,high,cross,stacks,windows) {
    const x = -95620.6+u*dz+v*dx, z = -6272.6-u*dx+v*dz;
    const ux = cross ? dz : dx, uz = cross ? -dx : dz;
    const vx = uz, vz = -ux;
    const S = {L:length,W:width,ux,uz,vx,vz,cu:x*ux+z*uz,cv:x*vx+z*vz};
    const base = top+lower-.24;
    sink.pinTo?.(...roofPin('pantile'));
    const fr = ridgeRoof(sink,S,base,1,0,rgb,null,false,false,{rise:top+high-base});
    sink.pinTo?.(PIN_U,PIN_V);
    if (!fr || opts?.bare) return;
    if (opts?.soffit) {
      ridgeTrim(sink,fr,rgb,null,0);
      for (const pos of windows) windowOnSlope(sink,fr,pos,-width*.30);
    }
    for (const [a,b] of stacks) {
      const px=x+a*ux+b*vx, pz=z+a*uz+b*vz;
      const bottom = top+high-Math.abs(b)*fr.tan-.5;
      if (opts?.soffit) chimney(sink,box,fr,px,pz,ux,uz,bottom,top+high+.71,false);
      else box(sink,px,pz,ux,uz,.32,.32,bottom,top+high+.71,0xd3c2a8);
    }
  }
  const h = Math.min(7,roof.rise);
  wing(8.35,18.65,37.25,17.1,h,false,[[-10,-1.7],[.42,-1.35],[9.6,-1.8]],[-7,3.8,9]);
  wing(23.9,-3.3,17.4,15.4,h-.6,false,[[-1.4,1.58]],[]);
  wing(19,32.15,24.3,6.6,h-1.42,true,[[-3.4,1.25]],[-6.3,4.2]);
  wing(32.4,16.3,29,6.6,h-.85,false,[[1.6,-1.26]],[]);
  return true;
}

// Project a bay out to the wall below its eave. Even on a partly
// attached side, only the bays that look out onto a free edge get glass.
function freeBay(f, fr, a, side, half) {
  if (!f._pw) return true;
  for (let i=0; i<f.o.length; i++) {
    if (!(f._pw[i]>0)) continue;
    const p=f.o[i], q=f.o[(i+1)%f.o.length];
    const u=(p[0]-fr.cx)*fr.ax+(p[1]-fr.cz)*fr.az;
    const v=(q[0]-fr.cx)*fr.ax+(q[1]-fr.cz)*fr.az;
    if (Math.max(u,v)<a-half || Math.min(u,v)>a+half) continue;
    const z=((p[0]+q[0])*.5-fr.cx)*fr.bx+((p[1]+q[1])*.5-fr.cz)*fr.bz;
    if (side*z>.4*fr.hw) return false;
  }
  return true;
}

const pane=[.042,.077,.106], trim=[.63,.589,.494], zinc=[.129,.15,.166];
const up=[0,1,0];

// Folded zinc shed dormer or a narrower gabled one. The two valleys
// terminate on the real roof plane, including when the ridge was turned.
function bay(sink,fr,side,a,front,w,pointed,rgb,near) {
  const {cx,cz,ax,az,bx,bz,tan}=fr;
  const y=fr.yE+fr.R2-front*tan, height=1.42;
  const normal=[side*bx,0,side*bz];
  const p=(u,v,t)=>[cx+ax*(a+u)+normal[0]*(front-v),y+t,cz+az*(a+u)+normal[2]*(front-v)];
  const tri=(l,m,r,n,c)=>sink.triFacing(...l,...m,...r,...n,...c);
  const quad=(l,m,r,s,n,c)=>{tri(l,m,r,n,c);tri(l,r,s,n,c);};
  const face=(width,lo,hi,d,c)=>quad(p(-width,d,lo),p(width,d,lo),p(width,d,hi),p(-width,d,hi),normal,c);
  const cheek=pointed ? [.32,.287,.24] : zinc;
  const top=pointed ? 1.94 : 1.7;
  face(w,-.035,height,0,cheek);
  face(w-.15,.19,height-.15,-.034,pane);
  if (near) {
    face(w-.09,.145,.2,-.067,trim);
    face(.038,.19,height-.15,-.077,trim);
    face(w+.05,height-.065,height+.018,-.091,zinc);
  }
  if (pointed) tri(p(-w,0,height),p(w,0,height),p(0,0,top),normal,cheek);
  else quad(p(-w-.1,-.12,height),p(w+.1,-.12,height),p(w+.1,top/tan,top),p(-w-.1,top/tan,top),up,zinc);
  for (const sign of [-1,1]) {
    const x=sign*w, end=pointed ? height : top;
    tri(p(x,0,0),p(x,0,height),p(x,end/tan,end),[sign*ax,0,sign*az],cheek);
    if (pointed) {
      const e=sign*(w+.09);
      quad(p(e,-.12,height-.045),p(0,-.12,top),p(0,top/tan,top),
        p(e,(height-.045)/tan,height-.045),up,rgb);
    }
  }
}

export function pragueBays(sink,f,typ,roof,S,fr,stacks,rgb,near) {
  if (roof.attic || roof.low || fr.rise<2.8 || fr.hw<3.15 || fr.tan>1.55) return;
  const id=styleSeed(f), small=typ==='house';
  const span=fr.hipped ? fr.ra : fr.A-roof.ov;
  const n=Math.min(small ? 2 : 5,Math.floor(span*2/(small ? 6.1 : 5.2)));
  if (!n) return;
  const pointed=roof.old || rnd(id,726)<.52;
  const half=pointed ? .86 : 1.19;
  const along=(S.L>=S.W)!==!!roof.swap;
  const front=fr.hw-.86, back=front-(pointed ? 1.94 : 1.7)/fr.tan;
  const light=fr.tan<.51 || back<.44;
  if (light && fr.hw<4.2) return;
  for (const s of [-1,1]) {
    if (rnd(id,728+s)<(small ? .64 : .24)) continue;
    const mid=light ? .66*fr.hw : (front+back)*.5;
    const depth=light ? .9 : (front-back)*.5+.16;
    for (let j=0; j<n; j++) {
      const a=span*((j+.5)/n-.5)*1.84;
      if (!freeBay(f,fr,a,s,half)) continue;
      if (stacks.some(it=>Math.abs((along?it.u:it.v)-a)<half+.68 &&
          Math.abs((along?it.v:it.u)-s*mid)<depth+.57)) continue;
      if (!clearRoof(f,fr.cx+a*fr.ax+s*mid*fr.bx,fr.cz+a*fr.az+s*mid*fr.bz,
          fr.ax,fr.az,half+.15,depth)) continue;
      if (light) windowOnSlope(sink,fr,a,s*mid);
      else bay(sink,fr,s,a,front,half,pointed,rgb,near);
    }
  }
}
