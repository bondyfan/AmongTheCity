import { cabin } from './panel-cab.js';
import { box } from './panel-view.js';

const dark = 0x323838,
  steel = 0x949c9d;
export function fixtures(house) {
  const { p, cabs } = house;
  const opaque = !house.detail && !house.preview;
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
        glazed ? (opaque ? 0x344953 : 0xb9d3d5) : col,
        glazed ? (opaque ? 'paint' : 'glass') : lift ? 'steel' : 'oak',
      );
      leaf.target = target;
      solid.push(leaf);
      if (glazed) {
        for (const x of [-1, 1]) piece(x * (width / 2 - 0.042), h / 2, 0, 0.082, h, 0.093, col);
        piece(0, h - 0.049, 0, width, 0.096, 0.092, col);
        piece(0, 0.15, 0, width, 0.3, 0.092, col);
        piece(0, 0.89, 0, width, 0.1, 0.092, col);
        leaf.grip = piece(-s * width * 0.34, 1.1, 0.089, 0.047, 0.55, 0.054, 0xe0dcc5);
      } else if (lift) {
        piece(0, 1.5, 0.04, 0.16, 0.51, 0.015, dark);
        piece(0, 1.5, 0.05, 0.115, 0.47, 0.012, 0x455657);
      } else {
        for (const sign of [-1, 1]) {
          piece(0, 1.52, sign * 0.044, 0.043, 0.043, 0.026, dark);
          piece(width * 0.35, 1.02, sign * 0.045, 0.096, 0.249, 0.029, dark);
          const grip = piece(width * 0.307, 1.06, sign * 0.095, 0.18, 0.039, 0.043, 0xe2cc94);
          if (sign > 0) leaf.grip = grip;
          else leaf.reverseGrip = grip;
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
  for (const [core, cab] of cabs) {
    if (cab.panel) cab.panel.visible = false;
    if (!house.detail || cab.disabled || Math.abs(cab.y - house.floor.y) > p.sH + 1) continue;
    if (!cab.rider && cab.gate === 0 && !house.m.damaged) {
      const landing = house.floor.doors.find(d => d.core === core);
      if (!landing || house.read(landing).hp > 0) continue;
    }
    cabin(house, core, cab, make, solid, lights);
  }
  return { items, solid, lights };
}
