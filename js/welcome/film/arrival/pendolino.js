import * as THREE from 'three';
import { fleetCoach } from '../../../railfleet/model.js';
import { consist } from '../../../railfleet/fleet.js';
import { makePoses } from '../../../poses.js';
import { actor } from './actor.js';
import { contactShadow, Parts } from '../../../airframes/parts.js';
import { preparedCar } from './train/asset.js';
import { fitCar } from './train/coach.js';

// Warm falloff around both bulbs. Use vertex alpha so both renderers can
// show it on the low preset, even with no bloom or shadow maps.
function lamps(cab) {
  const lights = new Parts(), rgba = [];
  for (const side of [-1,1]) lights.patch(0xffffff,20,6,(u,r)=>{
    const a = 2*Math.PI*u, y = .33*r*Math.sin(a);
    rgba.push(1,.79,.53,.74*(1-r)**4);
    return [cab.spec.front-.394-y, 1.521+y, .749*side+.38*r*Math.cos(a)];
  });
  const mesh = lights.mesh('arrival-lights','glow');
  mesh.geometry.setAttribute('color',new THREE.Float32BufferAttribute(rgba,4));
  mesh.material = new THREE.MeshBasicMaterial({transparent:true, vertexColors:true,
    depthWrite:false, side:THREE.DoubleSide, blending:THREE.AdditiveBlending});
  mesh.material.forceSinglePass = true;
  cab.model.add(mesh);
  return mesh;
}

// Seat centre and cushion height in railfleet/cab.js, +x forward.
function driver(cab) {
  const person = actor('m08',107,{
    top:'shirt', jacket:0x93afc9, hat:null, bag:null, hairStyle:'crop',
  });
  const {group,J,hipY} = person;
  makePoses(J,{stoop:0,hunch:0,headUp:0,reset(){}}).sitPose(1,0);
  J.armL.rotation.x = .68;
  J.armR.rotation.x = .76;
  group.name = 'strojvedoucí';
  group.position.set(cab.spec.front - 3.82,2.01-hipY,.42);
  group.rotation.y = -Math.PI/2;
  cab.model.add(group);
  return person;
}

export function pendolino(root) {
  const train = new THREE.Group();
  train.name = 'arrival-pendolino';
  let offset = 0;
  const cars = consist('pendolino').map((spec,i,set) => {
    const coach = fleetCoach(spec, 'Bohumín', i === 0, i === set.length-1);
    // Keep a constant silhouette across the cut. Only the nose needs its
    // detailed cab, running gear, lettering, glazing and saloon.
    if (i === 0) coach.lod(0);
    const centre = offset + spec.front - spec.mid;
    offset += spec.pitch;
    train.add(coach.group);
    return {coach, centre};
  });
  const cab = cars[0].coach;
  const person = driver(cab), lights = lamps(cab);
  // The WebGPU colour pass also draws the fleet's solid shadow proxy.
  // Cast from the actual body instead so it can't fill the windows.
  cab.model.getObjectByName('shadow').visible = false;
  cab.model.getObjectByName('shell').castShadow = true;
  let release, locked = false, disposed = false;
  function prepare(after) {
    if (locked) return;
    const source = preparedCar();
    // The camera is still above the square until 3.30. Freeze the choice
    // at the platform cut, even on a slow connection or a backwards seek.
    locked = !!source || after >= 3.30 - 6.32;
    if (source) release = fitCar(cab, lights, source);
  }
  prepare(-Infinity);
  const shade = contactShadow([
    [0,0,-8,2.24,8], [0,0,3,2.32,12], [0,0,-1,2.16,12],
    [0,0,-9.5,1.82,3.8], [0,0,9.5,1.82,3.8],
  ]);
  cab.group.add(shade);
  root.add(train);
  return {
    train,
    place(rail, nose, after, reduced, brake = 0, side = 1) {
      if (disposed) return;
      prepare(after);
      const settle = reduced || after <= 0 ? 0 : Math.exp(-7*after) * Math.sin(14*after);
      const load = reduced ? 0 : brake-.68*settle;
      for (const {coach, centre} of cars) {
        const {group, body, spec} = coach;
        const [x,y,z] = rail(nose - centre + spec.bogie);
        const [a,b,c] = rail(nose - centre - spec.bogie);
        group.position.set((x+a)/2, (y+b)/2, (z+c)/2);
        group.rotation.set(Math.atan2(y-b, 2*spec.bogie), Math.atan2(a-x, c-z), 0, 'YXZ');
        // Front end dips under brake load. Keep the two bogies within
        // a centimetre of the sampled rail while the springs unload.
        body.rotation.x = -.00092*load;
      }
      // Check the platform mirror just before the stop. Cab +Z faces
      // the south platform. The driver's local forward axis is -Z.
      const mirror = THREE.MathUtils.smoothstep(after,-.74,.19);
      person.J.torso.rotation.x = -.125-.045*load;
      person.J.head.rotation.set(.135+.022*load,-.41*side*mirror,.018*side*mirror);
      person.J.armR.rotation.x = .69+.07*load;
      person.J.elbowR.rotation.x = 1.05-.11*load;
      cab.doors(1-.055*THREE.MathUtils.smoothstep(after,.12,.43),side);
      person.sync?.();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      root.remove(train);
      release?.();
      person.dispose();
      shade.geometry.dispose();
      lights.geometry.dispose();
      lights.material.dispose();
      // The fleet owns its cached materials and geometry. Only release the
      // reference-counted destination boards of these particular coaches.
      for (const {coach} of cars) coach.dispose();
    },
  };
}
