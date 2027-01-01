import * as THREE from 'three';
import { BACKLIT, dashboardMaterial, finish } from './dashboard-finish.js';

const pad=finish(0x17181c,.86), shell=finish(0x333439,.48), trim=finish(0x595b60,.35,.33);
const titanium=finish(0xb7b2a7,.28,.7), glass=finish(0x080a0e,.17), lens=finish(0x233141,.21,.4);
const green=finish(0x7affaf,.3,0,BACKLIT);
const sides=[-1,1];

// The origin is the centre of the seated phone's front glass in cabin space.
export function phoneAnchor(spec,wx) {
  const side=Math.sign(wx);
  return new THREE.Matrix4().makeRotationY(side*.49)
    .multiply(new THREE.Matrix4().makeRotationX(-.27))
    .setPosition(side*.037,spec.beltY+.052,spec.dashZ+.164);
}

// True corner radii independent of depth, including on the thin glass and rail.
function slab(w,h,r,d) {
  const x=w/2,y=h/2,path=new THREE.Shape();
  path.moveTo(x,y-r);
  path.absarc(x-r,y-r,r,0,Math.PI/2);
  path.absarc(-x+r,y-r,r,Math.PI/2,Math.PI);
  path.absarc(-x+r,-y+r,r,Math.PI,Math.PI*1.5);
  path.absarc(x-r,-y+r,r,Math.PI*1.5,Math.PI*2);
  return new THREE.ExtrudeGeometry(path,{depth:d,bevelEnabled:false,curveSegments:4});
}

// Suction foot, hinge, telescopic arm and wireless charging pad are stationary.
export function phoneHolder(s,wx,parts) {
  const frame=phoneAnchor(s,wx), side=Math.sign(wx);
  const x=-side*.138,y=s.beltY,z=s.dashZ-.048;
  const {put,block}=parts;
  const cylinder=(r,b,h)=>new THREE.CylinderGeometry(r,b,h,24);
  put(cylinder(.045,.048,.009),pad,x,y+.004,z);
  put(cylinder(.038,.044,.014),shell,x,y+.015,z);
  put(cylinder(.035,.035,.005),trim,x,y+.023,z);
  block(shell,.047,.061,.041,x,y+.046,z,.009,.19);
  put(cylinder(.019,.019,.052).rotateZ(Math.PI/2),pad,x,y+.072,z);
  for(const sign of sides)
    put(cylinder(.012,.012,.003).rotateZ(Math.PI/2),trim,x+sign*.027,y+.072,z);
  const start=new THREE.Vector3(x,y+.072,z);
  const end=new THREE.Vector3(0,0,-.045).applyMatrix4(frame);
  const delta=end.clone().sub(start);
  const arm=parts.inFrame(new THREE.Matrix4().lookAt(end,start,new THREE.Vector3(0,1,0)).setPosition(start));
  const length=delta.length();
  arm.block(shell,.034,.027,length*.61,0,0,length*.30,.006);
  arm.block(trim,.036,.03,.008,0,0,length*.60,.003);
  arm.block(pad,.025,.02,length*.43,0,0,length*.795,.005);
  const face=parts.inFrame(frame);
  face.put(new THREE.SphereGeometry(.017,16,10),pad,0,0,-.043);
  face.put(slab(.069,.124,.027,.016),shell,0,.008,-.030);
  face.put(slab(.065,.12,.026,.004),pad,0,.008,-.014);
  face.put(new THREE.TorusGeometry(.016,.0009,5,32),trim,0,.016,-.0098);
  const bolt=new THREE.Shape();
  bolt.moveTo(.002,.013); bolt.lineTo(-.008,-.001); bolt.lineTo(0,-.001);
  bolt.lineTo(-.002,-.013); bolt.lineTo(.008,.002); bolt.lineTo(0,.002);
  face.put(new THREE.ShapeGeometry(bolt),trim,0,.016,-.0095);
  face.block(green,.002,.006,.003,side*.034,-.025,-.017,.001);
  face.block(shell,.043,.039,.006,0,-.064,-.018,.003);
  for(const sign of sides) {
    face.block(shell,.013,.005,.028,sign*.017,-.084,-.006,.002);
    face.block(pad,.013,.006,.005,sign*.017,-.080,.005,.002);
  }
  return frame;
}

function handset({put,block,build}) {
  put(slab(.078,.163,.013,.0076),titanium,0,0,-.009);
  put(slab(.077,.162,.0126,.001),glass,0,0,-.0015);
  put(slab(.076,.161,.012,.001),trim,0,0,-.0098);
  // Side, action and volume keys and a recessed camera control.
  for(const [x,y,h] of [[1,.018,.019],[1,-.047,.014],[-1,.044,.007],[-1,.027,.012],[-1,.011,.012]])
    block(y<0?trim:titanium,.0015,h,.0035,x*.039,y,-.005,.0007);
  put(slab(.039,.039,.009,.003),titanium,.016,.059,-.012);
  for(const [x,y] of [[.024,.069],[.024,.05],[.007,.06]]) {
    put(new THREE.CylinderGeometry(.0085,.0085,.003,20).rotateX(Math.PI/2),glass,x,y,-.013);
    put(new THREE.TorusGeometry(.0085,.0007,4,20),titanium,x,y,-.014);
    put(new THREE.CircleGeometry(.004,16).rotateY(Math.PI),lens,x,y,-.0147);
  }
  return build();
}

function jaw({put,block,build}) {
  block(pad,.032,.016,.008,-.013,0,-.021,.003);
  block(shell,.011,.033,.027,.002,0,-.006,.005);
  block(pad,.004,.029,.017,-.004,0,-.004,.002);
  put(slab(.016,.034,.006,.004),shell,-.001,0,.006);
  put(slab(.013,.031,.005,.001),pad,-.001,0,.010);
  return build();
}

// Share immutable meshes across cars. Only local transforms and the live
// screen material belong to an individual ride.
let hardware, shellGeometry;
export function phoneShell(kit) {
  return shellGeometry ??= handset(kit());
}

export function phoneParts(frame,kit,display) {
  hardware ??= {handset:phoneShell(kit), jaw:jaw(kit()), display:display()};
  return {frame,...hardware};
}

export function fitPhone(root,parts,panel) {
  const phone=new THREE.Mesh(parts.handset,dashboardMaterial);
  phone.name='Navigation phone';
  const display=panel && new THREE.Mesh(parts.display,panel.mesh.material);
  if(display) phone.add(display);
  const holder=new THREE.Group();
  holder.name='Charging cradle';
  holder.matrixAutoUpdate=false;
  holder.matrix.copy(parts.frame);
  const jaws=sides.map(side=>{
    const mesh=new THREE.Mesh(parts.jaw,dashboardMaterial);
    if(side<0) mesh.rotation.z=Math.PI;
    holder.add(mesh);
    return mesh;
  });
  root.add(holder,phone);
  let settled;
  function update(motion,seated=true) {
    if(!motion && settled===seated) return;
    settled=motion ? undefined : seated;
    phone.visible=motion ? motion.visible : seated;
    if(display) display.visible=!motion || motion.time>.63;
    if(motion) {
      phone.position.copy(motion.position);
      phone.quaternion.copy(motion.rotation);
    } else {
      phone.position.setFromMatrixPosition(parts.frame);
      phone.quaternion.setFromRotationMatrix(parts.frame);
    }
    const gap=.045+.017*(1-(motion ? motion.closure : Number(seated)));
    for(let i=0;i<2;i++) jaws[i].position.set(sides[i]*gap,.023,0);
  }
  update(null,false);
  return {phone,jaws,update};
}
