import { Box3, Vector3 } from 'three';
import { tileBounds, tilePositions } from './tile-vertices.js';

// A streamed mesh can span a kilometre and still be in the frustum because
// of one kerb. Split the existing draw order into contiguous, conservative
// bounds. Never reorder triangles, remap vertex IDs or upload a second mesh.
const point=new Vector3(), local=new Box3();
const chunk=96*3;
const rigid=k=>k===0 || k===1 || k===2 || k===3 || k===11 || k===14 || k===15;
const version=a=>(a?.data??a)?.version;

export function meshBlocks(o,g,draw,kind) {
  // Use only fixed world tiles. Vehicles can move every frame and often
  // share one geometry at many different world transforms.
  if((kind!==3 && kind!==11 && kind!==14 && kind!==15) ||
      draw.size<chunk*6 || draw.count!==1 || o.isInstancedMesh || o.isSkinnedMesh ||
      g.attributes.skinIndex || o.isSprite || o.material?.transparent) return;
  const {position:p}=g.attributes, index=g.index, {start,size,buffers}=draw;
  const record=buffers.blockCache;
  const same=record && record.start===start && record.size===size && record.position===p &&
    record.posVersion===version(p) && record.index===index && record.idxVersion===version(index);
  if(same && record.world.equals(o.matrixWorld)) return record;
  // A distant landmark follows the eye without changing any vertices.
  // Keep local bounds only after the transform has actually changed.
  const locals=same ? record.locals ?? [] : null;
  const direct=tilePositions(p,index);
  const boxes=[];
  for(let i=start;i<start+size;i+=chunk) {
    let box=locals?.[boxes.length];
    if(!box) {
      local.makeEmpty();
      const end=Math.min(i+chunk,start+size);
      if(direct) tileBounds(local,p,index,i,end);
      else for(let j=i;j<end;j++)
        local.expandByPoint(point.fromBufferAttribute(p,index ? index.getX(j) : j));
      box=local;
      if(locals) locals.push(local.clone());
    }
    boxes.push(box.clone().applyMatrix4(o.matrixWorld).expandByScalar(.1));
  }
  return buffers.blockCache={start,size,position:p,posVersion:version(p),index,idxVersion:version(index),
    world:o.matrixWorld.clone(),boxes,locals,step:chunk,instances:false};
}

// Retained instance transforms are in the renderer's local origin. Build
// these bounds only when the parent table itself is repacked.
export function instanceBlocks(g,draw,table,origin,stride) {
  const count=draw.count;
  const bed=table[27]>=30 && table[27]<=35;
  if(count<24 || count*draw.size<4608 || (!bed && !rigid(table[27]))) return;
  const box=local.setFromBufferAttribute(g.attributes.position);
  if(box.isEmpty()) return;
  // Underwood is stored in spatial order. Keep short runs together even
  // for large rosettes. Sway fits the 10 cm padding and fade only shrinks.
  const step=bed ? 6 : Math.max(1,Math.min(32,Math.ceil(chunk/draw.size)));
  const boxes=[];
  for(let i=0;i<count;i+=step) {
    const b=new Box3();
    for(let j=i;j<Math.min(i+step,count);j++) {
      const k=j*stride;
      for(let d=0;d<3;d++) {
        const x=table[k+d], y=table[k+d+4], z=table[k+d+8], t=table[k+d+12];
        const lo=t+x*(x>=0 ? box.min.x : box.max.x)+y*(y>=0 ? box.min.y : box.max.y)+z*(z>=0 ? box.min.z : box.max.z);
        const hi=t+x*(x>=0 ? box.max.x : box.min.x)+y*(y>=0 ? box.max.y : box.min.y)+z*(z>=0 ? box.max.z : box.min.z);
        b.min.setComponent(d,Math.min(b.min.getComponent(d),lo));
        b.max.setComponent(d,Math.max(b.max.getComponent(d),hi));
      }
    }
    boxes.push(b.translate(origin).expandByScalar(.1));
  }
  return {start:0,size:count,boxes,step,instances:true};
}

function intersects(b,frustum,mirror) {
  const n=mirror?.normal;
  if(n && n.x*(n.x>0 ? b.max.x : b.min.x)+n.z*(n.z>0 ? b.max.z : b.min.z)+mirror.offset<0) return false;
  return frustum.intersectsBox(b);
}

// Two hidden blocks between visible ones are always drawn as a single
// range. Probe the far end of that gap first. On a hit, neither interior
// test could change the draw. On a miss, check both and reuse the miss.
export function visibleRanges(blocks,frustum,mirror,ranges) {
  const {boxes,step,size,start}=blocks;
  const gap=2;
  let length=0, miss=-1;
  for(let i=0;i<boxes.length;i++){
    if(i===miss || !intersects(boxes[i],frustum,mirror)) continue;
    const a=start+i*step;
    if(!length || a>ranges[length-1]+step*gap) {
      ranges[length]=a;
      length+=2;
    }
    while(i>miss && i+gap+1<boxes.length) {
      const probe=i+gap+1;
      if(!intersects(boxes[probe],frustum,mirror)) {
        miss=probe;
        break;
      }
      i=probe;
    }
    ranges[length-1]=Math.min(start+size,start+(i+1)*step);
  }
  return length;
}
