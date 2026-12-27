import * as THREE from 'three';
import { H } from './plan.js';

// One bounded instance buffer per damaged section, sharing its visibility.
// Settled fragments stay until their own repair or recycling. No simulation
// or uploads are needed while the floor is still.
const capacity=640;
const transform=new THREE.Object3D();
const tint=new THREE.Color();

function pool(group){
  const geometry=new THREE.CylinderGeometry(.52,.63,1,3);
  const normals=geometry.attributes.normal,colors=[];
  for(let i=0;i<normals.count;i++){
    const gain=normals.getY(i)>.9?1:.49+.15*normals.getX(i);
    colors.push(gain,gain,gain);
  }
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  const mesh=new THREE.InstancedMesh(geometry,new THREE.MeshBasicMaterial({vertexColors:true}),capacity);
  mesh.name='Střepy a úlomky';
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.count=0;
  mesh.frustumCulled=false;
  group.add(mesh);
  return {mesh,items:[]};
}

function draw(p,dt) {
  const {mesh,items}=p;
  p.moving=false;
  for(let i=0;i<items.length;i++){
    const f=items[i];
    if(f.y>f.floor){
      f.vy-=9.81*dt;
      f.y=Math.max(f.floor,f.y+f.vy*dt);
      f.x+=f.vx*dt;
      f.z+=f.vz*dt;
      f.angle+=f.spin*dt;
      p.moving||=f.y>f.floor;
    }
    const roll=Math.min(1,(f.y-f.floor)*6);
    transform.position.set(f.x,f.y,f.z);
    transform.rotation.set(roll*f.angle,f.angle,roll*f.spin);
    transform.scale.set(f.size,f.thickness,f.depth);
    transform.updateMatrix();
    mesh.setMatrixAt(i,transform.matrix);
    if(p.dirty)mesh.setColorAt(i,tint.setHex(f.color).multiplyScalar(f.gain));
  }
  mesh.count=items.length;
  mesh.instanceMatrix.needsUpdate=true;
  if(p.dirty&&mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
  p.dirty=false;
}

export class Fragments {
  pools=new Map();
  scatter(piece,settled=false,batch=false){
    const {group,boxes,children,kind}=piece;
    let p=this.pools.get(group);
    if(!p)this.pools.set(group,p=pool(group));
    const glass=kind==='glass',shelf=kind==='shelf';
    // Derive the pattern from the stable ID, including on an arrival mid-game.
    let seed=1;
    for(const c of piece.id)seed=Math.imul(seed,31)+c.charCodeAt(0);
    const rand=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
    const count=glass?26:shelf?22:7;
    for(let i=0;i<count;i++){
      const child=children?.[i%children.length];
      const source=child&&!child.broken&&i%3?child:piece;
      const b=source.boxes[Math.floor(rand()*source.boxes.length)];
      const a=(rand()*2-1)*b.w,c=(rand()*2-1)*b.d;
      const size=(.45+rand())*(glass?.105:shelf?.28:.12);
      const thickness=glass?.008:size*.21;
      const base=piece.id.startsWith('street.')||kind==='wall'?Math.max(0,b.y):b.y;
      const floor=Math.floor((base+.01)/H)*H+.043+thickness/2+rand()*.009;
      const x=b.u+a*b.du-c*b.dv,z=-b.v-a*b.dv-c*b.du;
      const y=Math.max(floor,b.y+(b.top-b.y)*rand());
      const vx=rand()*2-1,vz=rand()*2-1,vy=rand()*1.7;
      const spin=rand()*12-6;
      const t=settled?(vy+Math.sqrt(vy*vy+19.62*(y-floor)))/9.81:0;
      p.items.push({piece,x:x+t*vx,y:settled?floor:y,z:z+t*vz,vx,vy,vz,floor,spin,
        angle:rand()*6.28+t*spin,size,thickness,depth:size*(glass?.57:.8),
        color:glass?(i%3?0xbde9f7:0xf0ffff):source.color,gain:.52+rand()*.61});
    }
    if(p.items.length>capacity)p.items.splice(0,p.items.length-capacity);
    p.dirty=true;
    if(!settled&&!batch)draw(p,0);
  }
  clear(piece,batch=false){
    const p=this.pools.get(piece.group);
    if(!p)return;
    p.items=p.items.filter(f=>f.piece!==piece);
    p.dirty=true;
    if(!batch)draw(p,0);
  }
  step(dt){
    for(const p of this.pools.values())if(p.dirty||p.moving)draw(p,dt);
  }
  dispose(){
    for(const {mesh} of this.pools.values()){
      mesh.removeFromParent();
      mesh.geometry.dispose();
      mesh.material.dispose();
      mesh.dispose();
    }
    this.pools.clear();
  }
}
