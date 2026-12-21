import { worldAt } from './plan.js';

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

export class Fittings {
  pieces=new Map();
  waiting=new Map();
  off=[];
  constructor(k,repairs,debris) {
    this.k=k;
    this.repairs=repairs;
    this.debris=debris;
    for(const category of ['palac-glass','palac-shelf','palac-prop']){
      const off=repairs?.watch(category,(id,data,pos)=>{
        if(this.closed||typeof id!=='string'||!/^[a-zA-Z0-9._-]{1,90}$/.test(id))return;
        const broken=data!==null;
        if(broken&&(data?.broken!==true||Object.keys(data).length!==1||
          !Number.isFinite(pos?.x)||!Number.isFinite(pos?.z)))return;
        const piece=this.pieces.get(id);
        if(piece){
          if(category===piece.category&&(!broken||matches(piece,pos)))this.change(piece,broken);
        }else if(this.waiting){
          const key=category+'/'+id;
          if(broken)this.waiting.set(key,pos);
          else this.waiting.delete(key);
        }
      });
      if(off)this.off.push(off);
    }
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
    if(!pos||!matches(piece,pos))return;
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
  change(piece,broken) {
    if(piece.broken===broken)return;
    piece.broken=broken;
    this.refresh(piece);
    this.k.lighting.mirror.invalidate();
    if(broken)this.debris?.scatter(piece);
    else this.debris?.clear(piece);
  }
  hit(piece,hit) {
    if(piece.hidden||this.pieces.get(piece.id)!==piece)return {handled:false,destroyed:false};
    const {id,category,kind}=piece;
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
