// The picker borrows three existing HG cuts. Keep the original head, hair,
// expression rig and pose. Neither the street meshes nor the save are edited.
import { BufferAttribute, BufferGeometry } from 'three';
import { avatar } from './avatars.js';
import { shapeBody } from './body-geometry.js';
import { fullness } from './measurements.js';

const heads = new WeakMap();
export function previewHead(source,av) {
  if (heads.has(source)) return heads.get(source);
  const {feature,position}=source.attributes;
  const neck=av.rig.worldP[13], ix=source.index.array, indices=[];
  for (let k=0;k<ix.length;k+=3) {
    const i=ix[k], f=feature.getX(i);
    if (f===2 || (f===1 && position.getY(i)>neck-.13 && Math.abs(position.getX(i))<.17))
      indices.push(i,ix[k+1],ix[k+2]);
  }
  const head={attributes:source.attributes,index:new BufferAttribute(new ix.constructor(indices),1),
    userData:source.userData,drawRange:{start:0,count:indices.length}};
  heads.set(source,head);
  return head;
}

// Shirt and sleeves end above the wrist. The lower piece includes both
// shoes and, with shorts, the legs. Use the same skin swatch as the city.
function section(source,upper) {
  const {position,feature,uv}=source.attributes;
  const index=source.index.array, ids=[], material=[], triangles=[];
  const remap=new Int32Array(position.count).fill(-1);
  for (let k=0;k<index.length;k+=3) {
    const i=index[k], f=feature.getX(i), y=position.getY(i);
    const arm=Math.abs(position.getX(i))>.175;
    if (upper ? !(f===0 || (f===1 && arm && y>.80)) : !(f===-1 || (f===1 && y<.80))) continue;
    for (let j=k;j<k+3;j++) {
      const v=index[j];
      if (remap[v]<0) {
        remap[v]=ids.length;
        ids.push(v);
        const shoe=y<.20 && uv.getX(v)>=.375 && uv.getX(v)<.5;
        material.push(f===1 && shoe ? -2 : f);
      }
      triangles.push(remap[v]);
    }
  }
  return {ids,material,triangles,source};
}

const cuts=new WeakMap();
function pattern(av) {
  const female=av.sex==='f';
  const tee=female ? avatar('hg_emma') ?? avatar('hg_julie') : avatar('hg_luke') ?? avatar('hg_radim');
  const pants=female ? avatar('hg_kamila') ?? avatar('hg_zoey') : tee;
  if (!tee || !pants) return;
  const lower=pants.selectStreet?.() ?? pants.geometry;
  if (cuts.has(lower)) return cuts.get(lower);
  const pieces=[section(tee.geometry,true),section(lower,false)];
  pieces[0].rig=tee.rig;
  pieces[1].rig=pants.rig;
  cuts.set(lower,pieces);
  return pieces;
}

// Blend joint offsets with the original garment's skin weights in the bind
// pose. A sleeve follows its wearer's elbow even when arm lengths differ.
function fit(pieces,av) {
  const g=new BufferGeometry(), index=[];
  const count=pieces.reduce((n,p)=>n+p.ids.length,0);
  for (const [name,a] of Object.entries(pieces[0].source.attributes)) {
    if (name==='hgRoot') continue;
    g.setAttribute(name,new BufferAttribute(new a.array.constructor(count*a.itemSize),a.itemSize,a.normalized));
  }
  const to=av.rig.worldP, a=g.attributes, p=a.position.array;
  let offset=0;
  for (const {source,ids,material,triangles,rig} of pieces) {
    for (const v of triangles) index.push(offset+v);
    for (const [name,attr] of Object.entries(a)) {
      const input=source.attributes[name].array, n=attr.itemSize;
      let at=offset*n;
      for (const i of ids) for (let j=0;j<n;j++) attr.array[at++]=input[i*n+j];
    }
    a.feature.array.set(material,offset);
    const scale=to[13]/rig.worldP[13];
    for (let i=offset;i<offset+ids.length;i++) {
      for (let j=0;j<3;j++) {
        let v=p[i*3+j]*scale;
        for (let b=i*4;b<i*4+4;b++) {
          const k=a.skinIndex.array[b]*3+j;
          v+=(to[k]-rig.worldP[k]*scale)*a.skinWeight.array[b]/255;
        }
        p[i*3+j]=v;
      }
    }
    if (material.includes(0)) {
      // Draw the relaxed crew neck closer to the wearer's collarbone.
      for (let i=offset;i<offset+ids.length;i++) {
        const k=i*3, t=Math.min(1,Math.max(0,(p[k+1]-to[13]+.08)/.10));
        const collar=t*Math.max(0,1-(p[k]/.19)**2);
        p[k]*=1-.19*collar;
        p[k+1]-=(av.sex==='f' ? .016 : .031)*collar;
        p[k+2]+=(to[14]-p[k+2])*.17*collar;
      }
    } else if (av.sex==='f') {
      // The shorts originally sat under a jacket. Tuck their high waistband
      // inside the tee so it never pokes through the lighter fabric.
      for (let i=offset;i<offset+ids.length;i++) {
        const k=i*3, t=Math.min(1,Math.max(0,(p[k+1]-to[1]+.018)/.060));
        p[k]*=1-.10*t;
        p[k+2]*=1-.21*t;
      }
    }
    offset+=ids.length;
  }
  g.setIndex(index);
  return g;
}

export function previewOutfit(person) {
  const av=person.avatar, pieces=pattern(av);
  if (!pieces) return;
  let base=person.dressed?.base;
  if (base?.pieces!==pieces) {
    base={pieces,geometry:fit(pieces,av)};
  }
  const {size,proportions}=person.preview ?? {};
  if (person.dressed?.base===base && person.dressed.preview===person.preview) return person.dressed.mesh;
  // Slider animation changes only coordinates and normals. Share the
  // index, UVs and weights across frames, without touching the templates.
  const source=base.geometry;
  let mesh=person.dressed?.base===base && person.dressed.mesh;
  if (!mesh) {
    mesh=new BufferGeometry();
    for (const [name,attr] of Object.entries(source.attributes))
      mesh.setAttribute(name,name==='position' || name==='normal' ? attr.clone() : attr);
    mesh.setIndex(source.index);
  } else {
    for (const name of ['position','normal']) {
      mesh.attributes[name].array.set(source.attributes[name].array);
      mesh.attributes[name].needsUpdate=true;
    }
  }
  const mass=fullness(av.meta,size);
  const build=({slim:-.12,regular:0,broad:.26,full:.48})[av.meta.build] ?? 0;
  shapeBody(mesh,av.rig.dims,proportions,proportions && !size ? 0 : mass+build*(1-Math.abs(mass)),
    av.sex==='f' ? size : null);
  person.dressed={mesh,base,preview:person.preview};
  return mesh;
}
