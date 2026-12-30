import * as THREE from 'three';
import { BONE } from './bodyshape.js';
import { SLOT } from './characters/skeletonmap.js';
import { garmentRows } from './characters/fabric.js';
import { helmet, vest } from './police-outfit.js';
import { patchPeopleMaterial } from './peoplemat.js';
import { parts } from './police-gear-parts.js';

const worn = new WeakMap(), uniforms = new Map(), fabrics = new WeakMap(), bare = new WeakMap();
let hardware;

// Fit each issued kit in the bind pose, before body.scale and animation.
// The female skull sits further back on the neck. pm03 also has a thicker
// jacket than the short-sleeved pm06 and pm07.
function measurements(body) {
  const av=body.avatar, rig=av?.rig, d=rig?.dims;
  const female=(av?.sex ?? body.arch?.sex)==='f';
  const k=d ? d.shoulderY/1.44 : (body.arch?.h ?? 1.78)/1.78;
  return {
    k, y:d?.shoulderY ?? 1.44*k,
    eye:d ? d.headY+(female ? .091 : .098) : 1.676*k,
    z:d ? (female ? .047 : -.024) : -.009*k,
    front:d ? (female?-.114:av.id==='pm03'?-.167:-.15) : -.131*k,
    back:d ? (female ? .16 : .152) : .113*k,
    width:(female ? .292 : .325)*k,
  };
}

function equipment(body,role,fit) {
  const rig=body.avatar?.rig;
  const head=rig ? rig.slotBone[SLOT.head] : BONE.head;
  const chest=rig ? rig.slotBone[SLOT.chest] : BONE.chest;
  const key=[role,head,chest,...Object.values(fit)].join('/');
  let geometry=uniforms.get(key);
  if (!geometry) {
    const a=parts();
    a.attach(head);
    helmet(a,role,fit);
    a.attach(chest);
    vest(a,role,fit);
    geometry=a.geometry();
    uniforms.set(key,geometry);
  }
  return geometry;
}

// Two uniforms have a cap sewn into the source meshes. Remove the peak
// and covered crown from the index only. Keep the face, jaw and neck on
// their original joints, with the original UVs and complexion.
function uncovered(source,av,fit) {
  if(av && av.id!=='pm03' && av.id!=='pf01') return source;
  if(bare.has(source)) return bare.get(source);
  const g=new THREE.BufferGeometry(), {position:p}=source.attributes;
  for(const [key,attr] of Object.entries(source.attributes)) g.setAttribute(key,attr);
  const indices=[], src=source.index.array;
  const limit=source.userData.nearCount ?? src.length;
  const {eye,z,k}=fit;
  for(let i=0;i<limit;i+=3) {
    let hidden=true;
    for(let j=i;j<i+3;j++){
      const n=src[j], y=(p.getY(n)-eye)/k;
      // Include long triangles joining the brim to the back of the cap.
      // Tuck the tied hair of pf01 inside the shell, above the collar.
      const brim=av?.id==='pm03' && y>.012 && (p.getZ(n)>z+.127*k || Math.abs(p.getX(n))>.107*k ||
        (y>.069 && p.getZ(n)>z+.018*k));
      const knot=av?.id==='pf01' && y>-.219 && p.getZ(n)>z+.101*k && Math.abs(p.getX(n))<.055*k &&
        (y>-.155 || source.attributes.feature.getX(n)>0);
      if(brim || knot) {
        hidden=true;
        break;
      }
      if(y<.027 || (y<.066 && p.getZ(n)>z-.13*k)) hidden=false;
    }
    if(!hidden) indices.push(src[i],src[i+1],src[i+2]);
  }
  if(!av){
    // Procedural citizens share a vertex-coloured mesh between both LODs.
    const mask=new Uint8Array(p.count);
    for(let i=0;i<p.count;i++) if(p.getY(i)>1.51*k) mask[i]=1;
    g.setAttribute('feature',new THREE.BufferAttribute(mask,1));
    g.userData.nearCount=indices.length;
  }
  g.setIndex(indices);
  g.boundingBox=source.boundingBox;
  g.boundingSphere=source.boundingSphere;
  bare.set(source,g);
  source.addEventListener('dispose',()=>g.dispose());
  return g;
}

function uniformMaterial(av,role,fit) {
  const owner=av ?? hardware;
  if(!fabrics.has(owner)) fabrics.set(owner,{});
  const materials=fabrics.get(owner);
  const key=av ? role : role+fit.k;
  if(!materials[key]){
    const m=av ? av.material.clone() : hardware.clone();
    const rows=av ? garmentRows(av) : Array(32).fill(0);
    if(!av) rows.splice(0,4,.915*fit.k,1.51*fit.k,.19*fit.k,.75*fit.k);
    rows[4]=-3;
    rows[5]=+(role==='army');
    m.userData.garment=rows;
    // The full portrait can arrive after a first frame using the crowd tile.
    if(av) m.onBeforeRender=()=>{ m.map=av.material.map; };
    materials[key]=m;
  }
  return materials[key];
}

export function equipOfficer(body, kind) {
  const base = body?.parts?.cluster;
  if (!base?.isSkinnedMesh || !base.skeleton) return;
  const role = kind === 'tank' ? 'army' : kind;
  const old = worn.get(body);
  if (old) {
    if (old.role === role) return;
    old.gear.removeFromParent();
    base.material = old.material;
    base.geometry = old.geometry;
    body.setLod?.(old.lod);
    worn.delete(body);
  }
  if (role !== 'tactical' && role !== 'army') return;

  const fit = measurements(body);
  hardware ??= patchPeopleMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .8 }));
  const gear = new THREE.SkinnedMesh(equipment(body, role, fit), hardware);
  gear.name = 'officer-' + role;
  gear.bindMode = base.bindMode;
  gear.bind(base.skeleton, base.bindMatrix);
  gear.boundingSphere = base.boundingSphere;
  gear.renderOrder = 2;
  gear.receiveShadow = true;
  // The distant crowd mesh has a baked patrol uniform and no sockets for
  // specialist equipment. Keep the rig for the deployed specialists only.
  const force = base.userData.force;
  const lod = force == null ? null : force ? 'far' : 'near';
  worn.set(body, { role, gear, geometry: base.geometry, material: base.material, lod });
  body.setLod?.('near');
  base.geometry = uncovered(base.geometry, body.avatar, fit);
  base.material = uniformMaterial(body.avatar, role, fit);
  base.add(gear);
}
