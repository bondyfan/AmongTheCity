// Resolve proportions once. A batch that hands its spec to the detailed
// renderer keeps the very same actor and height, even after a catalogue update.
import { entry, mix32 } from './cast.js';

export function bodySpec(look, av, fitted = false) {
  const meta = entry(av.id) ?? av.meta;
  const build = (look.avatar === av.id ? look.build : null) ?? av.meta?.build ?? meta?.build;
  let height = av.height;
  if (fitted) {
    // Seats, scripted poses and player tags are calibrated to this range.
    height = Math.min(1.84, Math.max(1.62, height));
  } else {
    if (meta?.hg && meta.kind === 'adult' && !look.role && !look.avatar && look.seed != null) {
      // Small, centred variation within each model. Uniform scale preserves
      // the rig, hand sockets, floor contact and stride in both render paths.
      height *= 1 + .035 * ((mix32(look.seed, 0x531a) + mix32(look.seed, 0x531b)) / 4294967296 - 1);
    }
    height = Math.min(1.94, Math.max(1.2, height));
  }
  return { ...look, avatar: av.id, build, height: look.height ?? height };
}
