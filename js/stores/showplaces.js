import { CHUNK } from '../config.js';
import { regionId } from '../regions.js';
import { sellsCars, SHOW_NAME, storeKey } from './showtags.js';
import rows from './showplaces-data.js';

// One region per page. Keep exact entrance positions available when the
// corresponding 4.8 km tile isn't streamed (map planning from another town).
const regions = new Map();
export function showPlaces(id = regionId()) {
  if (!regions.has(id)) {
    const places = (rows[id] ?? []).map(([x,z,key,front,lot]) =>
      ({ x, z, key:key ?? undefined, front:front ?? undefined, lot, kind: 'showroom', label: SHOW_NAME }));
    regions.set(id, { places, buildings: new Map(places.filter(p => p.key != null).map(p => [p.key,p])) });
  }
  return regions.get(id);
}

// Run before the first landmark lookup and before the worker gets the cell.
// Do not remove features or renumber identities shared with other clients.
export function markShowroom(f) {
  if (!sellsCars(f)) return;
  const place = showPlaces().buildings.get(storeKey(f));
  f.n = SHOW_NAME;
  delete f.b;
  if (place?.front != null) f._sf = place.front;
  else f._counter = true;
}

export function markSalesPoint(v) {
  if (!sellsCars(v, v.t)) return;
  v.n = SHOW_NAME;
  delete v.b;
}

// Rows are relative to the map marker, including the bays left for visitors.
export function showBays(p) {
  if (p.bays) return p.bays;
  const [a,...r] = p.lot;
  const ux=Math.cos(a/10000), uz=-Math.sin(a/10000);
  const bays=[];
  for (let i=0;i<r.length;i+=3) {
    const u=r[i]/10, v=r[i+1]/10, sign=r[i+2];
    const nx=-uz*(sign||1), nz=ux*(sign||1);
    bays.push({x:p.x+ux*u-uz*v,z:p.z+uz*u+ux*v,nx,nz,sign,slot:i/3,heading:Math.atan2(-nx,-nz)});
  }
  return p.bays=bays;
}

// Look up the small set of showrooms within reach of a map chunk once,
// before scattering plants. Most chunks have no dealership at all.
export function dealerSites(cx,cz) {
  const region=showPlaces();
  if (!region.grid) {
    region.grid=new Map();
    for (const p of region.places) {
      for (let i=Math.floor((p.x-54)/CHUNK);i<=Math.floor((p.x+54)/CHUNK);i++)
        for (let j=Math.floor((p.z-54)/CHUNK);j<=Math.floor((p.z+54)/CHUNK);j++) {
          const key=i+','+j;
          if(!region.grid.has(key)) region.grid.set(key,[]);
          region.grid.get(key).push(p);
        }
    }
  }
  return region.grid.get(cx+','+cz);
}

export function dealerBayAt(x,z,sites=dealerSites(Math.floor(x/CHUNK),Math.floor(z/CHUNK))) {
  return sites?.some(p=>{
    if (p.front!=null) {
      const a=p.lot[0]/10000, nx=Math.sin(a),nz=Math.cos(a);
      const v=(x-p.x)*nx+(z-p.z)*nz;
      if(v>=-2 && v<25 && Math.abs((x-p.x)*nz-(z-p.z)*nx)<6.2) return true;
    }
    return showBays(p).some(b=>(b.x-x)**2+(b.z-z)**2<43);
  }) ?? false;
}
