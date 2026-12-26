import { Frame } from '../landmarksframe.js';
import { K } from '../landmarkskit.js';
import { X,Z,C,S,rectangle } from './plan.js';

export const frame=k=>new Frame(k,X,Z,-S,C);
export const solid=(a,b,c,d,top,bot=0)=>({ring:rectangle(a,b,c,d),bot,top});
export const iron=0x35444b, zinc=0x778389, glass=0x5c7582;
export function panel(f,a,b,v,y,h,colour) {
  f.k.set(colour,K.metal);
  f.face('f',a,b,v,v,y,h);
}
export function light(f,a,b,v,y,h,n=2,m=2,glow=.3,colour=glass) {
  const k=f.k;
  k.set(colour,K.glassDark); k.gl=glow;
  k.pane(f.P(a,v,y),f.P(b,v,y),f.P(b,v,h),f.P(a,v,h),f.nx,f.nz,n,m);
  k.gl=0;
}
// Shallow extrusions on the facade plane, including true curved mouldings.
export function strip(f,a,b,v,w,depth=.09) {
  const dx=b[0]-a[0],dy=b[1]-a[1],t=w/(2*Math.hypot(dx,dy));
  const edge=(p,s)=>[p[0]+s*dy*t,p[1]-s*dx*t];
  f.slab([edge(a,1),edge(b,1),edge(b,-1),edge(a,-1)],v,v+depth);
}
export function arch(f,u,y,r,v,width,depth,n=16) {
  const p=(i,d)=>[u+Math.cos(i*Math.PI/n)*d,y+Math.sin(i*Math.PI/n)*d];
  for(let i=0;i<n;i++) f.slab([p(i,r),p(i,r+width),p(i+1,r+width),p(i+1,r)],v,v+depth);
}
export function drum(f,u,v,r,y,h,colour,n=12) {
  f.k.set(colour,K.metal).lathe(...f.xz(u,v),[[r,f.y+y],[r,f.y+h],[0,f.y+h]],n);
}
