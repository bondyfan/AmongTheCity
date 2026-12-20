// Only the posts and rigid equipment are solid. Open gates, goal mouths,
// swing seats and netting remain passable. Index lifetime follows the mesh.
export function sportCollision(built, green, pos, radius, y) {
  if (!built || !green) return false;
  let hit = false;
  for (const f of green) {
    if (!f._sport) continue;
    const a = built.get(f._home)?.userData?.sports?.[f._id];
    if (!a) continue;
    for (let i = 0; i < a.length; i += 5) {
      if (y < a[i + 3] - 1.7 || y > a[i + 3] + a[i + 4] + 0.13) continue;
      const dx = pos.x - a[i],
        dz = pos.z - a[i + 1],
        r = radius + a[i + 2],
        d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      const k = r / Math.sqrt(d2 || 1);
      pos.x = a[i] + (d2 ? dx * k : r);
      pos.z = a[i + 1] + dz * k;
      hit = true;
    }
  }
  return hit;
}
