// Read the drivable, visible layer. surfaceY alone cannot tell a ploughed
// wheel path from powder on the same road, or return the rendered crossfall.
import { GroundContact, gutterAt, smooth } from './ground-contact.js';
import { weatherField as field } from './weather-material.js';
import { miruLight, scans } from './miru-material.js';
import { SURF } from './surfaces.js';
import { trackedLayer } from './forest-track.js';
import { compressedSnow } from './forest-track-weather.js';
import { fieldCover } from './snow-settle.js';

const clamp = x => Math.min(1, Math.max(0, x));
// Match surfaces.js at the tyre, including wear, the paint and runway
// exclusions, the loaded Míru paving and the build-up at the gutter.
export function snowCover(depth, x, z, { id, u, v, across, up, y }) {
  if (depth <= .05 || id == null || id === SURF.paint || id === SURF.asphalt && v < -.25) return 0;
  const bank = field(x / 24, z / 24, 0);
  const fine = field(z / 8, x / 8, 0);
  const r = .72 * bank + .28 * fine;
  const g = .72 * field(x / 24, z / 24, 1) + .28 * field(z / 8, x / 8, 1);
  const grit = .82 * r + .18 * g;
  // Includes photographic terrain (id -1), dirt tracks and gravel paths.
  let drift = id <= SURF.gravel ? .97 : .25 + .735 * smooth(.24, .51, grit);
  if (id>=SURF.dirt && id<=SURF.asphalt && trackedLayer(v)) {
    drift=compressedSnow(u,v,bank,fine,g);
  } else if (id === SURF.asphalt) {
    drift = .016 + .55 * smooth(.42, .69, grit);
    if (v >= .004) {
      const lane = (u - .25) * 16;
      const track = Math.abs(lane - Math.floor(lane) - .5);
      drift *= smooth(.078, .185, Math.abs(track - .255) + .08 * (r - .5));
      const gutter = gutterAt(across, v);
      drift += gutter * (.8 + .19 * g - drift);
    }
  }
  if (miruLight.value && y > 215 && y < 224 && scans.paving.value && scans.normal.value && scans.rough.value) {
    const s = (x - 1204) * .9259 - (z + 547.45) * .3778;
    const t = Math.abs((x - 1204) * .3778 + (z + 547.45) * .9259);
    const zone = smooth(21, 27, s) * (1 - smooth(247, 253, s)) * (1 - smooth(9, 11.5, t));
    if (id !== SURF.concrete || t <= 3.36 && up >= .83) {
      const road = .08 + .9 * smooth(1.9, 2.85, t + .72 * (r - .5));
      const path = .44 + .56 * smooth(.5, 1.32, Math.abs(t - 5.8));
      drift += zone * miruLight.value * (road * path + .38 * (grit - .26) - drift);
    }
  }
  if (id === SURF.ballast) drift *= .56;
  const cover = clamp(drift) * smooth(.48, .93, up) * smooth(0, 1.04 - .48 * grit, depth);
  return id === -1 || id === SURF.grass || id === SURF.farm
    ? fieldCover(cover,depth,x,z,bank,fine,up) : cover;
}

export class SnowContact extends GroundContact {
  sample(out, world, car, x, z, depth) {
    out.depth = this.read(out, world, car, x, z) ? snowCover(depth, x, z, out) : 0;
  }
}
