import { distPointToSegment } from '../../js/geo.js';
import { WALK } from '../../js/config.js';

// A clear threshold may still sit inside a sealed courtyard. Search from
// the approach to a mapped street on a local half-metre grid. Mark the
// boundaries of obstacles last so a road across a fence cannot open a gap.
export function streetAccess(cell,[x,z],radius=34) {
  const step=.5,half=radius/step,size=2*half+1;
  const cells=new Uint8Array(size*size);
  const start=half*size+half;
  const road=1,blocked=2,seen=3;
  function line([a,b],[c,d],width,value) {
    const minX=Math.max(-half,Math.ceil((Math.min(a,c)-width-x)/step));
    const maxX=Math.min(half,Math.floor((Math.max(a,c)+width-x)/step));
    const minZ=Math.max(-half,Math.ceil((Math.min(b,d)-width-z)/step));
    const maxZ=Math.min(half,Math.floor((Math.max(b,d)+width-z)/step));
    if(minX>maxX || minZ>maxZ)return;
    for(let i=minX;i<=maxX;i++)for(let j=minZ;j<=maxZ;j++) {
      if(distPointToSegment(x+i*step,z+j*step,a,b,c,d)<=width)cells[start+i+j*size]=value;
    }
  }
  for(const g of cell.roads) {
    if(g.br||g.tun||/^(motorway|trunk)/.test(g.t))continue;
    for(let i=1;i<g.p.length;i++)line(g.p[i-1],g.p[i],.8,road);
  }
  if(!cells.includes(road))return false;
  for(const group of [cell.buildings,cell.water])for(const g of group) {
    if(!g.o || g.t==='roof' || g.y>2.6)continue;
    for(let i=0;i<g.o.length;i++)line(g.o[i],g.o[(i+1)%g.o.length],WALK.radius,blocked);
  }
  for(const group of [cell.barriers,cell.rails])for(const g of group) {
    if(g.br||g.tun)continue;
    const width=WALK.radius+(group===cell.rails?1.5:.12);
    for(let i=1;i<g.p.length;i++)line(g.p[i-1],g.p[i],width,blocked);
  }
  for(const p of cell.trees)line(p,p,WALK.radius+.33,blocked);
  for(const v of cell.furniture)line(v.p,v.p,WALK.radius+.28,blocked);
  if(cells[start]===blocked)return false;
  if(cells[start]===road)return true;
  const queue=new Int32Array(cells.length),moves=[1,-1,size,-size];
  queue[0]=start;
  cells[start]=seen;
  let end=1;
  for(let i=0;i<end;i++) {
    const k=queue[i];
    if(k<size || k>=cells.length-size || k%size===0 || k%size===size-1)continue;
    for(const delta of moves) {
      const next=k+delta;
      if(cells[next]===road)return true;
      if(cells[next])continue;
      cells[next]=seen;
      queue[end++]=next;
    }
  }
  return false;
}
