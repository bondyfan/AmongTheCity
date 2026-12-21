// The street builder puts small objects at the end of the same geometry as
// the road. Varying its draw range costs neither another material nor a new
// worker job when a distant block comes closer.
const tiers = new WeakMap();
function streetMeshes(group) {
  let list = tiers.get(group);
  if (!list) {
    list = [];
    for (const mesh of group.children) {
      if (mesh.userData?.streetEnd != null || mesh.name === 'terraces' || mesh.name === 'streetDeco'
          || mesh.name === 'lampPosts' || mesh.name === 'parkPosts') list.push(mesh);
    }
    tiers.set(group, list);
  }
  return list;
}

export function streetDetail(group, eye, range) {
  const x = group.position.x - eye.x, z = group.position.z - eye.z;
  const d2 = x * x + z * z;
  for (const mesh of streetMeshes(group)) {
    const end = mesh.userData.streetEnd;
    if (end != null) {
      mesh.geometry.drawRange.count = d2 > range * range ? end : Infinity;
      mesh.castShadow = d2 < 260 * 260;
    } else {
      const r = mesh.name === 'terraces' ? .74 * range
        : mesh.name === 'streetDeco' ? range : 1.45 * range;
      mesh.visible = d2 < r * r;
    }
  }
}

export function updateStreetDetail(world, eye, far, tier) {
  const range = Math.min(tier === 'high' || tier === 'ultra' ? 385 : tier === 'low' ? 210 : 270, Math.max(175, far * .86));
  const last = world.streetFocus;
  if (last && Math.abs(last.x - eye.x) + Math.abs(last.z - eye.z) < 8 && Math.abs(last.range - range) < 12) return;
  world.streetFocus = { x: eye.x, z: eye.z, range };
  for (const group of world.built.values()) if (group) streetDetail(group, eye, range);
}
