import * as THREE from 'three';
import { actor } from './actor.js';
import { contactShadow } from '../../../airframes/parts.js';
import { Batch } from '../../../railfleet/geometry.js';
import { point } from './platform.js';

const ease = THREE.MathUtils.smoothstep;

function ticket(material) {
  const b = new Batch();
  b.box(-.055,.028,0,.142,.077,.0018,0xfff3d9);
  for (const face of [-1,1]) {
    b.box(-.055,.056,.001*face,.14,.012,.0006,0x195387);
    b.box(-.111,.02,.001*face,.018,.018,.0006,0x33394c);
    for (let i=0;i<4;i++)
      b.box(-.053,.04-.009*i,.001*face,.071-i*.009,.002,.0006,0x526074);
    for (let i=0;i<7;i++)
      b.box(-.119+.003*i,.037,.001*face,.0016,.009,.0006,0x263346);
  }
  const slip = new THREE.Mesh(b.finish(),material);
  slip.name = 'arrival-ticket';
  slip.receiveShadow = true;
  return slip;
}

function suitcase() {
  const b = new Batch();
  b.box(0,.35,0,.4,.6,.26,0xcc5835);
  b.box(0,.35,0,.406,.606,.026,0x522e2a);
  for (const sign of [-1,1]) {
    b.box(.072*sign,.81,0,.016,.32,.016,0xb7bdc1);
    for (const side of [-1,1]) {
      b.box(sign*.16,.052,side*.084,.05,.04,.047,0x282e38);
      b.disc(sign*.16,.033,side*.111,.066,.066,0x171b23);
      b.disc(sign*.16,.033,side*.113,.027,.027,0x8c939a);
      b.box(sign*.17,.607,side*.116,.063,.071,.036,0x552f28);
      for (let i=0;i<3;i++) b.box(sign*(.04+i*.054),.35,side*.13,.018,.49,.014,0xa43f2b);
    }
  }
  b.box(0,.97,0,.17,.036,.034,0x242129);
  b.box(.072,.882,0,.024,.016,.026,0x512c27);
  b.box(.091,.832,.012,.048,.095,.006,0xffe6bc,.19);
  b.box(.096,.81,.016,.042,.016,.003,0x007994,.19);
  const luggage = new THREE.Mesh(b.finish(),new THREE.MeshLambertMaterial({
    vertexColors:true,side:THREE.DoubleSide,
  }));
  luggage.castShadow=luggage.receiveShadow=true;
  luggage.position.set(.46,0,.09);
  return luggage;
}

// Approach over the second passenger's shoulder. He stays on the edge of
// the frame, leaving the windscreens and headlamps clear throughout.
export function travellers(root, ground) {
  const bag = suitcase();
  const slip = ticket(bag.material);
  const people = [74.6,85.1].map((u,i) => {
    const person = actor(i ? 'm12' : 'f03',101+i,{
      top:i ? 'hoodie' : 'jacket', jacket:i ? 0x375273 : 0xe7b14d,
      bag:i ? 'backpack' : 'shoulder', hat:null, hairStyle:i ? 'crop' : 'pony',
    },i === 1);
    const {group,J} = person;
    const feet = [[-.105,0,-.045,.16,.245],[.105,0,-.045,.16,.245],[0,0,0,.41,.32]];
    if (!i) feet.push([.46,0,.09,.32,.22]);
    const shadow = contactShadow(feet);
    group.add(shadow);
    group.add(i ? slip : bag);
    J.armL.rotation.z = -.13;
    J.armR.rotation.z = .12;
    J.elbowL.rotation.x = i ? .28 : 2.46;
    J.elbowR.rotation.x = .18;
    root.add(group);
    return {u,shadow,...person};
  });
  let placed;
  return {
    sample(track,nose,t) {
      for (const [i,{u,group,J,sync,palm}] of people.entries()) {
        group.visible = !!track;
        if (!track) continue;
        const offset = i ? 4.96 : 4.65;
        const yaw = (i ? .68 : -.25)*track.side;
        if (placed !== track) {
          const [x,,z] = point(u,0,track.at(u)+track.side*offset);
          group.position.set(x,ground(x,z),z);
          group.rotation.y = (track.side>0 ? 0 : Math.PI) - .02 + yaw;
        }
        const turn = -track.side * Math.atan2(nose-2-u,offset)-yaw;
        // The near traveller checks his ticket, then raises his eyes
        // before lowering his hand. Let the far shoulder turn first.
        const check = i ? ease(t,3.54,4.27)-ease(t,4.84,5.51) : 0;
        const glance = i ? ease(t,3.47,4.14)-ease(t,4.69,5.24) : 0;
        const shift = ease(t,5.37+i*.16,6.41);
        const breath = Math.sin(t*1.76+i*2);
        J.chest.rotation.set(.012*breath,.28*turn*(1-.55*glance),0);
        J.head.rotation.set(.12+.026*breath-.59*glance,.64*turn*(1-glance)-.16*glance,-.04+.06*glance);
        J.torso.rotation.set(-.04*check-.047*shift,0,.016*breath-.032*shift);
        J.armL.rotation.x = i ? -.08+.13*shift : .18-.17*shift;
        J.armR.rotation.set(i ? -.08+.64*check : -.28+.13*shift,.18*check,i ? .13-.25*check : .39);
        J.elbowR.rotation.x = i ? .31+1.51*check : .61-.18*shift;
        sync?.(i ? .43 : .31);
        if (i) {
          palm(slip.position);
          slip.rotation.set(-.22-.61*check,.27+.14*check,.19-.12*check);
        }
      }
      placed = track;
    },
    dispose() {
      for (const {dispose,shadow} of people) {
        dispose();
        shadow.geometry.dispose();
      }
      bag.material.dispose();
      bag.geometry.dispose();
      slip.geometry.dispose();
    },
  };
}
