import * as THREE from 'three';
import { doorContact, shopping } from './contact.js';
import { makeGun, animateGun } from '../handguns.js';
import { tuckGun } from '../cover-pose.js';
import { linkArm, pose } from './arms.js';
import { makeViewPistol } from './pistol.js';
import { pistolPose } from './pistol-hands.js';
import { guardPose, swingTime } from '../fightmoves.js';

const { smoothstep, clamp, lerp } = THREE.MathUtils;
const ray = new THREE.Vector3(),
  shoulder = new THREE.Vector3(),
  tip = new THREE.Vector3();
const offset = new THREE.Vector3();

function clearance(interiors, camera, point, pad) {
  ray.copy(point).applyQuaternion(camera.quaternion);
  const length = ray.length();
  const hit = interiors.traceImpact(camera.position, ray.normalize(), length + pad);
  return hit ? clamp((hit.distance - pad) / length, 0, 1) : 1;
}

// Clip time is the same clock used for damage, interruption and combo cuts.
// A kick keeps the hands in guard. Only the striking arm follows the arc.
export function extension(combat, side) {
  const move = combat._move;
  if (!combat.move || move.isKick || (move.hand === 'L' ? -1 : 1) !== side) return 0;
  const t = swingTime(combat) * move.speed;
  return smoothstep(t, 0.032, move.open) * (1 - smoothstep(t, move.open + 0.058, move.chain));
}

function bare(arm, state, combat, interiors, camera) {
  const { side, hand, size } = arm;
  const { walk, guard, block, breath, stride } = state;
  const swing = side * stride * walk;
  const relax = 1 - guard,
    idle = side * state.breath * relax;
  const hit = extension(combat, side);
  const hook = combat.move === 'hook' && side > 0;
  const arc = hook ? Math.sin(Math.PI * hit) : 0;
  const house = interiors.visit.house,
    response = house?.response;
  const t = side === 1 && !response?.remote && !combat.stance ? response?.t : null;
  const knock = t != null && t < 0.61 ? smoothstep(t, 0, 0.1) * (1 - smoothstep(t, 0.4, 0.61)) : 0;
  const rap = knock ? knock * (0.5 + 0.5 * Math.cos((t * 2 * Math.PI) / 0.163)) : 0;
  const lead = side < 0 ? 0.032 : 0;
  const brace = Math.max(guard, hit, knock);
  const run = state.run * (1 - brace);
  const drive = run * (0.5 + 0.5 * swing);
  const x = lerp(0.204, 0.143, brace) - block * 0.055;
  const hurt = combat.now - combat._hurtAt;
  const flinch = hurt >= 0 && hurt < .28 ? Math.sin(Math.PI * hurt / .28) : 0;
  const y = lerp(-0.233, -0.133 + lead, brace) + block * 0.085 - flinch * .051;
  const z = lerp(-0.393, -0.319 - lead, brace) + block * (0.034 + .46 * guardPose(combat.now - combat._blockedAt));
  const reach = hit * (hook ? 0.257 : 0.355) + knock * 0.16 + rap * 0.11;
  hand.position.set(
    side * (x - drive * 0.064 + 0.013 * swing + 0.105 * arc - hit * (hook ? 0.184 : 0.13)) + state.sway * (1 - hit),
    y + breath + swing * 0.019 + drive * 0.094 + hit * 0.082 + knock * 0.102 + idle + state.lift * relax,
    z - swing * (0.058 + run * 0.046) - reach + side * 0.012 * relax,
  );
  hand.rotation.set(
    0.09 + brace * 0.68 + block * 0.29 - hit * 0.61 + knock * 0.24 + 0.09 * swing + drive * 0.47,
    side * (0.24 - 0.36 * brace + hit * (hook ? 1.12 : 0.41) + knock * 0.33),
    side * (1.34 - brace * 0.44 + hit * 0.52 + block * 0.03 + idle * 11 - 0.5 * run),
    'YXZ',
  );
  pose(arm, Math.max(brace, 0.11 + 0.12 * walk + 0.46 * run + 0.035 * swing + idle * 10));
  const stores = interiors.world?.stores;
  if (!combat.stance && !knock) {
    const entry=house ?? interiors.visit.front;
    if (side > 0 && state.door && entry) doorContact(arm, state.door, entry, camera);
    else if (stores?.here) shopping(arm, stores, camera);
  }
  // Retract at near walls, door leaves and furniture. The hand stays
  // depth tested, so a barely open door can still occlude the fingertips.
  const pad = lerp(0.066, 0.026, brace);
  const k = clearance(interiors, camera, hand.position, pad);
  arm.clearance = Math.min(k, (arm.clearance ?? 1) + state.dt * 5);
  hand.position.multiplyScalar(arm.clearance);
  hand.position.y -= 0.056 * (1 - arm.clearance) * (1 - hit);
  shoulder.set(side * 0.185 * size, -0.205, 0.04 - hit * 0.11);
  linkArm(arm, shoulder, arc * 0.91);
}

function armed(arms, state, weapon, model, interiors, camera, cover) {
  const { root, magazine, moving } = model;
  const long = model.long,
    k = weapon.reloadPhase;
  const dip = Math.sin(k * Math.PI),
    zoom = weapon.zoom * (1 - dip);
  const draw = weapon.draw / 0.24,
    recoil = Math.min(1, weapon.kick * 34);
  const settle = long ? 1 : 1 - .81 * zoom;
  const sway = state.walk * (1 - zoom * (long ? .86 : .94));
  const depth = long ? .32 : lerp(.456, .535, zoom);
  // Extend both wrists into the sight line. Leave the centre of the
  // reticle just clear of the post, even at the top of a walking step.
  const sight = model.sight + (long ? 0 : .0032 * zoom);
  root.position.set(
    (long ? .143 : .129 + state.sway * .35) * (1 - zoom) + state.stride * sway * .018,
    -sight -
      (long ? 0.011 : 0.07) * (1 - zoom) +
      state.breath * settle +
      sway * 0.011 * Math.cos(state.phase * 2) -
      draw * 0.18,
    -depth + dip * 0.085 + draw * 0.1 + recoil * 0.036,
  );
  root.rotation.set(recoil * 0.125 - 0.5 * draw + dip * 0.26, 0.094 * (1 - zoom) + dip * 0.35, dip * 0.67, 'YXZ');
  if (!long) {
    root.rotation.x -= .08 * (1 - zoom);
    root.rotation.z -= .085 * (1 - zoom) + .018 * recoil;
  }
  tip.copy(model.tip.position).applyQuaternion(root.quaternion).add(root.position);
  const space = clearance(interiors, camera, tip, 0.05);
  state.room = Math.min(space, (state.room ?? 1) + state.dt * 4);
  // Fold the weapon down close to cover. Keep the receiver, both
  // hands and the magazine in a single frame throughout this motion.
  const low = Math.max(1 - state.room, .67*tuckGun(cover));
  // Bloom is raised only by a real shot and decays on the simulation clock.
  // Keep the target in focus through recoil, including fire from the hip.
  const shot = smoothstep(weapon.bloom, .04, .26) * (1 - dip);
  state.pistolFocus = long ? 0 : lerp(.42 * smoothstep(zoom, .25, 1), 1, shot)
    * (1 - draw) * smoothstep(state.room, .8, 1);
  root.rotation.x -= low * 1.72;
  root.position.z += low * (depth - 0.16);
  root.position.y -= low * 0.095;
  if (low > 0) {
    tip.copy(model.tip.position).applyQuaternion(root.quaternion).add(root.position);
    const safe = clearance(interiors, camera, tip, 0.036);
    root.position.addScaledVector(tip, safe - 1);
  }
  const rack = animateGun(model,weapon,recoil);

  for (const arm of arms) {
    const { side, hand } = arm;
    if (arm.grip) {
      pistolPose(arm, model, k);
    } else if (side > 0) {
      hand.position.set(long ? .004 : .002, long ? -.016 : -.013, .002);
      hand.rotation.set(long ? -.19 : -.26, 0, long ? 0 : .125);
      pose(arm, 0, 0, 0, 1);
    } else {
      const hold = smoothstep(k, 0, 0.15) * (1 - smoothstep(k, 0.59, 0.78));
      hand.position.set(long ? -.012 : -.011, long ? .012 : -.024, long ? -model.grip+(weapon.gun.pump ? moving.position.z : 0) : -.026);
      offset.set(-0.018, magazine.position.y - (long ? 0.09 : 0.075), model.magZ ?? 0.015);
      hand.position.lerp(offset, hold);
      offset.set(-0.023, long ? 0.085 : 0.067, moving.position.z - 0.015);
      hand.position.lerp(offset, rack);
      hand.rotation.set(long ? -0.05 : -0.16, -0.16 - rack * 0.38, (long ? -0.93 : -0.29) * (1 - hold) - rack * 0.79);
      const release = smoothstep(dip, 0.32, 0.95) * (1 - hold);
      pose(arm, 0, 1 - release, release);
    }
    hand.position.applyQuaternion(root.quaternion).add(root.position);
    hand.quaternion.premultiply(root.quaternion);
    shoulder.set(side * 0.185, -0.218, 0.06);
    linkArm(arm, shoulder);
  }
}

export class Indoor {
  pistolFocus = 0;
  constructor() {
    this.models = [];
    this.run = this.walk = this.guard = this.block = this.sway = this.lift = 0;
    this.yaw = undefined;
  }
  muzzle(camera) {
    if (!this.model || this.room < 0.98) return null;
    const { root } = this.model;
    return tip
      .copy(this.model.tip.position)
      .applyQuaternion(root.quaternion)
      .add(root.position)
      .applyQuaternion(camera.quaternion)
      .add(camera.position);
  }
  reachFor(d) {
    this.door = { d, t: 0 };
  }
  reset() {
    this.hideWeapon();
    this.door = null;
    this.room = 1;
    this.run = this.walk = this.guard = this.block = this.sway = this.lift = 0;
    this.yaw = undefined;
  }
  hideWeapon() {
    this.pistolFocus = 0;
    this.model?.root.removeFromParent();
    this.model = null;
  }
  step(root, arms, dt, time, player, camera, interiors, combat, weapon) {
    root.position.copy(camera.position);
    root.quaternion.copy(camera.quaternion);
    this.dt = dt;
    if (this.door && ((this.door.t += dt) > 0.46 || weapon.gun || combat.stance)) this.door = null;
    this.walk += (Math.min(1, player.speed / 2.5) - this.walk) * (1 - Math.exp(-dt * 12));
    this.run += (smoothstep(player.speed, 2.8, 7.4) - this.run) * (1 - Math.exp(-dt * 11));
    // A quick look leads the shoulders slightly. Wrap yaw at the seam.
    const delta = camera.rotation.y - (this.yaw ?? camera.rotation.y);
    this.yaw = camera.rotation.y;
    this.sway = clamp(this.sway * Math.exp(-dt * 12) + 0.078 * Math.sin(delta), -0.034, 0.034);
    this.lift += (-0.07 * (camera.rotation.x + 0.1) - this.lift) * (1 - Math.exp(-dt * 10));
    this.phase = player.walkT;
    this.stride = Math.sin(this.phase);
    this.breath = Math.sin(time * 2.15) * 0.0035;
    this.guard += (Number(combat.stance) - this.guard) * (1 - Math.exp(-dt * (combat.stance ? 21 : 8)));
    this.block += (Number(combat._blocking) - this.block) * (1 - Math.exp(-dt * 19));
    if (weapon.gun) {
      const model = (this.models[weapon.slot] ??= weapon.gun.key === 2 ? makeViewPistol(weapon.gun) : makeGun(weapon.gun));
      if (this.model !== model) {
        this.hideWeapon();
        this.model = model;
        root.add(model.root);
        model.root.traverse((m) => {
          m.castShadow = false;
        });
      }
      armed(arms, this, weapon, model, interiors, camera, player.cover);
    } else {
      if (this.model) this.hideWeapon();
      for (const arm of arms) bare(arm, this, combat, interiors, camera);
    }
  }
}
