// The same RÚIAN Obec GeoJSON pages (WGS84) as scripts/survey-prism.mjs.
// A nearby village need not be the municipality that owns the address.
import { readFileSync } from 'node:fs';
import { pointInPolygon } from '../../js/geo.js';

export function municipalities(files, {origin, mPerLon, mPerLat, tile}) {
  const cells = new Map(), ids = new Set();
  const cell = v => Math.floor(v/tile);
  const key = (i,j) => i*65536+j;
  for (const file of files) {
    for (const {properties, geometry:g} of JSON.parse(readFileSync(file, 'utf8')).features) {
      const {kod:id, nazev:name, statuskod} = properties;
      if (statuskod === 1 || ids.has(id)) continue;
      ids.add(id);
      const town = {id, name};
      for (const poly of g.type === 'Polygon' ? [g.coordinates] : g.coordinates) {
        const [outer,...holes] = poly.map(ring => ring.map(([lon,lat]) =>
          [(lon-origin.lon)*mPerLon, (origin.lat-lat)*mPerLat]));
        let l=Infinity, r=-Infinity, t=Infinity, b=-Infinity;
        for (const [x,z] of outer) {
          l=Math.min(l,x); r=Math.max(r,x); t=Math.min(t,z); b=Math.max(b,z);
        }
        const shape = {town,outer,holes,l,r,t,b};
        for (let i=cell(l); i<=cell(r); i++) for (let j=cell(t); j<=cell(b); j++) {
          const k=key(i,j);
          if (!cells.has(k)) cells.set(k,[]);
          cells.get(k).push(shape);
        }
      }
    }
  }
  if (ids.size < 6200) throw Error('Incomplete RÚIAN Obec data');
  return (x,z) => {
    for (const s of cells.get(key(cell(x),cell(z))) ?? []) {
      if (x<s.l || x>s.r || z<s.t || z>s.b) continue;
      if (pointInPolygon(x,z,s.outer) && !s.holes.some(h => pointInPolygon(x,z,h))) return s.town;
    }
  };
}
