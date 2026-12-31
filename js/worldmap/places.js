import { region } from '../regions.js';

export const placeNames = {
  fuel:'Benzínka', butcher:'Řeznictví', cemetery:'Hřbitov', hospital:'Nemocnice',
  station:'Nádraží', police:'Policie', fire_station:'Hasiči', barber:'Holičství',
};

const indexes = new Map();
const cell = x => Math.floor(x/2400);
const key = (i,j) => i*4096+j;
const pause = () => globalThis.scheduler?.yield?.() ?? new Promise(resolve => setTimeout(resolve,0));

async function load(r,index) {
  const response = await fetch((r.map ?? r.data)+'map-places.json',{priority:'low'});
  if (!response.ok) throw Error('HTTP '+response.status);
  const pack = await response.json();
  if (pack.region!==r.id) throw Error('Wrong region');
  const rows = [], cells = new Map();
  for (const [kind,group] of Object.entries(pack.groups)) {
    if (!Object.hasOwn(placeNames,kind)) continue;
    for (const [x,z,name,town] of group) {
      if (!Number.isFinite(x+z)) continue;
      const p = {kind,x,z,label:name || placeNames[kind],town};
      const k = key(cell(x),cell(z));
      let bucket = cells.get(k);
      if (!bucket) cells.set(k,bucket=[]);
      bucket.push(p);
      rows.push(p);
      if (rows.length%2000===0) await pause();
    }
  }
  index.cells = cells;
  return rows;
}

// Search and both maps share a single download. A missing supplement in an
// older pack leaves local streamed pumps available until the next map open.
export function mapPlaces(r = region()) {
  let index = indexes.get(r.id);
  if (!index) {
    indexes.set(r.id,index={});
    index.ready = load(r,index).catch(() => { indexes.delete(r.id); return []; });
  }
  return index.ready;
}

// Append only visible points into a caller-owned array. Never start a fetch
// from a frame loop. Return false while the supplement is unavailable.
export function nearbyPlaces(out,x,z,w,h,r = region()) {
  const cells = indexes.get(r.id)?.cells;
  if (!cells) return false;
  for (let i=cell(x-w); i<=cell(x+w); i++) for (let j=cell(z-h); j<=cell(z+h); j++) {
    const bucket = cells.get(key(i,j));
    if (bucket) for (const p of bucket)
      if (Math.abs(p.x-x)<=w && Math.abs(p.z-z)<=h) out.push(p);
  }
  return true;
}
