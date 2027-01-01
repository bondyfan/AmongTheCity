import * as THREE from 'three';
import { makeArms, linkArm, pose } from './arms.js';
import { seatedBody } from './anatomy.js';
import { Steering } from './steering.js';
import { IgnitionHand } from './ignition.js';
import { Indoor } from './indoor.js';

const shoulder = new THREE.Vector3();

export function indoorSpace(world, player) {
  if (!world?.interiors?.visit || !player) return false;
  const { x, z } = player.pos;
  const plan = world.interiors.modelAt(x, z)?.plan;
  return !!(
    world.clubs?.inside(x, z, player.y) ||
    world.brezuvky?.inside(x, z, player.y) ||
    (plan && player.y >= plan.y0 - 1.6 && player.y < plan.top) ||
    world.stores?.covered(x, z) ||
    world.airport?.covered(x, z) ||
    world.stationPassages?.inside(x, z, player.y)
  );
}

// Entering a building changes the default once. C can override that
// choice for the visit without losing the player's outdoor preference.
export class FootView {
  outside = false;
  inside = false;
  visit = true;

  update(inside) {
    if (inside && !this.inside) this.visit = true;
    this.inside = inside;
    return this.inside ? this.visit : this.outside;
  }

  toggle() {
    if (this.inside) this.visit = !this.visit;
    else this.outside = !this.outside;
  }
}

// Door canopies and trim are visual pieces, so traceImpact cannot see
// them. Lower the chase camera before tracing through an open entrance.
export function underEntrance(house, x, y, z) {
  if (!house || house.fi !== 0) return y;
  const { floor } = house;
  const ceiling = floor.y + Math.min(2.34, floor.h - 0.04) - 0.22;
  if (y <= ceiling) return y;
  for (const e of house.p.block.entrances) {
    const dx = x - e.x,
      dz = z - e.z;
    const depth = dx * e.nx + dz * e.nz;
    if (depth <= -1.1 || Math.abs(dx * e.nz - dz * e.nx) > e.w / 2 + 1.4) continue;
    y = THREE.MathUtils.lerp(y, ceiling, THREE.MathUtils.smoothstep(depth, -1.1, -0.3));
  }
  return y;
}

// A local visual rig. Never parent it to player.mesh: the player is hidden
// by camera layer, and continues to own the combat and network poses.
export class FirstPerson {
  constructor() {
    this.root = new THREE.Group();
    this.root.isFirstPerson = true;
    this.root.name = 'First person arms';
    this.steering = new Steering();
    this.ignition = new IgnitionHand();
    this.indoor = new Indoor();
    this.time = 0;
  }
  step(dt, scene, camera, player, car, seat, onFoot, interiors, combat, foot, travel) {
    const cabin = car?.rotorSpeed !== undefined && seat && !seat.driver ? car._body : car?.mesh?.userData.cabin;
    const parent = cabin ?? (onFoot ? scene : null);
    const root = this.root;
    if (this.ignition.car && (!seat?.driver || !cabin || this.ignition.car !== car)) this.ignition.reset();
    if (root.parent !== parent || this.travel !== travel) {
      this.travel = travel;
      root.removeFromParent();
      this.indoor.reset();
      this.body?.mesh.removeFromParent();
      if (this.rig) for (const arm of this.rig.arms) arm.clearance = 1;
      this.steering.wheel = null;
      root.position.set(0, 0, 0);
      root.quaternion.identity();
      if (parent) parent.add(root);
    }
    if (!parent) return;
    this.time += dt;
    this.rig ??= makeArms(root);
    const gun = !travel && !cabin && foot.arms.gun;
    this.rig.dress(player._cit, gun?.key === 2, gun?.label === 'P12');
    const { arms } = this.rig;
    if (travel) {
      travel.pose(root, arms);
      if (!travel.seated && !travel.boat) {
        this.body?.mesh.removeFromParent();
        return;
      }
      seat = travel.eye;
    } else if (!cabin) {
      this.indoor.step(root, arms, dt, this.time, player, camera, interiors, combat, foot.arms);
      return;
    }
    this.body ??= seatedBody();
    if (!this.body.mesh.parent) root.add(this.body.mesh);
    this.body.fit(seat, player._cit);
    if (travel?.boat) return;
    if (seat.driver) {
      const action = player.driverAction?.car === car ? player.driverAction : null;
      const grip = this.ignition.weight && !action?.weight ? this.ignition : action;
      this.steering.step(arms, cabin.userData.steering, seat, dt, this.time, grip);
    } else {
      // A passenger's hands rest on their own lap, even when looking left.
      for (const arm of arms) {
        const { hand, side } = arm;
        pose(arm, 0.16);
        hand.position.set(seat.x + side * 0.115, seat.y - 0.431 + 0.004 * Math.sin(this.time * 2), seat.z - 0.31);
        hand.rotation.set(-0.18, side * 0.56, side * 1.22, 'YXZ');
        const action=player.driverAction;
        if (action?.passenger && action.car===car && action.side===side && action.raise) {
          action.transfer(hand.position,hand.quaternion);
          hand.morphTargetInfluences[3]=action.trigger;
        }
        shoulder.set(seat.x + side * 0.18, seat.y - 0.22, seat.z + 0.035);
        linkArm(arm, shoulder);
      }
    }
  }
}
