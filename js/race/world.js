import * as THREE from 'three';
import { makeCarMesh } from '../vehicles.js';
import { carBodyData } from '../carbody-data.js';
import { FINISH, distance } from '../../server-city/races/course.js';

function gate() {
  const group=new THREE.Group();
  group.name='dubina-finish';
  const bright=new THREE.MeshBasicMaterial({color:0x55ffb0,toneMapped:false,side:THREE.DoubleSide});
  const ring=new THREE.Mesh(new THREE.RingGeometry(FINISH.radius-.36,FINISH.radius,64),bright);
  ring.rotation.x=-Math.PI/2;
  group.add(ring);
  const post=new THREE.BoxGeometry(.22,5,.22);
  for (const x of [-7,7]) {
    const mesh=new THREE.Mesh(post,bright);
    mesh.position.set(x,2.5,0);
    group.add(mesh);
  }
  const tile=new THREE.BoxGeometry(.7,.7,.14);
  const dark=new THREE.MeshBasicMaterial({color:0x091620});
  for(let i=0;i<20;i++) for(let j=0;j<2;j++) {
    const m=new THREE.Mesh(tile,(i+j)%2 ? bright : dark);
    m.position.set((i-9.5)*.7,4.7+.7*j,0);
    group.add(m);
  }
  group.rotation.y=-.83;
  group.visible=false;
  return group;
}

// Separate render-only object. Never register the ghost with Vehicles, audio,
// seat management or the collision lists. The game car's materials are shared.
function ghostCar(personal=false) {
  const {group}=makeCarMesh(0x2061aa,'octavia');
  group.name=personal?'dubina-personal':'dubina-replay';
  const paint=new THREE.MeshBasicMaterial({color:personal?0xffbe38:0x50e4ff,transparent:true,opacity:.32,depthWrite:false,toneMapped:false});
  const glass=new THREE.MeshBasicMaterial({color:personal?0xbc6514:0x206da1,transparent:true,opacity:.45,depthWrite:false});
  group.traverse(o=>{
    if (!o.isMesh) return;
    o.castShadow=o.receiveShadow=false;
    const tint=m=>m.transparent ? glass : paint;
    o.material=Array.isArray(o.material)?o.material.map(tint):tint(o.material);
  });
  group.visible=false;
  return {group,paint,glass};
}

// A live rival looks like a car until the bodies overlap. Clone each shared
// material once so that fading cannot affect the driver or parked cars.
function liveCar() {
  const {group}=makeCarMesh(0xff5634,'octavia');
  const copies=new Map();
  function copy(material) {
    if (!copies.has(material)) {
      const local=material.clone();
      // Three serializes userData in Material.clone(), stripping the vector
      // methods WebGPU uses to upload the cabin. Only opacity is private.
      local.userData={...material.userData};
      const body=carBodyData.get(material);
      if (body) carBodyData.set(local,body);
      copies.set(material,local);
    }
    return copies.get(material);
  }
  group.name='dubina-live';
  group.traverse(o=>{
    if (!o.isMesh) return;
    o.castShadow=false;
    o.material=Array.isArray(o.material)?o.material.map(copy):copy(o.material);
  });
  let last;
  return {group,fade(amount) {
    if (last===amount) return;
    last=amount;
    for (const [source,m] of copies) {
      m.opacity=source.opacity*amount;
      m.transparent=source.transparent || amount<1;
      m.depthWrite=source.depthWrite && amount===1;
    }
  }};
}

function follow(ghost,p,focus,watched,spectating) {
  const {group,paint,glass}=ghost;
  const gap=Math.hypot(focus.x-p.x,focus.z-p.z);
  const clearance=spectating ? 5 : .65;
  if (!watched && (gap<clearance || gap>420)) return;
  // Fade through close overtakes so the two cars never obscure the driver.
  const fade=watched ? 1.65 : Math.min(1,(gap-clearance)/2.5);
  if (ghost.fade) ghost.fade(watched ? 1 : Math.min(1,(gap-clearance)/4.5));
  else {
    paint.opacity=.32*fade;
    glass.opacity=.45*fade;
  }
  group.visible=true;
  group.position.set(p.x,p.y+.04,p.z);
  group.rotation.y=p.heading;
}

export function raceWorld(scene,world) {
  const finish=gate(), models=new Map();
  scene.add(finish);
  return (focus,active=[],watched=null)=>{
    finish.visible=!!watched || (!!focus && distance(focus.x,focus.z)<310);
    if (finish.visible) finish.position.set(FINISH.x,world.surfaceY(FINISH.x,FINISH.z).y+.13,FINISH.z);
    for (const model of models.values()) model.group.visible=false;
    for (const ghost of active) {
      const key=ghost.live ? 'live' : ghost.personal;
      if (!models.has(key)) {
        const model=ghost.live ? liveCar() : ghostCar(ghost.personal);
        models.set(key,model);
        scene.add(model.group);
      }
      follow(models.get(key),ghost.pose,focus,ghost===watched,!!watched);
    }
  };
}
