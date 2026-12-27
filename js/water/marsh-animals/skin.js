import * as T from 'three';

export function surfaceMap(size,shade) {
  const data=new Uint8Array(size*size*4);
  for(let y=0,k=0;y<size;y++) for(let x=0;x<size;x++) {
    const value=Math.min(255,255*shade(x,y));
    data[k++]=value;data[k++]=value;data[k++]=value;data[k++]=255;
  }
  const map=new T.DataTexture(data,size,size);
  map.wrapS=map.wrapT=T.RepeatWrapping;
  map.generateMipmaps=true;
  map.magFilter=T.LinearFilter;
  map.minFilter=T.LinearMipmapLinearFilter;
  map.needsUpdate=true;
  return map;
}

// Draw a sequence of elliptical cross sections. Measurements and joint
// centres are in mm, +X faces forward. One lit, skinned draw per animal.
export class Skin {
  positions=[];
  colors=[];
  indices=[];
  joints=[];
  weights=[];
  uv=[];
  rig=[];
  joint=0;

  pivot(at,parent=0) {
    this.rig.push({at,parent});
    return this.rig.length;
  }

  hull(rows,paint,sides=12,orient) {
    const point=new T.Vector3(),color=new T.Color();
    for(let i=0;i<rows.length;i++) {
      const [x,y,h,w,z=0]=rows[i],first=this.positions.length/3;
      for(let j=0;j<sides;j++) {
        const a=2*Math.PI*j/sides,c=Math.cos(a),s=Math.sin(a);
        point.set(x,y+c*h,z+s*w);
        orient?.(point);
        const {x:u,y:v,z:d}=point;
        this.positions.push(u*.001,v*.001,d*.001);
        const tint=typeof paint==='function'?paint(i,c,s,j):paint;
        const [hex,k]=Array.isArray(tint)?tint:[tint,1];
        color.setHex(hex).multiplyScalar(k);
        this.colors.push(color.r,color.g,color.b);
        if(this.map) this.uv.push(...this.map(u,v,d));
        if(typeof this.joint==='function') {
          const [a,b,t]=this.joint(u,v,d);
          this.joints.push(a,b,0,0);
          this.weights.push(1-t,t,0,0);
        } else {
          this.joints.push(this.joint,0,0,0);
          this.weights.push(1,0,0,0);
        }
        if(!i) continue;
        const b=first+j,e=first+(j+1)%sides;
        this.indices.push(b-sides,e-sides,b,b,e-sides,e);
      }
    }
  }

  oval(x,y,z,rx,ry,rz,paint,n=10) {
    const rows=[];
    for(let i=0;i<=6;i++) {
      const a=i*Math.PI/6,k=Math.sin(a);
      rows.push([x-rx*Math.cos(a),y,ry*k,rz*k,z]);
    }
    this.hull(rows,paint,n);
  }

  limb(a,b,r,paint,sides=8) {
    const start=new T.Vector3(...a),d=new T.Vector3(...b).sub(start),len=d.length();
    const q=new T.Quaternion().setFromUnitVectors(new T.Vector3(1,0,0),d.normalize());
    this.hull([[-r*.7,0,0,0],[0,0,r*.78,r*.78],[len*.36,0,r,r],
      [len*.89,0,r*.61,r*.61],[len,0,r*.56,r*.56],[len+r*.45,0,0,0]],
    paint,sides,p=>p.applyQuaternion(q).add(start));
  }

  finish(name,radius,roughness) {
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(this.positions,3));
    g.setAttribute('color',new T.Float32BufferAttribute(this.colors,3));
    g.setAttribute('skinIndex',new T.Uint16BufferAttribute(this.joints,4));
    g.setAttribute('skinWeight',new T.Float32BufferAttribute(this.weights,4));
    if(this.uv.length) g.setAttribute('uv',new T.Float32BufferAttribute(this.uv,2));
    g.setIndex(this.indices);
    g.computeVertexNormals();
    const mat=new T.MeshStandardMaterial({vertexColors:true,roughness});
    const mesh=new T.SkinnedMesh(g,mat);
    mesh.name=name;
    mesh.boundingSphere=new T.Sphere(new T.Vector3(),radius);
    mesh.castShadow=mesh.receiveShadow=true;
    const bones=[new T.Bone()];
    mesh.add(bones[0]);
    for(const {at,parent} of this.rig) {
      const bone=new T.Bone();
      bones[parent].add(bone);
      bone.position.fromArray(at);
      if(parent) bone.position.sub(new T.Vector3(...this.rig[parent-1].at));
      bone.position.multiplyScalar(.001);
      bones.push(bone);
    }
    mesh.bind(new T.Skeleton(bones));
    return mesh;
  }
}
