// The mesh follows the local height field at short intervals. Sample every
// strip on the same lattice as its neighbours, including across chunk seams.
import { K } from '../../landmarkskit.js';
import { arenaPoint } from '../placement.js';
import { frame } from './plan.js';

export function surface(kit,ctx) {
  const F=frame(kit);
  const own=(u,v)=>ctx.chunkOf(...arenaPoint(u,v))===ctx.key;
  const level=(u,v,h)=>kit.rel(...F.xz(u,v))+h;
  const P=(u,v,h)=>F.P(u,v,level(u,v,h));
  function rect(l,r,b,f,h,colour,kind=K.paving,pitch=4) {
    if(!own((l+r)/2,(b+f)/2)) return;
    kit.set(colour,kind);
    const cols=Math.ceil((r-l)/pitch),rows=Math.ceil((f-b)/pitch);
    for (let j=0;j<rows;j++) {
      const z=b+(f-b)*j/rows,w=b+(f-b)*(j+1)/rows;
      let a=P(l,z,h),d=P(l,w,h);
      for(let i=1;i<=cols;i++){
        const x=l+(r-l)*i/cols,m=P(x,z,h),n=P(x,w,h);
        kit.quad(a,m,n,d,0,1,0);a=m;d=n;
      }
    }
  }
  function strip(u,v,a,b,width,h,colour,kind=K.paving) {
    const n=Math.ceil(Math.hypot(a-u,b-v)/3);
    const t=Math.atan2(b-v,a-u),du=Math.sin(t)*width/2,dv=-Math.cos(t)*width/2;
    kit.set(colour,kind);
    for(let i=0;i<n;i++) {
      const s=u+(a-u)*i/n,z=v+(b-v)*i/n,x=u+(a-u)*(i+1)/n,w=v+(b-v)*(i+1)/n;
      if(own((s+x)/2,(z+w)/2))kit.quad(P(s-du,z-dv,h),P(x-du,w-dv,h),P(x+du,w+dv,h),P(s+du,z+dv,h),0,1,0);
    }
  }
  return {F,own,level,P,rect,strip,marks:ctx.marks};
}
