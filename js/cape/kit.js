// All structure transforms stay local. Float32 instance matrices cannot
// hold a thin railing and a 192 km false northing to the same precision.
import * as THREE from 'three';

const box = new THREE.BoxGeometry(), round = new THREE.CylinderGeometry(.5,.5,1,20);
const dome = new THREE.SphereGeometry(.5,20,10), axis = new THREE.Vector3(0,1,0);
const disk = new THREE.CircleGeometry(.5,48);
const steel = new THREE.MeshStandardMaterial({roughness:.72,metalness:.17});
const tmp = new THREE.Object3D(), vec = new THREE.Vector3(), tint = new THREE.Color();
export const iron=0x323d49, zinc=0x9caab5, white=0xebece6, gold=0xf5af24, red=0xe04b35;

export class Kit {
  constructor(parent, solid) {
    this.parent=parent;
    this.solid=solid;
    this.parts=new Map();
    this.lit=new THREE.MeshBasicMaterial({toneMapped:false});
    this.labels=[];
  }
  add(geo,x,y,z,w,h,d,c,rotation=0,light=false) {
    const key=light ? this.lit : geo;
    if(!this.parts.has(key)) this.parts.set(key,[]);
    tmp.position.set(x,y,z);
    tmp.scale.set(w,h,d);
    if(typeof rotation==='number') tmp.rotation.set(0,rotation,0);
    else tmp.quaternion.setFromUnitVectors(axis,rotation);
    tmp.updateMatrix();
    this.parts.get(key).push([tmp.matrix.clone(),c]);
  }
  box(...args) { this.add(box,...args); }
  lamp(x,y,z,w,h,d,c) { this.add(box,x,y,z,w,h,d,c,0,true); }
  tube(x,y,z,r,h,c) { this.add(round,x,y,z,2*r,h,2*r,c); }
  cap(x,y,z,r,h,c) { this.add(dome,x,y,z,2*r,h,2*r,c); }
  disk(x,y,z,d,c) { this.add(disk,x,y,z,d,d,1,c); }
  beam(x,y,z,a,b,d,r,c) {
    vec.set(a-x,b-y,d-z);
    this.add(box,(x+a)/2,(y+b)/2,(z+d)/2,r,vec.length(),r,c,vec.normalize());
  }
  // One atlas and one draw per site, including the night-readable wayfinding.
  sign(x,y,z,w,h,text,bg=0x163955,fg=white,yaw=0) {
    this.labels.push({x,y,z,w,h,text,bg,fg,yaw});
  }
  finish() {
    for(const [geo,list] of this.parts) {
      const lamps=geo===this.lit;
      const mesh=new THREE.InstancedMesh(lamps?box:geo,lamps?this.lit:steel,list.length);
      list.forEach(([m,c],i)=>{ mesh.setMatrixAt(i,m); mesh.setColorAt(i,tint.setHex(c)); });
      mesh.castShadow=!lamps;
      mesh.receiveShadow=!lamps;
      mesh.computeBoundingSphere();
      this.parent.add(mesh);
    }
    this.parts.clear();
    if(!this.labels.length) return;
    const canvas=document.createElement('canvas'), ctx=canvas.getContext('2d');
    const W=512,H=128,rows=Math.ceil(this.labels.length/2);
    canvas.width=W*2; canvas.height=H*rows;
    const pos=[],uv=[],idx=[];
    const css=n=>'#'+n.toString(16).padStart(6,'0');
    this.labels.forEach(({x,y,z,w,h,text,bg,fg,yaw},i)=>{
      const u=W*(i%2),v=H*Math.floor(i/2);
      const width=Array.isArray(text)?104:W;
      if(bg!=null) {
        ctx.fillStyle=css(bg);
        ctx.fillRect(u,v,W,H);
      }
      ctx.strokeStyle=ctx.fillStyle=css(fg);ctx.lineWidth=width===W?4:2;
      if(bg!=null) ctx.strokeRect(u+6,v+6,width-12,H-12);
      ctx.textAlign='center';ctx.textBaseline='middle';
      if(Array.isArray(text)) {
        ctx.save();
        ctx.translate(u+width/2,v);
        ctx.font='bold 20px Arial';
        ctx.fillText(text[0],0,25,84);
        ctx.fillText(text[1],0,45,84);
        ctx.font='bold 62px Arial';
        ctx.fillText(text[2],0,88,84);
        ctx.restore();
      } else {
        ctx.font='bold 82px Arial';
        ctx.fillText(text,u+W/2,v+H*.54,W-42);
      }
      for(const [a,b] of [[0,0],[1,0],[1,1],[0,1]]) {
        pos.push(x+Math.cos(yaw)*w*(a-.5),y+h*(b-.5),z-Math.sin(yaw)*w*(a-.5));
        uv.push((u+2+(width-4)*a)/canvas.width,1-(v+H-2-(H-4)*b)/canvas.height);
      }
      const k=i*4;
      idx.push(k,k+1,k+2,k,k+2,k+3);
    });
    const map=new THREE.CanvasTexture(canvas);
    map.colorSpace=THREE.SRGBColorSpace;
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
    geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    geo.setIndex(idx);
    this.parent.add(new THREE.Mesh(geo,new THREE.MeshBasicMaterial({map,alphaTest:.4})));
    this.labels.length=0;
  }
}
