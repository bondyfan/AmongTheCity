import { SURF } from '../../surfaces.js';

// The baked sidewalk of way 141571338 already rounds the intersection.
// A second, 1.8 m wide OSM footway (141574117) crosses its inner kerb
// and stops in K Labišti. Identify its untextured slab and skirts by
// distance to their actual centreline, never by index in the worker batch.
const way = [[1624.3, -3759], [1580.3, -3767.5], [1567.8, -3768.9], [1548.7, -3767.4]];
const edges = way.slice(1).map(([x, z], i) => {
  const [a, b] = way[i], dx = x - a, dz = z - b;
  const length = Math.hypot(dx, dz);
  return { a, b, x: dx / length, z: dz / length, length };
});

function onSlab(x, z) {
  if (x < 1548.4 || x > 1621.1 || z < -3770.5 || z > -3758.6) return false;
  return edges.some(e => {
    const dx = x - e.a, dz = z - e.b;
    const run = dx * e.x + dz * e.z;
    const side = dx * e.z - dz * e.x;
    return run > -.3 && run < e.length + .3 &&
      (Math.abs(Math.abs(side) - .9) < .02 || Math.abs(Math.abs(side) - 1.45) < .02);
  });
}

// Six 55 cm stripes on a single horizontal plane. The pad slopes away
// by 10 cm here. Replace this particular set with paint on the pad itself.
function onStripe(x, z) {
  const dx = x - 1618.75, dz = z + 3755.06;
  const u = .98005 * dx + .1987 * dz, v = .98005 * dz - .1987 * dx;
  return u > 1.9 && u < 7.85 && v > 1.7 && v < 5.65;
}

// The two flat road end discs poke through the sloping junction pad
// at the outermost bars. Both octagons lie wholly inside this pad.
function onEnd(position, i, x, z, east, scale) {
  if (Math.abs(x - (east ? 1628.29 : 1618.75)) > .18 ||
      Math.abs(z - (east ? -3753.32 : -3755.06)) > .18) return false;
  for (let j = i + 1; j <= i + 2; j++) {
    if (position.getY(j) !== position.getY(i)) return false;
    const r = scale * Math.hypot(position.getX(j) - position.getX(i), position.getZ(j) - position.getZ(i));
    if (Math.abs(r - 4.25) > .007) return false;
  }
  return true;
}

export function fitJunction(mesh, ox, oz, east = false) {
  const original = mesh.geometry;
  const { position, surf, uv } = original.attributes;
  if (original.index || !uv || !surf) return null;
  // geomcodec transfers short streets as normalized int16 with a
  // uniform mesh scale. Synchronous builds already use metre positions.
  const scale = mesh.scale.x;
  const hidden = [], paint = [], disc = [];
  for (let i = 0; i < position.count; i += 3) {
    const s = surf.getX(i);
    if (s === SURF.asphalt && onEnd(position, i, ox + scale * position.getX(i),
      oz + scale * position.getZ(i), east, scale)) {
      disc.push(i);
    }
    if (east || (s !== SURF.paint && s !== SURF.pavers && s !== SURF.concrete)) continue;
    const check = s === SURF.paint ? onStripe : onSlab;
    let j = i;
    for (; j < i + 3; j++) {
      const graded = s === SURF.paint && uv.getY(j) === 1;
      if ((!graded && (uv.getX(j) || uv.getY(j))) ||
          !check(ox + scale * position.getX(j), oz + scale * position.getZ(j))) break;
    }
    if (j === i + 3) (s === SURF.paint ? paint : hidden).push(i);
  }
  const crossing = paint.length === 12;
  if (crossing) hidden.push(...paint);
  if ((crossing || east) && disc.length === 8) hidden.push(...disc);
  if (!hidden.length) return null;
  // Preserve the worker's streetEnd, draw range and shadow pass. Keep the
  // streamed geometry untouched for a quality change or walking away.
  const local = original.clone();
  const xyz = local.attributes.position.array;
  for (const i of hidden) {
    const a = i * 3;
    xyz.copyWithin(a + 3, a, a + 3);
    xyz.copyWithin(a + 6, a, a + 3);
  }
  mesh.geometry = local;
  // CityWorld may shed this group before the next layer update.
  const shed = () => original.dispose();
  local.addEventListener('dispose', shed);
  return {
    crossing,
    restore() {
      local.removeEventListener('dispose', shed);
      if (mesh.geometry === local) mesh.geometry = original;
      local.dispose();
    },
  };
}
