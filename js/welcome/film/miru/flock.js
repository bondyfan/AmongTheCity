import { Color, InstancedMesh, Object3D, Vector3 } from 'three';
import { contactShadow } from '../../../airframes/parts.js';
import { makeBirdMesh, REST_TILT } from '../../../birdmodel.js';
import { SPECIES } from '../../../birdsites.js';
import { xAt, zAt, yaw } from '../../../miru-ultra/life/walks.js';
import { ease } from '../cut.js';
import { woman } from './promenade.js';

// Positions in the avenue frame, signed fan width, forward and climbing
// speeds, reaction time. Keep a slower bird low on the left of the lens.
const spots = [
  [0,     .05, -1.64, 8.20, 2.72, 0],
  [ .29, 1.08,  1.28, 7.75, 1.67, .075],
  [ .68, -.94, -1.01, 5.85, 1.83, .09],
  [1.01,  .18,   .98, 9.12, 3.06, .17],
  [1.48, 1.75,  1.78, 8.59, 2.24, .12],
  [1.69, -.61, -1.70, 7.10, 1.51, .14],
  [2.28,  .60,   .81, 8.11, 2.69, .13],
  [2.47,-1.58, -1.98, 8.92, 2.74, .10],
  [2.98, -.28, -1.00, 8.60, 2.64, .24],
  [3.27, 1.35,  1.41, 7.55, 2.98, .24],
  [3.84,  .22,  1.18, 8.65, 1.48, .18],
  [4.75,-1.60, -1.10, 8.25, 2.68, .11],
];
const pigeon = SPECIES.pigeon;
const gravity = 9.81;

export function flock(root, ground, u0) {
  // The heel passes 1.25 m behind the first pigeon. Alert travels
  // outwards from that contact, with a different hesitation per bird.
  const heelU = u0 - 1.25, heelV = woman.v - .1;
  const strike = (u0 - woman.startleDistance - woman.u) / woman.pace;
  const first = Math.hypot(u0-heelU, spots[0][1]-heelV);
  const rows = spots.map(([offset,v,fan,speed,climb,wait],i) => {
    const u = u0 + offset, y = ground(xAt(u,v), zAt(u,v));
    const delay = strike + .085 + (Math.hypot(u-heelU,v-heelV)-first)/7.6 + wait;
    const seed = (i*.618 + .27) % 1;
    const push = 2.35 + seed*.82;
    return {
      u, v, y, fan, speed, climb, delay, seed, push,
      size:pigeon.size*(.87+.12*seed), turn:4.3+2.6*seed,
      drive:(speed-push)/pigeon.accel, jump:4.12+.55*seed-climb,
      beat:Math.PI*2*pigeon.hz*(1.09-.18*seed),
    };
  });
  const {mesh,kind,flap} = makeBirdMesh(rows.length);
  const patch = contactShadow([[0,-.009,0,.138,.204]]);
  const shade = new InstancedMesh(patch.geometry,patch.material,rows.length);
  shade.name = 'miru-pigeon-contacts';
  shade.frustumCulled = false;
  const pose = new Object3D(), tint = new Color(), focus = new Vector3();
  for (let i=0; i<rows.length; i++) {
    kind.setX(i,1);
    mesh.setColorAt(i,tint.setHex(pigeon.tints[(5+i*3)%pigeon.tints.length]));
  }
  mesh.count = rows.length;
  mesh.castShadow = mesh.receiveShadow = true;
  root.add(mesh, shade);

  function sample(t) {
    focus.set(0,0,0);
    shade.count = 0;
    for (let i=0; i<rows.length; i++) {
      const b = rows[i], cue = t-b.delay, age = Math.max(0,cue);
      // Integrate the launch impulse analytically. Initial acceleration
      // down is g, then lift takes over as the first downstroke finishes.
      const power = Math.exp(-age/b.drive), coast = Math.exp(-age*gravity/b.jump);
      const d = b.speed*age - (b.speed-b.push)*b.drive*(1-power);
      const h = b.climb*age + b.jump*b.jump/gravity*(1-coast);
      const du = b.speed - (b.speed-b.push)*power, dy = b.climb + b.jump*coast;
      // Curve towards either edge and bank back parallel to the street.
      // Use the tangent and lateral acceleration of the actual path.
      const bend = Math.exp(-d/b.turn), slope = b.fan*bend/b.turn;
      const bank = Math.atan(slope*du*du/(b.turn*gravity*Math.hypot(1,slope)));
      const pitch = Math.atan2(dy,du*Math.hypot(1,slope));
      const u = b.u+d, v = b.v+b.fan*(1-bend);
      const x = xAt(u,v), z = zAt(u,v), y = b.y+.005+h;
      focus.x += x;
      focus.y += y + .12;
      focus.z += z;

      // A folded wing with amplitude > .5 uses the city's shared peck
      // clock. Pose the pecks here so a pause or seek keeps the same frame.
      const ready = ease(cue,-.32,-.035);
      const peck = Math.max(0,Math.sin(10*t+b.seed*17))**4 * (1-ready);
      const crouch = ease(cue,-.15,-.045)*(1-ease(cue,-.045,.025));
      const open = ease(cue,-.046,.048);
      const phase = 2.25 + b.beat*(age+.055*(1-Math.exp(-age/.31)));
      const glide = ease(age,1+b.seed,1.2+b.seed)*(1-ease(age,1.35+b.seed,1.52+b.seed));
      const depth = pigeon.amp * open * (1-.34*ease(age,.28,1.24)) * (1-.85*glide);
      const tilt = open*(pitch*.62-.9*REST_TILT) - .55*peck - .13*crouch;
      const heading = yaw(1,slope) + (1-ready)*(b.seed-.5)*4.5;
      pose.position.set(x,y-.009*depth*Math.sin(phase-.65),z);
      pose.rotation.set(tilt,heading,open*bank,'YXZ');
      pose.scale.set(b.size,b.size*(1-.12*crouch),b.size);
      pose.updateMatrix();
      mesh.setMatrixAt(i,pose.matrix);
      flap.setXYZW(i,phase,open,depth,b.seed);

      // One soft contact batch on the pavement until toes leave it.
      if (h < .39) {
        const radius = b.size*(1-ease(h,.02,.39));
        pose.position.set(x,b.y,z);
        pose.rotation.set(0,heading,0);
        pose.scale.set(radius,1,radius);
        pose.updateMatrix();
        shade.setMatrixAt(shade.count++,pose.matrix);
      }
    }
    shade.visible = shade.count > 0;
    if (shade.visible) shade.instanceMatrix.needsUpdate = true;
    flap.needsUpdate = mesh.instanceMatrix.needsUpdate = true;
    return focus.divideScalar(rows.length);
  }
  function dispose() {
    for (const batch of [shade,mesh]) {
      batch.removeFromParent();
      batch.dispose();
      batch.geometry.dispose();
    }
  }
  return {sample,dispose};
}
