import * as THREE from 'three';
import { avatar } from '../characters/avatars.js';
import { buildJoints } from '../bodyjoints.js';
import { SLOT_COUNT, solve, deltasFromJoints } from '../characters/retarget.js';
import { figureMatrices, skinMatrices } from '../characters/skinpose.js';
import { makeFist, applyFist } from '../characters/fist.js';
import { JAW_OPEN } from '../characters/mouth.js';
import { patchPeopleMaterial } from '../peoplemat.js';
import { CAST, raceKit, fitShorts } from './start-kit.js';
import { fallbackFigures } from './start-fallback.js';

const delta=new Float32Array(SLOT_COUNT*4), has=new Uint8Array(SLOT_COUNT);
const hip=[0,0,0], base=new THREE.Matrix4(), matrix=new THREE.Matrix4();
const jaw=new THREE.Quaternion(), turn=new THREE.Quaternion();

// All geometry stays in its own avatar's bind space. Onlookers share the
// hand transform with their fingers. The officials use the full hand rigs
// to hold their props. Each row fits the GPU's byte-sized bone indices.
function actor(av,height,start,official) {
  const group=new THREE.Group(), body=new THREE.Group();
  const {rig}=av, d=rig.dims, k=height/av.height;
  const {J}=buildJoints({...d,k:1,shoulderTopY:d.neckY},group,body);
  const local=new Float32Array(rig.n*4), fig=new Float32Array(rig.n*16), skin=new Float32Array(rig.n*16);
  const indices=[], slot=new Uint8Array(rig.n);
  for (let i=0;i<rig.n;i++) {
    const parent=rig.parent[i];
    if (official || parent<0 || rig.boneSlot[i]>=0 || i===av.jaw) {
      slot[i]=start+indices.length;
      indices.push(i);
    } else slot[i]=slot[parent];
  }
  const fingers=official ? makeFist(rig) : null;
  if (fingers) {
    const wrist=rig.map[start ? 'handL' : 'handR'];
    fingers.bones.forEach((b,i)=>{
      while (b>=0 && b!==wrist) b=rig.parent[b];
      if (b<0) fingers.ang[i]*=.24;
      else if (!start && /Finger1/.test(rig.names[fingers.bones[i]])) fingers.ang[i]*=.6;
    });
  }
  const axis=av.jawAxis && new THREE.Vector3(...av.jawAxis);
  const palms=['handL','handR'].map(name=>{
    const wrist=rig.map[name], knuckles=[];
    for (let b=0;b<rig.n;b++) if (rig.parent[b]===wrist) knuckles.push(b);
    const point=new THREE.Vector3();
    return target=>{
      target.fromArray(fig,wrist*16+12);
      for (const b of knuckles) target.add(point.fromArray(fig,b*16+12));
      return target.multiplyScalar(1/(1+knuckles.length));
    };
  });
  function pose(out) {
    deltasFromJoints(J,delta,has);
    solve(rig,delta,has,local);
    if (axis) {
      const o=av.jaw*4;
      jaw.fromArray(local,o).multiply(turn.setFromAxisAngle(axis,-JAW_OPEN*(J.open || 0))).toArray(local,o);
    }
    if (fingers) applyFist(fingers,local,.76);
    hip[0]=body.position.x;hip[1]=body.position.y-.016;hip[2]=body.position.z;
    figureMatrices(rig,local,hip,av.root,fig);
    skinMatrices(fig,av.inv,rig.n,skin);
    base.compose(group.position,group.quaternion,group.scale);
    if (J.scarf) for(let j=0;j<2;j++) palms[j](J.scarf[j]).applyMatrix4(base);
    for (const i of indices) matrix.fromArray(skin,i*16).premultiply(base).toArray(out,16*slot[i]);
  }
  group.scale.setScalar(k);
  return {av,slot,count:indices.length,pose,J,palms};
}

// Combine the row once, with separate near and distant surfaces using the
// same live palette. The flaggers use the game's interchangeable heads.
function surface(actors,kit,official,far) {
  const parts=[];
  let vertices=0,indexCount=0;
  function part(person,source,tile,first,count) {
    const geo=far ? source.farGeometry : source.geometry;
    const {av,slot}=person;
    const bones=source===av ? slot : source.rig.names.map(name=>{
      const i=av.rig.names.indexOf(name);
      return slot[i<0 ? av.rig.map.head : i];
    });
    parts.push({geo,tile,bones,first:first ?? 0,count:count ?? geo.index.count});
    vertices+=geo.attributes.position.count;
    indexCount+=count ?? geo.index.count;
  }
  actors.forEach((p,i)=>{
    const a=p.av;
    if (official && i) {
      part(p,a,i,...a.ranges.body);
      const h=kit.head.ranges.head[0];
      part(p,kit.head,i,h,kit.head.geometry.index.count-h);
    } else part(p,a,official ? i : kit.cast.indexOf(a));
    if (official) part(p,{geometry:kit.shoes,rig:a.rig},i);
  });
  const result=new THREE.BufferGeometry();
  const idx=vertices<65535 ? new Uint16Array(indexCount) : new Uint32Array(indexCount);
  const P=new Float32Array(vertices*3),N=new Int8Array(vertices*3),UV=new Float32Array(vertices*2);
  const B=new Uint8Array(vertices*4),W=new Uint8Array(vertices*4);
  let v=0,t=0;
  for (const {geo,tile,bones,first,count} of parts) {
    const {position,normal,uv,skinWeight,skinIndex}=geo.attributes;
    P.set(position.array,v*3);
    for (let i=first;i<first+count;i+=3) {
      const a=geo.index.array[i],b=geo.index.array[i+1],c=geo.index.array[i+2];
      if (official && geo===kit.body.geometry &&
        Math.min(position.getY(a),position.getY(b),position.getY(c))<.15) continue;
      idx[t++]=a+v;idx[t++]=b+v;idx[t++]=c+v;
    }
    for (let i=0;i<position.count;i++,v++) {
      const u=uv.getX(i), y=uv.getY(i);
      if (official && geo===kit.body.geometry) fitShorts(P,v,u*1792,y*1280);
      UV[v*2]=official ? (u+tile)/2 : (u+tile%4)/4;
      UV[v*2+1]=official ? y : (y+(tile>>2))/4;
      for(let j=0;j<3;j++) N[v*3+j]=Math.round(127*normal.array[i*3+j]);
      // Round cumulative weights to keep every vertex sum exactly 255.
      let sum=0;
      for(let j=0;j<4;j++) {
        B[v*4+j]=bones[skinIndex.array[i*4+j]];
        const before=Math.round(sum);
        sum+=255*skinWeight.array[i*4+j];
        W[v*4+j]=Math.round(sum)-before;
      }
    }
  }
  for(const [name,data,size] of [['position',P,3],['normal',N,3],['uv',UV,2],['skinIndex',B,4],['skinWeight',W,4]])
    result.setAttribute(name,new THREE.BufferAttribute(data,size,data===W || data===N));
  result.setIndex(new THREE.BufferAttribute(idx.subarray(0,t),1));
  return result;
}

function row(kit,n) {
  const official=n<0,root=new THREE.Group();
  const list=official ? [kit.body,kit.body] : kit.lineup[n];
  let bones=0;
  const actors=list.map((av,i)=>{
    const height=official ? (i ? 1.77 : 1.72) : av.height-.025+.08*Math.sin(13*(i+n*7));
    const a=actor(av,height,bones,official);
    bones+=a.count;
    return a;
  });
  const near=surface(actors,kit,official,false);
  const far=official ? near : surface(actors,kit,false,true);
  const mat=patchPeopleMaterial(new THREE.MeshStandardMaterial({
    map:official ? kit.team : kit.crowd,roughness:.74,alphaTest:.4,envMapIntensity:.35,
  }));
  // The station faces away from the noon sun. Account for the bright apron
  // under the runners without adding a light to the city or the road.
  mat.color.setScalar(official ? 1.3 : 1.16);
  mat.emissiveMap=mat.map;
  mat.emissive.setHex(official ? 0xffd0b8 : 0xb9caff);
  mat.emissiveIntensity=official ? .29 : .13;
  const mesh=new THREE.SkinnedMesh(near,mat);
  const skeleton=new THREE.Skeleton(Array(bones).fill(null));
  skeleton.update=()=>{}; // pose() supplies the same flat skin matrices as human.js
  mesh.bindMode='detached';
  mesh.bind(skeleton,new THREE.Matrix4());
  mesh.boundingSphere=new THREE.Sphere(new THREE.Vector3(0,1,0),22);
  mesh.userData.racePeople=actors.length;
  const people=actors.map(a=>a.J);
  root.add(mesh,...people.map(p=>p.group));
  function detail(close) {
    mesh.geometry=close ? near : far;
    mesh.castShadow=close;
  }
  function update() {
    for(const a of actors) a.pose(skeleton.boneMatrices);
    if (skeleton.boneTexture) skeleton.boneTexture.needsUpdate=true;
  }
  if (official) actors.forEach(({J,palms},i)=>{J.grip=palms[1-i];});
  else people[[4,6,2][n]].scarf=[new THREE.Vector3(),new THREE.Vector3()];
  if (!official) actors.forEach(({J,palms})=>{J.grip=palms[1];});
  return {root,people,detail,update};
}

export function startCast() {
  const present=av=>av?.tile && av.farGeometry;
  const available=[...new Set(CAST.flat().map(avatar).filter(present))];
  if (!available.length || !present(avatar('fp02')) || !present(avatar('f04'))) {
    return {starters:fallbackFigures(2,true),rows:CAST.map((_,n)=>fallbackFigures(10,false,n*13))};
  }
  const lineup=CAST.map((row,n)=>row.map((id,i)=>{
    const av=avatar(id);
    return present(av) ? av : available[(i+7*n)%available.length];
  }));
  const kit=raceKit(lineup);
  return {starters:row(kit,-1),rows:CAST.map((_,i)=>row(kit,i))};
}
