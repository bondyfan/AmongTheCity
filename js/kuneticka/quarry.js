import { hash2 } from '../landmarkskit.js';
import { CHUNK } from '../config.js';
import { rock } from './masonry.js';
import { walls } from './curtain.js';

// Trace the two cuts with the same 4 m lattice and diagonal as the ground.
// Sink the rim into the ground. Varying the setback breaks up the boundary
// without gaps, including when a neighbouring chunk loads later.
function point(x,z,t) {
  const y=t.heightAt(x,z);
  const brow=x<3950?294:305.5;
  const fall=Math.min(brow-y,y-262);
  const h=Math.min(t.heightAt(x+4,z),t.heightAt(x-4,z),t.heightAt(x,z+4),t.heightAt(x,z-4));
  const relief=Math.max(y-h,t.heightAt(x,z-4)-y);
  const west=x<3956 && z> -5448 && z< -5332;
  const lip=west?Math.min(3956-x,z+5448):z+5373-Math.min(25,(x-3970)*.32);
  const margin=Math.min(lip,4110-x,-5308-z,x-3864,fall,relief-1.2);
  return [x,y+Math.min(.64,margin*.64)+.88*(hash2(x,z)-.48),z,margin];
}

// Short irregular, jointed outcrops in the slope. Tops follow the surveyed
// crest. There are no independent standable ledges above the footpaths.
function columns(k,x,z,y,seed) {
  const sections=5;
  const dx=hash2(x,z,seed)-.5,dz=hash2(x,z,seed+1)-.5;
  const ring=(r,h,drift)=>Array.from({length:sections},(_,i)=>{
    const angle=(i+.18*seed)*Math.PI*2/sections;
    const w=r*(.84+.32*hash2(x+i,z,seed));
    return [x+w*Math.cos(angle)+dx*drift,y+h+.66*hash2(x+i,z,9),z+w*Math.sin(angle)+dz*drift];
  });
  const a=ring(2.4,-12,1.3),b=ring(1.48,-.68,0),c=ring(.62,.18,-.45);
  for(let i=0;i<sections;i++) {
    const j=(i+1)%sections;
    k.set(hash2(x+i,z,2)>.65?0x756f64:0x5d5a56,rock);
    for(const [lo,hi] of [[a,b],[b,c]]) k.quad(lo[i],lo[j],hi[j],hi[i],lo[i][0]-x,0,lo[i][2]-z);
    if(i>0&&i<sections-1) k.tri(c[0],c[i],c[j],0,1,0);
  }
}
export function quarry(k,{cx,cz,terrain:t}) {
  if(!t) return;
  const x0=cx*CHUNK,z0=cz*CHUNK;
  const l=Math.max(3860,x0),r=Math.min(4116,x0+CHUNK);
  const row=z=>{
    const a=[];
    for(let x=l;x<=r;x+=4) a.push(point(x,z,t));
    return a;
  };
  let line;
  for(let z=Math.max(-5456,z0);z<Math.min(-5304,z0+CHUNK);z+=4) {
    line??=row(z);
    const next=row(z+4);
    for(let x=l,i=0;x<r;x+=4,i++) {
      const corners=[line[i],line[i+1],next[i+1],next[i]];
      const margin=Math.max(...corners.map(p=>p[3]));
      if(margin< -1.2) continue;
      const relief=(line[i+1][1]+next[i][1])*.5;
      const centre=[x+.75+hash2(x,z,35)*2.5,relief+Math.min(margin,.25)+hash2(x,z,11)*.52,z+2];
      k.set(hash2(x,z,3)>.36?0x756d62:0x66615b,rock);
      for(let j=0;j<4;j++) k.tri(corners[j],corners[(j+1)%4],centre,0,1,0);
      if(margin>1.3 && hash2(x,z,6)>.46) columns(k,centre[0],z+2,relief,hash2(x,z,7)*18);
    }
    line=next;
  }
}
export const fortifications={
  id:'kuneticka-opevneni',region:'kuneticka',box:[3860,-5490,4190,-5300],
  build(k,ctx) { walls(k,ctx); quarry(k,ctx); },
};
