import { Box3, Vector3 } from 'three';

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
  if(record && record.start===start && record.size===size && record.position===p &&
     record.posVersion===version(p) && record.index===index && record.idxVersion===version(index) &&
     record.world.equals(o.matrixWorld)) return record;
  // A modified position/index buffer must never inherit the old visibility.
  const boxes=[];
  for(let i=start;i<start+size;i+=chunk) {
    local.makeEmpty();
    const end=Math.min(i+chunk,start+size);
    for(let j=i;j<end;j++)
      local.expandByPoint(point.fromBufferAttribute(p,index ? index.getX(j) : j));
    boxes.push(local.clone().applyMatrix4(o.matrixWorld).expandByScalar(.1));
  }
  return buffers.blockCache={start,size,position:p,posVersion:version(p),index,idxVersion:version(index),
    world:o.matrixWorld.clone(),boxes,step:chunk,instances:false};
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

// Merge small gaps to keep command overhead bounded. Only skip blocks that
// lie entirely outside a plane. The reflected eye also clips at the glass.
export function visibleRanges(blocks,frustum,mirror,ranges) {
  const {boxes,step,size,start}=blocks;
  const n=mirror?.normal;
  let length=0;
  for(let i=0;i<boxes.length;i++){
    const b=boxes[i];
    if(n && n.x*(n.x>0 ? b.max.x : b.min.x)+n.z*(n.z>0 ? b.max.z : b.min.z)+mirror.offset<0) continue;
    if(!frustum.intersectsBox(b)) continue;
    const a=start+i*step, end=Math.min(start+size,a+step);
    if(!length || a>ranges[length-1]+step*2) {
      ranges[length++]=a;
      ranges[length++]=end;
    } else ranges[length-1]=end;
  }
  return length;
}
