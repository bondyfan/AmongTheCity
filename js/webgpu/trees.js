import * as T from 'three';
import { TREE_U } from '../treeshader.js';
import { SP, SPECIES, tagSpecies, tagVariant, groundOf } from '../treeshapes.js';
import { crownScale, MAX_CROWN_SCALE, spraySpecies } from '../tree-lod.js';

// Solid geometry for shadows, GI, winter silhouettes and atlas warm-up.
const models = [];
export function distantTree(bare=false) {
  const key=Number(bare);
  if (models[key]) return models[key];
  const foliage = bare ? [] : [new T.IcosahedronGeometry(1,1)];
  if (bare) {
    // Layer short, rotated skirts. Their lower rims remain dark under the
    // snow so the needles read as branches up to the near-model transition.
    for (let i=0;i<6;i++) {
      const t=i/5, height=.77-.28*t;
      foliage.push(new T.ConeGeometry(1-.69*t,height,8,1,true).toNonIndexed()
        .rotateY(i*1.41).translate(0,-.96+1.47*t+height*.5,0));
    }
  }
  const wood = new T.CylinderGeometry(.036,.065,1,5,1,true).toNonIndexed().translate(0,-.5,0);
  const positions = [], normals = [], colors = [], uv = [];
  for (const part of [...foliage,wood]) {
    const {position:p,normal:n} = part.attributes;
    for (let i=0; i<p.count; i++) {
      const x=p.getX(i), y=p.getY(i), z=p.getZ(i);
      const r=part===wood ? 1 : .98 + .105*Math.sin(x*11+y*7-z*5);
      const skirt=bare && part!==wood;
      const tip=skirt ? part.attributes.uv.getY(i) : 0;
      positions.push(x*r,skirt ? y+(1-tip)*(r-.98)*.7 : y*r,z*r);
      normals.push(n.getX(i),n.getY(i),n.getZ(i));
      const k=part===wood ? 1 : .8+.19*y+.68*(r-.98);
      colors.push(k,k,k);
      uv.push(part===wood?1:0,tip);
    }
    part.dispose();
  }
  if (bare) {
    // All species in a tile share a draw. The vertex stage selects either
    // this woody scaffold or the conifer crown, keeping the trunk for both.
    const limb=(from,to,r,t)=>{
      const axis=to.clone().sub(from);
      const part=new T.CylinderGeometry(t,r,axis.length(),3,1,true).toNonIndexed();
      const rot=new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),axis.normalize());
      part.applyQuaternion(rot).translate(...from.clone().lerp(to,.5).toArray());
      const {position:p,normal:n}=part.attributes;
      for(let i=0;i<p.count;i++){
        positions.push(p.getX(i),p.getY(i),p.getZ(i));
        normals.push(n.getX(i),n.getY(i),n.getZ(i));
        colors.push(1,1,1);
        uv.push(2,0);
      }
      part.dispose();
    };
    limb(new T.Vector3(0,-.33,0),new T.Vector3(.025,.93,.01),.059,.008);
    for(let i=0;i<11;i++) {
      const t=i/11, a=i*2.4, r=.89-.41*t;
      const side=(a,y,s)=>new T.Vector3(Math.cos(a)*s,y,Math.sin(a)*s);
      const start=new T.Vector3(0,-.82+1.32*t,0);
      const fork=side(a,start.y+.25,r*.56);
      limb(start,fork,.034,.022);
      limb(fork,side(a+.14,Math.min(.95,start.y+.58),r),.022,.005);
      limb(fork,side(a-.35,Math.min(1.,start.y+.77),r*.84),.017,.004);
    }
  }
  return models[key]=indexCrown(positions,normals,colors,uv);
}

// Built once per season. Share only bit-identical vertices across adjacent
// faces, preserving normal seams, winter tags and the original draw order.
function indexCrown(positions,normals,colors,uv) {
  const attributes=[['position',positions,3],['normal',normals,3],['color',colors,3],['uv',uv,2]];
  const ids=new Map(), index=[], vertex=new Float32Array(11);
  const bits=new Uint32Array(vertex.buffer);
  for(let i=0;i<positions.length/3;i++) {
    let k=0;
    for (const [,data,size] of attributes)
      for (let j=0;j<size;j++) vertex[k++]=data[i*size+j];
    const key=bits.join();
    let id=ids.get(key);
    if (id===undefined) {
      id=ids.size;
      ids.set(key,id);
      for (const [,data,size] of attributes)
        for (let j=0;j<size;j++) data[id*size+j]=data[i*size+j];
    }
    index.push(id);
  }
  const proxy=new T.BufferGeometry();
  for (const [name,data,size] of attributes) {
    data.length=ids.size*size;
    proxy.setAttribute(name,new T.Float32BufferAttribute(data,size));
  }
  return proxy.setIndex(index);
}

const smooth = T.MathUtils.smoothstep;

// The two bands never overlap. The model and atlas split the MSAA samples.
// Closer in, only the new shoots fade. Keep one threshold for every pass
// in the unused emissive-map flag (negative so it cannot enable emission).
export function treeInstance(out,k,eye,kind=10,bare=false,record=null) {
  const species = tagSpecies(Math.round(out[k+16]*255),Math.round(out[k+18]*255));
  const near = TREE_U.uTreeNear.value;
  const dx = out[k+12]+eye.x-near.x, dz = out[k+14]+eye.z-near.y;
  const scale=crownScale(out,k);
  const distance=Math.hypot(dx,dz);
  if (record && species!==SP.SHRUB) {
    // Inside the blend a move in either direction changes sample coverage,
    // even if the number of instances stays the same.
    const gap=Math.max(0,near.z*scale-distance,distance-near.w*scale);
    record.treeMargin=Math.min(record.treeMargin,gap);
  }
  const d=distance/scale;
  const model=species===SP.SHRUB || d>=near.w ? 0 : 1-smooth(d,near.z,near.w);
  let solid=model;
  if (kind===10 ? model===1 : !model) return false;
  if (kind===13) {
    const band=TREE_U.uTreeSpray.value;
    // In a thicket where the budget cannot cover even a short run-up,
    // keep the lobed crown instead of switching right at the windscreen.
    const leaves=!bare && spraySpecies(species) && d<band.y
      ? (1-smooth(d,band.x,band.y))*smooth(band.y,12,21) : 0;
    if (!leaves) return false;
    solid=1-leaves;
  }
  out[k+23]=-solid;
  out[k+27] = kind;
  if (kind===10) {
    const cell=species*2+tagVariant(Math.round(out[k+17]*255));
    const bounds=TREE_U.uTreeImpCell.value[cell];
    out[k+30]=cell;
    out[k+31]=bounds.x;
    out[k+36]=bounds.y;
    out[k+37]=SPECIES[species]?.tau ?? .05;
    out[k+38]=species===SP.SPRUCE || species===SP.POPLAR ? .6 : 0;
    out[k+28] = SPECIES[species] ? groundOf(species) : 2;
    out[k+29] = !bare ? 0 : (species===SP.SPRUCE || species===SP.PINE || species===SP.PALM ? 1 : 2);
  }
  return true;
}

// Keep a far grove until a tree can enter the blend. The
// triangle inequality bounds the change in distance for the whole grove.
export function groveValid(record,bare=false) {
  if (record.bare!==bare || record.cells!==TREE_U.uTreeImpCell.version || record.atlas!==TREE_U.uTreeImp.value) return false;
  const near=TREE_U.uTreeNear.value;
  const shift=Math.hypot(near.x-record.treeX,near.y-record.treeZ);
  const radius=MAX_CROWN_SCALE*Math.max(Math.abs(near.z-record.treeInner),Math.abs(near.w-record.treeOuter));
  return shift+radius===0 || shift+radius<record.treeMargin;
}

export function packGrove(out,stride,count,origin,record,bare=false) {
  const near=TREE_U.uTreeNear.value;
  record.treeMargin=Infinity;
  let n=0;
  for (let k=0;k<count*stride;k+=stride) {
    if (!treeInstance(out,k,origin,10,bare,record)) continue;
    const to=n++*stride;
    if (k!==to) out.copyWithin(to,k,k+stride);
  }
  Object.assign(record,{bare,cells:TREE_U.uTreeImpCell.version,atlas:TREE_U.uTreeImp.value,treeX:near.x,treeZ:near.y,treeInner:near.z,treeOuter:near.w,treeCount:n});
  return n;
}
