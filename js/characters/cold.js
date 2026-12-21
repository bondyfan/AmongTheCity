// Values are seconds of equivalent exposure without a coat. Clothing slows
// accumulation, shelter warms the player up, time in menus never counts.
// The bit values correspond to the permanent garment ids in clothes.js.
const SHORTS = 64,
  WINDBREAKER = 128,
  PUFFER = 256,
  HAT = 512,
  SCARF = 1024;
const JACKETS = WINDBREAKER | PUFFER;
export function coldRate(bits) {
  const coat = bits & JACKETS,
    shorts = bits & SHORTS;
  const rate = (!coat ? 1 : 0) + (shorts ? 0.32 : 0);
  return rate * (bits & HAT ? 0.83 : 1) * (bits & SCARF ? 0.88 : 1) * (bits & PUFFER ? 0.83 : 1);
}
export function coldStep(state, dt, bits, winter, sheltered, paused) {
  state.damage = 0;
  if (paused || !(dt > 0)) return;
  const rate = coldRate(bits);
  if (!winter || sheltered || !rate) {
    state.exposure = winter ? Math.max(0, state.exposure - 5 * dt) : 0;
    state.warning = '';
    return;
  }
  state.exposure = Math.min(180, state.exposure + dt * rate);
  state.warning =
    state.exposure < 18
      ? ''
      : 'Je ti zima. ' + (!(bits & JACKETS) ? 'Obleč si bundu.' : 'Vyměň kraťasy za dlouhé kalhoty.');
  if (state.exposure > 105) state.damage = dt * rate * (0.23 + 0.004 * (state.exposure - 105));
}

export function indoors(p, w) {
  const { x, z } = p.pos;
  return !!(
    w.antiStrike?.inside ||
    w.stores?.covered(x, z) ||
    w.airport?.covered(x, z) ||
    w.clubs?.inside(x, z, p.y) ||
    w.stationPassages?.covered(x, z) ||
    w.interiors?.modelAt(x, z)
  );
}
