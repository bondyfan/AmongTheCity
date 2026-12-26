import * as T from 'three';
import { BEAM_NOSE } from '../poolspot.js';
import { YZ } from './spec.js';

// The front light is bolted to the steering head. Project its actual position
// through fork, chassis and rider scale even before the fleet has been drawn.
export const forkAxis = new T.Vector3(0, YZ.top[1]-YZ.pivot[1], YZ.pivot[0]-YZ.top[0]).normalize();
export const forkPivot = new T.Vector3(0, YZ.pivot[1], -YZ.pivot[0]);
const front = new T.Vector3(0, .963, -.602), rear = new T.Vector3(0, 1.032, .976);
const origin = new T.Vector3(), rotation = new T.Euler(0,0,0,'YXZ');

export function motoBeam(b) {
  if (!b?.lit) return null;
  const lamp = b.headlamp ??= { singleLamp:true };
  origin.copy(front).sub(forkPivot).applyAxisAngle(forkAxis,-b.steer).add(forkPivot)
    .multiplyScalar(b.scale).applyEuler(rotation.set(b.pitch,b.heading,-b.roll));
  lamp.heading = b.heading - b.steer;
  // The shared terrain sampler expects an origin one bumper length behind
  // the lens. Keep the beam on the road through suspension movement.
  lamp.x = b.x + origin.x + BEAM_NOSE * Math.sin(lamp.heading);
  lamp.z = b.z + origin.z + BEAM_NOSE * Math.cos(lamp.heading);
  lamp.y = b.floor;
  lamp.lensY = b.y + origin.y;
  lamp._gp = b.slope;
  return lamp;
}

// Shared, immutable lens materials. Swapping them per slot keeps another
// rider's brake from lighting the whole fleet, including parked machines.
const lens = (r,g,b) => new T.MeshBasicMaterial({ color:new T.Color(r,g,b), toneMapped:false });
const white = lens(2.4,2.55,2.7), red = lens(.23,.001,.002), stop = lens(.95,.004,.002);
const bar = new T.BoxGeometry(1,1,1);
export function attachLamps(body, fork) {
  const head = new T.Mesh(bar, white), tail = new T.Mesh(bar, red);
  head.name = 'MX headlamp';
  tail.name = 'MX tail lamp';
  head.position.copy(front);
  head.scale.set(.172,.054,.017);
  tail.position.copy(rear);
  tail.scale.set(.146,.038,.021);
  fork.add(head);
  body.add(tail);
  return {head,tail};
}

export function lightLenses(slot,b) {
  slot.head.visible = slot.tail.visible = !!b.lit;
  slot.tail.material = b.brake > .05 ? stop : red;
}

export function glowLenses({head,tail},fleet) {
  if (!head.visible) return;
  fleet.lensGlow(head,-1,.29,.42,.45,.5);
  if (tail.material === stop) fleet.lensGlow(tail,1,.26,.29,.001,0);
  else fleet.lensGlow(tail,1,.14,.065,0,0);
}
