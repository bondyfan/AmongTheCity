import { readMap } from '../mapcodec.js';
import { withRoadPatches } from '../roadpatches.js';
import { greenFill } from '../mapstyle.js';
import { MOBILE } from '../mobile.js';

// Bound downloads by the visible screen, independent of DPR and the memory
// budget of the padded canvas. Features belong to the tile of their first
// vertex, so include a margin across seams even at the deepest zoom.
export const DETAIL_SPAN = 20000;
const BLEED = 700;
const turn = () => globalThis.scheduler?.yield?.() ?? new Promise(r => setTimeout(r, 0));

async function load(tile, signal, m) {
  const response = await fetch(tile.f, {signal, priority:'low'});
  if (!response.ok) throw Error('Map tile HTTP '+response.status);
  const data = await readMap(response, tile.f);
  signal.throwIfAborted();
  if (data.tx !== tile.tx || data.tz !== tile.tz) throw Error('Wrong map tile');
  data.roads = withRoadPatches(data.roads ?? [], tile.tx, tile.tz, (tile.slot+1)*(1<<20));
  return tilePaths(data, m, signal);
}

// Keep only native 2D paths and named ways. Dense urban tiles also contain
// thousands of trees, signs and building attributes that have no place here.
// Short batches avoid quadratic canvas path costs. Cell-local batches allow
// a street-scale pan to skip almost all of the city.
export async function tilePaths(data, m, signal) {
  const paths = new Map(), streets = [];
  let start = performance.now(), count = 0;
  for (const layer of ['roads','water','green','paved','buildings','rails','waterways']) {
    const cells = new Map();
    for (const f of data[layer] ?? []) {
      if (!(++count % 256) && performance.now()-start >= 4) {
        await turn();
        signal.throwIfAborted();
        start = performance.now();
      }
      const pts = f.p ?? f.o;
      if (!pts?.length) continue;
      const key = layer === 'roads' ? m._roadClass(f.t) : layer;
      if (layer === 'roads' && f.n) streets.push({p:f.p, n:f.n, t:f.t});
      const color = layer === 'green' ? greenFill(f.t) : '';
      const cell = key+color+':'+Math.floor(pts[0][0]/600)+','+Math.floor(pts[0][1]/600);
      let batch = cells.get(cell);
      if (!batch || batch.count >= 32) {
        batch = {path:new Path2D(), color, count:0, bounds:[Infinity,Infinity,-Infinity,-Infinity]};
        cells.set(cell,batch);
        if (!paths.has(key)) paths.set(key,[]);
        paths.get(key).push(batch);
      }
      batch.count++;
      const b = batch.bounds, bb = m._bb(f,pts);
      b[0]=Math.min(b[0],bb[0]); b[1]=Math.min(b[1],bb[1]);
      b[2]=Math.max(b[2],bb[2]); b[3]=Math.max(b[3],bb[3]);
      if (f.o) m._polygon(batch.path,f,0,0,1);
      else m._line(batch.path,pts,0,0,1);
    }
  }
  return {paths, streets};
}

// Independent of the physics / mesh streamer. No ensureTiles, tile state
// changes, graph insertions or 3D resources on map pan or destination search.
export class MapDetail {
  constructor(map, changed, read = load) {
    this.map = map;
    this.changed = changed;
    this.read = read;
    this.entries = new Map();
    this.active = 0;
    this.close();
  }

  close() {
    this.queue = [];
    this.packs = [];
    this.pending = this.failed = 0;
    for (const row of this.entries.values()) row.abort?.abort();
    this.entries.clear();
  }

  view(x,z,w,h) {
    const {city} = this.map, size = city.tile;
    if (Math.max(w,h) > DETAIL_SPAN || !size || !city.tileAt) {
      this.close();
      return false;
    }
    const wanted = new Set();
    for (let tx=Math.floor((x-w/2-BLEED)/size); tx<=Math.floor((x+w/2+BLEED)/size); tx++) {
      for (let tz=Math.floor((z-h/2-BLEED)/size); tz<=Math.floor((z+h/2+BLEED)/size); tz++) {
        const tile = city.tileAt(tx,tz);
        if (tile?.f && tile.state !== 2) wanted.add(tile);
      }
    }
    for (const [tile,row] of this.entries) if (!wanted.has(tile)) {
      this.entries.delete(tile);
      row.abort?.abort();
    }
    this.packs = [];
    this.queue = [];
    this.pending = this.failed = 0;
    for (const t of wanted) {
      let row = this.entries.get(t);
      if (!row || row.retry <= performance.now()) {
        row = {tile:t};
        this.entries.set(t,row);
      }
      if (row.data) this.packs.push(row);
      else if (row.retry) this.failed++;
      else {
        this.pending++;
        if (!row.abort) this.queue.push(row);
      }
    }
    const distance = ({tile:t}) => Math.hypot((t.tx+.5)*size-x,(t.tz+.5)*size-z);
    this.queue.sort((a,b) => distance(a)-distance(b));
    this.pump();
    return true;
  }

  pump() {
    while (this.queue.length && this.active < (MOBILE ? 1 : 2)) {
      const row = this.queue.shift();
      row.abort = new AbortController();
      this.active++;
      this.read(row.tile,row.abort.signal,this.map).then(data => {
        row.data = data;
      }).catch(() => {
        row.retry = performance.now()+30000;
      }).finally(() => {
        this.active--;
        row.abort = null;
        if (this.entries.get(row.tile) === row) this.changed();
        this.pump();
      });
    }
  }

  // An overview road may originate well beyond the screen. Keep that
  // fallback until its actual owner is present, then drop the simplified
  // duplicate, which can run 18 metres away from the real centreline.
  hasOwner([x,z]) {
    const {city} = this.map;
    const t = city.tileAt(Math.floor(x/city.tile), Math.floor(z/city.tile));
    return t?.state >= 2 || !!this.entries.get(t)?.data;
  }

  // The caller has selected the same paint as for the live geometry.
  draw(kind, stroke = false) {
    if (!this.packs.length) return;
    const m = this.map, g = m.offg, s = m.bs;
    g.save();
    g.setTransform(s,0,0,s,-m.bx*s,-m.bz*s);
    if (stroke) g.lineWidth /= s;
    for (const {tile,data} of this.packs) {
      if (kind !== 'buildings' && (tile.state === 3 || tile.res)) continue;
      for (const batch of data.paths.get(kind) ?? []) {
        if (!m._visBB(batch.bounds)) continue;
        if (batch.color) g.fillStyle = batch.color;
        if (stroke) g.stroke(batch.path);
        else g.fill(batch.path);
      }
    }
    g.restore();
  }
}
