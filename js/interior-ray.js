// Ray against a yawed box, in metres. Only allocate a hit after all three
// slabs agree. Both the shell and the moving fixtures use the same test.
export function boxHit(b, o, d, limit, model) {
  const x = o.x - b.x,
    y = o.y - b.y,
    z = o.z - b.z;
  const c = Math.cos(b.yaw),
    s = Math.sin(b.yaw);
  let near = -Infinity,
    far = Infinity,
    axis = 0,
    sign = 1;
  for (let i = 0; i < 3; i++) {
    const a = i === 0 ? c * x - s * z : i === 1 ? y : s * x + c * z;
    const v = i === 0 ? c * d.x - s * d.z : i === 1 ? d.y : s * d.x + c * d.z;
    const r = i === 0 ? b.hx : i === 1 ? b.hy : b.hz;
    if (Math.abs(v) < 1e-9) {
      if (Math.abs(a) > r) return null;
      continue;
    }
    const front = (-Math.sign(v) * r - a) / v;
    if (front > near) {
      near = front;
      axis = i;
      sign = -Math.sign(v);
    }
    far = Math.min(far, (Math.sign(v) * r - a) / v);
    if (far < near || far < 0 || near > limit) return null;
  }
  const distance = Math.max(0, near);
  let section;
  if (b.kind==='glass' && b.plain===false) {
    // Match the exact plane the player sees, independent of ray direction.
    const t=(near+far)/2;
    const u=(c*(x+t*d.x)-s*(z+t*d.z))/b.hx;
    const v=(y+t*d.y)/b.hy;
    const frame=Math.abs(u)<.048 || Math.abs(v-.36)<.034 || Math.abs(u)>.922 || Math.abs(v)>.956;
    section=frame ? -1 : (u>0?1:0)+(v>.36?2:0);
    if(!frame && (b.openMask & (1<<section))) return null;
  }
  const normal =
    axis === 0
      ? { x: c * sign, y: 0, z: -s * sign }
      : axis === 1
        ? { x: 0, y: sign, z: 0 }
        : { x: s * sign, y: 0, z: c * sign };
  return {
    distance,
    point: { x: o.x + d.x * distance, y: o.y + d.y * distance, z: o.z + d.z * distance },
    normal,
    kind: b.target?.kind ?? 'solid',
    model,
    box: b, section,
  };
}

export function traceModels(models, o, d, max) {
  if (!(max > 0) || !Number.isFinite(o.x + o.y + o.z + d.x + d.y + d.z) || !(d.x || d.y || d.z)) return null;
  let hit = null;
  for (const m of models) {
    const { minX, maxX, minZ, maxZ } = m.bb;
    const dx = Math.abs(o.x - (minX + maxX) / 2),
      dz = Math.abs(o.z - (minZ + maxZ) / 2);
    if (dx > (maxX - minX) / 2 + 4 + Math.abs(d.x) * max || dz > (maxZ - minZ) / 2 + 4 + Math.abs(d.z) * max) continue;
    // Reject whole buildings beside the ray before walking the spatial hash.
    const cross = (o.x - (minX + maxX) / 2) * d.z - (o.z - (minZ + maxZ) / 2) * d.x;
    if (Math.abs(cross) > ((maxX - minX) / 2 + 4) * Math.abs(d.z) + ((maxZ - minZ) / 2 + 4) * Math.abs(d.x)) continue;
    const test = (b) => {
      if (b.dead) return;
      const h = boxHit(b, o, d, max, m);
      if (h && (!hit || h.distance < max)) {
        hit = h;
        max = h.distance;
      }
    };
    m.tracePieces(o, d, max, test);
    m.house?.trace(test);
  }
  return hit;
}
