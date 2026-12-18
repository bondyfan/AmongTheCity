// Test the WorldCover scatter after the road tiles exist. A single bare-rock
// pixel can include a roof, a carriageway or a footpath beside a beach.
import { readFileSync, readdirSync } from 'node:fs';
import { islandWidth } from '../../js/mahe/roads.js';
import { nearestSeg } from '../../js/roadsegments.js';

const size=80;
function inside(o,x,z) {
  let yes=false;
  for(let i=0,j=o.length-1; i<o.length; j=i++) {
    const [a,b]=o[j], [c,d]=o[i];
    if ((b>z)!==(d>z) && x < (c-a)*(z-b)/(d-b)+a) yes=!yes;
  }
  return yes;
}
export function clearGranite(path,rocks) {
  const cells=new Map(), gap={};
  const add=(line,margin,closed=false)=>{
    if(!line?.length) return;
    const f={p:closed ? [...line,line[0]] : line,margin,closed};
    // Include the largest instanced radius, plus room for a shoulder.
    const extra=margin+16;
    const xs=line.map(p=>p[0]), zs=line.map(p=>p[1]);
    const x0=Math.floor((Math.min(...xs)-extra)/size), x1=Math.floor((Math.max(...xs)+extra)/size);
    const z0=Math.floor((Math.min(...zs)-extra)/size), z1=Math.floor((Math.max(...zs)+extra)/size);
    for(let i=x0;i<=x1;i++) for(let j=z0;j<=z1;j++){
      const key=i+','+j;
      if(!cells.has(key)) cells.set(key,[]);
      cells.get(key).push(f);
    }
  };
  for(const name of readdirSync(path+'/tiles').filter(n=>n.endsWith('.json'))) {
    const tile=JSON.parse(readFileSync(path+'/tiles/'+name));
    for(const f of tile.roads) add(f.p,(islandWidth(f)||3)/2+(f.d ? 2 : 1));
    for(const b of [...tile.buildings,...tile.paved]) add(b.o,1.8,true);
  }
  return rocks.filter(([x,z,r])=>{
    const near=cells.get(Math.floor(x/size)+','+Math.floor(z/size))||[];
    return !near.some(f=>{
      const reach=r*1.78+f.margin;
      nearestSeg(f,x,z,reach,gap);
      return gap.d<reach || (f.closed && inside(f.p,x,z));
    });
  });
}
