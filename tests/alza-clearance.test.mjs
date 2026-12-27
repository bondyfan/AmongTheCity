import test from 'node:test';
import assert from 'node:assert/strict';
import { WALK } from '../js/config.js';
import { tenantSize } from '../js/stores/alza/branch.js';
import { pickupLayout } from '../js/stores/alza/layout.js';

// Standalone units fit in half-metre steps. Tenants follow the frontage,
// including widths just either side of the extra furniture thresholds.
function* sizes() {
  for (const width of [5.2, 6.2, 7.6, 9, 10.6]) {
    for (let depth = 7.5; depth <= 13; depth += .5) {
      yield { width, depth, height: 3.05, door: 1.9 };
    }
  }
  for (let len = 12; len <= 23; len += .25) yield tenantSize({ len });
}

test('Alza payment kiosks clear the pickup counter even in shallow units', () => {
  for (const size of sizes()) {
    const { items } = pickupLayout(size);
    const desk = items.find(o => o.type === 'desk');
    const pay = items.find(o => o.type === 'pay');
    const gapX = Math.abs(pay.x - desk.x) - (pay.w + desk.w) / 2;
    const gapZ = Math.abs(pay.z - desk.z) - (pay.d + desk.d) / 2;
    // Include the lip of the countertop.
    assert.ok(Math.max(gapX, gapZ) >= .021, `PayBox touches counter in ${size.width} × ${size.depth}`);
  }
});

test('Alza has a continuous player-width route from the door into every stock aisle', () => {
  for (const size of sizes()) {
    const { items, gate, split, depth } = pickupLayout(size);
    // Sweep the player's circular footprint along each straight segment.
    function walk(x0, z0, x1, z1) {
      for (const { type, x, z, w, d } of items) {
        const dx = Math.max(0, Math.min(x0, x1) - x - w / 2, x - w / 2 - Math.max(x0, x1));
        const dz = Math.max(0, Math.min(z0, z1) - z - d / 2, z - d / 2 - Math.max(z0, z1));
        assert.ok(Math.hypot(dx, dz) >= WALK.radius, `${type} blocks passage in ${size.width} × ${depth}`);
      }
    }
    const cross = split - .72;
    walk(0, 0, 0, -.84);
    walk(0, -.84, gate, -.84);
    walk(gate, -.84, gate, cross);
    const racks = items.filter(o => o.type === 'rack').sort((a, b) => a.x - b.x);
    assert.ok(racks.length >= 2);
    for (let i = 1; i < racks.length; i++) {
      const x = (racks[i - 1].x + racks[i].x) / 2;
      walk(gate, cross, x, cross);
      walk(x, cross, x, -depth + .72);
    }
  }
});
