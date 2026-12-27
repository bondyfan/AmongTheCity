import { fittings } from './fittings.js';

const stamp=(...p)=>p.map(n=>Math.round(n*1000)).join('.');
export function streetPane(k,u,v,y,draw) {
  if(k.solids.fixture || !k.fittings)return draw();
  fittings(k,'street')(stamp(u,v,y),draw,'glass');
}

// Split the load-bearing box and any applied cladding in the same frame.
// Only a blast can remove masonry. No timer or network row per wall section.
export function panels(k,u,v,y,w,d,h,col,m,solid) {
  const part=fittings(k,'wall');
  const nx=Math.ceil(w/2.5),nz=Math.ceil(d/2.5),ny=Math.ceil(h/2.5);
  for(let i=0;i<nx;i++)for(let j=0;j<nz;j++)for(let l=0;l<ny;l++){
    const x=u+w*((i+.5)/nx-.5),z=v+d*((j+.5)/nz-.5),base=y+h*l/ny;
    part(++k.panelIndex,()=>k.box(x,z,base,w/nx,d/nz,h/ny,col,m,solid),'wall');
  }
}

// Letters share the repair state of their mounting. A transparent decal
// contributes no extra solid rectangle in front of the visible wall.
export function fascia(k,u,v,y,w,d,h,draw) {
  if(!k.fittings || k.solids.fixture)return draw();
  fittings(k,'wall')(++k.panelIndex,()=>{
    const b=k.solids.add(u,v,y-h/2,w,d,h);
    b.rayOnly=b.decal=true;
    draw();
  },'wall');
}
