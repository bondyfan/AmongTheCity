import { CRANES } from '../../../pernerka/plan.js';
import { byName, freeShots } from '../cut.js';
import { bore, locate } from '../mason/wall.js';

const freeCut = freeShots.find(shot => shot.name === 'pernerka');
const mast = CRANES.find(c => c.number === 6);
const openingX = (mast.x + CRANES.find(c => c.number === 2).x) / 2;

export function createShot({ctx, root, mobile, reduced, ground, extended}) {
  const cut = extended && !reduced ? freeCut : byName.pernerka;
  const duration = cut.end - cut.start;
  // Use the same streamed slab and west face as the next close-up. The
  // director's empty group holds just the survey point, never a second yard.
  let site = ctx.world?.pernerka?.root;
  if (site?.parent === ctx.scene && site?.visible) {
    try { locate(ctx, root, ground); }
    catch { site = null; }
  } else site = null;

  function sample(t) {
    if (!site?.visible || site.parent !== ctx.scene || ctx.world?.pernerka?.root !== site) return;
    const aspect = ctx.camera?.aspect || (mobile ? 9/16 : 16/9);
    const portrait = Math.max(0, Math.min(1, (1.45 - aspect) / .95));
    const u = reduced ? .5 : Math.max(0, Math.min(1, t / duration));
    // Let the eye catch the load under the central jib before following
    // its cable down. Carry some forward speed into the close-up.
    const pan = u * u * (3 - 2*u);
    const descend = pan * (.46 + .54*pan);
    const stride = u * (.83 + u * (.51 - .34*u));
    const {x, y, z} = root.position;
    // The station footway runs from (16.9,-143.6) to (17.4,-162).
    // Walk its last few metres towards Palackého, short of the cycle lane.
    const eyeZ = -155.68 - 4.02*stride;
    const eyeX = 16.9 + .5*(-143.6 - eyeZ)/18.4;
    // Look up from the pavement. Pan from the crane group to the bearing
    // of the drill, keeping the fence and moving traffic under the jibs.
    return {
      eye: [eyeX, ground(eyeX, eyeZ) + 1.66, eyeZ],
      target: [openingX + (x - openingX)*pan, y + bore + mast.top*(.476 - .124*descend), z],
      fov: 55.5 - 5.2*descend + 4.8*portrait*descend,
    };
  }

  return {sample, dispose() { site = null; }};
}
