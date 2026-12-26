import * as THREE from 'three';
import { actor } from './actor.js';
import { contactShadow } from '../../../airframes/parts.js';
import { Batch } from '../../../railfleet/geometry.js';
import { point } from './platform.js';

function suitcase() {
  const b = new Batch();
  b.box(0,.35,0,.4,.6,.26,0xcc5835);
  b.box(0,.35,0,.406,.606,.026,0x522e2a);
  for (const sign of [-1,1]) {
    b.box(.072*sign,.81,0,.016,.32,.016,0xb7bdc1);
    for (const side of [-1,1]) {
      b.box(sign*.16,.034,side*.084,.05,.068,.047,0x181b24);
      for (let i=0;i<3;i++) b.box(sign*(.04+i*.054),.35,side*.13,.018,.49,.014,0xa43f2b);
    }
  }
  b.box(0,.97,0,.17,.036,.034,0x242129);
  const luggage = new THREE.Mesh(b.finish(),new THREE.MeshLambertMaterial({vertexColors:true}));
  luggage.castShadow=luggage.receiveShadow=true;
  luggage.position.set(.46,0,.09);
  return luggage;
}

// Approach over the second passenger's shoulder. He stays on the edge of
// the frame, leaving the windscreens and headlamps clear throughout.
export function travellers(root, ground) {
  const bag = suitcase();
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
    if (!i) group.add(bag);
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
      for (const [i,{u,group,J,sync}] of people.entries()) {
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
        J.chest.rotation.y = .28*turn;
        J.head.rotation.set(.13+.04*Math.sin(t*2+i), .61*turn, -.045);
        J.torso.rotation.z = .019*Math.sin(t*1.6+i);
        sync?.();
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
    },
  };
}
