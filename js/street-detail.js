import { CHUNK } from './config.js';
import { streetRange } from './settings-distance.js';

// The street builder puts small objects at the end of the same geometry as
// the road. Varying its draw range costs neither another material nor a new
// worker job when a distant block comes closer.
const tiers = new WeakMap();
function streetMeshes(group, fade) {
  let list = tiers.get(group);
  if (!list) {
    list = [];
    for (const mesh of group.children) {
      if (mesh.userData?.streetEnd != null || mesh.name === 'terraces' || mesh.name === 'streetDeco'
          || mesh.name === 'lampPosts' || mesh.name === 'parkPosts') {
        fade?.mark(mesh);
        list.push(mesh);
      }
    }
    tiers.set(group, list);
  }
  return list;
}

export function streetDetail(group, eye, range) {
  const x = group.position.x - eye.x, z = group.position.z - eye.z;
  // Only cull the whole batch once even the nearest corner has faded.
  // Leave room for travel between checks and signs beside a cell boundary.
  const pad = eye.fade ? CHUNK / 2 + 12 : 0;
  const dx = Math.max(0, Math.abs(x) - pad), dz = Math.max(0, Math.abs(z) - pad);
  const d2 = dx * dx + dz * dz;
  for (const mesh of streetMeshes(group, eye.fade)) {
    const end = mesh.userData.streetEnd;
    if (end != null) {
      mesh.geometry.drawRange.count = d2 > range * range ? end : Infinity;
      mesh.castShadow = x * x + z * z < 260 * 260;
    } else {
      const r = mesh.name === 'terraces' ? .74 * range
        : mesh.name === 'streetDeco' ? range : 1.45 * range;
      mesh.visible = d2 < r * r;
    }
  }
}

export function updateStreetDetail(world, eye, far, settings) {
  const s = typeof settings === 'string' ? { preset: settings } : settings;
  const range = Math.min(streetRange(s), Math.max(CHUNK, far), (s.viewChunks ?? 6) * CHUNK);
  const last = world.streetFocus, fade = world.streetFade;
  if (last && Math.abs(last.x - eye.x) + Math.abs(last.z - eye.z) < 8 && Math.abs(last.range - range) < 1) return;
  if (fade) fade.range.value = range;
  const focus = world.streetFocus = { x: eye.x, z: eye.z, range, fade };
  for (const group of world.built.values()) if (group) streetDetail(group, focus, range);
}
