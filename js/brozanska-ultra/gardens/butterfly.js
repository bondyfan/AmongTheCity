import { Group, Mesh } from 'three';
import { Batch, paint, pos } from './geometry.js';

// A single small white visiting the flowers. Both ends of each flight are
// actual flower heads. No collision, pathfinding or changes to the ped pool.
export function visitor(node, flowers, material) {
  const mesh = new Batch(),
    group = new Group();
  const cream = paint(0xfff6c2),
    ink = paint(0x392e24),
    gold = paint(0xf7cb67);
  const a = pos(0, 0, -0.009),
    b = pos(0.024, 0.002, -0.022);
  const c = pos(0.032, 0.003, -0.012),
    d = pos(0.024, 0.002, 0.003);
  const e = pos(0.018, 0.004, 0.018),
    f = pos(0.004, 0, 0.013);
  const g = pos(0.014, 0.002, -0.004);
  mesh.face(a, b, c, g, cream);
  mesh.face(g, c, d, pos(0.002, 0, 0.004), cream);
  mesh.face(a, g, pos(0.002, 0, 0.004), null, gold);
  mesh.face(pos(0, 0, 0.002), d, e, f, cream);
  mesh.face(b, pos(0.033, 0.003, -0.021), c, null, ink);
  mesh.rod(pos(0, 0, -0.01), pos(0, 0, 0.013), 0.002, 0.0008, ink, 5);
  mesh.rod(a, pos(0.005, 0.004, -0.02), 0.00042, 0.00033, ink, 4);
  const geo = mesh.finish();
  const right = new Mesh(geo, material),
    left = new Mesh(geo, material);
  left.scale.x = -1;
  group.name = 'Pieris';
  group.add(left, right);
  node.add(group);
  let t = 0;
  return {
    update({ sky, climate, dt }, near) {
      group.visible = near && !climate.bare && climate.rain < 0.12 && climate.autumn < 0.36 && sky.nightK < 0.1;
      if (!group.visible) return;
      t += dt;
      const i = Math.floor(t / 5),
        cycle = t - 5 * i,
        n = flowers.length;
      const from = flowers[(i * 5) % n],
        to = flowers[((i + 1) * 5) % n];
      const u = Math.min(1, cycle / 3.6),
        bell = Math.sin(Math.PI * u);
      group.position.lerpVectors(from, to, u * u * (3 - 2 * u));
      group.position.y += 0.022 + bell * (0.57 + 0.087 * Math.sin(7 * t) + 0.06 * Math.sin(3 * t));
      group.position.z += bell * (0.14 + 0.24 * Math.cos(4 * t));
      group.rotation.y = Math.atan2(from.x - to.x, from.z - to.z) + bell * 0.81 * Math.sin(t * 4);
      const flap = 0.52 + 0.62 * Math.sin(67 * t + 0.41 * Math.sin(5 * t));
      right.rotation.z = flap * bell + (1 - bell) * (1.07 + 0.19 * Math.sin(7 * t));
      left.rotation.z = -right.rotation.z;
    },
    dispose() {
      geo.dispose();
    },
  };
}
