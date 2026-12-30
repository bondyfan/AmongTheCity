// The driver's draw belongs to the trip. The same driver reaches a signal
// at the same scheduled instant regardless of who is watching or how many
// other vehicles their graphics settings allow.
const FIFTY = 50 / 3.6;
export const CITY_MAX = 1.2;
export const NIGHT_LOOK = 90;

// Keep slow zones, ramps and country roads on their own speed tables.
// Only long, wide through streets offer room for a late-night sprint.
export function cityStreet(road, speed, length) {
  if (speed !== FIFTY || road.rb) return 0;
  switch (road.t) {
    case 'primary':
    case 'secondary':
    case 'tertiary':
      return length >= 100 && road.w >= 6.5 ? 2 : 1;
    case 'residential':
    case 'unclassified':
      return 1;
    default:
      return 0;
  }
}

// Reuse the trip's original uniform draw. Most drivers cruise near the
// sign, with a gentler tail and a smaller group doing 55 to 60 in a 50.
export function cityPace(u) {
  if (u < .16) return .78 + u * .75;
  if (u < .8) return .9 + (u - .16) * .25;
  return 1.06 + (u - .8) * .7;
}

// The fastest 6% of passenger car drivers try 70 to 95 km/h when alone.
export function nightPace(u) {
  return u < .94 ? 0 : Math.min(1.9, 1.4 + (u - .94) * (0.5 / .06));
}

export function lateNight(hour) {
  return hour >= 22 || hour < 5;
}

// The personal draw is made once. Even a long queue does not turn a
// low per-frame probability into a guaranteed chorus.
export function hornDelay(u) {
  return u < .32 ? 3 + u * 10 : Infinity;
}

export function impatientBehind(p, leader, distance, desire, dt) {
  const speed = p.car.speed;
  if (leader && !p.hornQuiet && !leader.police && !leader.fixed && !leader.ambientChase &&
      !leader.ambientStop && !leader.wreck && !leader.car.driver?.dead &&
      p.edge === leader.edge && distance < 11 + 1.35 * speed &&
      speed < desire * .72 && leader.car.speed < desire * .72 &&
      Math.abs(speed - leader.car.speed) < 1.5) {
    if (p.hornLeader !== leader.seed) {
      p.hornLeader = leader.seed;
      p.slowT = 0;
    }
    p.slowT += dt;
    return p.slowT >= p.hornDelay;
  }
  p.slowT = 0;
  return false;
}
