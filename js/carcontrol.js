import { resetDrift } from './drift.js';
import { clearRoadDrift } from './drift-road.js';

// The walking axis cancels opposing keys. In a car either pair of pedals
// pressed together means stop, even if the driver is still holding W.
export function carControls(input, throttle) {
  const keys = input.keys;
  const both = !input.touch?.active && (keys.has('KeyS') || keys.has('ArrowDown'))
    && (keys.has('KeyW') || keys.has('ArrowUp'));
  return { gas: both ? -1 : -input.moveZ, both, steer: input.moveX, brake: keys.has('Space'), throttle };
}

// Resolve the signed pedal once per frame. A press that began as a stop
// stays a stop across zero, including subsequent tyre substeps and frames.
// Releasing S and pressing it from rest deliberately selects reverse.
export function serviceBrake(car, pedal, hb, both = false) {
  car._brakeHold = pedal < -0.01 && (both || hb || car.speed > 0 || !!car._brakeHold);
  if (both) return 1;
  return car._brakeHold || pedal * car.speed < 0 ? Math.abs(pedal) : 0;
}

// A stationary handover has no stored sideways motion, spin or held pedal.
// Keep ignition, tyre condition and the surface beneath the wheels.
export function parkMotion(car) {
  if (car._drift) resetDrift(car);
  if (car._driftRoad) clearRoadDrift(car);
  car._pullTime = 0;
  car._burnHeld = false;
  car._burnGrace = 0;
  car.speed = car._lat = car.yaw = car.vGround = car._vy = 0;
  car.steer = car.driveLoad = car._serviceBrake = car._aLat = car._aLong = 0;
  car.slipF = car.slipR = car.slip01 = car._slipPrev = 0;
  car._brakeHold = car._hbPrev = car.espActive = car._espBrake = false;
  car._parkKick = null;
}

// Rear contact only. Solve F = k * (static rear load - F * h / L)
// in specific forces, including the opposite load transfer in reverse.
export function lockedRear(grip, rearLoad, transfer, direction) {
  const k = 0.84 * grip;
  return k * rearLoad / (1 + direction * k * transfer);
}

// Snow cover already contributes to wetness. Count the worse road condition
// once, with a small extra penalty for fresh snowfall on top of it.
export function weatherGrip({ wet, snow, flakes }) {
  return 1 - Math.max(0.06 * wet, 0.08 * snow) - 0.045 * flakes;
}

// ESP traction control for a driven front axle. At the cornering limit
// allow drive to use 34% of front grip, leaving ~94% for steering in the
// friction circle. Ease the restriction out as the wheel straightens.
// Solve for acceleration including the load it transfers off the nose:
// ax * frontShare * turn = budget * (frontLoad - ax * transfer).
export function cornerDriveLimit(speed, sinSteer, L, grip, frontShare, frontLoad, transfer) {
  const turn = Math.min(1, Math.abs(sinSteer) * speed * speed / (L * grip));
  const budget = 0.34 * grip;
  return budget * frontLoad / (frontShare * turn + budget * transfer);
}

// ESP in the single-track model. Return a signed left/right difference in
// braking force per unit mass. Its moment acts through half the track width.
// The target yaw follows the steering but cannot demand more than the road
// can supply. Allow normal steering lag, modest power slides and parking.
export function stabilityBrake(car, L, vx, vy, yaw, grip, hb) {
  const speed = Math.abs(vx);
  if (hb || speed < 5 || car.air > 0 || car.espEnabled === false) return 0;
  const limit = 0.94 * grip / speed;
  const target = Math.max(-limit, Math.min(limit, -Math.tan(car.steer) * vx / L));
  // Positive yaw points the nose left. Excess rightward velocity then
  // calls for a righting moment, with the sign reversed when backing up.
  const slip = vy / vx;
  const tolerance = Math.min(0.21, 0.012 * grip);
  const excess = Math.sign(slip) * Math.max(0, Math.abs(slip) - tolerance);
  const error = target - yaw;
  const over = error * yaw < 0;
  // Give the tyres time to turn in before adding differential braking.
  // Keep the tighter threshold and stronger correction for a loose tail.
  const margin = over ? 0.16 : Math.min(0.35, 0.55 * limit);
  const yawDemand = Math.sign(error) * Math.max(0, Math.abs(error) - margin);
  const demand = (over ? 1.4 : 0.40) * yawDemand - 3.5 * excess;
  const fade = Math.min(1, (speed - 5) / 4);
  return Math.max(-1, Math.min(1, demand)) * fade * 0.21 * grip;
}
