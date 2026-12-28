import * as THREE from 'three';
import { avatar } from '../../../characters/avatars.js';
import { solve, deltasFromJoints, SLOT_COUNT } from '../../../characters/retarget.js';
import { figureMatrices, skinMatrices } from '../../../characters/skinpose.js';
import { makeFist, applyFist } from '../../../characters/fist.js';
import { bodyDims } from '../../../bodyshape.js';
import { buildJoints } from '../../../bodyjoints.js';
import { BodyMesh } from '../../../bodymesh.js';
import { buildBody } from '../../../bodybuild.js';
import { buildHead } from '../../../bodyhead.js';
import { pickOutfit, seededRnd } from '../../../wardrobe.js';
import { group, ease } from './parts.js';
import { citizenPalm, rightPalm } from '../arrival/hand.js';

// Use only resident surfaces. Keep the rig local to the film so that neither
// pedestrian AI nor the gameplay animation clock advances when seeking.
function skin(av, far, J, own) {
  const { rig } = av;
  const mesh = new THREE.SkinnedMesh(far && av.farGeometry || av.geometry,
    far && av.farMaterial || av.material);
  const skeleton = own(new THREE.Skeleton(Array(rig.n).fill(null)));
  skeleton.update = () => {}; // the pose writes the palette directly
  mesh.bindMode = 'detached';
  mesh.bind(skeleton, new THREE.Matrix4());
  const delta = new Float32Array(SLOT_COUNT*4), has = new Uint8Array(SLOT_COUNT);
  const local = new Float32Array(rig.n*4), fig = new Float32Array(rig.n*16);
  const fingers = far ? null : makeFist(rig);
  const hip = [0,0,0];
  const palm = rightPalm(rig,fig);
  function update(grip) {
    deltasFromJoints(J,delta,has);
    solve(rig,delta,has,local);
    if (fingers) applyFist(fingers,local,grip);
    hip[0] = J.body.position.x;
    hip[1] = J.body.position.y;
    figureMatrices(rig,local,hip,av.root,fig);
    skinMatrices(fig,av.inv,rig.n,skeleton.boneMatrices);
    if (skeleton.boneTexture) skeleton.boneTexture.needsUpdate = true;
  }
  J.body.visible = false;
  return { mesh, update, palm };
}

// Same joint layout if the optional local character pack isn't ready.
function citizen(d, rig, index, own) {
  const look = pickOutfit(d.key, seededRnd(5163+index), {
    jacket:[0x28517a,0xd8853e,0x79394e,0x1d7f79,0x505568][index%5],
    top:index===0 ? 'shirt' : 'jacket', bag:null, hat:null,
  });
  const shape = new BodyMesh();
  shape.scale = d.k;
  buildBody(shape,d,look);
  buildHead(shape,d,look);
  const mesh = new THREE.SkinnedMesh(own(shape.build()),
    own(new THREE.MeshStandardMaterial({ vertexColors:true, roughness:.83 })));
  rig.J.group.updateMatrixWorld(true);
  mesh.bind(own(new THREE.Skeleton(rig.bones)), new THREE.Matrix4());
  return { mesh, update() {}, palm:citizenPalm(rig.J) };
}

// Solve for ankles along a fixed stride. Each foot stays planted for the
// first half-cycle while its hip travels forward. Distance is in metres.
function step(leg, knee, foot, d, phase, move, lift, floor) {
  const swing = phase > .5;
  const u = swing ? 2*phase-1 : 2*phase;
  const forward = .6*(swing ? u-.5-Math.sin(2*Math.PI*u)/Math.PI : .5-u)*move;
  const arc = swing ? Math.sin(Math.PI*u)*move : 0;
  // The supporting foot can still be on the kerb as the other foot
  // clears the higher sill. Sample each ankle on its own side of the gap.
  const down = d.hipY-d.ankleY+lift-.105*arc-(floor ? floor(forward) : 0);
  const reach = Math.max(Math.abs(d.thigh-d.shin)+.001,
    Math.min(d.thigh+d.shin-.001,Math.hypot(forward,down)));
  const bend = Math.PI-Math.acos((d.thigh**2+d.shin**2-reach**2)/(2*d.thigh*d.shin));
  const a = Math.atan2(forward,down)+Math.atan2(d.shin*Math.sin(bend),d.thigh+d.shin*Math.cos(bend));
  leg.rotation.x = a;
  knee.rotation.x = -bend;
  foot.rotation.x = bend-a-.23*arc;
}

export function traveller(parent, id, index, far, own) {
  const root = group(parent,'terminal-'+id), body = group(root,'pelvis');
  const av = avatar(id);
  if (av) root.userData.avatar = id;
  const female = id.startsWith('f');
  const d = av ? { ...av.rig.dims, k:1, shoulderTopY:av.rig.dims.neckY }
    : bodyDims(female ? 'f30' : 'm30', female ? 1.68 : 1.79);
  const rig = buildJoints(d,root,body);
  const { J } = rig;
  const { mesh,update,palm } = av ? skin(av,far,J,own) : citizen(d,rig,index,own);
  mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0,1,0),1.42);
  mesh.castShadow = !far;
  root.add(mesh);
  function walk(t, distance, move, turn, glance, floor) {
    const cycle = distance/1.2 + index*.37;
    const phase = cycle-Math.floor(cycle);
    const swing = move*Math.cos(2*Math.PI*phase);
    const idle = Math.sin(t*1.78+index*3.4);
    body.position.x = -.019*move*Math.sin(2*Math.PI*phase)+.011*idle;
    body.position.y = -.007-.04*move-.018*move*Math.cos(4*Math.PI*phase);
    step(J.legL,J.kneeL,J.footL,d,phase,move,body.position.y,floor);
    step(J.legR,J.kneeR,J.footR,d,(phase+.5)%1,move,body.position.y,floor);
    J.torso.rotation.set(-.055*move, -.086*swing, .012*idle);
    J.chest.rotation.set(.019*idle, .27*turn, 0);
    J.head.rotation.set(glance+.016*idle, .73*turn, -.029*idle);
    J.armL.rotation.set(-.12-.33*swing, 0, -.125);
    J.armR.rotation.set(-.12+.33*swing, 0, .125);
    J.elbowL.rotation.x = .27-.116*swing;
    J.elbowR.rotation.x = .27+.116*swing;
  }
  function sit(t, driver, brake) {
    const doors = ease(2.42,3.26,t)-ease(4.13,4.87,t);
    const brace = driver ? .048 : .11;
    body.position.y = .995-d.hipY;
    J.torso.rotation.x = (driver ? -.07 : .085)-brace*brake;
    J.head.rotation.set(.035*Math.cos(2*t+index)-.045*brake,
      .105*Math.sin(1.37*t+index)-(driver ? .64 : .43)*doors,.02*brake);
    J.legL.rotation.x = J.legR.rotation.x = 1.47;
    J.kneeL.rotation.x = J.kneeR.rotation.x = -1.32;
    J.armL.rotation.x = J.armR.rotation.x = driver ? .69-.05*brake : .29+.09*brake;
    J.elbowL.rotation.x = J.elbowR.rotation.x = driver ? .92+.12*brake : 1.12;
    if (driver) {
      J.armR.rotation.x -= .22*doors;
      J.armR.rotation.z = .28*doors;
      J.elbowR.rotation.x -= .24*doors;
    }
    update(.49);
  }
  return { root, J, walk, sit, update, palm };
}
