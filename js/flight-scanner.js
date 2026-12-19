// The same belt, flaps, scanner and status lamps at each airport.
import * as T from 'three';
import { Bag, boxAt } from './airliner-geom.js';
import { airportKit } from './airport-kit.js';

function luggage() {
  const b = new Bag();
  b.add(boxAt(0, 0.14, 0, 0.47, 0.28, 0.62), 0x156f86);
  b.add(boxAt(0, 0.13, 0, 0.474, 0.026, 0.624), 0x18263b);
  for (const x of [-0.21, 0.21]) {
    b.add(boxAt(x, 0.14, 0, 0.028, 0.29, 0.63), 0x193452);
    for (const y of [0.05, 0.23]) b.add(boxAt(x, y, -0.315, 0.045, 0.05, 0.06), 0x101622);
  }
  for (let i = -2; i <= 2; i++) b.add(boxAt(i * 0.072, 0.28, 0, 0.033, 0.02, 0.48), 0x358fa4);
  b.add(boxAt(0, 0.14, 0.33, 0.19, 0.035, 0.04), 0x152436);
  b.add(boxAt(0.114, 0.297, 0.2, 0.08, 0.008, 0.19), 0xfff5e3);
  const m = new T.Mesh(b.build(), new T.MeshPhongMaterial({ vertexColors: true, emissive: 0x101820 }));
  m.name = 'Příruční zavazadlo';
  return m;
}

export function scanner(scene, plan, scan) {
  const kit = airportKit(scene, 'Bezpečnostní kontrola');
  const { dir, lanes, point } = plan;
  const origin = point(lanes[0].u, lanes[0].arch);
  kit.group.position.set(origin.x, 0, origin.z);
  kit.group.rotation.y = plan.yaw;
  const bag = luggage(),
    leds = new T.Group();
  kit.group.add(bag, leds);
  const dark = 0x25364b,
    metal = 0xa6b6bd,
    blue = 0x185893;
  for (const l of lanes) {
    const x = l.u - lanes[0].u,
      b = l.belt - lanes[0].u;
    kit.box(b, 0.44, 0, 0.89, 0.78, 4, dark);
    for (let i = -16; i <= 16; i++) kit.box(b, 0.825, i * 0.12, 0.82, 0.026, 0.092, metal);
    if (dir < 0) {
      // The short pier transfer begins at the reader beside the security glass.
      kit.box(x - 0.67, 0.54, -4.41, 0.4, 1.08, 0.41, metal);
      kit.box(x - 0.67, 1.1, -4.41, 0.45, 0.06, 0.47, dark);
      kit.light(x - 0.67, 1.136, -4.41, 0.25, 0.016, 0.15, 0x52d5bf);
      kit.box(x - 0.67, 1.39, -4.57, 0.087, 0.58, 0.12, dark);
      kit.sign(x - 0.67, 1.61, -4.48, 0.73, 0.47, ['GATE', 'SCAN  PASS'], '#103757', '#ffffff', 0, 256);
      kit.sign(x, 2.52, -5.95, 2.52, 0.49, 'BOARDING    ↑', '#103757');
    }
    for (const s of [-1, 1]) {
      kit.box(b + s * 0.43, 0.83, 0, 0.055, 0.15, 4, metal);
      kit.box(b + s * 0.44, 1.125, 0, 0.1, 0.6, 1.68, blue);
      kit.box(x + s * 0.5, 1.08, 0, 0.12, 2.16, 0.37, metal);
      kit.box(x + s * 0.5, 0.15, 0, 0.155, 0.3, 0.47, dark);
      for (let j = -5; j <= 5; j++) kit.box(b + j * 0.069, 1.12, s * 0.83, 0.067, 0.53, 0.028, 0x192331);
    }
    kit.box(b, 1.47, 0, 0.99, 0.22, 1.69, blue);
    kit.box(x, 2.12, 0, 1.12, 0.19, 0.37, dark);
    kit.sign(x + 1, 2.65, 0, 3.45, 0.55, plan.home === 'EBLG' ? 'SÛRETÉ   /   SECURITY' : 'SECURITY    /    KONTROLA', '#103757', '#fff', dir > 0 ? Math.PI : 0);
    kit.sign(
      b,
      1.48,
      -0.86 * dir,
      0.87,
      0.165,
      'X-RAY   •   0' + (lanes.indexOf(l) + 1),
      '#13253b',
      '#fcce51',
      dir > 0 ? Math.PI : 0,
      256
    );
    kit.box(b - 0.69, 1.15, -0.5 * dir, 0.09, 0.7, 0.1, metal);
    kit.box(b - 0.69, 1.52, -0.57 * dir, 0.59, 0.42, 0.08, dark);
    kit.sign(
      b - 0.69,
      1.52,
      -0.62 * dir,
      0.53,
      0.36,
      [plan.home === 'EBLG' ? 'BAGAGES' : 'BAGGAGE', '  ↓  '],
      '#126673',
      '#fff',
      dir > 0 ? Math.PI : 0,
      256
    );
    for (const s of [-1, 1]) kit.light(x + s * 0.31, 0.018, -1.9 * dir, 0.035, 0.015, 2.3, 0x3eafad);
    const led = new T.Mesh(boxAt(x, 2.12, 0, 0.48, 0.07, 0.395), new T.MeshBasicMaterial());
    leds.add(led);
  }
  kit.finish();
  return {
    update(floor, night) {
      kit.group.position.y = floor;
      kit.update(night);
      bag.visible = !!scan.lane;
      if (scan.lane) bag.position.set(scan.lane.belt - lanes[0].u, 0.85, dir * (scan.progress - 0.5) * 3.26);
      leds.children.forEach((m, i) =>
        m.material.color.setHex(scan.lane === lanes[i] ? (scan.progress === 1 ? 0x39ffaa : 0xffb120) : 0x5987c3)
      );
    },
    dispose: kit.dispose,
  };
}
