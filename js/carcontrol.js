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

// Rear contact only. Solve F = k * (static rear load - F * h / L)
// in specific forces, including the opposite load transfer in reverse.
export function lockedRear(grip, rearLoad, transfer, direction) {
  const k = 0.84 * grip;
  return k * rearLoad / (1 + direction * k * transfer);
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
  // On snow the attainable yaw rate can itself be below the usual
  // steering lag allowance. Still catch a car ploughing straight on.
  const margin = over ? 0.16 : Math.min(0.26, 0.42 * limit);
  const yawDemand = Math.sign(error) * Math.max(0, Math.abs(error) - margin);
  const demand = (over ? 1.4 : 0.55) * yawDemand - 3.5 * excess;
  const fade = Math.min(1, (speed - 5) / 4);
  return Math.max(-1, Math.min(1, demand)) * fade * 0.21 * grip;
}
