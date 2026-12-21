// The front wall is at v = 0. Between the backs of the piers and the
// entrances a second barrel vault runs along the entire arcade.
import { K, hash2 } from './landmarkskit.js';
import { floorAt } from './landmarks-passage.js';

export const BACK = -2.55, PIER_BACK = -.78;
export const PIERS = [[-16.4, -15.54], [-12, -11.08], [-7.54, -6.46], [-2.72, -1.8], [1.94, 2.8]];
const SPRING = 2.22, RISE = 1.68, TOP = 4.26, N = 16;
const MID = (BACK + PIER_BACK) / 2, SPAN = (PIER_BACK - BACK) / 2;
const STONE = 0xb9a890, EDGE = 0xd4c4a8, IRON = 0x403931;
const foot = (F, u, v) => floorAt(F.k, ...F.xz(u, v), .14);
const clamp = x => Math.min(1, Math.max(0, x));

// Bake occlusion into just the new vertices in the chunk. The same stone
// fades from the daylight at the arch to a warm patch near the flagstones.
function shelter(F, first, lamps) {
  const { s, ground } = F.k;
  for (let i = first; i < s.pos.length; i += 3) {
    const [u, v] = F.local(s.pos[i], s.pos[i + 2]);
    const y = s.pos[i + 1] - ground;
    const depth = clamp((.03 - v) / 2.18);
    const low = clamp(1 - y / 2.7), ceiling = clamp((y - 1.9) / 1.7);
    const recess = clamp((BACK + .43 - v) / .48);
    let side = Infinity;
    for (const [a, b] of PIERS) side = Math.min(side, Math.max(0, a - u, u - b));
    const contact = 1 - clamp(Math.hypot(side, Math.max(PIER_BACK - v, v - .11, 0)) / .52);
    const base = clamp((.79 - y) / .62);
    const shade = (1 - .24 * Math.sqrt(depth)) * (1 - .28 * ceiling * depth)
      * (1 - recess * (.08 + .18 * ceiling)) * (1 - .49 * contact * base);
    s.col[i] *= shade * (1 + depth * low * .21);
    s.col[i + 1] *= shade * (1 + depth * low * .09);
    s.col[i + 2] *= shade * (1 - depth * low * .09);
    // Soft pools of lantern light, scaled by the same uniform as the windows.
    const uv = i / 3 * 2;
    if (depth > 0 && s.uv[uv + 1] === 0) {
      let light = 0;
      for (const [x, h] of lamps) {
        const d2 = (u - x) ** 2 + (v - BACK - .15) ** 2 + (y - h) ** 2;
        light += .055 / (1 + 3.2 * d2);
      }
      s.uv[uv + 1] = light * depth;
    }
  }
}

function paving(F) {
  // Use local coordinates for the shared weather-aware flagstone material.
  // Extra vertices around the bases hold their contact shadows in the mesh.
  const k = F.k;
  const us = PIERS.flatMap(([l, r], i) => [l - .38, l, r, r + (i === PIERS.length - 1 ? .02 : .38),
    ...(i + 1 < PIERS.length ? [(r + PIERS[i + 1][0]) / 2] : [])]);
  const vs = [BACK - .06, BACK + .24, MID, PIER_BACK - .4, PIER_BACK, -.24, .12, .47, .87];
  const strips = vs.map(v => us.map(u => ({
    p: F.P(u, v, foot(F, u, v)), uv: [.5 + (v - MID) / 512, .5 + u / 512],
  })));
  const tri = (a, b, c) => k.tri(a.p, b.p, c.p, 0, 1, 0, a.uv, b.uv, c.uv);
  for (let j = 1; j < strips.length; j++) {
    k.set(j === strips.length - 1 ? 0x827b72 : 0x9d9082, K.flagstone);
    const [a, b] = [strips[j - 1], strips[j]];
    for (let i = 1; i < us.length; i++) {
      tri(a[i - 1], a[i], b[i]);
      tri(a[i - 1], b[i], b[i - 1]);
    }
  }
  k.set(0x756657, K.stone);
  const drop = k.terrain ? .32 : .14;
  const edge = (a, b) => k.quad(a, b, [b[0], b[1] - drop, b[2]], [a[0], a[1] - drop, a[2]],
    b[2] - a[2], 0, a[0] - b[0]);
  const front = strips.at(-1);
  for (let i = 1; i < us.length; i++) edge(front[i].p, front[i - 1].p);
  for (let j = 1; j < strips.length; j++) {
    edge(strips[j - 1][0].p, strips[j][0].p);
    edge(strips[j].at(-1).p, strips[j - 1].at(-1).p);
  }
}

const angle = i => Math.PI * i / N;
const height = i => SPRING + RISE * Math.sin(angle(i));

// A groin vault is the higher of two intersecting elliptic barrels. Join
// their four webs along the exact diagonals so the openings stay continuous.
function vault(F, r) {
  const k = F.k;
  k.set(0xc6b399);
  for (const sign of [-1, 1]) for (let i = 0; i < N / 2; i++) {
    const x = j => Math.cos(angle(j));
    const a = (j, t) => F.P(sign * r * x(j), MID + SPAN * t, height(j));
    const b = (j, t) => F.P(r * t, MID + sign * SPAN * x(j), height(j));
    for (const p of [a, b]) for (const end of [-1, 1]) {
      k.quad(p(i, end), p(i, x(i) * end), p(i + 1, x(i + 1) * end), p(i + 1, end), 0, -1, 0);
    }
  }
}

function arch(F, r, index) {
  const k = F.k;
  const p = (i, v, t = 0) => F.P((r + t) * Math.cos(angle(i)), v, height(i) + t * Math.sin(angle(i)));
  for (let j = 0; j < N; j++) {
    const u = r * Math.cos(angle(j)), next = r * Math.cos(angle(j + 1));
    k.set(0xd0c1a8);
    k.quad(p(j, 0), p(j + 1, 0), F.P(next, 0, TOP), F.P(u, 0, TOP), F.nx, 0, F.nz);
    k.set(0xb3a38e, K.stone);
    k.quad(p(j, 0), p(j + 1, 0), p(j + 1, PIER_BACK), p(j, PIER_BACK), 0, -1, 0);
    // Trace the exposed profile only. The keystone stands proud of its neighbours.
    const key = j === N / 2 - 1 || j === N / 2;
    const band = key ? .285 : .215, face = key ? .19 : .115;
    const profile = [[0, 0], [face + .045, 0], [face, .065], [face, band], [0, band]];
    const color = [0xbbae97, 0xc3b59f, 0xcbbba1][Math.floor(3 * hash2(j, index))];
    for (let n = 1; n < profile.length; n++) {
      const a = i => p(i, ...profile[n - 1]), b = i => p(i, ...profile[n]);
      k.set(key || n === 2 ? EDGE : color);
      k.quad(a(j), b(j), b(j + 1), a(j + 1), F.nx, n === 1 ? -1 : n === 4 ? 1 : 0, F.nz);
      if (key) {
        const left = j < N / 2, i = left ? j : j + 1, sign = left ? 1 : -1;
        k.tri(p(i, 0), a(i), b(i), sign * F.ux, 0, sign * F.uz);
      }
    }
  }
  vault(F, r);
}

function pier(F, l, r, i) {
  const k = F.k;
  const base = foot(F, (l + r) / 2, 0);
  const low = k.terrain ? base - .52 : 0;
  k.set(0x827464, K.stone);
  F.box(l - .06, r + .06, PIER_BACK - .06, .16, low, base + .34);
  k.set(STONE, K.stone);
  F.box(l, r, PIER_BACK, .08, base + .34, SPRING, null, false);
  for (const [y, w, h, color] of [[base + .32, .085, .105, 0xa5957d],
    [SPRING - .24, .038, .09, 0x8e7f6a], [SPRING - .15, .09, .15, EDGE]]) {
    k.set(color);
    F.box(l - w, r + w, PIER_BACK - w, .102 + w, y, y + h, null, true, true);
  }
  k.set(0xd0c1a8);
  F.face('f', l, r, 0, 0, SPRING, TOP);
  F.face('b', l, r, PIER_BACK, PIER_BACK, SPRING, TOP);
  if (!i) F.face('l', l, r, PIER_BACK, 0, SPRING, TOP);
  if (i === PIERS.length - 1) F.face('r', l, r, PIER_BACK, 0, SPRING, TOP);
  // The barrel continues behind the full width of the pier.
  const p = (x, j) => F.P(x, MID + SPAN * Math.cos(angle(j)), height(j));
  k.set(0xb9a790);
  for (let j = 0; j < N; j++) {
    k.quad(p(l, j), p(r, j), p(r, j + 1), p(l, j + 1), 0, -1, 0);
    if (!i) {
      const top = n => F.P(l, MID + SPAN * Math.cos(angle(n)), TOP);
      k.quad(p(l, j), p(l, j + 1), top(j + 1), top(j), -F.ux, 0, -F.uz);
    }
  }
  if (i > 0 && i < PIERS.length - 1) {
    const x = (l + r) / 2;
    // A shallow respond carries the spring of the vault at the house wall.
    k.set(0xc5b49a, K.stone);
    F.box(x - .22, x + .22, BACK, BACK + .098, low, SPRING, { b: false }, false);
    k.set(EDGE);
    F.box(x - .32, x + .32, BACK, BACK + .157, SPRING - .17, SPRING, { b: false }, true, true);
    const disc = rad => Array.from({ length: 10 }, (_, n) =>
      [x + rad * Math.cos(n * Math.PI / 5), 3.44 + rad * Math.sin(n * Math.PI / 5)]);
    k.set(EDGE); F.slab(disc(.226), 0, .068);
    k.set(IRON, K.metal); F.slab(disc(.154), .068, .092);
  }
}

// Four individual entrances. Wood and iron in the recesses get no sky
// emission. A little light through the fanlights comes on with the town.
function entrance(F, id, floor) {
  const k = F.k, r = [.78, .65, .71, .84][id], h = [2.26, 2.08, 2.24, 2.17][id];
  const color = [0x966344, 0x64837a, 0x743c26, 0x977154][id];
  const bottom = k.terrain ? floor - .27 : 0;
  const box = (a, b, y, top, v, d) => F.box(a, b, v, d, y, top, { b: false }, true, true);
  k.set(0x2d241d, K.wood);
  box(-r, r, floor, floor + h, 0, .02);
  const Y = floor + h;
  const arc = (a, t) => [t * Math.cos(a), Y + t * Math.sin(a) * .85];
  for (let j = 0; j < 10; j++) {
    const a = Math.PI * j / 10, b = Math.PI * (j + 1) / 10;
    k.set(j === 4 || j === 5 ? EDGE : STONE);
    F.slab([arc(a, r), arc(a, r + .18), arc(b, r + .18), arc(b, r)], 0, .162);
    k.set(0x776451, K.metal);
    k.gl = id === 1 ? .045 : .18;
    const onFan = t => F.P(r * Math.cos(t), .035, Y + r * Math.sin(t) * .85);
    k.tri(F.P(0, .035, Y), onFan(a), onFan(b), F.nx, 0, F.nz);
    if (j % 2 === 1) {
      k.set(IRON, K.metal);
      F.slab([[-.02, Y], arc(a - .027, r), arc(a + .027, r), [.02, Y]], .04, .072);
    }
  }
  for (const side of [-1, 1]) {
    const x = side * (r + .09);
    k.set(STONE, K.stone);
    box(x - .09, x + .09, bottom, Y, 0, .16);
    k.set(EDGE);
    box(x - .136, x + .136, Y - .112, Y + .025, 0, .199);
    const c = side * r / 2, w = r / 2 - .028;
    k.set(color, K.slats);
    box(c - w, c + w, floor, Y, .02, .055);
    for (const [a, b] of [[.18, .83], [1.01, h - .18]]) {
      k.set(0x2a211e, K.wood);
      box(c - w + .08, c + w - .08, floor + a, floor + b, .055, .074);
      const glazed = id % 2 && a > 1;
      k.set(glazed ? 0x506273 : color, glazed ? K.metal : K.wood);
      if (glazed) k.gl = id === 1 ? .025 : .15;
      box(c - w + .12, c + w - .12, floor + a + .04, floor + b - .04, .074, .1);
      if (glazed) {
        k.set(color, K.wood);
        const mid = floor + (a + b) / 2;
        box(c - w + .12, c + w - .12, mid - .025, mid + .025, .1, .13);
        box(c - .022, c + .022, floor + a, floor + b, .1, .13);
      }
    }
    k.set(0xefd089, K.metal);
    box(side * .102 - .028, side * .102 + .028, floor + .84, floor + 1.09, .056, .15);
  }
  k.set(0x372a21, K.wood);
  box(-r, r, Y - .06, Y + .03, .04, .12);
  k.set(0x887767, K.stone);
  box(-r - .16, r + .16, bottom, floor + .035, 0, .21);
}

function lantern(F, x, y) {
  const k = F.k, p = F.xz(x, BACK + .17);
  k.set(IRON, K.metal);
  F.box(x - .045, x + .045, BACK, BACK + .185, y + .14, y + .21);
  k.lathe(...p, [[.13, y + .135], [.05, y + .23], [0, y + .296]], 6);
  k.lathe(...p, [[0, y - .235], [.115, y - .14]], 6);
  k.set(0xffdf9a, K.metal);
  k.gl = .95;
  k.lathe(...p, [[.105, y - .14], [.13, y + .135]], 6);
}

export function schoolArcade(F) {
  const k = F.k, first = k.s.pos.length, lamps = [];
  paving(F);
  for (const [i, [l, r]] of PIERS.entries()) {
    pier(F, l, r, i);
    const next = PIERS[i + 1]?.[0];
    if (next === undefined) break;
    const x = (r + next) / 2;
    arch(F.sub(x, 0), (next - r) / 2, i);
    const door = x + [-.4, .45, -.22, .29][i];
    entrance(F.sub(door, BACK), i, foot(F, door, BACK));
    const lamp = door + (i % 2 ? -1.32 : 1.36), y = foot(F, lamp, BACK) + 2.03;
    lantern(F, lamp, y);
    lamps.push([lamp, y]);
  }
  const left = PIERS[0][0], right = PIERS.at(-1)[1];
  const low = k.terrain ? -.85 : 0;
  k.set(0xead8b9);
  const ys = [low, .7, 1.4, 2, 2.5, 3.16, TOP];
  for (let j = 1; j < ys.length; j++) for (let x = left; x < right; x += .52)
    F.face('f', x, Math.min(x + .52, right), BACK, BACK, ys[j - 1], ys[j]);
  F.face('l', right - .07, right, BACK, PIER_BACK, low, TOP);
  k.set(0x867665, K.stone);
  F.box(left, right, BACK, BACK + .014, low, .59, { b: false });
  for (const [y, h, d, color] of [[4.13, .11, .13, 0x9b8b73], [4.24, .13, .26, EDGE], [4.37, .048, .28, 0x716253]]) {
    k.set(color, K.stone);
    F.box(left, right, 0, d, y, y + h, { b: false }, true, true);
  }
  shelter(F, first, lamps);
}
