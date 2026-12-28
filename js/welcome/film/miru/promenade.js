import { avatar, avatars } from '../../../characters/avatars.js';
import { pickGait } from '../../../characters/animset.js';
import { makeHuman } from '../../../characters/human.js';
import { xAt, zAt, yaw } from '../../../miru-ultra/life/walks.js';
import { ease } from '../cut.js';

// The heel strike at t=0 is shared with the last shot on the same paving.
export const woman = { u:195, v:.66, pace:1.53, startleDistance:1.54 };

// Keep the central strip clear for the birds and the dolly. The two
// couples walk in opposite directions, each slightly out of step.
const passers = [
  ['m07', 16, -1.78, -1.37], ['f01', 23, 2.05, 1.16], ['m01', 23.53, 1.24, 1.16],
  ['m03', 5, -5.7, 1.18], ['f03', 9, 6.73, -1.28],
  ['m04', 32, -.86, -1.18], ['f09', 33.27, -1.74, -1.18],
];

export function promenade(root, ground, mobile) {
  const cast = [];
  function add(av, offset, v, speed, phase) {
    const person = makeHuman(av, {}, { near:true, sharp:!mobile && !cast.length, seed:phase });
    const stride = { speed:Math.abs(speed), metres:0 };
    cast.push({person, offset, v, speed, phase, stride});
    person.group.userData.avatar = av.id;
    person.group.rotation.y = yaw(speed, 0);
    root.add(person.group);
  }
  function dispose() {
    for (const {person} of cast.splice(0)) person.dispose();
  }
  let strideLength;
  try {
    const lead = avatar('f08') ?? avatars().find(av => av.sex === 'f' && av.kind === 'adult');
    if (!lead) throw new Error('Missing female pedestrian on Třída Míru');
    add(lead, 0, woman.v, woman.pace, 0);
    // makeHuman has prepared the recorded gait table. The next left
    // heel strike is one full cycle beyond the cut, even on a shorter rig.
    strideLength = pickGait(lead.gaits, woman.pace).stride;
    for (const [id, offset, v, speed] of passers) {
      const av = avatar(id);
      if (av && av !== lead) add(av, offset, v, speed, cast.length * .37 % 1);
    }
  } catch (error) { dispose(); throw error; }

  function sample(t) {
    for (const {person, offset, v, speed, phase, stride} of cast) {
      const u = woman.u + offset + speed*t;
      const x = xAt(u,v), z = zAt(u,v);
      person.group.position.set(x, ground(x,z)+.004, z);
      // The director can sample 0, then -.65, then 0 again. Integrating
      // unsigned deltas would put the other shoe down after a rehearsal.
      // The recorded clip starts on the left foot. Rebase to that mark
      // and let the rig convert signed travel to its own stride length.
      person.state.phase = phase;
      stride.metres = stride.speed * Math.abs(t);
      person.walk(1.6*stride.speed*t, Math.min(1,stride.speed/1.4), 0, stride.speed, t<0, stride);
    }
    // Let the foot solver own the close-up. When the feet have left the
    // frame she glances up to her left, shoulders following the head.
    const {head, chest} = cast[0].person.parts;
    const glance = ease(t,1.52,1.92) * (1-ease(t,2.18,2.89));
    head.rotation.y += .24 * glance;
    head.rotation.x += .19 * ease(t,1.62,2.15) * (1-ease(t,2.46,3.32));
    chest.rotation.y += .063 * ease(t,1.65,2.07) * (1-ease(t,2.28,3));
  }
  return {sample,dispose,strideLength};
}
