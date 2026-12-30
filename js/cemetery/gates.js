import { CHUNK } from '../config.js';
import { metalFence } from '../metal-fence-plan.js';

function along(x,z,p,fn) {
  for(let i=1;i<p.length;i++) {
    const [a,b]=p[i-1], dx=p[i][0]-a,dz=p[i][1]-b,L=Math.hypot(dx,dz);
    if(L<.1) continue;
    const c=dx/L,s=dz/L,u=(x-a)*c+(z-b)*s;
    const dist=Math.hypot((x-a)*s-(z-b)*c,Math.max(0,-u,u-L));
    if(fn(i-1,u,dist,c,s)) return true;
  }
  return false;
}

// In the installed tiles a closed hedge was sometimes filled as a solid
// shrub bed over the entire cemetery. Keep it along the measured boundary.
function follows(a,b) {
  const ring=b.concat([b[0]]);
  return a.every(([x,z])=>along(x,z,ring,(_,u,d)=>d<1.3));
}

export function markBurialGates(stage,green,furniture) {
  const plots=green.filter(f=>f.t==='cemetery');
  if(!plots.length) return;
  for(const plot of plots) {
    const [x,z]=plot.o[0], key=Math.floor(x/CHUNK)+','+Math.floor(z/CHUNK);
    for(const f of stage.get(key)?.green ?? []) {
      if(f.t!=='bush' || !f.o || f.i?.length) continue;
      if(follows(f.o,plot.o) && follows(plot.o,f.o)) f._burialHedge=true;
    }
  }
  // Metal fences have their own openings and posts. Mark both halves at
  // a wall vertex only when the gate is on the measured perimeter.
  for(const gate of furniture) {
    if(gate.k!=='gate' || gate._openMetalGate) continue;
    const [x,z]=gate.p[0];
    if(!plots.some(f=>along(x,z,f.o.concat([f.o[0]]),(_,u,d)=>d<1.6))) continue;
    const seen=new Set();
    let best=.88;
    for(let i=Math.floor((x-2)/CHUNK);i<=Math.floor((x+2)/CHUNK);i++)
      for(let j=Math.floor((z-2)/CHUNK);j<=Math.floor((z+2)/CHUNK);j++)
        for(const f of stage.get(i+','+j)?.barriers ?? []) {
          if(seen.has(f) || (f.k!=='wall' && f.k!=='fence') || metalFence(f)) continue;
          seen.add(f);
          along(x,z,f.p,(edge,u,d,c,s)=>{
            if(d>.88) return;
            ((f._burialCuts ??= {})[edge] ??= []).push([u-1.76,u+1.76]);
            if(d<best) {
              gate._burialGate=[c,s];
              gate._openMetalGate=true;
              best=d;
            }
          });
        }
  }
}
