import { boxHit } from '../interior-ray.js';
import { BASE,C,S,H,worldAt,local,rotunda } from './plan.js';

const category='palac-light';
const yaw=Math.atan2(S,C);
const cell=(i,j)=>i*128+j;
const code=x=>Math.round(x*100);
const channel=(x,y,c=0)=>4*(64*y+x)+c;
const slot=(i,j,n)=>channel(i+4,j+64*n);
const unchanged={handled:false,destroyed:false};

// Geometry is batched across shops. Only retain a copy of the exact colour
// range of a broken fitting, and release it as soon as the lamp is repaired.
function paint(range,off){
  const {attr,start,count}=range;
  if(!attr||off===!!range.original)return;
  if(off){
    range.original=attr.array.slice(start,start+count);
    attr.array.fill(.009,start,start+count);
  }else{
    attr.array.set(range.original,start);
    range.original=null;
  }
  attr.addUpdateRange(start,count);
  attr.needsUpdate=true;
}

export class Fixtures {
  constructor(batch,changed) {
    this.batch=batch;
    this.changed=changed;
    this.items=new Map();
    this.waiting=new Set();
    this.cells=new Map();
    this.ranges=[];
    // RGBA rows 0..191 recessed spots, 192..194 atrium sectors,
    // 196..214 garage bays, 215 tunnel, 216..221 salon.
    this.power=new Uint8Array(64*224*4).fill(255);
  }
  connect(model,repairs){
    this.model=model;
    this.repairs=repairs;
    this.unsubscribe=repairs?.watch(category,(id,data,pos)=>{
      if(this.closed||typeof id!=='string'||id.length>90)return;
      if(data===null){
        this.waiting.delete(id);
        this.switch(this.items.get(id),false);
        return;
      }
      if(!data||data.off!==true||Object.keys(data).length!==1)return;
      if(!/^[a-z]+:-?\d{1,5}:-?\d{1,5}:-?\d{1,5}$/.test(id))return;
      const [,u,v]=id.split(':');
      const p=worldAt(+u/100,+v/100);
      if(!Number.isFinite(pos?.x)||!Number.isFinite(pos?.z)||Math.hypot(pos.x-p.x,pos.z-p.z)>1)return;
      const item=this.items.get(id);
      if(item)this.switch(item,true);
      else if(!this.complete)this.waiting.add(id);
    });
  }
  finish(){
    this.complete=true;
    this.waiting.clear();
  }
  dispose(){
    this.closed=true;
    this.unsubscribe?.();
    this.cells.clear();
    this.stagedCells=null;
    this.items.clear();
    this.waiting.clear();
  }
  switch(item,off){
    if(!item||item.off===off||this.closed)return false;
    item.off=off;
    if(item.address!=null)this.power[item.address]=off?0:255;
    for(const range of item.ranges)paint(range,off);
    this.changed(item);
    return true;
  }
  add(type,u,v,y,address){
    const id=[type,code(u),code(v),code(y)].join(':');
    let item=this.items.get(id);
    if(!item){
      item={id,...worldAt(u,v),address,ranges:[],off:false};
      this.items.set(id,item);
      if(this.waiting.delete(id))this.switch(item,true);
    }
    return item;
  }
  // Segment positions in plan space, heights relative to the ground floor.
  box(item,u,v,y,w,d,h,angle=0){
    const cells=this.stagedCells??this.cells;
    const box={...worldAt(u,v),y:BASE+y+h*.5,hx:w*.5,hy:h*.5,hz:d*.5,
      yaw:yaw+angle,kind:'light',item};
    const c=Math.abs(Math.cos(angle)),s=Math.abs(Math.sin(angle));
    const a=box.hx*c+box.hz*s+1,b=box.hz*c+box.hx*s+1;
    for(let i=Math.floor((u-a)/6);i<=Math.floor((u+a)/6);i++)
      for(let j=Math.floor((v-b)/6);j<=Math.floor((v+b)/6);j++){
        const key=cell(i,j);
        if(!cells.has(key))cells.set(key,[]);
        cells.get(key).push(box);
      }
  }
  segment(item,[u,v,y],[x,z],d,h){
    this.box(item,(u+x)/2,(v+z)/2,y,Math.hypot(x-u,z-v),d,h,Math.atan2(z-v,x-u));
  }
  mark(){return this.batch.data.light?.c.length??0;}
  bind(item,start,type='light'){
    const range={item,type,start,count:this.batch.data[type].c.length-start};
    item.ranges.push(range);
    this.ranges.push(range);
  }
  flush(type,attr){
    for(const r of this.ranges)if(r.type===type){
      r.attr=attr;
      if(r.item.off)paint(r,true);
    }
    this.ranges=this.ranges.filter(r=>r.type!==type);
  }
  lamp(type,u,v,y,w,d,h,start){
    let address;
    if(type==='garage')address=channel(Math.floor(u/8),196+Math.floor(v/8));
    if(type==='tunnel')address=channel(Math.round(v/4),215,u<131.4?0:1);
    const item=this.add(type,u,v,y,address);
    this.box(item,u,v,y,w,d,h);
    this.bind(item,start);
    this.pool(item,u,v,Math.floor(y/H),w,d);
  }
  pool(item,u,v,n,w,d){
    if(n>=0&&n<3){
      const pool={u,v,w:w/2,d:d/2,n,id:item.id};
      (item.pools??=[]).push(pool);
      this.batch.lighting.lamps.push(pool);
    }
  }
  // Only solid deck fragments receive the shader's 3.2 m downlight grid.
  // Never create a target in a shaft, in the skylight or behind the oak rim.
  ceiling(n,left,near,right,far){
    for(let i=Math.ceil(left/3.2-.5);i<right/3.2-.5;i++)
      for(let j=Math.ceil(near/3.2-.5);j<far/3.2-.5;j++){
        const u=(i+.5)*3.2,v=(j+.5)*3.2,y=(n+1)*H-.465;
        if(Math.hypot(u-rotunda.u,v-rotunda.v)<rotunda.r+2.25)continue;
        const item=this.add('dot',u,v,y,slot(i,j,n));
        this.box(item,u,v,y-.009,.148,.148,.012);
      }
  }
  ring(n,index,u,v,y){
    return this.add('ring',u,v,y,channel(index,192+n));
  }
  salon(s,u,v,y){
    return this.add('salon',u,v,y,channel(s<0?0:1,216));
  }
  salonSpot(s,j,u,v,y){
    return this.add('salonspot',u,v,y,channel(s<0?0:1,217+j));
  }
  trace(o,d,max){
    if(this.closed||!(max>0)||!Number.isFinite(o.x+o.y+o.z+d.x+d.y+d.z)||!(d.x||d.y||d.z))return null;
    const {u,v}=local(o.x,o.z),du=C*d.x-S*d.z,dv=-S*d.x-C*d.z;
    let start=0;
    for(const [a,b,lo,hi] of [[u,du,-12,182],[v,dv,-3,202],[o.y-BASE,d.y,-5,16]]){
      if(Math.abs(b)<1e-9){
        if(a<lo||a>hi)return null;
      }else{
        const l=(lo-a)/b,r=(hi-a)/b;
        start=Math.max(start,Math.min(l,r));
        max=Math.min(max,Math.max(l,r));
      }
    }
    if(!Number.isFinite(max)||start>max)return null;
    let hit=null,last;
    const step=2/Math.hypot(d.x,d.y,d.z);
    for(let t=start;t<max+step;t+=step){
      const f=Math.min(t,max),key=cell(Math.floor((u+du*f)/6),Math.floor((v+dv*f)/6));
      if(key===last)continue;
      last=key;
      for(const box of this.cells.get(key)??[]){
        if(box.item.off)continue;
        const candidate=boxHit(box,o,d,max,this.model);
        if(!candidate)continue;
        hit=candidate;
        max=hit.distance;
      }
    }
    if(!hit)return null;
    hit.kind='light';
    const item=hit.box.item;
    hit.box={...hit.box,hitFixture:()=>{
      if(hit.box.dead||!this.switch(item,true))return unchanged;
      this.repairs?.set(category,item.id,{x:item.x,z:item.z},{off:true});
      hit.box.dead=true;
      return {handled:true,destroyed:true};
    }};
    return hit;
  }
}
