import * as T from 'three';

// One small reusable mesh, long axis +X. Ring radii taper to the caudal
// peduncle. The eyes, paired fins and forked tail share the body material.
function fishGeometry() {
  const pos=[],rgb=[],indices=[];
  function vertex(x,y,z,c) {
    rgb.push(...c);
    return pos.push(x,y,z)/3-1;
  }
  function fin(colour,...points) {
    const ids=points.map(([x,y,z])=>vertex(x,y,z,colour));
    for (let j=2;j<ids.length;j++) indices.push(ids[0],ids[j-1],ids[j]);
  }
  const rings=[
    [-.208,.022,.011],[-.153,.036,.021],[-.092,.068,.036],
    [-.009,.087,.047],[.082,.083,.045],[.15,.071,.04],
    [.181,.064,.038],[.225,.046,.026],[.271,.012,.009],[.276,.004,.003],
  ];
  const count=16;
  for (const [j,[x,h,b]] of rings.entries()) {
    for (let i=0;i<count;i++) {
      const t=2*Math.PI*i/count, y=Math.cos(t),z=Math.sin(t);
      const c=y>.7?[.046,.067,.039]:y>.34?[.16,.193,.112]:y<-.5?[.86,.79,.51]:[.56,.52,.294];
      const k=(j===5?.68:1)*(.94+.05*((i+j)%3));
      const n=vertex(x,h*y,b*z,c.map(v=>v*k));
      if (!j) continue;
      const next=i===count-1?n-i:n+1;
      indices.push(n-count,next-count,n,n,next-count,next);
    }
  }
  const bronze=[.235,.108,.028],olive=[.097,.087,.034];
  for (const s of [-1,1]) {
    fin(bronze,[-.18,0,0],[-.206,s*.024,0],[-.322,s*.089,0],[-.297,s*.025,0],[-.269,0,0]);
    fin(bronze,[.132,-.016,s*.041],[.043,-.079,s*.081],[.072,-.02,s*.049]);
    fin(bronze,[-.02,-.066,s*.018],[-.116,-.106,s*.035],[-.071,-.056,s*.018]);
    for (const [r,d,c] of [[.015,.033,[.82,.56,.14]],[.009,.034,[.006,.008,.005]]]) {
      const disk=[];
      for(let j=0;j<10;j++) disk.push([.211+r*Math.cos(.2*Math.PI*j),.018+r*Math.sin(.2*Math.PI*j),s*d]);
      fin(c,...disk);
    }
  }
  fin(olive,[.057,.069,0],[-.018,.133,0],[-.08,.104,0],[-.147,.042,0],[-.062,.062,0]);
  fin(bronze,[-.102,-.043,0],[-.188,-.078,0],[-.159,-.028,0]);
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3).setUsage(T.DynamicDrawUsage));
  g.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
  g.setIndex(indices);
  g.boundingSphere=new T.Sphere(new T.Vector3(),.38);
  return g;
}

export class JumpingFish {
  constructor(scene) {
    const g=fishGeometry();
    this.rest=g.attributes.position.array.slice();
    this.mesh=new T.Mesh(g,new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.25,metalness:.18}));
    this.mesh.name='Pond fish';
    this.mesh.castShadow=this.mesh.receiveShadow=true;
    this.mesh.visible=false;
    scene.add(this.mesh);
  }

  show({x,z,dx,dz,y,vy,scale},t) {
    const body=this.mesh;
    const run=t*1.95;
    const height=y+t*(vy-4.905*t);
    body.visible=true;
    body.scale.setScalar(scale);
    body.position.set(x+run*dx,height,z+run*dz);
    body.rotation.set(.35*Math.sin(10*t),Math.atan2(-dz,dx),Math.atan2(vy-9.81*t,1.95),'YZX');
    // A travelling flex, strongest in the tail. No animation clock
    // independent of the ballistic trajectory or the splash.
    const g=body.geometry,p=g.attributes.position;
    for (let i=0;i<p.count;i++) {
      const x=this.rest[i*3],k=Math.max(0,(.1-x)/.43);
      p.setZ(i,this.rest[i*3+2]+.086*k*k*Math.sin(31*t+9*x));
    }
    p.needsUpdate=true;
    g.computeVertexNormals();
  }
}
