// Metres in the pier's own frame. Keep the river samples and the stone
// outline together. The boat code only consumes the original pier stations.
export const WIDTH = 5, HALF_PIER = 4, REACH = 4.4, RIVER_END = 330;
export const TIP = WIDTH + REACH;

// Water is meshed before buildings on both paths. The actual river may be
// fitted to the banks instead of lying in a level pool. Store just the three
// heights per cutwater, scoped to the tile's bridge way. Nothing is written
// onto a map feature, copied to another worker or retained after tile eviction.
const levels = new WeakMap();
export function measurePier(ways, station, axis, g) {
  const [x, z, dx, dz, nx, nz] = axis;
  const { position, normal } = g.attributes;
  const sample = (along, offset) => {
    const px = x + dx * along + nx * offset, pz = z + dz * along + nz * offset;
    let best = 36, y;
    for (let i = 0; i < position.count; i++) {
      const ax = position.getX(i) - px, az = position.getZ(i) - pz;
      const d = ax*ax + az*az;
      if (d < best) { best = d; y = position.getY(i); }
      if (!normal || g.index || i%3 || d > 144) continue;
      // Interpolate on the drawn triangle. Only fall back to the nearest
      // vertex if the corner lies beyond the clipped edge of this chunk.
      const bx = position.getX(i+1) - px, bz = position.getZ(i+1) - pz;
      const cx = position.getX(i+2) - px, cz = position.getZ(i+2) - pz;
      const a = bx*cz - bz*cx, b = cx*az - cz*ax, c = ax*bz - az*bx;
      const area = a+b+c;
      if (Math.abs(area)>1e-8 && a*area>=0 && b*area>=0 && c*area>=0)
        return (a*position.getY(i)+b*position.getY(i+1)+c*position.getY(i+2))/area;
    }
    return y;
  };
  const centre = sample(0,0);
  if (centre == null) return;
  const marks = [-1,1].map(e => [
    sample(-HALF_PIER,e*WIDTH) ?? centre,
    sample(0,e*TIP) ?? centre,
    sample(HALF_PIER,e*WIDTH) ?? centre,
  ]);
  for (const way of ways) {
    if (!levels.has(way)) levels.set(way, new Map());
    levels.get(way).set(station, marks);
  }
}

export function waterline(ways, station, side, fallback) {
  for (const way of ways ?? []) {
    const marks = levels.get(way)?.get(station);
    if (marks) return marks[Number(side>0)];
  }
  return [fallback, fallback, fallback];
}
