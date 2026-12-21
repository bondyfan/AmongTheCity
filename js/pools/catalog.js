// Absolute decimetres for the first vertex, then signed decimetre deltas.
// Make fresh objects every time a previously evicted tile comes back.
function ring(numbers) {
  const out = [];
  let x = 0, z = 0;
  for (let j = 0; j < numbers.length; j += 2) {
    x += numbers[j];
    z += numbers[j + 1];
    out.push([x / 10, z / 10]);
  }
  return out;
}

export function readPools(rows) {
  return rows?.map(([source, kind, restricted, outer, islands, roof]) => {
    const pool = { pool: true, source, kind, private: !!restricted, o: ring(outer),
      outdoor: kind === 'raised' || kind === 'flush' || kind === 'covered' };
    const box = pool.bounds = [Infinity,Infinity,-Infinity,-Infinity];
    for (const [x,z] of pool.o) {
      box[0] = Math.min(box[0],x); box[1] = Math.min(box[1],z);
      box[2] = Math.max(box[2],x); box[3] = Math.max(box[3],z);
    }
    if (islands?.length) pool.i = islands.map(ring);
    if (roof) pool.roof = { h: roof[0], o: ring(roof[1]) };
    return pool;
  });
}

export function nearPool(pool,x,z,r=0) {
  const b = pool.bounds;
  return pool.outdoor && (!b || (x>=b[0]-r && z>=b[1]-r && x<=b[2]+r && z<=b[3]+r));
}
