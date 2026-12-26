// Keep intentional shut lines, light lenses, decals and trim out of the rays.
import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { panels, reversal } from './car-panels.mjs';

register(new URL('./three-alias.mjs', import.meta.url));
const { CAR_KINDS, kindOf } = await import('../js/vehicles.js');
const { buildCar } = await import('../js/cardetail.js');

function checkEnds(p, shape) {
  for (const rear of [false, true]) {
    const side = rear ? 'rear' : 'front';
    const z = rear ? shape.z1 : shape.z0;
    const lo = shape.fLo(z), hi = shape.fHi(z);
    for (const t of [.22, .42, .56, .77]) {
      const y = lo + t * (hi - lo);
      const rise = reversal(p[side], y, shape.half * .62);
      assert.ok(rise <= .008,
        `${side} at y=${y.toFixed(3)} doubles back by ${(rise*1000).toFixed(1)} mm`);
    }
  }
}

for (const kind of new Set([...CAR_KINDS, 'roadster'])) {
  test(kind + ' body wraps towards the fenders without a deep hollow', () => {
    const { near, shape } = buildCar(kind, kindOf(kind));
    checkEnds(panels(near.paint), shape);
  });
}
