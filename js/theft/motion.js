import { mirrored, pose } from '../bodymoves.js';
import { contacts, workHandle } from '../car-entry-contact.js';

// Stay in the walk controller so a collision or arrest can interrupt us.
// Both forearms come together at handle level, the working wrist pulses
// independently of the slower shift of weight between bent knees.
const brace = {by:-.105,tx:-.32,ty:-.09,hx:-.27,hy:.14,llx:.28,lrx:.4,kl:-.48,kr:-.58,
  alx:.41,alz:.16,el:.55,arx:.33,arz:-.14,er:.67};
const adjust = {tx:-.37,hy:.18,arx:.42,er:.47,ty:-.04};
const leftBrace = mirrored(brace), leftAdjust = mirrored(adjust);

export function workAtDoor(player, session) {
  const { age, door, car } = session;
  const hand = door.handle, mirror = door.side > 0;
  const c = Math.cos(car.heading), s = Math.sin(car.heading);
  const x = car.x + c*hand.x + s*hand.z, z = car.z + c*hand.z - s*hand.x;
  player.heading = player.mesh.rotation.y = Math.atan2(player.pos.x-x,player.pos.z-z);
  const t = Math.min(1,age*3.5);
  const weight = t*t*(3-2*t);
  const motion = .44 + .26*Math.sin(age*11) + .21*Math.sin(age*6.2) + .08*Math.sin(age*19);
  pose(player._cit.parts,mirror ? leftBrace : brace,weight);
  pose(player._cit.parts,mirror ? leftAdjust : adjust,weight*motion);
  if (player._cit.human) {
    const f = session.frame ??= { j:player._cit.parts, links:contacts(player._cit),
      scale:player.mesh.scale.x, d:door };
    const dx = player.pos.x-car.x, dz = player.pos.z-car.z;
    f.x = dx*c - dz*s;
    f.z = dz*c + dx*s;
    f.y = player.y - (car.y ?? player.y);
    f.yaw = player.heading - car.heading;
    workHandle(f,motion,weight);
  }
  const view = session.view;
  view.x = (x + player.pos.x)*.5;
  view.y = (car.y ?? player.y) + hand.y + .14;
  view.z = (z + player.pos.z)*.5;
  view.yaw = car.heading + door.side*1.04;
}
