import { roomOf } from '../layout.js';
import { hashK } from '../site.js';

// Coordinates match the other stores: a is depth from the doors, b runs
// along the frontage. One source of truth for meshes, reach and collisions.
export function hobbyLayout(site, rec) {
  const room = roomOf(site), { r, at, W, D, bd } = room;
  const fixtures = [], colliders = [], points = [];
  function place(kind, a, b, w, d, h, extra) {
    const f = { kind, a, b, w, d, h, ...extra };
    const u = r.u0 + b, v = r.v1 - a;
    colliders.push([u - w/2, u + w/2, v - d/2, v + d/2]);
    fixtures.push(f);
    return f;
  }
  function point(kind, a, b) {
    const [x, z] = at(a, b);
    const p = { kind, a, b, x, z };
    points.push(p);
    return p;
  }
  // Inner service cores stay inaccessible. Fit the sales floor on the
  // larger side of each core, away from its blocked footprint.
  let lo = 0, hi = W, back = D;
  for (const ring of rec?.f.i ?? []) {
    const ab = ring.map(p => room.from(...p));
    const a = ab.map(p => p[0]), b = ab.map(p => p[1]);
    const l = Math.min(...b), h = Math.max(...b), front = Math.min(...a), end = Math.max(...a);
    place('core', (front + end)/2, (l + h)/2, h - l, end - front, site.hF - site.floor - .8);
    if (h < 0 || l > W || end < 0 || front > D) continue;
    if (front > 14 && bd > l - 5 && bd < h + 5) back = front;
    else if (l > W - h) hi = l;
    else lo = h;
  }
  const span = hi - lo, compact = back < 15;
  const middle = Math.max(lo + 2.2, Math.min(hi - 2.2, bd));
  const side = hi - middle >= middle - lo ? 1 : -1;
  const tillB = middle + side * Math.min(3.65, Math.max(hi - middle, middle - lo) - 1.6);
  const tillA = compact ? 1.75 : 3.45;
  const endA = Math.min(10.3, back - 2.2);
  const desk = place('desk', tillA, tillB, 2.6, 1.12, 1.65);
  const till = point('till', tillA + 1.35, tillB);
  const display = place('straps', endA, middle, 2.65, 1.2, 2.46);
  const shelf = point('straps', endA - 1.38, middle);
  const height = Math.min(5.35, site.hF - site.floor - 1.66);
  const kinds = ['tools', 'garden', 'timber', 'masonry', 'paint'];
  const start = compact ? 4.8 : 7.6;
  const rows = [];
  const pitch = Math.max(5.25, span / 22);
  for (const dir of [-1, 1]) {
    const reach = dir > 0 ? hi - middle : middle - lo;
    const offsetB = Math.min(4.55, reach - 1.15);
    if (offsetB < 3.65) continue;
    for (let i = 0; offsetB + i*pitch <= reach - 1.1; i++) {
      const b = middle + dir * (offsetB + i*pitch);
      // Narrow garden centres have only two aisles. A second set of
      // endcaps across the cross aisle gives timber and masonry a front.
      const narrow = span < 17;
      const n = Math.max(1, Math.ceil((back - start) / (narrow ? 14 : 22)));
      const len = (back - start - 2.1 - (n-1)*3.2) / n;
      if (len < 2) continue;
      const offset = (dir > 0 ? 1 : 0) + i*2;
      for (let j = 0; j < n; j++) {
        const a = start + len/2 + j*(len + 3.2);
        const dept = kinds[(offset + j*2) % kinds.length];
        rows.push(place('rack', a, b, 1.65, len, height, { dept, first: !j || narrow,
          variant: Math.floor(hashK(site.key, rows.length + 12) * 3) }));
      }
    }
  }
  // Low islands of sheet goods break up the centre run in deep halls.
  for (let a = endA + 9; a < back - 4; a += 14)
    place('island', a, middle, 2.4, 3.6, 1.22);
  return { kind: 'hobby', key: site.key, room, points, display, desk, shelf, till, fixtures, colliders, rows, middle, back, lo, hi };
}
