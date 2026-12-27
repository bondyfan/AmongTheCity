import { KINDS, FIELDS, MAX_ROWS } from './schema.js';
import { prepareMapProps } from './registry.js';

const compass = 'N NNE NE ENE E ESE SE SSE S SSW SW WSW W WNW NW NNW'.split(' ');

// Compass degrees go clockwise from -Z. A furniture yaw of zero faces +Z.
function yaw(value) {
  if (!value) return;
  const i = compass.indexOf(value.toUpperCase());
  const d = i>=0 ? i*22.5 : /^\d+(?:\.\d+)?°?$/.test(value) ? parseFloat(value) : NaN;
  if (d<=360) return 180-d;
}

export async function fetchMapProps(url, tile) {
  try {
    const response = await fetch(url,{priority:'low'});
    if (!response.ok) return;
    const data = await response.json();
    if (data?.version!==1 || data.region!=='cz' || data.tile!==tile ||
        !Array.isArray(data.strings) || !data.tiles) return;
    await prepareMapProps();
    return data;
  } catch {
    // Older packs and offline saves have no street supplement.
  }
}

// Keep the catalogue packed. Decode just one tile into fresh, transferable
// records. Row IDs are independent of rejected entries and available models.
export function readMapProps(data, tx, tz, idBase) {
  const block = data?.tiles?.[tx+'_'+tz];
  if (typeof block!=='string') return [];
  let rows;
  try { rows = JSON.parse(block); } catch { return []; }
  if (!Array.isArray(rows) || rows.length>MAX_ROWS) return [];
  const out=[], span=data.tile*10;
  for (let i=0;i<rows.length;i++) {
    const row=rows[i];
    if (!Array.isArray(row) || row.length<4 || row.length>FIELDS.length+5) continue;
    const [code,x,z,source]=row;
    if (!Number.isInteger(code) || !KINDS[code] || !Number.isInteger(x) || !Number.isInteger(z) ||
        x<0 || z<0 || x>=span || z>=span || typeof source!=='string' || !/^[nwr]\d+$/.test(source)) continue;
    const f={ k:KINDS[code], p:[[(tx*span+x)/10,(tz*span+z)/10]], source, _id:idBase+i };
    for (let j=4;j<row.length;j++) {
      const v=row[j];
      if (!Number.isSafeInteger(v)) continue;
      if (v<0) {
        // Axis normal from a mapped line or footprint. Either side can
        // face the footway, unlike an explicit compass bearing.
        if (v>=-6285) f.axis=(-1-v)/1000-Math.PI;
        continue;
      }
      const s=data.strings[Math.floor(v/FIELDS.length)];
      if (typeof s==='string' && s.length<=80) (f.meta??={})[FIELDS[v%FIELDS.length]]=s;
    }
    const a=yaw(f.meta?.direction);
    if (a!=null) f.a=a;
    out.push(f);
  }
  return out;
}
