// ---- landmarks-farset.js: the other silhouettes of the far skyline ----
// WORKER SAFE (pure kit), used by js/landmarksfar.js. The Old Town's two
// towers (whose near models js/landmarks-staromak.js and -tyn.js build, from
// the heights published in that survey), and the far halves of the wide
// landmarks whose near builders export one.

import { K } from './landmarkskit.js';
import { tynHelmet, tynNeedle } from './landmarks-tyn-spires.js';
import { lightTyn } from './landmarks-tyn-light.js';
import { TYN_HORIZON } from './landmarks-tyn-horizon.js';
import { nmFar } from './landmarks-nm.js';
import { zizkovFar, ZIZKOV } from './landmarks-zizkov.js';
import { petrinFar } from './landmarks-petrin.js';
import { vysehradFar } from './landmarks-vysehrad.js';
import { skyline as ludmila } from './vinohrady/basilica.js';

const SLATE = 0x3a3d40;

// A three-triangle recess for features still several pixels across in the
// middle of the handover. All dimensions are local to the outward face.
function lancet(face, x, r, d, sill, spring, tip) {
  const { k, nx, nz } = face;
  k.wall(face.xz(x - r, d), face.xz(x + r, d), sill, spring, nx, nz);
  k.tri(face.P(x - r, d, spring), face.P(x + r, d, spring), face.P(x, d, tip), nx, 0, nz);
}

/** Keep the asymmetry, eight needles per spire and the floodlight of buildTyn. */
function tynFar(kit, F) {
  const start = kit.s.pos.length;
  kit.floodFn = null;
  kit.set(0x8b8172, K.stone);
  F.box(-17.8, 12.5, -26, 28.2, 0, 20);
  kit.set(0x2c2f34, K.slate);
  F.roof(-17.8, 12.5, -26, 27.9, 20, 45, { alongV: true, hip0: 11, over: .4, gableHex: 0x8b8172 });
  kit.set(0xac9478, K.stone);
  F.slab([[-8.3, 10], [2.4, 10], [2.4, 35], [-2.95, 46], [-8.3, 35]], 28.2, 29.7);
  const west = F.sub(-2.95, 29.7);
  kit.set(0x443832, K.wood);
  lancet(west, 0, 2.67, .1, 10, 19.65, 24.1);
  lancet(west, 0, 2.31, .1, 24.65, 31.27, 35);
  for (let i = -3; i <= 3; i++) {
    const h = 41.5 - Math.abs(i) * 1.83;
    lancet(west, i * .96, .29, .1, 34.95 - Math.abs(i) * .65, h, h + .68);
  }
  west.box(-.14, .14, -.25, -.1, 45, 49.4);
  west.box(-.68, .68, -.25, -.1, 48.4, 48.7);
  kit.set(0xe4b858, K.metal);
  kit.lathe(west.ox, west.oz, [[.95, 24.7], [.48, 29.7], [.62, 31.5], [0, 32.3]], 5);
  for (const [u0, u1] of [[-17.6, -8.3], [2.4, 12.3]]) {
    const T = F.sub((u0 + u1) / 2, 24.85), hu = (u1 - u0) / 2, hv = 5.45;
    kit.set(0xaf9a7f, K.stone);
    // Sample the brightest part of the upward beam between base and gallery.
    T.box(-hu, hu, -hv, hv, 0, 34, null, false);
    T.box(-hu, hu, -hv, hv, 34, 50.5, null, false);
    kit.set(0x8b8172, K.stone);
    T.box(-hu - .6, hu + .6, -hv - .6, hv + .6, 47.1, 49.05, null, true, true);
    kit.set(0x282321, K.wood);
    for (let side = 0; side < 4; side++) {
      const face = T.sub(0, 0, 0, side * Math.PI / 2), d = (side % 2 ? hu : hv) + .08;
      for (const c of [-1.25, 1.25]) lancet(face, c, .89, d, 36.9, 43.4, 45);
      lancet(face, 0, .87, d, 21.3, 24.7, 26.4);
      lancet(face, 0, .38, d, 31.7, 32.76, 33.42);
    }
    tynHelmet(kit, T, hu, hv, 48, 50.5, { rise: 77, tip: 80, turretTop: 63, turretR: .85, over: .6 }, true);
    const k = 1 - (58 - 50.5) / (77 - 50.5) * .92;
    for (const [du, dv] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
      const [x, z] = T.xz(du * (hu + .25) * k, dv * (hv + .25) * k);
      tynNeedle(kit, x, z, 58, 2.2, .5, 69, true);
    }
  }
  lightTyn(F, start, true);
}

// The Powder Tower above the eastern roofs. Same frame and gallery as
// buildPrasna, with the tiny tracery omitted.
function powderFar(kit, F) {
  kit.set(0x5b534a, K.stone);
  F.box(-6.9, 6.9, -7.1, 7.1, 0, 45.8);
  kit.set(0x262b30, K.wood);
  for (let i = 0; i < 4; i++) {
    const face = F.sub(0, 0, 0, i * Math.PI / 2), d = i % 2 ? 7 : 7.2;
    for (const u of [-4.3, 0, 4.3]) {
      lancet(face, u, .7, d, 20, 23.3, 24.4);
      lancet(face, u, .9, d, 30, 34, 35.2);
    }
  }
  kit.set(0x766c60, K.stone);
  F.box(-7.6, 7.6, -7.8, 7.8, 43.1, 45, null, true, true);
  kit.set(0x2f3236, K.slate);
  F.pyramid(-7.15, 7.15, -7.35, 7.35, 45.8, 62, .08);
  kit.lathe(F.ox, F.oz, [[1.1, 61.5], [0, 65]], 6);
  for (const u of [-1, 1]) for (const v of [-1, 1]) {
    const [x, z] = F.xz(u * 7, v * 7.2);
    kit.lathe(x, z, [[1, 44], [1, 47], [0, 54]], 5);
  }
}

/** The Old Town Hall tower: an 11 m stone shaft to the gallery at 42.5, its four corner oriels and the steep roof to 69.5. */
function vezFar(kit, F) {
  kit.set(0x9a9284, K.stone);
  F.box(-5.6, 5.6, -5.4, 5.4, 0, 42.5);
  kit.set(0x80786c, K.stone);
  F.box(-6.3, 6.3, -6.1, 6.1, 42.5, 45);
  kit.set(SLATE, K.slate);
  F.pyramid(-5.8, 5.8, -5.6, 5.6, 45, 66, 0.1);
  for (const [du, dv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    const [x, z] = F.xz(du * 5.6, dv * 5.4);
    kit.lathe(x, z, [[1.1, 43], [1.1, 47], [0, 55]], 6);
  }
  const [x, z] = F.xz(0, 0);
  kit.lathe(x, z, [[0.5, 66], [0, 69.5]], 4);
}

export const FAR_EXTRA = [
  ludmila,
  { id: 'tyn', ground: 192.7, frame: [-95531.99, -6227.9, -0.954, 0.301], box: [-95565, -6262, -95500, -6195],
    home: [-95534.4, -6246.7], build: tynFar },
  { id: 'prasna-brana', ground: 194.55, frame: [-95173.025, -6177.777, -.95385, -.30029], box: [-95184, -6189, -95162, -6166], build: powderFar, flood: (x, y) => y < 44 ? .95 - .15*y/44 : .8 },
  ...TYN_HORIZON,
  { id: 'nm', ground: 216.6, frame: [-94945.68, -5250.54, -0.6663, -0.7457], box: [-95005, -5310, -94885, -5190], build: nmFar },
  { id: 'zizkov', ground: ZIZKOV.ground, frame: [...ZIZKOV.at, ...ZIZKOV.front], box: [-93525, -5505, -93480, -5465], build: zizkovFar, flood: () => 0.35 },
  { id: 'petrin', ground: 322.14, frame: [-97513.59, -5761.81, -0.6549, -0.7557], box: [-97528, -5776, -97499, -5747], build: petrinFar },
  { id: 'vysehrad', ground: 227.73, frame: [-95881.20, -3639.19, -0.9988, -0.0483], box: [-95912, -3657, -95852, -3622], build: vysehradFar, flood: (x, y) => 0.7 },
  { id: 'radnice-vez', ground: 192.1, frame: [-95680.9, -6155.2, 0.405, 0.914], box: [-95730, -6175, -95660, -6125], build: vezFar },
];
