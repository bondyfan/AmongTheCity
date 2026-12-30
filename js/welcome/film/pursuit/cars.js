import { Group, Matrix4, Mesh, Vector3 } from 'three';
import { carShape, dentCar, makeCarMesh } from '../../../vehicles.js';
import { makeContactShadows } from '../../../carpaint.js';
import { setCarState } from '../../../carmesh.js';
import { setCrewRole } from '../../../cardoor.js';
import { LOOK_FLEET } from '../../../carlook.js';
import { czechPatrol } from '../../../patrol-beacons.js';
import { syncPatrolHalo } from '../../../patrol-halo.js';
import { contact, drives, heading, suspension } from './motion.js';

function lightbar(body, kit, index, reduced) {
  const rail = new Mesh(kit.bar,kit.barMat);
  const l = new Mesh(kit.lamp,kit.off), r = new Mesh(kit.lamp,kit.off);
  l.position.set(-kit.x,kit.y,kit.z);
  r.position.set( kit.x,kit.y,kit.z);
  const stripe = new Mesh(kit.livery,kit.liveryMat);
  stripe.name = 'patrol-markings';
  stripe.receiveShadow = rail.castShadow = true;
  body.add(rail,l,r,stripe);
  const bar = { l, r, redLeft: true };
  function flash(t) {
    const phase = (t / (.44 + .012*index) + index*.31) % 1;
    bar.st = reduced ? 0 : phase < .46 ? 1 : phase > .5 && phase < .96 ? 2 : 0;
    l.material = bar.st === 1 ? kit.red : kit.off;
    r.material = bar.st === 2 || reduced ? kit.on : kit.off;
    syncPatrolHalo(bar);
    // The usual observer is at eye level. From overhead the aluminium
    // cover would hide the centre of the glowing lens behind the rail.
    if (bar.st) bar.glow.position.y = kit.y + .063;
  }
  return { flash, rail, stripe };
}

// Prepare both states while the set is covered. Feed the game's crush
// model just the struck shell, its markings and fittings. Never deform a
// pooled hull or enlist these cars in the live vehicle damage system.
function damage(hulls, kit, side, own) {
  const parts = [...hulls,kit.stripe];
  if (!side) parts.push(kit.rail);
  const before = parts.map(m=>m.geometry);
  const copies = before.map(geometry=>new Mesh(geometry,kit.rail.material));
  const panel = { x:0, y:0, z:0, heading:0, len:4.69, mesh:{userData:{hulls:copies}} };
  if (side) dentCar(panel,.91,.66,contact.rear,-1,0,.29,.26);
  else dentCar(panel,.46,.54,-2.26,0,1,.43,.33);
  const after = copies.map((m,i)=>m.geometry === before[i] ? before[i] : own(m.geometry));
  return crushed => {
    const shapes = crushed ? after : before;
    for (let i=0; i<parts.length; i++) parts[i].geometry = shapes[i];
  };
}

function vehicle(stage, floor, own, lights, index, reduced) {
  const patrol = index > 0;
  const kind = patrol ? 'octaviaCombi' : 'bmw';
  const { K } = carShape(kind);
  const { group, wheels } = makeCarMesh(patrol ? 0xb9bec4 : 0xf34a12,kind,patrol ? LOOK_FLEET : 0);
  const { body, lod, hulls, brake } = group.userData;
  const pose = new Group();
  pose.name = patrol ? 'pursuit/patrol-' + index : 'pursuit/getaway';
  // The factory wrapper joins the fleet on 'added'. Mount only its
  // near model and four independent wheels, as in the station bus shot.
  body.remove(lod.far);
  for (const w of wheels) w.layers.set(0);
  pose.add(body,...wheels);
  stage.add(pose);
  if (patrol) setCrewRole({mesh:group},'police');
  const bar = patrol && lightbar(body,lights,index,reduced);
  const crush = (index===1 || index===2) && damage(hulls,bar,index===1,own);
  const drive = drives[index], spring = suspension(drive,K.axle*2);
  const size = new Vector3(K.wid*1.42,1,K.len*1.16);
  const centre = new Vector3(), shadow = new Matrix4();
  function sample(t) {
    const p = drive(t), a = heading(p);
    const x = K.axle*Math.cos(a), z = K.axle*Math.sin(a);
    const front = floor(p.x+x,p.z+z), back = floor(p.x-x,p.z-z);
    const y = .5*(front+back);
    pose.position.set(p.x,y,p.z);
    pose.rotation.set(Math.atan2(front-back,2*K.axle),-Math.PI/2-a,0,'YXZ');
    const [pitch,roll,lift,steer,distance,rear] = spring(t);
    const struck = p.crash != null;
    const bent = struck ? Math.min(1,p.crash*12) : 0;
    body.rotation.set(pitch,0,roll-.021*bent);
    body.position.y = lift - .037*bent;
    for (let i=0; i<wheels.length; i++) {
      const rim = i === (index===1 ? 3 : 1) ? bent : 0;
      wheels[i].rotation.set(-(i<2 ? distance : rear)/K.wheelR,
        (i<2 ? -steer : 0) + .11*rim, .084*rim, 'YXZ');
    }
    brake.visible = p.brake;
    setCarState(group,true,p.brake);
    if (crush) crush(struck);
    if (bar) bar.flash(t);
    return shadow.compose(centre.set(p.x,y+.035,p.z),pose.quaternion,size);
  }
  return { sample, wheels };
}

export function convoy(stage,floor,own,reduced) {
  const kit = czechPatrol(carShape('octaviaCombi').S);
  for (const part of Object.values(kit)) if (part?.dispose) own(part);
  if (kit.liveryMat.map) own(kit.liveryMat.map);
  const cars = drives.map((_,i)=>vehicle(stage,floor,own,kit,i,reduced));
  const shadows = own(makeContactShadows(cars.length));
  own(shadows.geometry);
  own(shadows.material);
  shadows.count = cars.length;
  stage.add(shadows);
  return {
    wheels: cars.map(car=>car.wheels),
    sample(t) {
      for (let i=0; i<cars.length; i++) shadows.setMatrixAt(i,cars[i].sample(t));
      shadows.instanceMatrix.needsUpdate = true;
    },
  };
}
