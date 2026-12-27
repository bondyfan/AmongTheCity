import { avatar, peopleReady } from '../characters/avatars.js';
import { makeHuman } from '../characters/human.js';

// Group coordinates in the basket. Use only the people already resident
// in the game. A distant observer needs no skeletons or extra atlases.
const seats = [
  ['m12', -.25, -.27, Math.PI, 1.77],
  ['f17', .43, -.29, -.36, 1.62],
  ['f05', -.50, .30, 2.77, 1.59],
  ['m06', .38, .30, -2.94, 1.72],
];

export function board(root) {
  if (!peopleReady() || !seats.every(([id]) => avatar(id))) return null;
  return seats.map(([id, x, z, yaw, height], i) => {
    const person = makeHuman(avatar(id), { height }, { near: true, calm: true, sharp: false, seed: .13 + .21 * i });
    person.group.position.set(x, .13, z);
    person.group.rotation.y = yaw;
    person.group.name = i ? 'Balloon passenger' : 'Balloon pilot';
    root.add(person.group);
    const j = person.parts;
    if (!i) {
      j.armL.rotation.set(2.12, 0, -.09);
      j.elbowL.rotation.x = 1.38;
    } else {
      j.armR.rotation.x = .27;
      j.elbowR.rotation.x = .94;
      j.armL.rotation.x = .19;
      j.elbowL.rotation.x = 1.13;
    }
    return person;
  });
}

export function lookAround(crew, t, fire) {
  for (let i = 0; i < crew.length; i++) {
    const j = crew[i].parts;
    if (!i) crew[i].fist(.46 + fire * .28);
    j.head.rotation.y = .34 * Math.sin(.33 * t + 2.4 * i);
    j.head.rotation.x = i ? -.28 + .11 * Math.sin(.19 * t + i) : .15 + .22 * fire;
  }
}
