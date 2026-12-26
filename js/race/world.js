import * as THREE from 'three';
import { makeCarMesh } from '../vehicles.js';
import { FINISH, distance } from '../../server-city/races/course.js';
import { playbackRows, poseAt } from './timing.js';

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

function follow(ghost,run,car,ms) {
  const {group,paint,glass}=ghost;
  group.visible=false;
  if (!run || ms>=run.ms) return;
  if (ghost.source!==run.trace) {
    ghost.source=run.trace;
    ghost.rows=playbackRows(run.trace);
  }
  const p=poseAt(ghost.rows,ms);
  const gap=Math.hypot(car.x-p.x,car.z-p.z);
  if (gap<.65 || gap>420) return;
  // Fade through close overtakes so the two cars never obscure the driver.
  const fade=Math.min(1,(gap-.65)/2.5);
  paint.opacity=.32*fade;
  glass.opacity=.45*fade;
  group.visible=true;
  group.position.set(p.x,p.y+.04,p.z);
  group.rotation.y=p.heading;
}

export function raceWorld(scene,world,rival) {
  const finish=gate(), opponent=rival ? ghostCar() : null;
  let personal;
  scene.add(finish);
  if (opponent) scene.add(opponent.group);
  return (car,ms,running,best)=>{
    finish.visible=running && distance(car.x,car.z)<310;
    if (finish.visible) finish.position.set(FINISH.x,world.surfaceY(FINISH.x,FINISH.z).y+.13,FINISH.z);
    if (best && !personal) {
      personal=ghostCar(true);
      scene.add(personal.group);
    }
    if (personal) follow(personal,running && best,car,ms);
    if (opponent) follow(opponent,running && rival.id!==best?.id && rival,car,ms);
  };
}
