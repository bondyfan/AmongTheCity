import { mapRecords } from '../mapcodec.js';
import { parcels } from '../webgpu/crops/survey.js';

const LAND = 'map-land/', CROPS = 'crops-2026/', ROADS = 'map-roads/';
const LABELS = LAND+'labels.bin';
const text = new TextDecoder();

const pause = () => globalThis.scheduler?.yield?.() ?? new Promise(resolve => setTimeout(resolve,0));

async function load(url, signal, packed) {
  let bytes = packed.get(url);
  if (!bytes) {
    const response = await fetch(url,{signal, priority:'low'});
    if (!response.ok) throw Error('Map supplement '+response.status);
    if (url.endsWith('.json')) return response.json();
    bytes = new Uint8Array(await response.arrayBuffer());
    signal.throwIfAborted();
  }
  // Keep the small download, not thousands of expanded rings, between opens.
  packed.delete(url);
  packed.set(url,bytes);
  if (packed.size > 20) packed.delete(packed.keys().next().value);
  if (bytes[0] === 31) {
    const raw = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    bytes = new Uint8Array(await new Response(raw).arrayBuffer());
  }
  signal.throwIfAborted();
  if (url.endsWith(LABELS)) return JSON.parse(text.decode(bytes));
  if (!url.includes(CROPS)) {
    const records = mapRecords(bytes);
    for (;;) {
      const row = records.next();
      if (row.done) return row.value;
      await pause();
      signal.throwIfAborted();
    }
  }
  const fields = [];
  // Decode in small batches. Keep the same parcel order as the LPIS name index.
  for (const p of parcels(bytes)) {
    fields.push(p);
    if (!(fields.length % 200)) {
      await pause();
      signal.throwIfAborted();
    }
  }
  let hash;
  if (globalThis.crypto?.subtle) {
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
    hash = Array.from(digest, b => b.toString(16).padStart(2,'0')).join('');
  }
  return {fields,hash};
}

function* cells(box,size) {
  for (let x = Math.floor(box.x0/size); x <= Math.floor(box.x1/size); x++)
    for (let z = Math.floor(box.z0/size); z <= Math.floor(box.z1/size); z++)
      yield x+'_'+z;
}

// A map pan never loads a 3D tile. Only request the settled bitmap window,
// never the country at motorway zoom. Indexes stay small and independent of
// the LRU for decoded packs. Bad or absent supplements leave the base intact.
export class MapAtlas {
  constructor(url, changed, read = load) {
    this.url = url;
    this.changed = changed;
    this.read = read;
    this.entries = new Map();
    this.packed = new Map();
    this.wanted = new Set();
  }
  get(path) {
    this.wanted.add(path);
    const entries = this.entries, prior = entries.get(path);
    if (prior && !(prior.retry <= performance.now())) {
      entries.delete(path);
      entries.set(path,prior);
      return prior.data;
    }
    const row = {abort:new AbortController()};
    entries.set(path,row);
    this.read(this.url+path,row.abort.signal,this.packed).then(data => {
      if (entries.get(path) !== row) return;
      if (path === CROPS+'index.json') data.keys = new Set(data.tiles.map(pair => pair.join('_')));
      row.data = data;
      if (this.wanted.has(path)) this.changed();
    }).catch(() => {
      if (entries.get(path) === row) {
        this.packed.delete(this.url+path);
        row.retry = performance.now() + 30000;
      }
    })
      .finally(() => { row.abort = null; });
  }
  trim(limit = 12) {
    for (const [path,row] of this.entries) if (!this.wanted.has(path)) {
      if (!row.abort && (path.endsWith('.json') || path === LABELS)) continue;
      if (row.abort || path.startsWith(ROADS) || this.entries.size > limit) {
        this.entries.delete(path);
        row.abort?.abort();
      }
    }
  }
  close() {
    this.wanted.clear();
    this.trim(0);
  }
  view(box, layers, regional = null) {
    const span = Math.max(box.x1-box.x0,box.z1-box.z0);
    const areas = [], atms = [], crops = [];
    this.wanted.clear();
    const result = {areas,atms,crops};
    // At county scale local roads still connect the villages but individual
    // buildings are subpixel. Never expand all the city's 3D tiles here.
    if (regional) {
      const index = this.get(ROADS+'index.json');
      const roads = result.roads = [];
      for (const [key,[x,z,u,v]] of Object.entries(index?.tiles ?? {})) {
        if (x>regional.x1 || z>regional.z1 || u<regional.x0 || v<regional.z0) continue;
        const pack = this.get(ROADS+key+'.bin');
        if (pack?.roads) roads.push(pack.roads);
      }
    }
    if (span <= 27000 && (layers.landscape || layers.atm)) {
      const index = this.get(LAND+'index.json');
      if (index?.tile === 4800) {
        const keys = new Set();
        for (const cell of cells(box,index.tile)) for (const k of index.tiles[cell] ?? []) keys.add(k);
        for (const key of keys) {
          const pack = this.get(LAND+key+'.bin');
          if (!pack) continue;
          if (layers.landscape) areas.push(...pack.areas);
          if (layers.atm) atms.push(...pack.atms);
        }
      }
    }
    if (span <= 18500 && layers.landscape) {
      const index = this.get(CROPS+'index.json');
      const labels = this.get(LABELS);
      if (index?.tile === 9600) {
        for (const key of cells(box,index.tile)) {
          if (!index.keys.has(key)) continue;
          const pack = this.get(CROPS+key+'.bin');
          if (!pack) continue;
          // Never apply last year's precise names to a modified tile.
          const names = labels?.tiles?.[key];
          const codes = names && pack.hash === names[0] ? names[1] : null;
          for (let i=0; i<pack.fields.length; i++) {
            const p = pack.fields[i];
            if (p.x1 < box.x0 || p.x0 > box.x1 || p.z1 < box.z0 || p.z0 > box.z1) continue;
            // Each intersected tile contains the full shape. Its top-left
            // intersecting cell owns this draw, including negative coordinates.
            if (Math.floor(Math.max(p.x0,box.x0)/index.tile)+'_'+Math.floor(Math.max(p.z0,box.z0)/index.tile) !== key) continue;
            p.name = codes ? labels.names[codes[i]] : null;
            crops.push(p);
          }
        }
      }
    }
    this.trim();
    return result;
  }
}
