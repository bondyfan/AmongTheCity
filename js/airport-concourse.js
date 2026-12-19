import * as T from 'three';
import { makeBoards } from './airport-boards.js';
import { airportKit } from './airport-kit.js';
import { inHall, PRG, LGG } from './airport-halls.js';
import { routesFrom } from './flight-trip.js';

const steel = 0x929fa5,
  dark = 0x22303b;
export function seats(k, x, z, colour) {
  k.box(x, 0.31, z, 3.8, 0.11, 0.14, steel);
  for (const dx of [-1.4, 1.4]) {
    k.box(x + dx, 0.16, z, 0.1, 0.32, 0.13, steel);
    k.box(x + dx, 0.045, z, 0.17, 0.09, 0.75, dark);
  }
  for (let i = -2.5; i < 3; i++) {
    const u = x + i * 0.62;
    k.box(u, 0.43, z, 0.56, 0.11, 0.52, colour);
    k.box(u, 0.69, z - 0.26, 0.56, 0.56, 0.09, colour, [-0.17, 0, 0]);
    k.box(u + 0.29, 0.61, z, 0.04, 0.05, 0.43, steel);
    k.box(u + 0.29, 0.51, z - 0.17, 0.04, 0.19, 0.05, steel);
  }
}

function checkIn(k, p) {
  const cz = p === PRG,
    row = p.row,
    trim = cz ? 0x284995 : p === LGG ? 0x143457 : 0x009b9d;
  const flights = routesFrom(cz ? 'LKPR' : p === LGG ? 'EBLG' : 'SEZ');
  for (const x of p.banks) {
    // Suspended workstation canopy with slotted aluminium cladding.
    k.box(x, 3.7, row - 1, 15, 0.8, 3.9, steel);
    for (let i = 0; i < 5; i++) k.box(x, 3.42 + i * 0.14, row + 0.97, 15, 0.045, 0.095, 0x596870);
    k.light(x, 3.27, row + 0.74, 14.6, 0.06, 0.12, 0xfff0d7);
    for (const dx of [-6.9, 6.9]) k.post(x + dx, 1.68, row - 2, 0.22, 3.36, steel);
    k.box(x, 0.54, row - 2.5, 14.6, 0.2, 0.6, dark);
    for (let i = -2; i <= 2; i++) {
      const a = x + i * 2.95,
        open = x === 0 && Math.abs(i) <= 1;
      const no = (cz ? 150 : 1) + (p.banks.indexOf(x) * 5 + i + 2);
      const f = flights[(i + 1 + flights.length) % flights.length];
      // A low scale belt and baggage dividers alongside the counter.
      k.box(a, 0.5, row, 1.83, 1, 0.87, cz || p === LGG ? 0xcbd1d3 : 0xa56539);
      k.box(a, 1.035, row, 1.94, 0.085, 0.99, dark);
      k.box(a, 0.19, row + 0.44, 1.82, 0.22, 0.038, trim);
      k.box(a, 0.65, row + 0.45, 1.8, 0.035, 0.038, steel);
      k.box(a - 0.47, 1.27, row, 0.1, 0.4, 0.06, steel);
      k.box(a - 0.47, 1.43, row, 0.56, 0.35, 0.08, dark);
      k.box(a + 1.4, 0.15, row - 0.3, 0.81, 0.3, 1.48, dark);
      for (const d of [1, 1.8]) k.box(a + d, 0.28, row - 0.3, 0.065, 0.51, 1.53, steel);
      for (let j = 0; j < 7; j++) k.box(a + 1.4, 0.309, row + 0.32 - j * 0.19, 0.73, 0.02, 0.025, steel);
      k.box(a, 2.77, row + 0.1, 0.085, 1.09, 0.09, steel);
      k.box(a, 2.57, row + 0.2, 2, 0.94, 0.13, 0x121a28);
      k.sign(
        a - 0.67,
        2.57,
        row + 0.28,
        0.57,
        0.82,
        String(no).padStart(2, '0'),
        open ? '#ffcd42' : '#194386',
        open ? '#10213b' : 'white',
        0,
        128
      );
      k.sign(
        a + 0.285,
        2.57,
        row + 0.28,
        1.3,
        0.82,
        open ? [f.no, f.to + (f.via ? ' via DXB' : '')] : ['Check-in', cz ? 'Uzavřeno' : p === LGG ? 'Fermé' : 'Closed'],
        open ? '#164ba5' : '#1c2a39',
        'white',
        0,
        256
      );
      if (open && i !== 0) {
        k.box(a + 1.4, 0.53, row - 0.1, 0.52, 0.45, 0.65, i < 0 ? 0xc75532 : 0x14697a);
        k.box(a + 1.4, 0.78, row - 0.1, 0.23, 0.05, 0.06, dark);
      }
    }
    for (const dx of [-6, -1.55, 1.55, 6]) {
      for (const d of [1.4, 4.4, 7.4]) {
        k.post(x + dx, 0.49, row + d, 0.054, 0.98, steel);
        k.post(x + dx, 0.035, row + d, 0.34, 0.07, dark);
        k.post(x + dx, 0.93, row + d, 0.091, 0.16, dark);
      }
      k.box(x + dx, 0.89, row + 4.4, 0.035, 0.085, 6, trim);
    }
    const label =
      x === 0
        ? (cz ? '↑   Odbavení' : '↑   Check-in') + '    ·    ' + flights.map(f => f.to).join('   /   ')
        : p === LGG ? (x < 0 ? '←   Départs   /   Departures' : 'Arrivées   /   Arrivals   →')
        : cz
          ? x < 0
            ? '←   Přestup   /   Transfer'
            : 'Přílety   /   Arrivals   →'
          : x < 0
            ? '←   Domestic flights'
            : 'Arrivals   →';
    k.sign(x, 4.75, row + 1, 13, 1.05, label, '#112136', '#ffdc67', 0, 1024);
    for (const dx of [-5, 5]) k.box(x + dx, 4.6, row + 0.9, 0.09, 1.3, 0.1, dark);
  }
}

function furnish(k, shell, p) {
  const { left: a, right: b, front: z, back: d, row: r } = p;
  const cz = p === PRG,
    centre = (a + b) / 2;
  k.floor(
    centre,
    (z + d) / 2,
    b - a,
    z - d,
    (c, shadow) => {
      c.fillStyle = cz ? '#64717e' : p === LGG ? '#506585' : '#418e8e';
      for (const u of [-3.6, 3.6]) c.fillRect(u, r + 1, 0.18, z - r - 1);
      for (const v of [z - 2, r + 8.8, r - 5, d + 4]) c.fillRect(a, v, b - a, 0.28);
      for (const x of p.banks) {
        shadow(x, r, 11, 2.6);
        for (const dx of [-6, -1.55, 1.55, 6]) shadow(x + dx, r + 4.4, 0.38, 4);
      }
      for (const x of p.seats) shadow(x, z - 6, 2.9, 1);
      for (const x of p.columns) for (const v of [z - 1, r - 4]) shadow(x, v, 2, 2);
    },
    cz || p === LGG ? '#b9b8b2' : '#dacfb6'
  );
  shell.box(centre, -0.69, (z + d) / 2, b - a, 1.36, z - d, 0x67696a);
  checkIn(k, p);
  for (const x of p.seats) seats(k, x, z - 6, cz || p === LGG ? 0x254677 : 0x22666c);
  for (const x of p.columns) {
    for (const v of [z - 1, r - 4]) {
      k.post(x, p.ceiling / 2, v, 0.46, p.ceiling, 0xe0e2e0);
      k.post(x, 0.55, v, 0.51, 1.1, steel);
    }
    for (const v of [z - 4, r + 4, r - 17, d + 9]) k.atlas.light(x, 0, v, 12, 10, 0xffdfae);
  }
  k.windowRun(a, b, r - 6.1, 0, 3.5, 3);
  k.box(centre, 3.69, r - 6.1, b - a, 0.38, 0.28, dark);
  shell.windowRun(a, b, d, 0, p.ceiling, 3);
  if (p !== LGG) for (const x of [a, b]) {
    const sign = x === a ? 1 : -1;
    shell.box(x, p.ceiling / 2, (z + d) / 2, 0.3, p.ceiling + 1, z - d, cz ? 0x83939b : 0xbc976d);
    for (let v = z - 0.5; v > d; v -= cz ? 1.5 : 0.6)
      k.box(x + sign * 0.17, p.ceiling / 2, v, 0.13, p.ceiling, cz ? 0.09 : 0.18, cz ? steel : 0x71442b);
    k.box(x + sign * 0.21, 3.8, (z + d) / 2, 0.19, 0.32, z - d, cz ? 0x173b6d : 0x146665);
    k.light(x + sign * 0.24, 3.6, (z + d) / 2, 0.12, 0.06, z - d, 0xffdb9b);
  }
  // Airside seating and the glazed passport-control line beyond the desks.
  for (let x = a + 6; x < b - 3; x += 9) {
    seats(k, x, d + 6, 0x355261);
    k.light(x, 4.7, d + 3, 6, 0.12, 0.19, 0xffe3b4);
    k.box(x, 4.7, d + 1.5, 0.075, 0.09, 3, dark);
    k.sign(x, 3.2, d - 0.18, 3, 0.85, cz ? 'PRAHA   ·   PRG' : p === LGG ? 'LIÈGE   ·   LGG' : 'MAHÉ   ·   SEZ', '#17394d', 'white', Math.PI, 384);
  }
}

export function concourse(scene, p, architecture) {
  const root = new T.Group();
  root.position.set(p.x, p.floor, p.z);
  root.rotation.y = p.heading;
  root.name = p.id + '-terminal';
  scene.add(root);
  const shell = airportKit(root, 'shell'),
    inside = airportKit(root, 'departures');
  architecture(shell, inside);
  furnish(inside, shell, p);
  // One live departure board in the sightline between the central and side banks.
  const cz = p === PRG,
    u = cz ? 17 : 10,
    v = p.row + 4.6;
  const screen = {
    u,
    v,
    y: 3.74,
    w: 6.2,
    h: 2.26,
    title: cz ? 'ODLETY    /    DEPARTURES' : 'DEPARTURES    /    DÉPARTS',
  };
  const board = makeBoards(inside.group, 0, screen);
  inside.box(u, screen.y, v, 6.37, 2.4, 0.2, dark);
  for (const x of [u - 2.4, u + 2.4]) inside.post(x, (4.9 + p.ceiling) / 2, v, 0.085, p.ceiling - 4.9, steel);
  shell.finish();
  inside.finish();
  return {
    setBoard: board.set,
    floor(x, z, maxY) {
      return maxY >= p.floor && inHall(p, x, z) ? p.floor : -Infinity;
    },
    covered(x, z) {
      return inHall(p, x, z);
    },
    lid(x, z) {
      return inHall(p, x, z) ? p.floor + p.ceiling - 1 : null;
    },
    outside(tx, tz, x, z) {
      return inHall(p, tx, tz) && !inHall(p, x, z);
    },
    update(k, at) {
      const d = Math.hypot(at.x - p.x, at.z - p.z);
      inside.group.visible = d < 430;
      shell.update(k);
      if (inside.group.visible) inside.update(k);
    },
    dispose() {
      board.dispose();
      shell.dispose();
      inside.dispose();
      root.removeFromParent();
    },
  };
}
