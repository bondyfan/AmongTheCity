// Peak energy absorbed in ONE contact (kJ per tonne). A glancing impact
// spends only its normal component, even at high road speed.
export const DRIVE_DAMAGE = Object.freeze({
  powerStart: 72,       // equivalent to stopping from 43 km/h
  powerFull: 196,
  powerPerHit: .38,
  powerLimit: .76,
  punctureStart: 90,    // also requires intrusion at this particular wheel
  wheelLoad: .30,
});

export function frontPowerLoss(energy) {
  const {powerStart, powerFull, powerPerHit} = DRIVE_DAMAGE;
  const t = Math.max(0, Math.min(1, (energy-powerStart)/(powerFull-powerStart)));
  return powerPerHit*t*t;
}

// Fraction of drive lost. Cosmetic damage and gunfire still count towards
// a wreck, but cannot turn an earlier dent into an engine fault.
export function enginePowerLoss(car) {
  return car.damage >= 1 ? 1 : car.crush?.power ?? 0;
}

// Extra deceleration in m/s². Keep a real puncture noticeable without
// letting a quadratic drag term overwhelm the engine at road speeds.
export function flatResistance(count, speed) {
  return Math.min(4,count) * (.34*Math.min(1,speed/4) + .016*speed);
}
