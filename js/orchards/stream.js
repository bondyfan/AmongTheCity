import { CHUNK } from '../config.js';

async function read(url,signal) {
  const response=await fetch(url,{signal});
  if(!response.ok)throw Error('Orchard data '+response.status);
  if(url.endsWith('.json'))return response.json();
  const data=new Uint8Array(await response.arrayBuffer());
  if(data[0]!==31)return JSON.parse(new TextDecoder().decode(data));
  return new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'))).json();
}

// Four neighbouring 4.8 km tiles share a download. Only the tile which owns
// the trunk may attach it, even where an adjacent tile also touches the cell.
// The home cell is part of the existing structured-clone chunk spec.
export class OrchardSurvey {
  owners=new Map();
  packs=new Map();
  indexAbort=new AbortController();
  constructor(world,load=read) {
    this.world=world;
    this.load=load;
    const city=world.city;
    this.url=city.gridDir+'orchards/';
    this.tile=city.tile;
    city.onTileLoaded(t=>this.enter(t));
    city.onTileUnloaded(t=>this.leave(t));
    for(const t of city.manifestTiles)if(t.state===2)this.enter(t);
    this.start();
  }

  async start() {
    try {
      const index=await this.load(this.url+'index.json',this.indexAbort.signal);
      if(this.closed)return;
      if(index.version!==1 || index.tile!==this.tile || index.chunk!==CHUNK)throw Error('Wrong orchard grid');
      this.keys=new Set(index.tiles);
      this.resume();
    } catch {this.retry=performance.now()+30000}
  }

  enter({tx,tz}) {
    const key=tx+','+tz;
    if(this.closed||this.owners.has(key)||this.keys&&!this.keys.has(key))return;
    const name=Math.floor(tx/2)+'_'+Math.floor(tz/2);
    this.owners.set(key,{name,cells:new Map()});
    if(this.keys)this.attach(key);
  }

  async attach(key) {
    const tile=this.owners.get(key);
    if(tile.pending || tile.ready)return;
    if(!this.keys.has(key)){this.owners.delete(key);return}
    tile.pending=true;
    const {name}=tile;
    let pack=this.packs.get(name);
    if(!pack) {
      const abort=new AbortController();
      pack={abort,pending:this.load(this.url+name+'.bin',abort.signal)};
      this.packs.set(name,pack);
    }
    try {
      const data=await pack.pending;
      if(this.owners.get(key)!==tile)return; // evicted or reloaded mid-request
      for(const {plan,rings,cells} of data[key])for(const [id,runs] of Object.entries(cells)) {
        const cell=this.world.city.chunkIndex.get(id);
        if(!cell)continue;
        if(!tile.cells.has(id))tile.cells.set(id,cell.orchards=[]);
        cell.orchards.push({plan,rings,runs});
      }
      tile.ready=true;
      this.world._requeueCells(tile.cells.keys());
    } catch {
      if(this.packs.get(name)===pack) {
        this.packs.delete(name);
        this.retry=performance.now()+30000;
      }
    } finally {tile.pending=false}
  }

  resume() {
    this.retry=0;
    if(!this.keys)return this.start();
    for(const [key,t] of this.owners)if(!t.ready)this.attach(key);
  }

  leave({tx,tz}) {
    const key=tx+','+tz,t=this.owners.get(key);
    if(!t)return;
    this.owners.delete(key);
    for(const [id,plots] of t.cells) {
      const cell=this.world.city.chunkIndex.get(id);
      if(cell?.orchards===plots)delete cell.orchards;
    }
    for(const other of this.owners.values())if(other.name===t.name)return;
    this.packs.get(t.name)?.abort.abort();
    this.packs.delete(t.name);
  }

  dispose() {
    this.closed=true;
    this.indexAbort.abort();
    for(const k of this.owners.keys()){
      const [tx,tz]=k.split(',');
      this.leave({tx,tz});
    }
  }
}
