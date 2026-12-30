import { BASE,local,worldAt } from './plan.js';

// A support and its contents have separate repair clocks. Nested parts inherit
// visibility, so repairing a display cannot resurrect a previously shot item.
export function fittings(k,prefix) {
  return function part(key,draw,kind='prop') {
    if(!k.fittings)return draw();
    const parent=k.solids.fixture;
    const id=(parent?.id??prefix)+'.'+key;
    const piece=k.fittings.create(id,kind,parent);
    k.solids.fixture=piece;
    try{
      draw();
      k.fittings.restore(piece);
    }finally{k.solids.fixture=parent;}
  };
}

function position(piece) {
  const {u,v}=piece.boxes[0];
  return worldAt(u,v);
}

function matches(piece,pos) {
  const {x,z}=position(piece);
  return Math.hypot(pos.x-x,pos.z-z)<1;
}

// The simplified reflection shares positions but has a different index.
// Collapse the affected triangles in both views. Keep original vertices only
// for damaged parts and upload only their spans on damage and on repair.
function hide(span,hidden) {
  const {attr,start,count}=span;
  if(hidden){
    span.original=attr.array.slice(start,start+count);
    for(let i=start+3;i<start+count;i+=3)attr.array.copyWithin(i,start,start+3);
  }else{
    attr.array.set(span.original,start);
    span.original=null;
  }
  attr.addUpdateRange(start,count);
  attr.needsUpdate=true;
}

function touches(piece,{u,v,y,r}) {
  return piece.boxes.some(b=>{
    const x=u-b.u,z=v-b.v;
    return Math.hypot(Math.max(0,Math.abs(x*b.du+z*b.dv)-b.w),
      Math.max(0,Math.abs(z*b.du-x*b.dv)-b.d),Math.max(0,b.y-y,y-b.top))<=r;
  });
}

export class Fittings {
  pieces=new Map();
  blasts=new Map();
  waiting=new Map();
  off=[];
  constructor(k,repairs,debris,damage) {
    this.k=k;
    this.repairs=repairs;
    this.debris=debris;
    if(damage){
      for(const h of damage.blasts.values())this.blast(h);
      this.off.push(damage.add({blast:(h,remove)=>this.blast(h,remove)}));
    }
    for(const category of ['palac-glass','palac-shelf','palac-prop']){
      const off=repairs?.watch(category,(id,data,pos)=>{
        if(this.closed||typeof id!=='string'||!/^[a-zA-Z0-9._-]{1,90}$/.test(id))return;
        const broken=data!==null;
        if(broken&&(data?.broken!==true||Object.keys(data).length!==1||
          !Number.isFinite(pos?.x)||!Number.isFinite(pos?.z)))return;
        const piece=this.pieces.get(id);
        if(piece){
          if(category===piece.category&&(!broken||matches(piece,pos))){
            piece.shot=broken;
            this.change(piece,broken||piece.blasted);
          }
        }else if(this.waiting){
          const key=category+'/'+id;
          if(broken)this.waiting.set(key,pos);
          else this.waiting.delete(key);
        }
      });
      if(off)this.off.push(off);
    }
  }
  blasted(piece) {
    for(const h of this.blasts.values())if(touches(piece,h))return true;
    return false;
  }
  blast(hit,remove=false) {
    const {u,v}=local(hit.x,hit.z),{id,r}=hit;
    if(u< -14-r||u>184+r||v< -10-r||v>295+r)return;
    const h={u,v,y:hit.y-BASE,r};
    if(remove)this.blasts.delete(id);
    else this.blasts.set(id,h);
    let damaged=false;
    for(const p of this.k.solids.nearbyFixtures(u,v,r)) {
      if(!touches(p,h))continue;
      if(!remove && !p.hidden)damaged=true;
      p.blasted=!remove||this.blasted(p);
      this.change(p,p.shot||p.blasted,true);
    }
    this.debris?.step(0);
    return damaged;
  }
  create(id,kind,parent) {
    const category='palac-'+kind;
    const piece={id,kind,category,parent,broken:false,hidden:false,boxes:[],spans:[]};
    piece.hit=hit=>this.hit(piece,hit);
    if(parent)(parent.children??=[]).push(piece);
    this.pieces.set(id,piece);
    return piece;
  }
  restore(piece) {
    const pos=this.waiting?.get(piece.category+'/'+piece.id);
    piece.shot=!!pos&&matches(piece,pos);
    piece.blasted=this.blasted(piece);
    if(!piece.shot&&!piece.blasted)return;
    piece.broken=true;
    this.refresh(piece);
  }
  finish(){this.waiting=null;}
  // Adjacent quads of one piece share a single span in each material.
  record(out,start,color) {
    const piece=this.k.solids.fixture;
    if(!piece)return;
    piece.color??=color;
    const spans=out.parts??=[];
    const last=spans.at(-1);
    if(last?.piece===piece&&last.start+last.count===start)last.count+=12;
    else spans.push({piece,start,count:12});
  }
  bind(out,attr,group) {
    if(!out.parts)return;
    for(const span of out.parts){
      const {piece}=span;
      if(!piece.group){
        piece.group=group;
        if(piece.broken)this.debris?.scatter(piece,true);
      }
      piece.spans.push(span);
      span.attr=attr;
      if(piece.hidden)hide(span,true);
    }
  }
  refresh(piece) {
    const hidden=piece.broken||!!piece.parent?.hidden;
    if(piece.hidden===hidden)return;
    piece.hidden=hidden;
    if(piece.stockCells)for(const cell of piece.stockCells)cell.dirty=true;
    for(const span of piece.spans)hide(span,hidden);
    for(const child of piece.children??[])this.refresh(child);
  }
  change(piece,broken,batch=false) {
    if(piece.broken===broken)return;
    piece.broken=broken;
    this.refresh(piece);
    this.k.lighting.mirror.invalidate();
    if(broken)this.debris?.scatter(piece,false,batch);
    else this.debris?.clear(piece,batch);
  }
  hit(piece,hit) {
    if(piece.hidden||piece.kind==='wall'||this.pieces.get(piece.id)!==piece)return {handled:false,destroyed:false};
    const {id,category,kind}=piece;
    piece.shot=true;
    this.change(piece,true);
    this.repairs?.set(category,id,position(piece),{broken:true});
    hit.box.dead=true; // No floating bullet decal in an empty opening.
    const result={handled:true,destroyed:true};
    if(kind==='glass')Object.assign(result,{pane:true,glass:hit.box,stage:3});
    return result;
  }
  dispose() {
    this.closed=true;
    for(const off of this.off)off();
    this.off.length=0;
    this.pieces.clear();
    this.waiting=null;
    this.debris?.dispose();
  }
}
