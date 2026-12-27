import { Waters } from '../boating/waters.js';
import { climate } from '../climate.js';
import { getSettings } from '../settings.js';
import { streetQuality } from '../street-quality.js';
import { streetRange } from '../settings-distance.js';
import { CHUNK } from '../config.js';
import { chunkKey } from '../geo.js';
import { bounds, distance, makeDeck, deckY, touches } from './deck.js';
import { pierMesh } from './mesh.js';
import { finish } from './finish.js';

const path='data/regions/cz/piers/';
async function load(key,signal) {
  const r=await fetch(path+key+'.json',{signal});
  if (!r.ok) throw Error('Pier survey '+r.status);
  return r.json();
}

function remove(item) {
  item.mesh.removeFromParent();
  item.mesh.geometry.dispose();
}

// Owned once by the world, outside both chunk builders. Workers can replace
// a neighbouring shore or road group without copying the pier, its collisions
// or its material into that group. Only the small directory stays resident.
export class PierStream {
  constructor(world,read=load) {
    this.world=world;
    this.waters=new Waters(world,null);
    this.read=read;
    this.files=new Map();
    this.live=new Map();
    this.materials=new Map();
    this.revision=0;
    const changed=()=>{ this.revision++; this.dirty=true; };
    world.city.onTileLoaded?.(changed);
    world.city.onTileUnloaded?.(changed);
    world.city.onTileReleased?.(changed);
  }

  file(key) {
    let entry=this.files.get(key);
    if (!entry || entry.retry<=this.time) {
      entry={controller:new AbortController()};
      this.files.set(key,entry);
      entry.promise=this.read(key,entry.controller.signal).then(data=>{
        if (this.files.get(key)!==entry) return;
        if (data.items) for (const rec of data.items) rec.box=bounds(rec);
        entry.data=data;
        this.dirty=true;
      }).catch(()=>{entry.retry=this.time+20;});
    }
    return entry.data;
  }

  // Hold a new local launch briefly if a nearby survey is still arriving.
  // A missing file must not disable the city's normal boat traffic.
  settling() {
    if (this.time>this.arrivalTime+3) return false;
    for (const f of this.files.values()) if (!f.data && !f.retry) return true;
    return !!this.queue?.some(q=>q.d<130 && !this.live.has(q.rec.id));
  }

  scan({x,z},settings) {
    const directory=this.file('index');
    if (!directory) return;
    const {index,tile}=directory, keep=new Set(['index']), wanted=new Set();
    const range=Math.min(streetRange(settings),CHUNK*(settings.viewChunks??4));
    const prefetch=range+260;
    for (let i=Math.floor((x-prefetch)/tile);i<=Math.floor((x+prefetch)/tile);i++)
      for (let j=Math.floor((z-prefetch)/tile);j<=Math.floor((z+prefetch)/tile);j++)
        for (const key of index[i+'_'+j]??[]) keep.add(key);
    for (const [k,v] of this.files) if (!keep.has(k)) {
      v.controller.abort();
      this.files.delete(k);
    }
    const quality=streetQuality(settings);
    const snow=Math.round(climate.snow*6)/6, wet=Math.round(climate.wet*3)/3;
    this.queue=[];
    for (const key of keep) {
      if (key==='index') continue;
      for (const rec of this.file(key)?.items??[]) {
        const old=this.live.get(rec.id);
        const d=distance(rec.box,x,z);
        if (d>range+(old?32:0)) continue;
        wanted.add(rec.id);
        const radius=quality ? (old?.detail ? quality.exit : quality.enter) : 26;
        const detail=d>radius ? 0 : quality?.enter>60 ? 2 : 1;
        const terrain=this.world.terrain;
        const signature=[this.revision,terrain._loads, ...[rec.bank,rec.wet].map(([u,v])=>
          terrain._gridVer?.get(Math.floor(u/tile)+','+Math.floor(v/tile))??0)].join('/');
        const recipe=detail+'/'+snow+'/'+wet;
        if (old?.signature!==signature || old.recipe!==recipe)
          this.queue.push({rec,d,detail,snow,wet,recipe,signature});
      }
    }
    this.queue.sort((a,b)=>b.d-a.d);
    for (const [id,item] of this.live) if (!wanted.has(id)) {
      remove(item);
      this.live.delete(id);
      this.cells=null;
    }
  }

  step(focus,dt,settings=getSettings()) {
    this.time=(this.time??0)+dt;
    if (!this.last || Math.hypot(focus.x-this.last.x,focus.z-this.last.z)>120) this.arrivalTime=this.time;
    if (this.dirty || !this.last || this.time>=this.next ||
        Math.hypot(focus.x-this.last.x,focus.z-this.last.z)>12) {
      this.last={x:focus.x,z:focus.z};
      this.dirty=false;
      this.next=this.time+.32;
      this.scan(focus,settings);
    }
    if (!this.queue?.length) return;
    // Install a mesh and its contact atomically, nearest first. Keep the
    // old one during a quality change or a terrain refresh.
    const {rec,detail,snow,wet,recipe,signature}=this.queue.pop();
    const old=this.live.get(rec.id);
    const deck=old?.signature===signature ? old.deck : makeDeck(rec,this.waters);
    if (deck!==old?.deck) this.cells=null;
    if (!deck) {
      if (old) { remove(old); this.live.delete(rec.id); }
      return;
    }
    if (!this.materials.has(rec.material)) this.materials.set(rec.material,finish(rec.material));
    const mesh=pierMesh(deck,this.materials.get(rec.material),detail,snow,wet);
    if (old) remove(old);
    this.live.set(rec.id,{deck,mesh,detail,recipe,signature});
    this.world.scene.add(mesh);
  }

  local(x,z) {
    if (!this.live.size) return empty;
    if (!this.cells) {
      this.cells=new Map();
      for (const {deck} of this.live.values()) {
        const [l,t,r,b]=deck.box;
        // Include the beam of a passing boat in the adjacent cell.
        for (let i=Math.floor((l-4)/CHUNK);i<=Math.floor((r+4)/CHUNK);i++)
          for (let j=Math.floor((t-4)/CHUNK);j<=Math.floor((b+4)/CHUNK);j++) {
            const key=i+','+j;
            if (!this.cells.has(key)) this.cells.set(key,[]);
            this.cells.get(key).push(deck);
          }
      }
    }
    return this.cells.get(chunkKey(x,z))??empty;
  }

  floor(x,z) {
    for (const deck of this.local(x,z)) {
      const y=deckY(deck,x,z);
      if (y!==-Infinity) return y;
    }
    return -Infinity;
  }

  blocked(x,z,pad) {
    for (const deck of this.local(x,z)) if (touches(deck,x,z,pad)) return true;
    return false;
  }

  // The uncut elevation grid under a river may stand higher than its pier.
  // Stepping off should start a fall, never a hop onto that invisible grid.
  edge(x,z,ground) {
    if (!this.live.size || !this.blocked(x,z,.85) || Number.isFinite(this.floor(x,z))) return ground;
    const w=this.waters.at(x,z);
    if (!w || w.pool) return ground;
    const level=this.waters.level(w,x,z);
    return this.world.wetlandBank?.dryAt(x,z,level) ? ground : Math.min(level-.08,ground);
  }

  dispose() {
    for (const f of this.files.values()) f.controller.abort();
    for (const item of this.live.values()) remove(item);
    for (const m of this.materials.values()) { m.map.dispose(); m.dispose(); }
    this.files.clear();
    this.live.clear();
    this.cells=null;
    this.materials.clear();
    this.queue=[];
  }
}
const empty=[];
