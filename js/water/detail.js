import * as T from 'three';
import { CHUNK } from '../config.js';

// Split only the existing water triangles within reach of a moving hull.
// Decide per edge, independent of the third corner, to preserve shared edges.
// Decode all nine components, including the packed bank and shelter channels.
export function refineWater(mesh,source,x,z) {
  const {position:p,color,uv1,surf}=source.attributes;
  if(!uv1 || !color || !surf || source.index)return source;
  const scale=mesh.scale.x;
  const origin=mesh.parent?.position;
  const cx=(x-(origin?.x??0)-mesh.position.x)/scale;
  const cz=(z-(origin?.z??0)-mesh.position.z)/scale;
  const s2=scale*scale;
  let points=new Float32Array((p.count+8192)*9), count=p.count;
  const indices=[];
  for(let i=0;i<p.count;i++) {
    const o=9*i;
    points[o]=p.getX(i); points[o+1]=p.getY(i); points[o+2]=p.getZ(i);
    points[o+3]=color.getX(i); points[o+4]=color.getY(i); points[o+5]=color.getZ(i);
    points[o+6]=uv1.getX(i); points[o+7]=uv1.getY(i); points[o+8]=surf.getX(i);
  }
  function score(i,j) {
    const a=9*i,b=9*j;
    const dx=points[a]-points[b],dz=points[a+2]-points[b+2],len=(dx*dx+dz*dz)*s2;
    if(len<.084)return 0;
    const mx=(points[a]+points[b])*.5-cx,mz=(points[a+2]+points[b+2])*.5-cz;
    const d=(mx*mx+mz*mz)*s2;
    return d<256+len*2 && (d<196 || len>.5) ? len : 0;
  }
  function split(i,j,k,depth) {
    const a=score(i,j),b=score(j,k),c=score(k,i);
    if(!(a||b||c)||depth>=18) {indices.push(i,j,k);return;}
    if(b>a && b>=c) {const t=i;i=j;j=k;k=t;}
    else if(c>a && c>b) {const t=k;k=j;j=i;i=t;}
    if(count*9===points.length) {
      const buf=new Float32Array(points.length*2);
      buf.set(points); points=buf;
    }
    const m=count++;
    for(let n=0;n<9;n++)points[9*m+n]=.5*(points[9*i+n]+points[9*j+n]);
    split(i,m,k,depth+1);
    split(m,j,k,depth+1);
  }
  for(let i=0;i<p.count;i+=3)split(i,i+1,i+2,0);
  if(count===p.count)return source;
  // Ground-contact and ray queries cache bounds by position.version.
  // Keep normal BufferAttributes, including a contiguous position array.
  const g=new T.BufferGeometry();
  for(const [key,n,offset] of [['position',3,0],['color',3,3],['uv1',2,6],['surf',1,8]]) {
    const data=new Float32Array(count*n);
    for(let i=0,o=0;i<count;i++)for(let j=0;j<n;j++)data[o++]=points[9*i+offset+j];
    g.setAttribute(key,new T.BufferAttribute(data,n));
  }
  g.setIndex(indices);
  return g;
}

// Chunks can be exchanged by the streamer even without a boat movement.
// The source geometry stays available for restoration, with its GPU buffers
// released while the detailed geometry is in use.
export class LocalDetail {
  constructor(world) {
    this.world=world;
    this.active=new Map();
  }
  update(x,z) {
    const next=new Set();
    if(x!=null && this.world.built) {
      if(this.x==null || Math.hypot(x-this.x,z-this.z)>4) {this.x=x;this.z=z;}
      for(let i=Math.floor((this.x-18)/CHUNK);i<=Math.floor((this.x+18)/CHUNK);i++)
        for(let j=Math.floor((this.z-18)/CHUNK);j<=Math.floor((this.z+18)/CHUNK);j++) {
          const g=this.world.built.get(i+','+j);
          for(const mesh of g?.children??[]) if(mesh.material===this.world.mats.water) next.add(mesh);
        }
    }
    for(const [mesh,rec] of this.active) {
      if(next.has(mesh) && rec.x===this.x && rec.z===this.z)continue;
      if(mesh.geometry!==rec.base) {
        mesh.geometry.dispose();
        mesh.geometry=rec.base;
      }
      this.active.delete(mesh);
    }
    for(const mesh of next) if(!this.active.has(mesh)) {
      const base=mesh.geometry;
      mesh.geometry=refineWater(mesh,base,this.x,this.z);
      if(mesh.geometry!==base)base.dispose();
      this.active.set(mesh,{base,x:this.x,z:this.z});
    }
  }
}
