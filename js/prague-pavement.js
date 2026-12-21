import { district, OLD, CITY } from './czech-districts.js';
import { praguePlace, inPrague } from './praguezone.js';

// Detect rows of street-facing buildings without converting front gardens
// or grass around a freestanding estate block into a pedestrian square.
export function streetWall(b) {
  if(!b._cz || b.y>.5 || b.sealed || !b.o?.length || !praguePlace(b))return false;
  const zone=district(b);
  return (zone===OLD && (b._pw || b._sq || (b.h??0)>=9)) ||
    (zone===CITY && (b._pw || b.u || b.t==='office') && (b.h??0)>=8);
}

// The space between an existing footway and the kerb. Only agree to
// stone where a facade follows the street just beyond the footway.
export function pavedGap(cell,x,z,nx,nz,width) {
  if(width>5.5 || !cell?.buildings?.length || !inPrague(x,z))return false;
  for(const f of cell.buildings){
    if(!streetWall(f)) continue;
    for(let i=0;i<f.o.length;i++){
      if(f._pw?.[i])continue;
      const a=f.o[i],b=f.o[(i+1)%f.o.length];
      const dx=b[0]-a[0],dz=b[1]-a[1],l2=dx*dx+dz*dz;
      if(l2<4 || (dx*nx+dz*nz)**2>.32*l2)continue;
      const t=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/l2));
      const u=a[0]+t*dx-x,v=a[1]+t*dz-z;
      const out=u*nx+v*nz;
      if(out>0 && out<width*.5+4.4 && Math.abs(u*nz-v*nx)<2.6)return true;
    }
  }
  return false;
}
