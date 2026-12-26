// Check the near mesh, including future procedural cars and OCT1 exports.
// Keep intentional shut lines, light lenses, decals and trim out of the rays.
import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readdirSync } from 'node:fs';
import { bow, panels, readPaint, reversal } from './car-panels.mjs';

register(new URL('./three-alias.mjs', import.meta.url));
const { CAR_KINDS, kindOf } = await import('../js/vehicles.js');
const { buildCar } = await import('../js/cardetail.js');

function checkEnds(p, half, band, tolerance) {
  for (const rear of [false, true]) {
    const side = rear ? 'rear' : 'front';
    const [lo, hi] = band(rear);
    for (const t of [.22, .42, .56, .77]) {
      const y = lo + t * (hi - lo);
      const rise = reversal(p[side], y, half * .62);
      assert.ok(rise <= tolerance,
        `${side} at y=${y.toFixed(3)} doubles back by ${(rise*1000).toFixed(1)} mm`);
    }
  }
}

for (const kind of new Set([...CAR_KINDS, 'roadster'])) {
  test(kind + ' body wraps towards the fenders without a deep hollow', () => {
    const { near, shape } = buildCar(kind, kindOf(kind));
    checkEnds(panels(near.paint), shape.half, rear => {
      const z = rear ? shape.z1 : shape.z0;
      return [shape.fLo(z), shape.fHi(z)];
    }, .008);
  });
}

const assets = new URL('../public/assets/', import.meta.url);
const models = new Map();
for (const name of readdirSync(assets).filter(s => s.endsWith('.bin'))) {
  const shell = readPaint(new URL(name, assets));
  if (!shell) continue;
  const p = panels(shell);
  models.set(name, p);
  test(name + ' has no pinched nose or tail', () => checkEnds(p, p.half, p.band, .002));
}

// Each run stays within one stamped panel. Keep the intentional break
// between the bumper and the tailgate outside the number plate section.
test('Octavia IV has shallow continuous panels after Blender triangulation', () => {
  const p = models.get('octavia-iv.bin');
  assert.ok(p, 'Missing Octavia export');
  assert.ok(Math.abs(2*p.half - 1.83) < .015, 'Preserve the width across both arches');
  for (const x of [0, .21, .38, .45, .52, .57]) {
    for (const [name, surface, start, end, limit] of [
      ['bonnet', p.top, -2.08, -.99, .018],
      ['boot', p.top, 2.02, 2.37, .005],
      ['grille', p.front, .31, .71, .017],
      ['plate', p.rear, .62, .90, .007],
    ]) {
      const deviation = bow(s => surface(x, s), start, end);
      assert.ok(deviation <= limit,
        `${name} at x=${x} bows by ${(deviation*1000).toFixed(1)} mm`);
    }
  }
});
