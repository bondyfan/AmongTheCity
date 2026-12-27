import { CHUNK } from '../config.js';
import { REGIONS } from '../regions.js';
import { bankMaterial } from './shore-profile.js';
import { BLOCK } from './marsh-mask.js';
import { marshBlock } from './marsh-ground.js';

const url=REGIONS.cz.map+'wetlands/';
const bin=(i,j)=>i*1048576+j;
const radius={low:54,medium:72,high:97,ultra:121};
const byDistance=(a,b)=>a.d-b.d;
function bounds(f) {
  let l=Infinity,r=-Infinity,t=Infinity,b=-Infinity;
  for(const [x,z] of f.o) {
    l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,z);b=Math.max(b,z);
  }
  return {...f,l,r,top:t,b};
}

export class MarshAtlas {
  constructor(load=(path,init)=>fetch(path,init)) {
    this.load=load;
    this.packs=new Map();
    this.version=0;
  }
  request(key) {
    const row={abort:new AbortController()};
    this.packs.set(key,row);
    row.pending=this.load(url+key+'.json',{signal:row.abort.signal})
      .then(r=>{if(!r.ok) throw Error(r.status);return r.json();})
      .then(data=>{
        if(this.packs.get(key)!==row) return;
        if(key==='index') this.index=data;
        else row.areas=data.areas.map(bounds);
        this.version++;
      })
      .catch(()=>{row.retryAfter=performance.now()+30000;});
  }
  ensure(x,z) {
    for(const [key,row] of this.packs) if(row.retryAfter<=performance.now()) this.packs.delete(key);
    if(!this.index) {
      if(!this.packs.has('index')) this.request('index');
      return;
    }
    const {tile,tiles}=this.index,wanted=new Set(['index']);
    for(let i=Math.floor((x-420)/tile);i<=Math.floor((x+420)/tile);i++)
      for(let j=Math.floor((z-420)/tile);j<=Math.floor((z+420)/tile);j++)
        for(const key of tiles[i+'_'+j]??[]) wanted.add(key);
    for(const [k,row] of this.packs) if(!wanted.has(k)) {
      row.abort.abort();this.packs.delete(k);this.version++;
    }
    for(const k of wanted) if(!this.packs.has(k)) this.request(k);
  }
  candidates(x,z,r) {
    const result=[];
    for(const pack of this.packs.values()) for(const f of pack.areas??[])
      if(f.l<x+r && f.r>x-r && f.top<z+r && f.b>z-r) result.push(f);
    return result;
  }
  dispose() {
    for(const row of this.packs.values()) row.abort.abort();
    this.packs.clear();this.index=null;
  }
}

// Attach only to completed worker chunks, never to the worker payload or
// mesh codec. Keep the old block until its replacement (including contact)
// is ready. This also handles a late terrain bake or a higher LOD chunk.
export class MappedWetlands {
  constructor(scene,world,atlas=new MarshAtlas()) {
    this.scene=scene;this.world=world;this.atlas=atlas;
    this.cells=new Map();this.queue=[];
    this.revision=0;
  }
  block(x,z) {
    return this.cells.get(bin(Math.floor(x/BLOCK),Math.floor(z/BLOCK)))?.block;
  }
  at(x,z) { return this.block(x,z)?.at(x,z); }
  bare(x,z) { return this.block(x,z)?.bare(x,z); }
  speed(x,z,y) {
    const p=this.at(x,z);
    return p && Math.abs(y-p.y)<.13?1-Math.min(.62,p.depth*2.7+(p.mud?.09:0)):1;
  }
  nearby(x,z,reach) {
    const blocks=[];
    for(let i=Math.floor((x-reach)/BLOCK);i<=Math.floor((x+reach)/BLOCK);i++)
      for(let j=Math.floor((z-reach)/BLOCK);j<=Math.floor((z+reach)/BLOCK);j++) {
        const b=this.cells.get(bin(i,j))?.block;
        if(b) blocks.push(b);
      }
    return blocks;
  }
  plan(x,z,r,winter) {
    const {atlas,world}=this;
    atlas.ensure(x,z);
    this.version=atlas.version;
    const areas=atlas.candidates(x,z,r+BLOCK*2),keep=new Set(),pending=[];
    const {city,terrain,built}=world;
    if(areas.length) for(let i=Math.floor((x-r-BLOCK)/BLOCK);i<=Math.floor((x+r+BLOCK)/BLOCK);i++)
      for(let j=Math.floor((z-r-BLOCK)/BLOCK);j<=Math.floor((z+r+BLOCK)/BLOCK);j++) {
        const x0=i*BLOCK,z0=j*BLOCK,key=bin(i,j);
        const d=Math.hypot(x0+BLOCK/2-x,z0+BLOCK/2-z);
        if(d>r+(this.cells.has(key)?BLOCK:BLOCK*.5)) continue;
        const chunk=Math.floor(x0/CHUNK)+','+Math.floor(z0/CHUNK);
        const owner=built.get(chunk);
        if(!owner || !city.chunkIndex.has(chunk)) continue;
        const list=areas.filter(f=>f.l<x0+BLOCK && f.r>x0 && f.top<z0+BLOCK && f.b>z0);
        if(!list.length) continue;
        // The water-table stencil and road clearance reach into neighbours.
        let ready=true,stamp='';
        const T=terrain.tile??4800;
        for(let a=Math.floor((x0-18)/T);a<=Math.floor((x0+BLOCK+18)/T);a++)
          for(let b=Math.floor((z0-18)/T);b<=Math.floor((z0+BLOCK+18)/T);b++) {
            const tile=city.tileAt?.(a,b);
            if((tile && tile.state!==2) || !terrain.ready((a+.5)*T,(b+.5)*T)) ready=false;
            stamp+=','+(terrain._gridVer?.get(a+','+b)??0);
          }
        if(!ready) continue;
        keep.add(key);
        const decks=[];
        for(const {deck} of world.piers?.live?.values()??[]) {
          const [l,t,right,b]=deck.box;
          if(right>=x0-8 && l<=x0+BLOCK+8 && b>=z0-8 && t<=z0+BLOCK+8) decks.push(deck);
        }
        const old=this.cells.get(key);
        if(old && old.owner===owner && old.stamp===stamp && old.winter===winter && old.grass===this.grass &&
          old.decks.length===decks.length && decks.every(d=>old.decks.includes(d)) &&
          old.list.length===list.length && old.list.every(f=>list.includes(f))) continue;
        pending.push({x0,z0,key,chunk,d,owner,list,winter,stamp,decks,grass:this.grass});
      }
    for(const [key,row] of this.cells) if(!keep.has(key)) {
      row.block?.dispose();
      if(row.block) this.revision++;
      this.cells.delete(key);
    }
    if(this.current && (!keep.has(this.current.key) || this.current.winter!==winter ||
      this.current.grass!==this.grass)) this.current=null;
    this.queue=pending.filter(p=>p.key!==this.current?.key).sort(byDistance);
  }
  *prepare(row) {
    if(!this.soil) this.soil=yield* bankMaterial();
    return yield* marshBlock(this.world,row.list,row.x0,row.z0,row.winter,this.soil,row.decks,row.grass);
  }
  update(eye,preset,winter,now,grass=true) {
    const {x,z}=eye;
    if(!this.last || now>=this.check || this.version!==this.atlas.version || this.winter!==winter || this.grass!==grass ||
        preset!==this.preset || Math.hypot(x-this.last.x,z-this.last.z)>9) {
      this.last={x,z};this.check=now+380;this.preset=preset;this.winter=winter;this.grass=grass;
      this.plan(x,z,radius[preset]??72,winter);
    }
    if(this.queue.length || this.current) {
      const end=performance.now()+.88;
      do {
        if(!this.current) {
          this.current=this.queue.shift();
          this.current.gen=this.prepare(this.current);
        }
        const row=this.current,step=row.gen.next();
        if(!step.done) continue;
        this.current=null;
        if(row.owner!==this.world.built.get(row.chunk)) {step.value?.dispose();this.check=0;continue;}
        const old=this.cells.get(row.key)?.block;
        old?.dispose();
        row.block=step.value;
        delete row.gen;
        this.cells.set(row.key,row);
        if(row.block) this.scene.add(row.block.group);
        if(row.block || old) this.revision++;
      } while((this.current || this.queue.length) && performance.now()<end);
    }
    this.world.mappedWetlands=this.cells.size?this:null;
  }
  dispose() {
    this.atlas.dispose();
    for(const row of this.cells.values()) row.block?.dispose();
    this.cells.clear();this.queue=[];this.current=this.last=null;
    this.soil?.map.dispose();this.soil?.dispose();this.soil=null;
    if(this.world.mappedWetlands===this) this.world.mappedWetlands=null;
  }
}
