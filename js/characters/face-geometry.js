// A face belongs to an instance. Keep the shared avatar, collision mesh,
// animation weights and vertex order unchanged throughout a LOD transition.
import { BufferGeometry, BufferAttribute } from 'three';
import { FACE_COUNT, FRANK_BODY } from './face-code.js';
import { frankWeights, sculptFrank, frankMaterial, incisors } from './frank.js';
import { shapeBody } from './body-geometry.js';
import { fullness, standardSize } from './measurements.js';
import { matchesHGSource } from './hg-figure.js';

const pending = new Map();
const invalid = () => { throw Error('Incompatible face data'); };

export function readFaceBank(data) {
  const view = new DataView(data);
  if (view.getUint32(0) !== 0x48474631) invalid();
  let at = 4;
  function word() {
    at += 2;
    return view.getUint16(at-2,true);
  }
  function words(n) {
    const values = new Uint16Array(n);
    for (let i=0;i<n;i++) values[i]=word();
    return values;
  }
  const bank = [];
  for (let level=0;level<3;level++) {
    const count = word(), check = words(9), fields = [];
    if (!count) invalid();
    for (let k=0;k<FACE_COUNT;k++) {
      const indices = words(word());
      if (!indices.length || indices.some(i=>i>=count)) invalid();
      const move = new Int8Array(data,at,indices.length*3);
      at += move.length;
      fields.push({indices,move});
    }
    const links = words(word()*3);
    for (let i=0;i<links.length;i+=3) {
      if (links[i]+links[i+1]>count || links[i+2]>=count) invalid();
    }
    bank.push({detail:level,count,check,fields,links});
  }
  if (at!==data.byteLength) invalid();
  return bank;
}

export function faceBank(id) {
  if (!/^hg_[a-z]{1,9}$/.test(id)) return Promise.resolve(null);
  if (!pending.has(id)) {
    const job = fetch('/assets/creator/morph/'+id+'.bin',{signal:AbortSignal.timeout?.(12000)})
      .then(r => {
        if (!r.ok) invalid();
        return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
      }).then(readFaceBank).catch(() => {
        pending.delete(id);
        return null;
      });
    pending.set(id,job);
  }
  return pending.get(id);
}

export function matchesFace(g,level) {
  const p = g?.attributes.position;
  if (!level || !p || p.count!==level.count) return false;
  return matchesHGSource(p,(v,i)=>(Math.round(v*16000)&65535)===level.check[i]);
}

// Reorient the smooth authored normals by the change in the skin surface.
// Ignore strips, clothes, eyeballs and UV splits outside the head.
const surfaces = new WeakMap();
function normals(base, result) {
  const {position,normal,feature,uv} = base.attributes;
  let part = surfaces.get(position);
  if (!part) {
    const tri = base.index.array, faces = [], vertices = [];
    for (let i=0;i<position.count;i++) {
      if (feature.getX(i)===1 && uv.getX(i)>.5) vertices.push(i);
    }
    for (let i=0;i<tri.length;i+=3) {
      if (feature.getX(tri[i])===1 && uv.getX(tri[i])>.5) faces.push(tri[i],tri[i+1],tri[i+2]);
    }
    const skin = new BufferGeometry();
    skin.setIndex(new BufferAttribute(new Uint16Array(faces),1));
    skin.setAttribute('position',position);
    skin.computeVertexNormals();
    part = {skin,vertices,original:skin.attributes.normal.array.slice()};
    surfaces.set(position,part);
  }
  const {skin,vertices,original} = part;
  skin.setAttribute('position',result.attributes.position);
  skin.computeVertexNormals();
  skin.setAttribute('position',position);
  const n = skin.attributes.normal.array, dst = result.attributes.normal;
  for (const i of vertices) {
    const j=i*3, nx=normal.getX(i), ny=normal.getY(i), nz=normal.getZ(i);
    const sign = nx*original[j]+ny*original[j+1]+nz*original[j+2]<0 ? -1 : 1;
    const x=nx+sign*(n[j]-original[j]), y=ny+sign*(n[j+1]-original[j+1]), z=nz+sign*(n[j+2]-original[j+2]);
    const length=Math.sqrt(x*x+y*y+z*z) || 1;
    dst.setXYZ(i,x/length,y/length,z/length);
  }
  dst.needsUpdate = true;
}

// The morph bank also drives age in the city, including distant LODs.
function mature(face, delta) {
  const values=face.slice();
  for (const [i,gain] of [[0,-3.2],[1,1.3],[15,-1.7],[19,2.1],[22,-1.5],[24,1.1],
    [25,1.4],[29,-1.6],[40,-1.2],[47,-1.3]]) {
    values[i]=Math.max(-3,Math.min(3,values[i]+gain*delta));
  }
  return values;
}

export function shapeFace(base, level, face, result, preset, ageDelta=0) {
  if (!matchesFace(base,level)) return base;
  const frank=preset==='frank';
  if (frank) face=frankWeights(face);
  if (ageDelta) face=mature(face,ageDelta);
  if (!result) {
    result = new BufferGeometry();
    for (const [k,v] of Object.entries(base.attributes)) {
      result.setAttribute(k,k==='position' || k==='normal' || (frank && k==='color') ? v.clone() : v);
    }
    result.setIndex(base.index);
    result.setDrawRange(base.drawRange.start,base.drawRange.count);
    result.userData = {...base.userData,shaped:true};
  }
  const source = base.attributes.position.array;
  const target = result.attributes.position.array;
  target.set(source);
  if (result.userData.proportioned) {
    result.attributes.normal.array.set(base.attributes.normal.array);
    result.userData.proportioned=false;
  }
  for (let k=0;k<FACE_COUNT;k++) {
    if (!face[k]) continue;
    const {indices,move} = level.fields[k], step = face[k]/60000;
    for (let i=0,j=0;i<indices.length;i++,j+=3) {
      const p=indices[i]*3;
      target[p]+=move[j]*step;
      target[p+1]+=move[j+1]*step;
      target[p+2]+=move[j+2]*step;
    }
  }
  const links = level.links;
  for (let i=0;i<links.length;i+=3) {
    const end=(links[i]+links[i+1])*3, root=links[i+2]*3;
    for (let j=links[i]*3;j<end;j+=3) {
      target[j]+=target[root]-source[root];
      target[j+1]+=target[root+1]-source[root+1];
      target[j+2]+=target[root+2]-source[root+2];
    }
  }
  if (frank) sculptFrank(base,result);
  normals(base,result);
  if (frank && level.detail===0) incisors(base,result,face);
  result.attributes.position.needsUpdate=true;
  return result;
}

// The motion layer can replace skin weights without a change of LOD.
// Work on the actual draw geometry, after its weights have been selected.
export function bindFace(person, values, redraw, preset, proportions, size) {
  const mesh=person.parts.cluster, av=person.avatar, dispose=person.dispose;
  let bank, loading, source, result, dirty=true, closed=false;
  const frank=preset==='frank' && av.id===FRANK_BODY;
  const material=frank && typeof document!=='undefined' ? frankMaterial(person,redraw) : null;
  if (frank) {
    person.preset='frank';
    loading=faceBank(av.id);
    person.faceWait=Promise.all([loading,material?.ready]).then(([data])=>{
      if (!closed) { bank=data; redraw?.(); }
    });
  }
  function release() {
    source?.removeEventListener('dispose',release);
    if (result && result!==source) result.dispose();
    source=result=null;
  }
  mesh.hgFace = (g, camera) => {
    if (!values || closed) return g;
    if (camera) {
      const m=mesh.matrixWorld.elements, eye=camera.position;
      if ((m[12]-eye.x)**2+(m[13]-eye.y)**2+(m[14]-eye.z)**2 > 16**2) {
        if (source) release();
        return g;
      }
    }
    if (!bank) {
      // Rejoin a successful manual retry without retrying every draw.
      if (!loading || (pending.has(av.id) && pending.get(av.id)!==loading)) {
        loading=faceBank(av.id);
        loading.then(data => {
          if (!closed && data) { bank=data; redraw?.(); }
        });
      }
      return g;
    }
    if (source===g && !dirty) return result;
    if (source!==g) {
      release();
      source=g;
      source.addEventListener('dispose',release);
    }
    const level=mesh.geometry.userData.hgLevel;
    const delta=size ? (size.age-standardSize(av.meta).age)/45 : 0;
    result=shapeFace(g,bank[level],values,result===source ? null : result,person.preset,delta);
    if (result!==g) {
      result.userData.ageDelta=delta;
      if (proportions || size) shapeBody(result,av.rig.dims,proportions,fullness(av.meta,size),
        av.meta.sex==='f' ? size : null);
    }
    dirty=false;
    return result;
  };
  person.dispose = () => {
    if (closed) return;
    closed=true;
    material?.release();
    release();
    dispose();
  };
  return (next,body,measurements) => {
    values=next;
    proportions=body;
    size=measurements;
    dirty=true;
    if (!values) release();
  };
}
