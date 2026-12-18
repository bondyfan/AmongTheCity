import { box } from './panel-view.js';

const dark = 0x323838,
  steel = 0x949c9d;
export function fixtures(house) {
  const { p, fi, cabs } = house;
  const items = [],
    solid = [],
    lights = [];
  const make = (u, y, v, w, h, d, col, a, style) => {
    const b = box(p, u, y, v, w, h, d, col, a, style);
    items.push(b);
    return b;
  };
  for (const d of house.floor.doors) {
    const { role, width: w, u, v, side, angle: a = 0 } = d;
    const attr = house.read(d);
    const y = house.floor.y,
      h = Math.min(house.floor.h - 0.04, role === 'entry' ? 2.34 : 2.08);
    const lift = role === 'lift',
      glazed = role === 'entry' || role === 'vestibule';
    const target = { kind: 'door', d };
    if (attr.hp === 0) continue;
    const opening = house.opening(d);
    for (const s of lift || glazed ? [-1, 1] : [-1]) {
      const width = lift || glazed ? w / 2 : w - 0.012;
      const yaw = a + (lift ? 0 : (-s * side * opening * Math.PI) / 2);
      const hinge = lift ? s * (w / 4 + (opening * w) / 2) : (s * w) / 2;
      const cx = u + hinge * Math.cos(a) - (lift ? 0 : s * width * 0.5 * Math.cos(yaw));
      const cv = v + hinge * Math.sin(a) - (lift ? 0 : s * width * 0.5 * Math.sin(yaw));
      const piece = (x, t, z, W, H, D, col, style) =>
        make(
          cx + x * Math.cos(yaw) + z * Math.sin(yaw),
          y + t,
          cv + x * Math.sin(yaw) - z * Math.cos(yaw),
          W,
          H,
          D,
          col,
          yaw,
          style,
        );
      const col = lift
        ? steel
        : glazed
          ? p.block.ink
          : role === 'flat'
            ? [0x875032, 0xb57b50, 0x985434, 0x80563c][d.num % 4]
            : 0x6a827b;
      const leaf = piece(
        0,
        h / 2,
        0,
        width,
        h,
        0.072,
        glazed ? 0x9ec9cb : col,
        glazed ? 'glass' : lift ? 'paint' : 'oak',
      );
      leaf.target = target;
      solid.push(leaf);
      if (glazed) {
        for (const x of [-1, 1]) piece(x * (width / 2 - 0.042), h / 2, 0, 0.082, h, 0.093, col);
        piece(0, h - 0.049, 0, width, 0.096, 0.092, col);
        piece(0, 0.15, 0, width, 0.3, 0.092, col);
        piece(0, 0.89, 0, width, 0.1, 0.092, col);
        piece(-s * width * 0.34, 1.1, 0.089, 0.047, 0.55, 0.054, 0xe0dcc5);
      } else if (lift) {
        piece(0, 1.5, 0.04, 0.16, 0.51, 0.015, dark);
        piece(0, 1.5, 0.05, 0.115, 0.47, 0.012, 0x455657);
      } else {
        for (const sign of [-1, 1]) {
          piece(0, 1.52, sign * 0.044, 0.043, 0.043, 0.026, dark);
          piece(width * 0.35, 1.02, sign * 0.045, 0.096, 0.249, 0.029, dark);
          piece(width * 0.307, 1.06, sign * 0.095, 0.18, 0.039, 0.043, 0xe2cc94);
          for (const k of [-1, 1]) piece(k * width * 0.404, 1.02, sign * 0.037, 0.026, 1.82, 0.017, 0x774426);
        }
      }
      if (attr.hp < 100) {
        for (let i = 0; i < Math.ceil((100 - attr.hp) / 13); i++)
          piece(
            Math.sin(i * 9) * width * 0.28,
            1.16 + 0.38 * Math.cos(i * 13.4),
            0,
            0.05 + (i % 3) * 0.035,
            0.069,
            0.112,
            dark,
          );
      }
    }
  }
  for (const l of house.floor.lamps) {
    const { u, v, room } = l,
      y = house.floor.y + house.floor.h;
    const w = room ? 0.48 : 1.04,
      d = room ? 0.48 : 0.29;
    const bracket = make(u, y - 0.04, v, w + 0.06, 0.08, d + 0.05, dark);
    if (house.read(l).hp === 0) {
      solid.push(bracket);
      continue;
    }
    const lens = make(u, y - 0.126, v, w, 0.102, d, room ? 0xffdda1 : 0xfffce5, 0, 'white');
    lens.target = { kind: 'light', d: l };
    solid.push(lens);
    lights.push(lens);
  }
  // Moving lift cars have real floors. The landing doors stay shut unless
  // a car is aligned with this exact opening.
  if (house.detail)
    for (const [core, cab] of cabs) {
      if (cab.disabled || Math.abs(cab.y - house.floor.y) > p.sH + 1) continue;
      const {
          liftU: x,
          lift: { shaft: s },
        } = core,
        z = s.v0 + 1.02;
      const top = Math.min(2.28, p.sH - 0.3),
        y = cab.y;
      make(x, y - 0.05, z, 1.91, 0.1, 2.1, 0x585453, 0, 'terrazzo');
      make(x, y + top, z, 1.9, 0.08, 1.9, steel);
      const fixture = { id: 'cab' + cab.id, room: true, cab };
      if (house.read(fixture).hp > 0) {
        const lens = make(x, y + top - 0.083, z, 0.73, 0.062, 0.75, 0xffefc6, 0, 'white');
        lens.target = { kind: 'light', d: fixture };
        solid.push(lens);
        lights.push(lens);
      }
      for (const a of [-1, 1]) {
        make(x + a * 0.865, y + top * 0.5, z, 0.055, top, 1.84, 0xbeb9a6);
        make(x + a * 0.795, y + 0.985, z, 0.076, 0.064, 1.67, steel);
      }
      solid.push(make(x, y + top / 2, z + 0.856, 1.73, top, 0.06, 0xb4a38c, 0, 'oak'));
      make(x, y + 1.48, z + 0.82, 1.25, 1.02, 0.024, 0x91a6aa);
      // Digital in-car storey display, updated by the moving cabin batch.
      const n = Math.max(0, Math.round((cab.y - p.y0) / p.sH));
      make(x, y + 1.47, z + 0.786, 0.63, 0.4, 0.046, 0x172125);
      for (const [i, digit] of [...String(n)].entries()) {
        const mask = [63, 6, 91, 79, 102, 109, 125, 7, 127, 111][+digit];
        for (const [j, [du, dy]] of [
          [0, 1],
          [1, 0.5],
          [1, -0.5],
          [0, -1],
          [-1, -0.5],
          [-1, 0.5],
          [0, 0],
        ].entries()) {
          if (mask & (1 << j))
            make(
              x + (n > 9 ? i * 0.21 - 0.105 : 0) + du * 0.072,
              y + 1.47 + dy * 0.127,
              z + 0.755,
              du ? 0.022 : 0.127,
              du ? 0.108 : 0.022,
              0.016,
              0xff9f40,
              0,
              'white',
            );
        }
      }
      make(x, y + 0.949, z + 0.77, 1.65, 0.075, 0.068, steel);
      make(x + 0.821, y + 1.24, z - 0.5, 0.05, 0.8, 0.42, dark);
      for (let i = 0; i < Math.min(p.storeys, 16); i++)
        make(
          x + 0.783,
          y + 0.93 + Math.floor(i / 2) * 0.085,
          z - 0.582 + (i % 2) * 0.156,
          0.027,
          0.057,
          0.072,
          i === cab.selected ? 0xffb837 : steel,
          0,
          'white',
        );
      if (cab.rider && cab.gate < 0.7) solid.push(make(x, y + 1, z - 0.95, 1.7, 2, 0.065, steel));
    }
  return { items, solid, lights };
}
