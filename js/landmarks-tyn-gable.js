// The stepped stonework and gilt relief above the great west window of Týn.
import { K } from './landmarkskit.js';
import { GOLD } from './landmarks-parts.js';
import { rib, westLancets } from './landmarks-tyn-stone.js';

const LIGHT = 0xd4bb92, STONE = 0x9b866d, DARK = 0x645443;
const SIDES = [-1, 1];

// A clustered shaft with a splayed foot, collar and pointed finial.
function spire(F, u, v, y, h, r) {
  const [x, z] = F.xz(u, v);
  const k = F.k.set(STONE, K.stone);
  k.lathe(x, z, [[0, y - .5], [r * 1.15, y], [r, y + .42], [r * .73, h]], 6);
  k.set(LIGHT, K.stone);
  k.lathe(x, z, [[r, h], [r * 1.3, h + .23], [r, h + .37]], 6);
  k.set(DARK, K.stone);
  k.lathe(x, z, [[r, h + .37], [0, h + 2.05]], 6);
}

function pediment(F) {
  const k = F.k.set(STONE, K.stone);
  F.slab([[-5.38, 34.93], [5.38, 34.93], [0, 45.46]], -1.65, 0);
  // Seven blind arches in the tympanum, stepping up to the summit.
  for (let i = -3; i <= 3; i++) {
    const x = i * .96, low = 34.95 - Math.abs(i) * .65, high = 41.5 - Math.abs(i) * 1.83;
    const A = F.sub(x, 0);
    k.set(0x5c4d40, K.stone);
    A.slab([[-.31, low], [.31, low], [.31, high], [0, high + .68], [-.31, high]], -.06, .085);
    k.set(0xb39c7b, K.stone);
    A.slab([[-.1, low], [.1, low], [.1, high - .58], [0, high - .16], [-.1, high - .58]], .04, .18);
    rib(A, high, .36, .72, .1, .09, LIGHT);
  }
  for (const s of SIDES) {
    // Paired mouldings up the rakes, with crockets breaking the outline.
    for (const [dy, thick, v0, v1, hex] of [
      [-1.57, .95, -.07, .23, DARK], [-.76, .35, -.15, .41, LIGHT],
      [-.44, .7, -1.83, .51, 0x76634e], [.21, .29, -1.91, .61, LIGHT],
    ]) {
      const a = 34.93 + dy, b = 45.46 + dy;
      k.set(hex, K.stone);
      F.slab([[s * 5.38, a], [0, b], [0, b + thick], [s * 5.38, a + thick]], v0, v1);
    }
    for (let j = 1; j <= 7; j++) {
      const u = s * .63 * j, y = 45.8 - j * 1.235;
      k.set(0x917d62, K.stone);
      F.slab([[u, y - .37], [u + s * .55, y + .28], [u + s * .49, y + .99],
        [u + s * .26, y + .58], [u - s * .09, y]], -.36, .32);
    }
    spire(F, s * 4.12, .29, 22.15, 36.88, .34);
    spire(F, s * 2.84, .2, 24.9, 33.25, .26);
    spire(F, s * 3.42, .17, 26.9, 30.75, .21);
    // Hood over the niche.
    k.set(DARK, K.stone);
    F.slab([[s * 2.67, 31.3], [0, 34.78], [0, 35.68], [s * 2.67, 32.2]], -.04, .43);
    k.set(LIGHT, K.stone);
    F.slab([[s * 2.84, 31.6], [0, 35.43], [0, 35.79], [s * 2.84, 31.98]], .04, .56);
  }
  spire(F, 0, .38, 35.23, 36.46, .22);
  spire(F, 0, -.22, 44.16, 46.18, .35);
  k.set(DARK, K.stone);
  F.box(-.095, .095, -.31, -.12, 47.15, 49.45);
  F.box(-.64, .64, -.32, -.11, 48.51, 48.73, null, true, true);
}

// A relief built from offset elliptical sections. Twist the ridges of the
// mantle from the supporting hip to the weighted hem. The folds are cut in
// the metal so a grazing sun and the night wash pick out the same silhouette.
function sculpture(F, colour, n, sections) {
  const k = F.k.set(colour, K.metal);
  let prev;
  for (const [y, x, v, w, d, fold = 0, twist = 0] of sections) {
    const row = [];
    for (let i = 0; i < n; i++) {
      const t = i * 2 * Math.PI / n + twist;
      const r = i % 2 ? 1 - fold : 1;
      row.push(F.P(x + Math.sin(t) * w * r, v + Math.cos(t) * d * r, y));
    }
    if (prev) for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      k.quad(prev[i], prev[j], row[j], row[i], 0, 0, 0);
    }
    prev = row;
  }
}

function madonna(F) {
  const k = F.k, [x, z] = F.xz(0, .05);
  k.set(STONE, K.stone);
  k.lathe(x, z, [[.35, 23.88], [.65, 24.27], [1.32, 24.6], [1.25, 24.86]], 8);
  k.set(LIGHT, K.stone);
  k.lathe(x, z, [[1.25, 24.86], [1.46, 24.97], [1.46, 25.13], [0, 25.13]], 8);
  const gold = 0xe7b84f, light = 0xffdf8b, deep = 0xa27839;
  // Carved rays behind the crown.
  k.set(0x926229, K.metal);
  // A dished plate fixes the rays to the back of the niche.
  const rim = i => F.P(.6 * Math.sin(i * Math.PI / 8), -.67, 30.72 + .6 * Math.cos(i * Math.PI / 8));
  for (let i = 0; i < 16; i++)
    k.tri(F.P(0, -1.18, 30.72), rim(i), rim(i + 1), F.nx, 0, F.nz);
  k.set(0xbf8630, K.metal);
  for (let i = -6; i <= 6; i++) {
    const t = i * .29, a = Math.sin(t), b = Math.cos(t), r = i % 2 ? 1.03 : 1.32;
    const P = (h, w, d) => F.P(a * h + b * w, d, 30.72 + b * h - a * w);
    const c = P(r, 0, -.77), m = P(.68, 0, -.56);
    for (const w of [-.095, .095])
      k.tri(P(.49, w, -.71), m, c, F.nx, 0, F.nz);
  }
  sculpture(F, gold, 20, [
    [25.09, -.06, .13, 1.17, .87, .27, -.21], [25.36, -.04, .11, 1.02, .87, .24, -.25],
    [26.19, .035, .14, .92, .8, .28, -.16], [27.05, .065, .16, .86, .76, .24, -.04],
    [27.87, -.014, .12, .92, .74, .18, .23], [28.43, -.13, .11, .82, .68, .13, .35],
    [29.16, -.22, .08, .68, .61, .09], [29.75, -.13, .01, .84, .55, .07],
    [30.07, -.15, 0, .31, .29],
  ]);
  // Veil, oval of the bowed head, brow and crown.
  sculpture(F, deep, 12, [
    [29.49, -.21, -.18, .96, .64, .19], [30.28, -.16, -.08, .57, .51, .08],
    [30.96, -.07, .02, .44, .48], [31.15, -.06, .05, 0, 0],
  ]);
  sculpture(F, gold, 8, [
    [29.85, -.16, .21, .22, .21], [30.26, -.12, .28, .18, .18],
  ]);
  sculpture(F, light, 12, [
    [30.03, -.09, .43, .12, .14], [30.29, -.09, .31, .34, .4],
    [30.73, -.13, .23, .38, .42], [31.01, -.11, .2, .28, .31],
  ]);
  sculpture(F, GOLD, 6, [[30.31, -.085, .71, 0, 0], [30.34, -.085, .69, .067, .097], [30.6, -.1, .6, 0, 0]]);
  for (const s of SIDES) {
    // Brow and the fold of the long veil over each shoulder.
    sculpture(F, 0xbc8a40, 6, [
      [30.46, -.1 + s * .14, .622, 0, 0], [30.51, -.1 + s * .14, .61, .127, .06],
      [30.57, -.1 + s * .14, .598, 0, 0],
    ]);
    sculpture(F, GOLD, 7, [
      [29.41, -.15 + s * .69, .35, 0, 0], [29.92, -.15 + s * .47, .32, .16, .17],
      [30.58, -.12 + s * .4, .2, .12, .17], [30.94, -.12 + s * .25, .16, .12, .17],
    ]);
  }
  sculpture(F, GOLD, 14, [
    [30.78, -.13, .2, .41, .47], [30.94, -.13, .2, .5, .49],
    [31.25, -.13, .2, .55, .54, .38], [31.28, -.13, .2, 0, 0],
  ]);
  for (let i = 0; i < 7; i++) {
    const t = i * 2 * Math.PI / 7;
    const P = (a, r, h) => F.P(-.13 + r * Math.sin(t + a), .2 + r * Math.cos(t + a), h);
    k.set(light, K.metal);
    const [nx, nz] = F.dir(Math.sin(t), Math.cos(t));
    for (const s of SIDES)
      k.tri(P(0, .59, 31.52), P(s * .32, .46, 31.12), P(0, .59, 31.12), nx, 0, nz);
  }
  // Sleeves and folded arms. The left forearm supports the child.
  sculpture(F, GOLD, 10, [
    [27.48, -.82, .25, 0, 0], [27.72, -.79, .29, .46, .42, .24],
    [28.59, -.86, .39, .38, .34, .18], [29.61, -.69, .09, .36, .34],
    [29.87, -.53, .07, 0, 0],
  ]);
  sculpture(F, gold, 8, [
    [28.3, -.75, .53, .16, .21], [28.64, -.83, .67, .28, .29],
    [29.13, -.2, .83, .19, .23], [29.23, -.09, .84, .19, .19],
  ]);
  sculpture(F, light, 7, [
    [29.14, -.18, .83, .14, .15], [29.36, .12, .87, .148, .14], [29.57, .33, .77, 0, 0],
  ]);
  sculpture(F, GOLD, 10, [
    [27.91, .75, .31, 0, 0], [28.27, .73, .47, .41, .44, .18],
    [28.63, .64, .36, .45, .55], [29.59, .54, .08, .28, .3],
    [29.84, .44, .01, 0, 0],
  ]);
  sculpture(F, light, 8, [
    [28.27, .21, .94, 0, 0], [28.5, .45, .89, .41, .25], [28.68, .65, .73, .29, .26],
  ]);
  sculpture(F, 0xd59837, 10, [
    [28.54, .7, .69, .29, .31], [29.13, .69, .65, .45, .38, .19],
    [29.68, .81, .59, .36, .32], [29.87, .81, .62, .15, .16],
  ]);
  sculpture(F, light, 8, [
    [29.8, .81, .68, .12, .14], [30, .8, .68, .27, .28],
    [30.22, .82, .65, .26, .27], [30.35, .81, .61, .16, .13],
  ]);
  sculpture(F, GOLD, 10, [
    [30.11, .83, .53, .28, .29, .12], [30.25, .83, .6, .29, .3, .11],
    [30.38, .82, .63, .21, .216], [30.43, .81, .63, 0, 0],
  ]);
  sculpture(F, gold, 7, [
    [29.32, .82, .79, .15, .17], [29.56, 1.14, .75, .15, .18],
    [29.94, 1.31, .85, .09, .11], [30.02, 1.32, .86, 0, 0],
  ]);
}

export function tynGable(F) {
  // Close the projecting west wall where it runs out over the old footprint.
  F.k.set(DARK, K.stone);
  F.box(-5.38, 5.38, -1.8, 0, 10, 18, { f: false, b: false }, false, true);
  westLancets(F);
  pediment(F);
  madonna(F);
}
