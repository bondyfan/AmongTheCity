import { cabin } from './panel-cab.js';
import { entranceLeaf } from './panel-entry-leaf.js';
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
      // Only the exposed part of a sliding leaf occupies the opening. The
      // pockets end inside the jamb, even next to a narrow stair flight.
      const width = lift ? (1 - opening) * w / 2 : glazed ? w / 2 : w - 0.012;
      if (width < 0.002) continue;
      const yaw = a + (lift ? 0 : (-s * side * opening * Math.PI) / 2);
      const hinge = lift ? s * (w - width) / 2 : (s * w) / 2;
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
            ? [0x9a613d, 0xbb885a, 0xb77343, 0xa6643f][d.num % 4]
            : 0x6a827b;
      const leaf = piece(
        0,
        h / 2,
        0,
        width,
        h,
        0.072,
        glazed ? (opaque ? 0x344953 : 0xb9d3d5) : col,
        glazed ? (opaque ? 'paint' : 'entryGlass') : lift ? 'brushed' : 'veneer',
      );
      leaf.target = target;
      solid.push(leaf);
      if (glazed && !opaque) {
        entranceLeaf(piece, leaf, s, width, h, p.block, d);
      } else if (glazed) {
        for (const x of [-1, 1]) piece(x * (width / 2 - 0.042), h / 2, 0, 0.082, h, 0.093, col);
        piece(0, h - 0.049, 0, width, 0.096, 0.092, col);
        piece(0, 0.15, 0, width, 0.3, 0.092, col);
        piece(0, 0.89, 0, width, 0.1, 0.092, col);
        leaf.grip = piece(-s * width * 0.34, 1.1, 0.089, 0.047, 0.55, 0.054, 0xe0dcc5);
      } else if (lift) {
        piece(-s * (width / 2 - .006), 1.04, .038, .012, h, .006, dark);
        if (width > w / 4 + .08) {
          const x = s * (width / 2 - w / 4);
          piece(x, 1.5, 0.04, 0.16, 0.51, 0.015, dark);
          piece(x, 1.5, 0.05, 0.115, 0.47, 0.012, 0x455657, 'satin');
        }
      } else {
        for (const sign of [-1, 1]) {
          const pivot = width * .35;
          piece(0, 1.52, sign * .041, .047, .047, .013, 0x302a21, 'plastic');
          piece(0, 1.52, sign * .05, .025, .025, .012, 0xe2bd77, 'spindle');
          piece(0, 1.52, sign * .058, .015, .015, .007, 0x0c1213, 'spindle');
          piece(pivot, 1.021, sign * .046, .101, .26, .024, 0x2d2925, 'plastic');
          piece(pivot, .965, sign * .061, .029, .029, .009, 0xbf9a56, 'spindle');
          piece(pivot, .955, sign * .067, .009, .029, .006, 0x151514);
          piece(pivot, 1.06, sign * .075, .052, .052, .05, 0xb99052, 'spindle');
          piece(pivot - .06, 1.012, sign * .039, .213, .062, .004, 0x241709, 'contact');
          const grip = piece(pivot - .075, 1.06, sign * .103, .188, .039, .039, 0xf3cb84, 'bar');
          if (sign > 0) leaf.grip = grip;
          else leaf.reverseGrip = grip;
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
    const bracket = make(u, y - 0.04, v, w + 0.06, 0.08, d + 0.05, 0xb6b4a9, 0, 'enamel');
    if (house.read(l).hp === 0) {
      solid.push(bracket);
      continue;
    }
    const decor = house.m?.homeDecor, flat = decor?.unit;
    const off = room && flat && decor.fi === house.fi && !decor.brightness &&
      u >= flat.u0 && u <= flat.u1 && v >= flat.v0 && v <= flat.v1;
    const lens = make(u, y - 0.126, v, w, 0.102, d, off ? 0xaaa79f : room ? 0xffe6bc : 0xfffbe9,
      0, off ? 'paint' : 'diffuser');
    if (house.detail) {
      for (const s of [-1, 1]) {
        make(u + s * (w / 2 + .009), y - .127, v, .031, .105, d + .012, 0xd8d4c7, 0, 'plastic');
        if (!room) make(u, y - .169, v + s * d / 2, w, .021, .016, steel, 0, 'brushed');
      }
      const hall = !room && Math.abs(v - p.block.middle) < .1;
      if (!off && (hall || room)) make(u, house.floor.y + .019, v, room ? 2.3 : 3.65, .002,
        room ? 2.25 : p.block.front - p.block.hall - .16, 0xffd49d, 0, 'bounce');
      if (!off) make(u, y - .009, v, w + .83, .003, d + .61, 0xffe5b3, 0, 'bounce');
    }
    lens.target = { kind: 'light', d: l };
    solid.push(lens);
    if (!off) lights.push(lens);
  }
  // Moving lift cars have real floors. The landing doors stay shut unless
  // a car is aligned with this exact opening.
  for (const [core, cab] of cabs) {
    if (cab.panel) cab.panel.visible = false;
    if (cab.mirror) cab.mirror.visible = false;
    if (!house.detail || cab.disabled || Math.abs(cab.y - house.floor.y) > p.sH + 1) continue;
    // At arrival the rider is released one tick before the doors start
    // moving. Keep the cabin around the player for that frame too.
    if (!cab.rider && !cab.open && cab.gate === 0 && !house.m.damaged) {
      const landing = house.floor.doors.find(d => d.core === core);
      if (!landing || house.read(landing).hp > 0) continue;
    }
    cabin(house, core, cab, make, solid, lights);
  }
  return { items, solid, lights };
}
