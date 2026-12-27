import { Vector3 } from 'three';
import { groundRay } from '../shot-ground.js';

// The mesh can be offset from the collision surface. Sample only loaded
// triangles, including roads that originate in the neighbouring chunk.
const down = new Vector3(0, -1, 0), origin = new Vector3();
const stepCache = new WeakMap();

// The entrance apron is a batch of visual boxes below the lobby slab.
// Extract broad horizontal treads only when that batch is redrawn.
function apron(model, x, z, max) {
  const mesh = model.house?.fixed?.meshes?.paint;
  if (!mesh?.visible || model.house.fi !== 0) return -Infinity;
  const { version, array: a } = mesh.instanceMatrix;
  let cache = stepCache.get(mesh);
  if (!cache || version !== cache.version) {
    const floor = model.plan.floors[0].y;
    const steps = [];
    for (let i = 0; i < mesh.count * 16; i += 16) {
      const top = a[i + 13] + a[i + 5] / 2;
      if (top > floor + .002 || top < floor - .5 || a[i + 5] < .04 || a[i + 5] > .25) continue;
      const w = Math.hypot(a[i], a[i + 2]), d = Math.hypot(a[i + 8], a[i + 10]);
      if (w < .65 || d < .21 || Math.abs(a[i + 9]) > .001) continue;
      steps.push({ x: a[i + 12], z: a[i + 14], top, c: a[i] / w, s: a[i + 2] / w, w: w / 2, d: d / 2 });
    }
    cache = { version, steps };
    stepCache.set(mesh, cache);
  }
  let y = -Infinity;
  for (const t of cache.steps) {
    const dx = x - t.x, dz = z - t.z;
    if (t.top <= max && Math.abs(dx * t.c + dz * t.s) <= t.w &&
        Math.abs(dz * t.c - dx * t.s) <= t.d) y = Math.max(y, t.top);
  }
  return y;
}

export function contactFloor(world, x, z, y) {
  const max = y + .46;
  // The hall slab and its sloped apron sit above the terrain raycast.
  const hall = world.antiStrike?.floor?.(x, z, max);
  if (hall != null && hall >= y - .48 && hall <= max) return hall;
  // The terrain ray passes through raised station paving and stair treads.
  const platform = world.stationPassages?.walkSurface?.(x, z, max);
  if (platform != null && platform <= max && platform >= y - .48) return platform;
  // Standalone shops and their entrance ramps sit above the terrain mesh.
  let inside = world.stores?.floor?.(x, z, max) ?? -Infinity;
  for (const m of world.interiors.models.values()) {
    const b = m.bb;
    if (x < b.minX - 1.6 || x > b.maxX + 1.6 || z < b.minZ - 1.6 || z > b.maxZ + 1.6) continue;
    inside = Math.max(inside, m.supportY(x, z, max), apron(m, x, z, max));
  }
  if (inside >= y - .05) return inside;
  const hit = groundRay(world, origin.set(x, max, z), down, .94);
  if (hit && hit.material !== 'water' && hit.normal.y > .66) inside = Math.max(inside, max - hit.distance);
  return inside >= y - .48 ? inside : y;
}
