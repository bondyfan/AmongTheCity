import * as THREE from 'three';

// Each panel has its own hard colour edge. The hem trails the leading edge
// and billows in the wake of the pole, including during the downward stroke.
export function racingFlag(person,side,reduced=false) {
  const pole=new THREE.Group();
  pole.name='race-flag';
  person.group.add(pole);
  const rod=new THREE.Mesh(new THREE.CylinderGeometry(.013,.017,1.08,8),
    new THREE.MeshStandardMaterial({color:0x252535,metalness:.4}));
  rod.position.y=.38;
  pole.add(rod);
  const geo=new THREE.BufferGeometry(), colors=[], indices=[], uv=[];
  const dark=new THREE.Color(0x080c1a), light=new THREE.Color(0xffffff);
  for (let j=0;j<5;j++) for (let i=0;i<16;i++) {
    const c=(Math.floor(i/2)+j)%2 ? dark : light;
    const base=uv.length;
    for (const [x,y] of [[0,0],[1,0],[1,1],[0,1]]) {
      colors.push(c.r,c.g,c.b);
      uv.push([(i+x)/16,(j+y)/5]);
    }
    indices.push(base,base+1,base+2,base,base+2,base+3);
  }
  const pos=new THREE.BufferAttribute(new Float32Array(colors.length),3).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position',pos);
  geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geo.setIndex(indices);
  geo.boundingSphere=new THREE.Sphere(new THREE.Vector3(0,.5,0),1.35);
  const cloth=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide,
    color:0xffffff,emissive:0x101222}));
  cloth.castShadow=true;
  pole.add(cloth);
  const arm=side<0 ? person.armL : person.armR;
  const elbow=side<0 ? person.elbowL : person.elbowR;
  const hand=side<0 ? person.handL : person.handR;
  const free=side<0 ? person.armR : person.armL;
  const other=side<0 ? person.elbowR : person.elbowL;
  person.legL.rotation.z=-.11;
  person.legR.rotation.z=.11;
  person.footL.rotation.set(0,.14,.11);
  person.footR.rotation.set(0,-.1,-.11);
  const waveFlag=(time,go)=>{
    if (reduced) time*=.34;
    const swing=Math.sin(6.6*time+side*.6)*(reduced ? .28 : 1);
    const stroke=go<0 ? 0 : Math.min(reduced ? .36 : 1,go/.22)*Math.min(1,Math.max(0,1.3-go)*2);
    const lift=go<0 ? Math.max(0,Math.min(1,(go+1.4)*2)) : 1-stroke;
    const wave=swing*(1-.82*lift);
    arm.rotation.set(1.42+.47*lift+.26*wave-.72*stroke,0,side*(.66+.23*wave));
    elbow.rotation.x=.72+.21*lift-.42*stroke;
    free.rotation.set(.13+lift*.32,0,-side*(.2+.22*lift));
    other.rotation.x=.37+lift*.5;
    person.body.position.x=.022*side*(wave-.45);
    person.torso.rotation.set(-.05-.16*stroke,.08*wave,side*(.042*wave+.07*stroke));
    person.head.rotation.set(.04+.09*lift+.04*wave,.13*side-.12*wave,.04*wave);
    person.open=go<0 ? .8*Math.max(0,1-Math.abs(go%1+.84)*5) : Math.max(0,1-2*go);
    pole.rotation.set(-.08-.78*stroke,.18*wave,-side*(.13+.36*wave+.32*stroke),'ZXY');
    for(let n=0;n<uv.length;n++) {
      const [u,v]=uv[n], phase=14*time-u*8+v*1.6+side;
      pos.setXYZ(n,side*u*.98,.29+v*.62-u*u*(.13+.044*Math.cos(phase)-.2*stroke),
        u*(.115*Math.sin(phase)+.045*Math.sin(phase*1.7)+.22*wave));
    }
    pos.needsUpdate=true;
    geo.computeVertexNormals();
  };
  waveFlag.pole=pole;
  waveFlag.attach=()=>{
    if (person.grip) return person.grip(pole.position);
    pole.position.set(0,-.074,-.014);
    hand.localToWorld(pole.position);
    person.group.worldToLocal(pole.position);
  };
  return waveFlag;
}

// A narrow knitted strip between each pair of raised palms. Keep these
// together in one draw even when the characters change level of detail.
export function scarves(root,rows) {
  const scarves=rows.flatMap(row=>row.people.map(p=>p.scarf).filter(Array.isArray));
  if (!scarves.length) return;
  const geometry=new THREE.BufferGeometry(), colors=[], indices=[];
  const point=new THREE.Vector3(), color=new THREE.Color();
  const segments=16;
  for(let n=0;n<scarves.length;n++) for(let i=0;i<segments;i++) for(let j=0;j<2;j++) {
    const k=colors.length/3, edge=i<2 || i>=segments-2, check=i>=5 && i<=10;
    const c=check ? (i+j)%2 ? 0x111828 : 0xffffff : edge ? 0xffffff : [0x00d7a8,0xe4294a,0x1380ff][n];
    color.setHex(c);
    for(let v=0;v<4;v++) colors.push(color.r,color.g,color.b);
    indices.push(k,k+1,k+2,k,k+2,k+3);
  }
  const pos=new THREE.BufferAttribute(new Float32Array(colors.length),3).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position',pos);
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geometry.setIndex(indices);
  const mesh=new THREE.Mesh(geometry,new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide}));
  mesh.frustumCulled=false;
  root.add(mesh);
  const corners=[[0,0],[1,0],[1,1],[0,1]];
  return time=>{
    let k=0;
    for(const [a,b] of scarves) for(let i=0;i<segments;i++) for(let j=0;j<2;j++) {
      for(const [x,y] of corners) {
        const u=(i+x-2)/12, v=(j+y)/2;
        point.lerpVectors(a,b,u);
        point.y+=.16*(v-.5)-.065*Math.sin(Math.PI*u)-.8*Math.max(0,-u,u-1);
        point.z-=.02+.013*Math.sin(10*u+7*time);
        pos.setXYZ(k++,point.x,point.y,point.z);
      }
    }
    pos.needsUpdate=true;
    geometry.computeVertexNormals();
  };
}
