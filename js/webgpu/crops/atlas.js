import { region } from '../../regions.js';
import { TYPES, VARIANTS, seasonTable } from './calendar.js';
import { Survey, raster, nearSlot, farSlot, slotKey } from './survey.js';
import { TRACK_WORDS, Tracks } from './tracks.js';

export const COARSE=48, FINE=120;
const PACKED=COARSE**2/2;
const HEAD=4+TYPES*VARIANTS*16;
export const FAR=0, NEAR=32*32*(PACKED+1), RUT=NEAR+16*(FINE**2+1);
const BYTES=(HEAD+RUT+256*TRACK_WORDS)*4;
const order=[];
for(let z=-15;z<=15;z++)for(let x=-15;x<=15;x++)order.push({x,z,r:x*x+z*z});
order.sort((a,b)=>a.r-b.r);

function cellCount(s){
  if(!s)return 0;
  return s.roads.length+s.buildings.length+s.paved.length+s.green.length+s.water.length+
    (s.rails?.length??0)+(s.brooks?.length??0)+(s.pools?.length??0);
}

export class CropAtlas {
  survey=new Survey();
  tracks=new Tracks();
  near=[];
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
    const i=Math.floor(x/60),j=Math.floor(z/60),t=this.near[nearSlot(i,j)];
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

  local(world,eye){
    const x=Math.round(eye.x/60),z=Math.round(eye.z/60);
    let quota=3,live=false;
    for(let j=z-2;j<z+2;j++)for(let i=x-2;i<x+2;i++){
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
      t.i=i;t.j=j;t.cell=cell;t.count=count;
      t.words[0]=slotKey(i,j);
      t.live=raster(t.cells,FINE,.5,i*60,j*60,list,cell);
      t.version=++this.version;
      this.write(NEAR+slot*t.words.length,t.words);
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
    const live=air<100 && this.local(world,eye);
    const stand=live&&settings.grass!==false&&climate.snow<.46&&air<distances[1];
    this.tracks.update(live?(player?.inCar||player?.bike):null,this.read,this.tread);
    const h=this.header,r=this.radius*240,a=stand?distances[0]:0,b=stand?distances[1]:0,c=air<100?1:0;
    if(h[0]!==r||h[1]!==a||h[2]!==b||h[3]!==c){
      h.set([r,a,b,c]);
      this.device.queue.writeBuffer(this.buffer,0,h);
    }
    return stand;
  }

  dispose(){this.survey.dispose();this.buffer.destroy();}
}
