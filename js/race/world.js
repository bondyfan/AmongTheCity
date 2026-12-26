import * as THREE from 'three';
import { makeCarMesh } from '../vehicles.js';
import { FINISH, distance } from '../../server-city/races/course.js';
import { poseAt } from './timing.js';

function gate() {
  const group=new THREE.Group();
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
function ghostCar() {
  const {group}=makeCarMesh(0x2061aa,'octavia');
  group.name='dubina-replay';
  const paint=new THREE.MeshBasicMaterial({color:0x50e4ff,transparent:true,opacity:.32,depthWrite:false,toneMapped:false});
  const glass=new THREE.MeshBasicMaterial({color:0x206da1,transparent:true,opacity:.45,depthWrite:false});
  group.traverse(o=>{
    if (!o.isMesh) return;
    o.castShadow=o.receiveShadow=false;
    const tint=m=>m.transparent ? glass : paint;
    o.material=Array.isArray(o.material)?o.material.map(tint):tint(o.material);
  });
  group.visible=false;
  return group;
}

export function raceWorld(scene,world,rival) {
  const finish=gate(), ghost=rival ? ghostCar() : null;
  scene.add(finish);
  if (ghost) scene.add(ghost);
  return (car,ms,running)=>{
    finish.visible=running && distance(car.x,car.z)<310;
    if (finish.visible) finish.position.set(FINISH.x,world.surfaceY(FINISH.x,FINISH.z).y+.13,FINISH.z);
    if (!ghost) return;
    ghost.visible=running && ms < rival.ms;
    if (!ghost.visible) return;
    const p=poseAt(rival.trace,ms);
    const gap=Math.hypot(car.x-p.x,car.z-p.z);
    ghost.visible=gap>1.5 && gap<420;
    ghost.position.set(p.x,p.y+.04,p.z);
    ghost.rotation.y=p.heading;
  };
}
