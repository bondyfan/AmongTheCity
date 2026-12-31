const clamp=x=>Math.max(0,Math.min(1,x));

// gap is positive when Kuba leads. Let the Mazda catch up, then build
// speed as it draws level. Only use the full reserve far behind it.
export function cruise(road,s,v,gap,flow) {
  const p=road.at(s);
  const ratio=1+.5*clamp((40-gap)/40)+.5*clamp((-gap-45)/145);
  const pace=flow.police ? 1 : ratio;
  const wait=1-.8*clamp((gap-45)/68);
  // Compensate for pedal response on the way into a bend. Never look
  // beyond a stop at walking pace or anticipate a higher limit.
  const ahead=road.at(s+Math.max(0,v-5)*.4);
  return wait*Math.min(p.fast,ahead.fast,p.speed*pace,ahead.speed*pace,flow.posted*pace);
}

// Taper acceleration in the higher gears and ease off near cruise.
// The braking profile allows extra pressure for a suddenly closing gap.
export function pedal(v,target,dt) {
  const power=4.8-2.2*clamp(v/50);
  const change=target-v;
  const acceleration=Math.max(-6.5,Math.min(power,change*(change<0 ? 3.5 : 2)));
  return v+Math.sign(change)*Math.min(Math.abs(change),Math.abs(acceleration)*dt);
}
