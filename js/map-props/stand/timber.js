import { Vector3 } from 'three';
import { part } from '../../propkit.js';

// Warm pine, silvered spruce, old stain and olive-lashed weatherboards.
const FINISHES = [0x997857, 0x948576, 0x826248, 0x7b795a];
const tint = (rgb, k) => rgb.map(c => c*k);

// Local metres, y=0 on the upper face of the deck. Everything goes into
// the same sink, including the end grain and the dark underside of the roof.
export function timber(sink, x, deck, z, h, col, rnd) {
  const c = Math.cos(h), s = Math.sin(h);
  const world = p => [x+c*p.x+s*p.z, deck+p.y, z-s*p.x+c*p.z];
  const base = col(FINISHES[Math.floor(rnd(4)*FINISHES.length)]);
  const plank = (i, k=1) => tint(base, k*(.78 + rnd(50+i)*.4));
  const frame = plank(0, .66), stain = col(0x4a4034);

  function box(u, y, v, w, height, d, rgb) {
    part(sink, x, deck+y, z, h, u, v, w, height, d, ...rgb, true);
  }

  // A rectangular section swept between two joints. The thin dimension
  // faces 'normal', so a diagonal brace lies flat against the uprights.
  function beam(from, to, w, thickness, normal, rgb) {
    const a = new Vector3(...from), b = new Vector3(...to);
    const axis = b.clone().sub(a).normalize();
    const p = new Vector3(...normal).cross(axis).normalize();
    const q = axis.clone().cross(p).multiplyScalar(thickness/2);
    p.multiplyScalar(w/2);
    const end = center => [
      world(center.clone().sub(p).sub(q)), world(center.clone().add(p).sub(q)),
      world(center.clone().add(p).add(q)), world(center.clone().sub(p).add(q)),
    ];
    const start = end(a), stop = end(b);
    for (let i=0; i<4; i++) {
      const j = (i+1)%4;
      sink.quad(...start[i], ...start[j], ...stop[j], ...stop[i], ...rgb);
    }
    const cut = tint(rgb, .78);
    sink.quad(...start[3], ...start[2], ...start[1], ...start[0], ...cut);
    sink.quad(...stop[0], ...stop[1], ...stop[2], ...stop[3], ...cut);
  }
  return { box, beam, plank, frame, stain };
}
