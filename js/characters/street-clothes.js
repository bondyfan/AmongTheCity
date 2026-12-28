import { mix32 } from './cast.js';

// Linear colours relative to the source fabric's brightness. Slot zero is the
// original outfit. A shared mesh and texture can serve all of these walkers.
const colours = [
  null, [1.50, .26, .21], [.38, .92, .57], [.36, .65, 1.38],
  [1.46, 1.23, .95], [.35, .39, .46], [.93, .46, .83], [1.52, .87, .31],
];
const cuts = new WeakMap();

export function streetClothes(av, look) {
  const rows = av.material?.userData?.garment;
  if (!look.street || !av.meta?.hg || !rows || look.worn || look.uid != null ||
      look.role || look.crowd || look.seed == null) return null;
  const i = mix32(look.seed, 0x73686972) % colours.length;
  if (!i) return null;
  let variants = cuts.get(rows);
  if (!variants) cuts.set(rows, variants = []);
  if (!variants[i]) {
    const cut = new Float32Array(rows);
    // A negative tee code keeps the cut and uses the existing fabric mask.
    cut[4] = -1;
    cut.set(colours[i], 16);
    variants[i] = cut;
  }
  return variants[i];
}
