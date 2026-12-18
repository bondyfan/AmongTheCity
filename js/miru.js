import { region } from './regions.js';

const czech = region().czech;
// Třída Míru, Pardubice. Metres from the avenue axis, positive to the south.
// Keep the footprint independent of Three so chunk workers use the same test.
export function onMiru(x, z, width = 11) {
  return czech && x >= 1225 && x <= 1438 && Math.abs(z + 547.45 + (x - 1204) * 0.408) * 0.926 < width;
}

export const MIRU_COORDS = /* glsl */ `
  vec2 miruST(vec2 p) {
    vec2 d = p - vec2(1204., -547.45);
    return vec2(dot(d,vec2(.9259,-.3778)),dot(d,vec2(.3778,.9259)));
  }
  float miruZone(vec2 st) {
    return smoothstep(21.,27.,st.x) * (1.-smoothstep(247.,253.,st.x))
      * (1.-smoothstep(9.,11.5,abs(st.y)));
  }
`;

// The mapped trolleybus lane is driveable. Derive a separate footway on each
// side. Keep reference identity so streaming can release both with the road.
const walks = new WeakMap();
export function promenadeWalks(r) {
  const p = r.p;
  if (
    r.t !== 'living_street' ||
    !p?.length ||
    !onMiru(p[0][0], p[0][1], 2) ||
    Math.abs(p[0][0] - p.at(-1)[0]) <= 140
  )
    return null;
  if (!walks.has(r)) {
    walks.set(
      r,
      [-1, 1].map((side) => {
        const offset = side < 0 ? -5.84 : 7.14;
        const path = [1229, 1262, 1291, 1323, 1350, 1395, 1433].map((x) => [
          x,
          -547.45 - (x - 1204) * 0.408 + offset,
        ]);
        return { _id: 'miru:' + side, t: 'footway', w: 1.8, d: 0, s: 'cobble', p: path, promenade: true };
      }),
    );
  }
  return walks.get(r);
}
