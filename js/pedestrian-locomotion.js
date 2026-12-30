// Seconds and world metres. Keep the route and all its appointments shared:
// only reshape the first/last part of a timed walk, with matching position
// and speed at the join and zero speed at the stop.
const clamp = (x, bound) => Math.max(-bound, Math.min(bound, x));
const tau = 2 * Math.PI;

export function pacedTime(time, duration, start = true, end = true) {
  if (time <= 0) return 0;
  if (time >= duration) return duration;
  const ramp = Math.min(1.05, duration * .5);
  const left = duration - time;
  if (start && time < ramp) return time - time * (1 - time / ramp) ** 3;
  if (end && left < ramp) return time + left * (1 - left / ramp) ** 3;
  return time;
}

// Off the timetable we can allow extra time to accelerate and brake.
// The two ramps together cost one ramp of time at cruise speed.
export function approachTime(cruise, minimum, ramp = .28) {
  return Math.max(minimum, cruise + Math.min(cruise, ramp));
}

export function approachFraction(time, duration, ramp = .28) {
  if (time <= 0) return 0;
  if (time >= duration) return 1;
  const r = Math.min(ramp, duration * .5), left = duration - time;
  const cruise = duration - r;
  if (time < r) return time * time / (2 * r * cruise);
  if (left < r) return 1 - left * left / (2 * r * cruise);
  return (time - r * .5) / cruise;
}

// For groups the clock folds at both ends and may pause on either leg.
// For individual walks the next key is a stop or a turn. Never offset
// the lateral path or spend the easing distance twice on a late join.
export function paceRoute(s, sample) {
  sample.turnIn = Infinity;
  if (!sample.v) return sample;
  const { sign, arc, i } = sample;
  let time, duration, speed, reverse;
  if (s.flow) {
    const f = s.flow;
    speed = f.speed;
    const at = f.pause?.at;
    const pos = sign > 0 ? arc : 2 * f.span - arc;
    let from = sign > 0 ? 0 : f.span;
    let to = from + f.span;
    if (at > from && at < to) {
      if (pos < at) to = at;
      else from = at;
    }
    time = (pos - from) / speed;
    duration = (to - from) / speed;
    reverse = to !== at;
  } else {
    const tl = s.tl;
    time = sample.tIn;
    duration = time + sample.tOut;
    if (!(duration > 0)) return sample;
    speed = Math.abs(tl.a[i + 1] - tl.a[i]) / duration;
    reverse = i + 2 < tl.n && sign * (tl.a[i + 2] - tl.a[i + 1]) < 0;
  }
  if (reverse) sample.turnIn = duration - time;
  if (time > 0 && time < duration) {
    const correction = (pacedTime(time, duration) - time) * speed;
    sample.arc += sign * correction;
    sample.walked += correction;
  }
  return sample;
}

// Integrate a bounded change of speed, including the part of a tick after
// reaching cruise. A hard obstruction still stops the walker immediately.
export function travel(p, target, dt, urgent = false) {
  const before = p.pace ?? 0;
  const rate = urgent ? 15 : target < before ? 5 : 3.8;
  const delta = clamp(target - before, rate * dt);
  p.pace = before + delta;
  return p.pace * dt - .5 * delta * Math.abs(delta) / rate;
}

// The heading is the world-space root (including the legs, pram and leash).
// The destination direction is independent, so a kerb check need not wait
// for the shoulders to come round. Joint angles are relative to that root.
export function turnWalker(p, target, dt, urgent = false, citizen = p.cit) {
  if (!Number.isFinite(target)) return;
  const t = p.steering ??= { rate: 0, chest: 0, head: 0, bank: 0, arc: 0, pivot: 0, target };
  const state = citizen?.state ?? citizen;
  if (state) state.steering = t;
  if (!Number.isFinite(p.heading)) p.heading = target;
  if (!(dt > 0)) return;
  t.target = target;
  let gap = target - p.heading;
  if (Math.abs(gap) > Math.PI) gap -= tau * Math.round(gap / tau);
  if (Math.abs(gap) < .0001 && Math.abs(t.rate) + Math.abs(t.head) + Math.abs(t.chest) < .001) {
    t.rate = t.head = t.chest = t.bank = t.arc = t.pivot = 0;
    return;
  }
  // Hold the chosen side through noisy samples around an exact about-face.
  if (Math.abs(gap) > Math.PI - .04) {
    const sign = Math.abs(t.rate) > .25 ? Math.sign(t.rate) : ((p.pid ?? p.seed) & 1 ? 1 : -1);
    if (gap * sign < 0) gap += sign * tau;
  }
  const hands = citizen?.hold;
  const freedom = hands?.L && hands.R ? .12 : citizen?.prop === 'phone' ? .4 : 1;
  const limit = urgent ? 11 : 7;
  // Small substeps keep turn rates stable on slow displays. Never catch up
  // a whole turn in the first frame after a pause.
  const elapsed = Math.min(.1, dt), steps = Math.ceil(elapsed * 60), h = elapsed / steps;
  const follow = 1 - Math.exp(-(urgent ? 48 : 34) * h);
  const gaze = 1 - Math.exp(-21 * h), shoulders = 1 - Math.exp(-12 * h);
  for (let i = 0; i < steps; i++) {
    t.head += (clamp(gap * .63, .63) * (.38 + .62 * freedom) - t.head) * gaze;
    t.chest += (clamp(gap * .39, .33) * freedom - t.chest) * shoulders;
    t.rate += (clamp(gap * (urgent ? 13 : 9), limit) - t.rate) * follow;
    const step = t.rate * h;
    p.heading += step;
    t.arc += step;
    gap -= step;
  }
  t.bank = clamp(t.rate * .009, .075) * freedom;
  // Two short weight transfers per half turn. The sign picks the free
  // foot. Only an unclaimed standing pose uses this clearance.
  const swing = urgent ? 0 : Math.sin(2 * t.arc) * Math.min(1, Math.abs(t.rate) / 4);
  t.pivot = .037 * swing * Math.abs(swing);
}

export function stopTurning(p) {
  if (!p.steering) return;
  const state = p.cit?.state ?? p.cit;
  if (state) state.steering = null;
  p.steering = null;
}
