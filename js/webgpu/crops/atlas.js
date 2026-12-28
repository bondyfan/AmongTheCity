import { region } from '../../regions.js';
import { TYPES, VARIANTS, seasonTable } from './calendar.js';
import { GRID, Survey, raster, nearSlot, farSlot, slotKey } from './survey.js';
import { TRACK_WORDS, Tracks } from './tracks.js';

export const COARSE=48, FINE=120;
const PACKED=COARSE**2/2;
const HEAD=4+TYPES*VARIANTS*16;
export const FAR=0, NEAR=32*32*(PACKED+1), RUT=NEAR+GRID**2*(FINE**2+1);
const BYTES=(HEAD+RUT+256*TRACK_WORDS)*4;
const order=[];
for(let z=-15;z<=15;z++)for(let x=-15;x<=15;x++)order.push({x,z,r:x*x+z*z});
order.sort((a,b)=>a.r-b.r);
const localOrder=[];
for(let j=-GRID/2;j<GRID/2;j++)for(let i=-GRID/2;i<GRID/2;i++)
  localOrder.push({i,j,r:(i+.5)**2+(j+.5)**2});
localOrder.sort((a,b)=>a.r-b.r);

function cellCount(s){
  if(!s)return 0;
  return s.roads.length+s.buildings.length+s.paved.length+s.green.length+s.water.length+
    (s.rails?.length??0)+(s.brooks?.length??0)+(s.pools?.length??0);
}

export class CropAtlas {
  survey=new Survey();
  tracks=new Tracks();
  near=[];
  previous=new Uint32Array(FINE**2);
  far=new Uint32Array(1024);
  coarse=new Uint32Array(PACKED+1);
  pixels=new Uint16Array(this.coarse.buffer,4);
  header=new Float32Array(4);
  version=0;
  constructor(device){
    this.device=device;
    this.buffer=device.createBuffer({label:'LPIS',size:BYTES,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST});
  }
  write=(at,data)=>this.device.queue.writeBuffer(this.buffer,(HEAD+at)*4,data);
  tread=(slot,words)=>this.write(RUT+slot*TRACK_WORDS,words);
  read=(x,z)=>{
    // On lower presets the active window is smaller than the ring buffer.
    // A valid key outside that window can still belong to a previous drive.
    const i=Math.floor(x/60),j=Math.floor(z/60);
    if(i<this.left || i>=this.right || j<this.top || j>=this.bottom)return 0;
    const t=this.near[nearSlot(i,j)];
    return t?.i===i&&t.j===j&&t.live?t.cells[Math.floor(z*2-j*FINE)*FINE+Math.floor(x*2-i*FINE)]:0;
  };

  wide(eye,air){
    const x=Math.floor(eye.x/240),z=Math.floor(eye.z/240);
    const radius=air>80?15:7;
    if(this.x!==x||this.z!==z||this.rev!==this.survey.revision||this.radius!==radius){
      this.x=x;this.z=z;this.rev=this.survey.revision;this.radius=radius;this.next=0;
    }
    let quota=22;
    while(this.next<order.length){
      const o=order[this.next++];
      if(o.r>(radius+1)**2){this.next=order.length;break;}
      const i=x+o.x,j=z+o.z,key=slotKey(i,j),slot=farSlot(i,j);
      if(this.far[slot]===key) continue;
      const list=this.survey.at(i*240,j*240);
      if(list===undefined)continue;
      this.far[slot]=key;
      if(!list)continue; // A mismatched GPU key is empty by definition.
      // Distant cells need just the season ID and heading, two per word.
      const live=raster(this.pixels,COARSE,240/COARSE,i*240,j*240,list);
      if(live){
        this.coarse[0]=key;
        this.write(FAR+slot*this.coarse.length,this.coarse);
      }
      if(!--quota)break;
    }
  }

  local(world,eye,extent){
    const x=Math.round(eye.x/60),z=Math.round(eye.z/60);
    const half=extent<=88?2:GRID/2;
    this.left=x-half;this.right=x+half;
    this.top=z-half;this.bottom=z+half;
    let quota=3,live=false;
    for(const o of localOrder){
      if(half===2 && o.r>4.5)break;
      const i=x+o.i,j=z+o.j;
      const slot=nearSlot(i,j);
      let t=this.near[slot];
      const cell=world.city.chunkIndex.get((i>>1)+','+(j>>1));
      const count=cellCount(cell);
      if(t?.i===i&&t.j===j&&t.cell===cell&&t.count===count){
        live ||= t.live;continue;
      }
      if(!quota)continue;
      const list=this.survey.at(i*60,j*60);
      if(list===undefined)continue;
      if(!t){
        const words=new Uint32Array(FINE**2+1);
        this.near[slot]=t={words,cells:words.subarray(1)};
      }
      // City detail often arrives after LPIS. An unchanged field should
      // keep all its cached roots while nearby road tiles finish loading.
      const refresh=t.i===i && t.j===j;
      if(refresh)this.previous.set(t.cells);
      t.i=i;t.j=j;t.cell=cell;t.count=count;
      t.words[0]=slotKey(i,j);
      t.live=raster(t.cells,FINE,.5,i*60,j*60,list,cell);
      if(!refresh || t.cells.some((value,k)=>value!==this.previous[k])){
        t.version=++this.version;
        this.write(NEAR+slot*t.words.length,t.words);
      }
      live ||= t.live;
      quota--;
    }
    return live;
  }

  prepare({world,camera,player,climate,settings},distances){
    const eye=camera.position;
    if(region().id!=='cz'||!world?.city?.chunkIndex||!world.terrain){
      if(this.header[0]){this.header.fill(0);this.device.queue.writeBuffer(this.buffer,0,this.header);}
      return false;
    }
    const day=climate.cropDay??196;
    if(day!==this.day){
      this.day=day;
      this.table=seasonTable(day);
      this.device.queue.writeBuffer(this.buffer,16,this.table);
      this.tracks.reset(this.tread);
    }
    this.survey.update(eye);
    const air=eye.y-world.terrain.heightAt(eye.x,eye.z);
    this.wide(eye,air);
    const extent=distances[2]??distances[1];
    const local=air<Math.max(100,extent);
    const live=local && this.local(world,eye,extent);
    // Auto can select Low, whose grass flag disables lawn blades. Keep
    // inexpensive crop rows there, but honour a custom manual opt-out.
    const enabled=settings.preset==='low'||settings.grass!==false;
    const stand=live&&enabled&&climate.snow<.46&&air<extent;
    this.tracks.update(live?(player?.inCar||player?.bike):null,this.read,this.tread);
    // w doubles as the fine parcel flag when geometry is switched off.
    const h=this.header,r=this.radius*240,a=stand?Math.fround(distances[0]):0;
    const b=stand?Math.fround(distances[1]):0,c=stand?Math.fround(extent):local?1:0;
    if(h[0]!==r||h[1]!==a||h[2]!==b||h[3]!==c){
      h.set([r,a,b,c]);
      this.device.queue.writeBuffer(this.buffer,0,h);
    }
    return stand;
  }

  dispose(){this.survey.dispose();this.buffer.destroy();}
}
