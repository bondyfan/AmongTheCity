import * as T from 'three';

// Two narrow crests, sampled on the actual water triangles. Keep them
// relative to the animal so millimetre details survive distant map origins.
export function ripples(ring) {
  const steps=ring?64:28;
  const g=new T.BufferGeometry(),indices=[];
  const p=new T.BufferAttribute(new Float32Array(2*(steps+1)*2*3),3).setUsage(T.DynamicDrawUsage);
  g.setAttribute('position',p);
  for(let i=0;i<2*(steps+1);i++) {
    if(i%(steps+1)===steps) continue;
    const k=2*i;
    indices.push(k,k+1,k+2,k+1,k+3,k+2);
  }
  g.setIndex(indices);
  g.boundingSphere=new T.Sphere(new T.Vector3(),1);
  const mesh=new T.Mesh(g,new T.MeshStandardMaterial({color:0xb8c9bc,transparent:true,
    roughness:.24,depthWrite:false,side:T.DoubleSide}));
  mesh.name='Marsh ripples';
  mesh.visible=false;
  mesh.receiveShadow=true;
  return mesh;
}

export function trace(mesh,marsh,origin,age,yaw=null,strength=1) {
  const ring=yaw===null;
  mesh.visible=strength>.03 && (!ring || (age>=0 && age<.87));
  if(!mesh.visible) return;
  const g=mesh.geometry,p=g.attributes.position;
  const c=Math.cos(yaw),s=Math.sin(yaw);
  mesh.position.copy(origin);
  const steps=p.count/4-1;
  mesh.material.opacity=ring?.31*(1-age/.87):.17*strength;
  for(let row=0,i=0;row<2;row++) {
    for(let j=0;j<=steps;j++) {
      const u=j/steps,t=u*2*Math.PI;
      const r=Math.max(0,.041+.35*age-.074*row+.003*Math.cos(5*t+age));
      const pulse=.5+.5*Math.sin(25*u-8*age+row);
      const x=ring?r*Math.cos(t):.126-.76*u;
      const z=ring?r*Math.sin(t):(row?1:-1)*(.064+.28*Math.sqrt(u)+.016*pulse)+.11*u*u;
      const dx=c*x+s*z,dz=c*z-s*x;
      const water=marsh.at(origin.x+dx,origin.z+dz);
      const width=ring?Math.min(r*.16,.002+.0013*Math.sin(7*t+age)):(.001+.008*pulse)*Math.sin(Math.PI*u);
      const w=water?.depth>.017?width:0;
      const y=(water?.water??origin.y)-origin.y+.004;
      const a=ring?t:Math.PI*.5-yaw;
      const ex=w*Math.cos(a),ez=w*Math.sin(a);
      p.setXYZ(i++,dx-ex,y,dz-ez);
      p.setXYZ(i++,dx+ex,y+.002,dz+ez);
    }
  }
  p.needsUpdate=true;
  g.computeVertexNormals();
}
