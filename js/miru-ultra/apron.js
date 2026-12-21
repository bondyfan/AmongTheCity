// The cafe's side wall ends almost 25 metres from the avenue axis. A gap
// between the mapped footways here exposes the default turf all the way
// to Na Hradku. Keep the pavement and the grass exclusion in the same frame
// as miruST. Only the terrain gets the extra stone, never the road over it.
const start = 47, end = 82, back = -29, front = -9;

export function cafePaving(x, z) {
  const u = (x - 1204) * .9259 - (z + 547.45) * .3778;
  const v = (x - 1204) * .3778 + (z + 547.45) * .9259;
  return u >= start && u <= end && v >= back && v <= front;
}

export const APRON = /* glsl */ `
    float apron = smoothstep(${start-3}.,${start}.,pavingST.x) * (1.-smoothstep(${end}.,${end+3}.,pavingST.x))
      * smoothstep(${back-4}.,${back}.,pavingST.y) * (1.-smoothstep(${front}.,${front+1}.,pavingST.y));
`;
