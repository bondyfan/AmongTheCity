// The rider steers with a fraction of available curvature. Filtering that
// fraction keeps a held key steady when speed changes or a tyre leaves tarmac.
// The two critically damped responses have continuous velocity on a reversal.
export function turnInput(b, input, dt, response) {
  const target = Math.max(-1, Math.min(1, input));
  const rate = response ?? (target === 0 ? 23 : 18) - 5 * Math.min(1, b.v / 12);
  const offset = (b.turn ?? 0) - target, velocity = b.turnV ?? 0;
  const step = (velocity + rate * offset) * dt, decay = Math.exp(-rate * dt);
  b.turnV = (velocity - rate * step) * decay;
  b.turn = Math.max(-1, Math.min(1, target + (offset + step) * decay));
  return b.turn;
}

// Blend the steering lock at walking pace into a tyre acceleration limit.
// Use a small speed floor for shuffling away from a wall on a planted foot.
export function steerBike(b, wheelbase, lock, grip, shuffle) {
  const curvature = Math.tan(lock) / wheelbase;
  const load = curvature * b.v * b.v / grip;
  const bend = b.turn * curvature / Math.sqrt(Math.sqrt(1 + load ** 4));
  b.steer = Math.atan(bend * wheelbase);
  return bend * Math.max(shuffle, b.v);
}

export function leanBike(b, yaw, limit, dt, rate = 19) {
  // The bike and rider share one root, including the first-person eye.
  // Attenuate the whole-body lean even on short taps, and cap brake slides.
  const lean = .56 * Math.atan(b.v * yaw / 9.81);
  const bank = Math.max(-limit, Math.min(limit, lean));
  const target = bank * (1 - b.stand) - .08 * b.stand;
  const decay = Math.exp(-rate * dt);
  const offset = b.roll - target, velocity = b.rollV ?? 0;
  const step = (velocity + rate * offset) * dt;
  b.rollV = (velocity - rate * step) * decay;
  b.roll = target + (offset + step) * decay;
}
