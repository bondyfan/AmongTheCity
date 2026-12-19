// Small fittings seen at arm's length. Each moving assembly is a single mesh.
import * as T from 'three';
import { screens } from './flight-screens.js';
import { Bag, boxAt, cylAt } from './airliner-geom.js';
import { AIRLINER as A, seatAt } from './airliner-layout.js';

const floor = A.floorY;
const silver = 0xb7c5d0,
  ink = 0x1b2c40,
  white = 0xf3f3ed,
  teal = 0x17848b;
function kit(group, name, draw) {
  const b = new Bag();
  const box = (x, y, z, w, h, d, c) => b.add(boxAt(x, y, z, w, h, d), c);
  const cyl = (x, y, z, r, h, c) => b.add(cylAt(x, y, z, r, h, 18), c);
  draw(box, cyl, b);
  const m = new T.Mesh(b.build(), new T.MeshPhongMaterial({ vertexColors: true, shininess: 28, specular: 0x36393e }));
  // The reading light keeps the red release and the food visible at night.
  m.material.emissive.setScalar(0.32);
  m.material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      'totalEmissiveRadiance *= diffuseColor.rgb;'
    );
  };
  m.name = name;
  group.add(m);
  return m;
}
function lap(group, locked) {
  return kit(group, locked ? 'Pás • zapnuto' : 'Pás • volný', (box, cyl, b) => {
    for (const s of [-1, 1]) {
      const len = locked ? 0.198 : 0.127;
      b.add(
        new T.BoxGeometry(len, 0.021, 0.063)
          .rotateZ(-s * 0.23)
          .translate(s * (0.208 - len / 2), locked ? 0.093 : 0.089, 0),
        ink
      );
      box(s * 0.194, 0.015, 0, 0.033, 0.039, 0.079, 0x394659);
    }
    const x = locked ? 0 : 0.065;
    box(-x, 0.089, 0, 0.065, 0.016, 0.045, silver);
    box(x, 0.087, 0, 0.102, 0.026, 0.076, 0x374150);
    box(x, 0.102, 0, 0.094, 0.012, 0.07, silver);
    box(x, 0.112, 0.006, 0.068, 0.011, 0.04, locked ? 0x30898c : 0xd54333);
    box(x, 0.118, 0.008, 0.038, 0.003, 0.004, white);
  });
}
function meal(group, seat) {
  const m = kit(group, 'Oběd', (box, cyl) => {
    box(0, 0, 0, 0.413, 0.023, 0.276, 0xb2bfca);
    box(0, 0.021, 0, 0.387, 0.019, 0.25, ink);
    box(-0.052, 0.043, 0.018, 0.222, 0.035, 0.157, white);
    box(-0.052, 0.062, 0.018, 0.21, 0.01, 0.144, 0xe6be78);
    for (let i = 0; i < 5; i++) box(-0.086, 0.072, -0.033 + i * 0.025, 0.103, 0.02, 0.021, 0xa84b1c);
    for (let i = 0; i < 6; i++)
      cyl(0.01 + (i % 2) * 0.022, 0.075, -0.021 + 0.03 * Math.floor(i / 2), 0.014, 0.016, i % 2 ? 0x599a33 : 0xe6782e);
    cyl(0.125, 0.09, -0.046, 0.041, 0.12, white);
    cyl(0.125, 0.151, -0.046, 0.035, 0.002, 0xb6561b);
    cyl(0.128, 0.049, 0.061, 0.043, 0.034, 0xe99d44);
    box(-0.07, 0.038, -0.086, 0.16, 0.012, 0.033, silver);
  });
  m.position.set(seat.x, floor + 0.725, seat.z - 0.296);
  return m;
}
function lavatory(group) {
  const walls = kit(group, 'WC • zadní kabina', (box, cyl, b) => {
    // Entrance faces down the aisle. The door slides behind the short panel.
    box(0.96, 0.93, 11.61, 1.35, 1.86, 0.049, white);
    box(0.31, 0.93, 11.764, 0.045, 1.86, 0.29, 0xb2c2cf);
    box(0.31, 0.93, 12.858, 0.045, 1.86, 0.18, 0xb2c2cf);
    box(0.31, 1.842, 12.34, 0.045, 0.086, 0.89, ink);
    box(0.81, 0.021, 12.26, 1.17, 0.04, 1.25, 0x687d8b);
    box(1.38, 0.435, 12.24, 0.24, 0.89, 0.83, white);
    // Basin, mixer tap, mirror and soap.
    box(0.97, 0.43, 11.78, 0.53, 0.86, 0.27, silver);
    box(0.97, 0.883, 11.79, 0.57, 0.047, 0.31, white);
    b.add(new T.CylinderGeometry(0.13, 0.116, 0.01, 24).scale(1.4, 1, 0.8).translate(0.97, 0.91, 11.8), 0x6d92a3);
    box(0.97, 1.344, 11.65, 0.53, 0.62, 0.034, 0x657785);
    box(0.97, 1.344, 11.67, 0.484, 0.575, 0.012, 0xafced9);
    cyl(0.97, 0.962, 11.68, 0.016, 0.126, silver);
    box(0.97, 1.025, 11.732, 0.035, 0.035, 0.119, silver);
    cyl(0.76, 0.961, 11.82, 0.033, 0.11, teal);
    cyl(0.76, 1.027, 11.82, 0.012, 0.025, silver);
    // Toilet, seat, lid and flush control.
    cyl(1.08, 0.245, 12.514, 0.185, 0.411, white);
    cyl(1.08, 0.453, 12.514, 0.198, 0.037, silver);
    cyl(1.08, 0.473, 12.514, 0.142, 0.009, 0x20384a);
    b.add(new T.TorusGeometry(0.164, 0.028, 8, 24).rotateX(Math.PI / 2).translate(1.08, 0.485, 12.514), white);
    box(1.27, 0.651, 12.514, 0.04, 0.371, 0.36, white);
    box(0.913, 1.064, 12.927, 0.133, 0.122, 0.025, teal);
    box(0.913, 1.064, 12.907, 0.054, 0.054, 0.021, silver);
    box(0.69, 0.842, 12.909, 0.35, 0.035, 0.042, silver);
    box(0.744, 1.55, 11.55, 0.47, 0.23, 0.043, ink);
    // WC lettering and an arrow seen from row 14.
    for (const x of [0.63, 0.707, 0.784, 0.85]) box(x, 1.552, 11.519, 0.018, 0.112, 0.022, white);
    for (const [x, y, w] of [
      [0.707, 1.5, 0.172],
      [0.889, 1.5, 0.09],
      [0.889, 1.6, 0.09],
    ])
      box(x, y, 11.519, w, 0.018, 0.022, white);
  });
  walls.position.y = floor;
  return kit(group, 'WC • posuvné dveře', (box) => {
    box(0, 0.934, 0, 0.035, 1.86, 0.884, 0xd1dce4);
    box(-0.025, 0.977, 0.229, 0.054, 0.195, 0.054, ink);
    box(-0.039, 1.34, 0.24, 0.052, 0.044, 0.126, teal);
    box(0.033, 1, 0.23, 0.047, 0.16, 0.059, silver);
  });
}
export function cart(parent) {
  return kit(parent, 'Palubní servis', (box, cyl) => {
    box(0, 0.517, 0, 0.365, 0.853, 0.677, 0x708496);
    for (const s of [-1, 1]) {
      for (const d of [-1, 1]) box(s * 0.135, 0.065, d * 0.262, 0.073, 0.131, 0.078, ink);
      box(0, 0.92, s * 0.372, 0.35, 0.042, 0.063, ink);
      box(s * 0.181, 0.524, 0, 0.018, 0.71, 0.582, teal);
      for (let i = 0; i < 6; i++) {
        box(0, 0.21 + i * 0.111, s * 0.34, 0.315, 0.104, 0.019, silver);
        box(0, 0.24 + i * 0.111, s * 0.353, 0.117, 0.025, 0.02, ink);
      }
    }
    box(0, 0.96, 0, 0.401, 0.036, 0.694, ink);
    for (let i = 0; i < 3; i++) {
      cyl(-0.082, 1.075, i * 0.152 - 0.196, 0.049, 0.196, i === 0 ? 0xc33829 : 0x5ca7c8);
      cyl(-0.082, 1.193, i * 0.152 - 0.196, 0.024, 0.044, white);
      cyl(0.074, 1.045, i * 0.152 - 0.196, 0.046, 0.134, white);
      cyl(0.074, 1.114, i * 0.152 - 0.196, 0.039, 0.006, 0x502d22);
    }
    box(0, 1.04, 0.246, 0.285, 0.13, 0.127, 0xe4c89d);
  });
}

export function fittings(parent, row = 14) {
  const seat = seatAt(row, 'A');
  const group = new T.Group();
  parent.add(group);
  const displays = screens(group);
  const belts = [lap(group, false), lap(group, true)],
    tray = meal(group, seat),
    door = lavatory(group);
  for (const b of belts) b.position.set(seat.x, floor + 0.545, seat.z - 0.12);
  const legs = kit(group, 'Klín', (box, cyl, b) => {
    for (const s of [-1, 1]) {
      b.add(new T.SphereGeometry(1, 14, 9).scale(0.094, 0.082, 0.243).translate(s * 0.092, 0.04, -0.085), 0x304159);
      box(s * 0.092, -0.161, -0.276, 0.139, 0.371, 0.129, 0x283952);
      box(s * 0.092, -0.41, -0.36, 0.129, 0.116, 0.229, ink);
    }
  });
  legs.position.set(seat.x, floor + 0.49, seat.z - 0.02);
  return {
    dispose() {
      displays.dispose();
    },
    update(visible, seated, belted, food, open, trip, free, progress) {
      if (visible) displays.update(trip, free, progress);
      group.visible = visible;
      legs.visible = seated;
      belts[0].visible = !belted;
      belts[1].visible = belted;
      tray.visible = food;
      door.position.set(0.248, floor, 12.34 - 0.899 * open);
    },
    group,
  };
}
