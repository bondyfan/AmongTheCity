// Integrate a trapezoid of deceleration twice, backwards from rest.
// The two pressure ramps keep acceleration continuous at both ends.
// Every pose is determined by the shot clock, even after a seek.
export function braking(begin, stop, ramp, speed) {
  const duration = stop-begin;
  const deceleration = speed/(duration-ramp);
  const run = t => Math.max(0,t)**3/(6*ramp);
  function distance(t) {
    if (t <= begin) return speed*(duration*.5+begin-t);
    if (t >= stop) return 0;
    const left = stop-t;
    return deceleration*(run(left)-run(left-ramp)-run(ramp+begin-t));
  }
  function pressure(t) {
    return Math.max(0,Math.min(1,(t-begin)/ramp,(stop-t)/ramp));
  }
  return { distance, pressure };
}
