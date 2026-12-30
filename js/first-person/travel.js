import * as THREE from 'three';
import { BIKES } from '../bikemodel.js';
import { MX, YZ, riderFit } from '../motocross/spec.js';
import { linkArm, pose } from './arms.js';

const shoulder = new THREE.Vector3();
const axis = new THREE.Vector3();
const pivot = new THREE.Vector3();
const steer = new THREE.Quaternion();
const angles = new THREE.Euler();

function handlebar(arms, b, eye) {
  // Same fork, pivot and swept grips as BikeFleet.put and frontGeo.
  const moto = b.type === MX;
  const { top, pivot: p, fit } = moto ? YZ : BIKES[b.type];
  pivot.set(0, p[1], -p[0]);
  axis.set(0, top[1] - p[1], p[0] - top[0]).normalize();
  steer.setFromAxisAngle(axis, -b.steer);
  for (const arm of arms) {
    const { hand, side } = arm;
    // On the drops, take the flat bar just inside the hoods. On a
    // city bike let the wrist follow the swept section before the cap.
    const road = b.type === 2;
    hand.position
      .set(
        side * (moto ? fit.gripX : road ? fit.gripX - 0.05 : fit.gripX * 0.89),
        fit.gripY - (road ? 0.02 : 0.004),
        -fit.gripF + (moto ? 0 : road ? 0.07 : -0.052),
      )
      .sub(pivot)
      .applyQuaternion(steer)
      .add(pivot)
      .multiplyScalar(b.scale);
    hand.quaternion.copy(steer);
    hand.rotateY(road ? 0 : -side * 0.28);
    hand.rotateX(-0.3);
    hand.rotateZ((side * Math.PI) / 2);
    pose(arm, 0, 1);
    shoulder.copy(eye);
    shoulder.x += side * 0.18;
    shoulder.y -= 0.22;
    shoulder.z += 0.08;
    linkArm(arm, shoulder);
  }
}

function helm(arms, boat, eye) {
  // The wheel is baked into the boat. Keep the hands on the same
  // tilted torus as the dashboard, even when the hull rolls.
  const [x, y, z] = boat.type.seat;
  const rake = steer.setFromAxisAngle(axis.set(1, 0, 0), -0.52);
  pivot.set(x, y + 0.315, z - 0.35);
  for (const arm of arms) {
    const { side, hand } = arm;
    hand.position
      .set(side * 0.15, 0.066, 0)
      .applyQuaternion(rake)
      .add(pivot);
    hand.quaternion.copy(rake);
    hand.rotateZ(side * 0.415);
    hand.rotateY(-side * 0.27);
    pose(arm);
    hand.morphTargetInfluences[4] = 1;
    shoulder.set(x + side * 0.18, eye.y - 0.22, z);
    linkArm(arm, shoulder);
  }
}

function stroke(arms, swim) {
  const blend = swim.blend ?? 1;
  const climb = swim.climb?.k ?? 0;
  const brace = Math.sin(Math.PI * Math.min(1, climb * 1.12));
  for (const arm of arms) {
    const { side, hand } = arm;
    const phase = swim.phase + (side < 0 ? Math.PI : 0);
    const reach = Math.cos(phase);
    const lift = -Math.sin(phase);
    const effort = swim.effort;
    hand.position.set(
      side * (0.25 + 0.07 * blend + 0.105 * lift * blend - effort * 0.08 * reach),
      -0.51 + 0.298 * blend + (0.051 + 0.125 * effort) * lift * blend - 0.25 * brace,
      -0.20 - 0.14 * blend - reach * (0.13 * effort + blend * (0.065 + 0.14 * effort)) - 0.18 * brace,
    );
    hand.rotation.set(lift * 0.39, side * (0.29 - reach * 0.4), side * 1.48, 'YXZ');
    pose(arm, 0, 0, 0.82);
    shoulder.set(side * 0.18, -0.19, 0.05);
    linkArm(arm, shoulder);
  }
}

// The camera follows the rider, independently of the visible hands.
// Their frame stays with the handlebars, deck, seat or swimming stroke.
export class Travel {
  origin = new THREE.Vector3();
  eye = new THREE.Vector3();
  rotation = new THREE.Quaternion();

  reset() {
    this.bike = this.boat = this.swim = this.carrier = null;
    this.seated = false;
  }

  select(player, water, seated) {
    this.bike = player.bike;
    this.boat = water?.ride;
    this.swim = water?.swim;
    this.seated = seated;
    const carrier = this.bike || this.boat || (seated && player);
    if (carrier !== this.carrier) this.heading = null;
    this.carrier = carrier;
    return !!(carrier || this.swim);
  }

  frame(camera, player, yaw, pitch) {
    const { bike, boat, origin, rotation, eye, carrier } = this;
    if (carrier) {
      const h = carrier.heading;
      const delta = yaw - (this.heading ?? yaw);
      yaw = h + THREE.MathUtils.clamp(Math.atan2(Math.sin(delta), Math.cos(delta)), -1.86, 1.86);
      this.heading = h;
    }
    if (bike) {
      const fit = bike.type === MX ? riderFit(bike) : BIKES[bike.type].fit;
      origin.set(bike.x, bike.y, bike.z);
      rotation.setFromEuler(angles.set(bike.pitch, bike.heading, -bike.roll, 'YXZ'));
      eye
        .set(
          0,
          fit.seatY - bike.stand * fit.standDrop + 0.68 * Math.cos(fit.lean),
          -fit.seatF - 0.6 * Math.sin(fit.lean),
        )
        .multiplyScalar(bike.scale);
      if (bike.type === MX) {
        // Set the lens back inside the helmet. Leave the grips visible
        // when the rider comes up on the pegs.
        eye.z += (.226 + .148 * bike.crank) * bike.scale;
        eye.y -= .066 * bike.scale;
      }
    } else if (boat) {
      const [x, y, z] = boat.type.seat;
      origin.copy(boat.mesh.position);
      rotation.copy(boat.mesh.quaternion);
      eye.set(x, y + 0.73, z - 0.045);
    } else {
      origin.set(player.pos.x, this.seated ? player.mesh.position.y : player.y, player.pos.z);
      rotation.setFromAxisAngle(axis.set(0, 1, 0), player.heading);
      eye.set(0, this.swim ? 1.55 - 0.08 * (this.swim.blend ?? 1) : 1.55, 0);
      const surface = this.swim?.surface ?? this.swim?.level;
      if (Number.isFinite(surface)) eye.y = Math.max(eye.y, surface + .07 - origin.y);
    }
    camera.position.copy(eye).applyQuaternion(rotation).add(origin);
    const moto = bike?.type === MX;
    camera.rotation.set((moto ? bike.pitch * .48 : bike ? 0.015 : boat ? -0.07 : 0.16) - pitch,
      yaw, moto ? -bike.roll * .25 : 0, 'YXZ');
    return yaw;
  }

  pose(root, arms) {
    root.position.copy(this.origin);
    root.quaternion.copy(this.rotation);
    if (this.bike) handlebar(arms, this.bike, this.eye);
    else if (this.boat) helm(arms, this.boat, this.eye);
    else if (this.swim) {
      root.position.add(this.eye);
      stroke(arms, this.swim);
    }
  }
}
