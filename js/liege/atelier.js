import { K } from '../landmarkskit.js';
import { signQuad } from '../stores/signs.js';

// Helpers shared by the stonework, the bistro and the shop fittings. Geometry
// stays in the chunk's existing landmark and wordmark batches.
export function plate(F,marks,label,u,v,y,w,h,sign,trim=0xffe6bc) {
  if (!marks) return;
  const [x,z]=F.xz(u,v);
  signQuad(marks,{label,sign,trim},x,z,F.k.ground+F.y+y,w,h,F.nx,F.nz);
  // Tall panels use the long axis of the shared 512 x 128 atlas slot.
  if(label==='@lg/blade'||label==='@lg/tchantches') {
    const {uv}=marks.get(label);
    for(let i=uv.length-12;i<uv.length;i+=2) {
      const t=uv[i]; uv[i]=uv[i+1]; uv[i+1]=1-t;
    }
  }
}

export function fittings(F,solids=null) {
  const k=F.k;
  return (a,b,c,d,lo,hi,color,kind=K.metal,solid=false,lit=0)=>{
    if(solids) {
      if(solid) solids.push({ring:F.ring(a,b,c,d),bot:Math.max(0,lo),top:hi});
    } else {
      k.set(color,kind); k.gl=lit;
      F.box(a,b,c,d,lo,hi,null,true,lo>1.8);
    }
  };
}

// A tapered, faceted casting following a list of [u,v,height,radius,depth].
// The last component scales depth independently on faces and drapery.
export function cast(F,points,n=9) {
  let prev;
  for(const [u,v,y,r,d=r] of points) {
    const ring=[];
    for(let i=0;i<n;i++) {
      const t=2*Math.PI*i/n;
      ring.push(F.P(u+Math.sin(t)*r,v+Math.cos(t)*d,y));
    }
    if(prev) for(let i=0;i<n;i++) {
      const j=(i+1)%n,t=2*Math.PI*(i+.5)/n;
      const [x,z]=F.dir(Math.sin(t),Math.cos(t));
      F.k.quad(prev[i],prev[j],ring[j],ring[i],x,0,z);
    }
    prev=ring;
  }
}
