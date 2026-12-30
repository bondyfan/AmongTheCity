import { CHUNK } from './config.js';
import { district, ESTATE, VILLAGE, CITY } from './czech-districts.js';
import { onMiru } from './miru.js';
import { parkBench } from './praha-nadrazi/plan.js';
import { streetStyle } from './street-bin-sites.js';
import { inRing } from './stores/footprint.js';

// ATC1 gives us a point and sometimes a direction, no manufacturer or
// colour. Read the same civic context as the baskets before tile publication.
// Only the remaining residential streets need a wider neighbourhood check.
function housing(stage,x,z) {
  let village=Infinity, town=Infinity;
  for (let i=Math.floor((x-48)/CHUNK); i<=Math.floor((x+48)/CHUNK); i++) {
    for (let j=Math.floor((z-48)/CHUNK); j<=Math.floor((z+48)/CHUNK); j++) {
      const cell=stage.get(i+','+j);
      for (const b of cell?.buildings ?? []) {
        const area=district(b);
        if (area!==ESTATE && area!==VILLAGE && area!==CITY) continue;
        for (const [a,c] of b.o) {
          const d=(a-x)**2+(c-z)**2;
          if (d>48**2) continue;
          if (area===ESTATE) return 'estate';
          if (area===VILLAGE) village=Math.min(village,d);
          else town=Math.min(town,d);
        }
      }
    }
  }
  return village<town ? 'village' : 'street';
}

function series(stage,stops,x,z) {
  if (parkBench(x,z)) return 'divided';
  if (onMiru(x,z)) return 'street';
  const style=streetStyle(stage,stops,x,z);
  return style==='post' ? housing(stage,x,z) : style;
}

// A row can be mapped seat by seat. Fit each unit inside half the local
// spacing, leaving room for the backrest even when the row turns a corner.
function fitRow(stage,f,x,z) {
  let gap=Infinity;
  for (let i=Math.floor((x-2.1)/CHUNK); i<=Math.floor((x+2.1)/CHUNK); i++) {
    for (let j=Math.floor((z-2.1)/CHUNK); j<=Math.floor((z+2.1)/CHUNK); j++) {
      for (const o of stage.get(i+','+j)?.furniture ?? []) {
        if (o===f || o.k!=='bench') continue;
        const d=(o.p[0][0]-x)**2+(o.p[0][1]-z)**2;
        if (d>0 && d<gap) gap=d;
      }
    }
  }
  if (gap<2.1**2) f._benchWidth=Math.sqrt(Math.max(.76**2,gap-.72**2));
}

export function* stampBenches(stage,furniture,pois) {
  const points=new Set();
  let stops, count=0;
  for (const f of furniture) {
    if (f.k!=='bench') continue;
    stops ??= (pois ?? []).filter(p=>p.t==='station'||p.t==='tram_stop'||p.t==='bus_stop');
    const [x,z]=f.p[0], key=x+','+z;
    const cell=stage.get(Math.floor(x/CHUNK)+','+Math.floor(z/CHUNK));
    // Keep feature IDs intact. A point shelter already draws a seat at
    // its anchor, and the surveyed shelters carry their own seating plan.
    if (points.has(key) || cell?.furniture.some(o=>o.k==='shelter' &&
        (o.p[0][0]-x)**2+(o.p[0][1]-z)**2<1.1**2) ||
        cell?.buildings.some(b=>(b._stopShelter || b._pernerShelter!=null) && inRing(b.o,x,z))) {
      f._bench='covered';
    } else {
      points.add(key);
      f._bench=series(stage,stops,x,z);
      if (f._bench!=='divided') fitRow(stage,f,x,z);
    }
    if (++count%32===0) yield;
  }
}
