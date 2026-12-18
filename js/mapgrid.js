// Lossless predictor for the signed 16-bit decimetre grid. The two byte
// planes compress independently. Addition wraps at 16 bits, including nodata.
import { unpackBytes } from './mapcodec.js';

export function heightsFromBytes(bytes, n) {
  const size = n*n;
  if (bytes.length !== size*2) throw Error('Invalid terrain size');
  const g = new Int16Array(size);
  for (let i=0; i<size; i++) {
    const d = bytes[i] | bytes[size+i] << 8;
    const left = i%n ? g[i-1] : 0;
    const up = i>=n ? g[i-n] : 0;
    const corner = i>=n && i%n ? g[i-n-1] : 0;
    g[i] = left + up - corner + ((d>>>1) ^ -(d&1));
  }
  return g;
}

export async function fetchGrid(root, layer, tx, tz, n) {
  const res = await fetch(root + layer + '/' + tx + '_' + tz + '.atg');
  if (!res.ok) throw Error('HTTP '+res.status);
  const bytes = await unpackBytes(res);
  if (layer === 'terrain') return heightsFromBytes(bytes,n).buffer;
  if (bytes.length !== n*n) throw Error('Invalid canopy size');
  return bytes.buffer;
}

// Never discard in-flight data or grids inside the requested view. Prune
// on crossings only. Worker copies are invalidated with their main grid.
export function pruneGrids(owner, x, z, reach) {
  const tx = Math.floor(x/owner.tile), tz = Math.floor(z/owner.tile);
  const r = Math.max(4, Math.ceil(reach/owner.tile)+1);
  if (tx===owner._gx && tz===owner._gz && r===owner._gr && owner.grids.size<100) return;
  owner._gx=tx; owner._gz=tz; owner._gr=r;
  for (const key of owner.grids.keys()) {
    const [a,b]=key.split(',').map(Number);
    if (Math.abs(a-tx)<=r && Math.abs(b-tz)<=r) continue;
    owner.grids.delete(key);
    owner._nearMemo?.clear();
    owner._conformed?.delete(key);
    owner._conformTried?.delete(key);
  }
}

// A national raster ends at a cutline. Extend only its invalid fringe into
// unmapped space so a triangle crossing the line never dives to sea level.
// The caller treats a tile entirely outside the source as an absent grid.
export function extendEdge(g,n) {
  const unknown=-32768;
  if (!g.includes(unknown)) return true;
  const queue=new Int32Array(g.length);
  let head=0,end=0;
  for (let i=0;i<g.length;i++) if (g[i]!==unknown) queue[end++]=i;
  if (!end) return false;
  function put(at,h) {
    if (g[at]!==unknown) return;
    g[at]=h;
    queue[end++]=at;
  }
  while (head<end) {
    const i=queue[head++], h=g[i], col=i%n;
    if (col) put(i-1,h);
    if (col<n-1) put(i+1,h);
    if (i>=n) put(i-n,h);
    if (i+n<g.length) put(i+n,h);
  }
  return true;
}
