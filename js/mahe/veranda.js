// Lightweight timber trim on the street face of low-rise homes. Keep the
// middle bay open and leave steep cuttings and adjoining walls alone.
import { part, bar, at } from '../propkit.js';
import { roadClear } from './edges.js';
import { wallDistance } from '../tree-clearance.js';

const cream=[.83,.81,.706], jade=[.046,.274,.224], timber=[.19,.084,.037];
export function veranda(sink,f,door,cell,terrain,y,depth,roof) {
  const {x,z,nx,nz,len,w}=door, h=Math.atan2(nx,nz);
  const a=Math.min(4.3,len*.46), b=Math.max(.99,w*.5+.27);
  if (!terrain || depth<3 || a<b+1.05 || !cell) return;
  const neighbours=cell.buildings.filter(g=>g!==f && g.o);
  const posts=[];
  for(const u of [-a,-b,b,a]) {
    const [px,pz]=at(x,z,h,u,1.28);
    if (!roadClear(cell.roads,px,pz,.9) || wallDistance(neighbours,px,pz,2)<2) return;
    const level=terrain.heightAt(px,pz)-y;
    if(level> .45 || level< -1.3) return;
    posts.push([u,level]);
  }
  const tone=Math.sin(x+z)>0 ? jade : timber;
  const slab=(u,v,base,width,height,d,col)=>part(sink,x,y+base,z,h,u,v,width,height,d,...col,true);
  const beam=(u,v,k,U,V,K,t,col)=>{
    const [ax,az]=at(x,z,h,u,v), [bx,bz]=at(x,z,h,U,V);
    bar(sink,ax,y+k,az,bx,y+K,bz,t,...col);
  };
  for (const [u,level] of posts) {
    slab(u,1.24,level-.24,.135,2.77-level,.135,cream);
    slab(u,1.24,2.21,.175,.1,.175,tone);
    beam(u,1.24,1.99,u,.75,2.63,.068,cream);
    beam(u,1.24,2.13,u-Math.sign(u)*.37,1.24,2.5,.063,cream);
  }
  slab(0,1.24,2.42,2*a+.21,.13,.115,tone);
  for(const sign of [-1,1]) {
    const u=sign*(a+b)/2;
    for(const k of [.26,.95]) slab(u,1.24,k,a-b,.079,.089,tone);
    const count=Math.ceil((a-b)/.245);
    for(let i=1;i<count;i++) slab(sign*(b+(a-b)*i/count),1.24,.33,.041,.62,.042,cream);
  }
  // A single sloping sheet with raised seams and a white fascia.
  const e=a+.23, top=2.93, lip=2.51;
  const point=(u,v,k)=>[x+nz*u+nx*v,y+k,z-nx*u+nz*v];
  const A=point(-e,0,top), B=point(-e,1.54,lip), C=point(e,1.54,lip), D=point(e,0,top);
  sink.quad(...A,...B,...C,...D,...roof);
  sink.quad(...D,...C,...B,...A,...cream);
  slab(0,1.53,lip-.128,2*e,.14,.07,cream);
  for(let u=-e;u<e;u+=.48) beam(u,0,top,u,1.54,lip,.022,cream);
}
