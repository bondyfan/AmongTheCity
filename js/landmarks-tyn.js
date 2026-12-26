// ---- landmarks-tyn.js: the Church of Our Lady before Týn and the Týn school ----
// WORKER SAFE. The other half of the Old Town Square's picture: a Gothic
// hall church (1350 to 1510) whose two west towers rise to 80 m, each ending
// in a steep black helmet bristling with needles (four corner turrets and four
// more half way up), the south one, Adam, a little wider than Eva to the north.
// Between them the west gable holds the gilt Madonna. From the square the
// church is half hidden behind the Týn school, two houses with a Gothic arcade
// on the ground floor and ornamental gables, so only the towers and the steep
// roof read over them.
//
// Both are drawn in one constant frame: the church's own rectangle with its
// front to the square (bearing 252.5 deg), u running north to south.

import { K } from './landmarkskit.js';
import { Frame } from './landmarksframe.js';
import { tynHelmet, tynNeedle } from './landmarks-tyn-spires.js';
import { tynGallery } from './landmarks-tyn-gallery.js';
import { tynTower } from './landmarks-tyn-stone.js';
import { tynGable } from './landmarks-tyn-gable.js';
import { lightTyn } from './landmarks-tyn-light.js';

const O = [-95531.99, -6227.90], N = [-0.954, 0.301];
const frame = (kit) => new Frame(kit, O[0], O[1], N[0], N[1]);
const H = 20, RIDGE = 45, WEST = 28.2, EAST = -26;
const STONE = 0x8b8172, STONE_DK = 0x6f675b, PANE = 0x2d3640;
// the towers: Eva to the north (u negative), Adam to the south, a touch wider
const TOWERS = [[-17.6, -8.3], [2.4, 12.3]];
const TV0 = 19.4, TV1 = 30.3, GAL = 48, EAVES = 50.5, PEAK = 77, TIP = 80;

export function buildTyn(kit, f) {
  const F = frame(kit);
  const start = kit.s.pos.length;
  kit.floodFn = null;
  // ---- the walls on the real outline: tall lancets on every long edge,
  // the stubs of the buttresses left blank
  kit.set(STONE, K.stone);
  kit.ringWalls(f.o, 0, H, (e) => (e.len > 3.4
    ? { cols: Math.max(1, Math.round(e.len / 5.2)), inset: 0.8, rows: [{ y: 3.5, h: H - 7, w: 1.8, arch: 2, dark: true, nx: 3, ny: 9, hex: 0x1f2936, glow: .12, rev: .71 }], seed: e.i }
    : null));
  kit.set(STONE_DK, K.stone);
  kit.cap(f.o, null, H, true);
  // ---- the great roof: steep and black, hipped round the apses in the east
  const slateStart = kit.s.uv1.length;
  kit.set(0x363945, K.slate);
  F.roof(-17.8, 12.5, EAST, WEST - 0.3, H, RIDGE, { alongV: true, hip0: 11, over: 0.4 });
  for (let i = slateStart + 1; i < kit.s.uv1.length; i += 2) kit.s.uv1[i] = .5;
  // the west gable between the towers, the Madonna in it
  kit.set(STONE, K.stone);
  const gm = (TOWERS[0][1] + TOWERS[1][0]) / 2;   // the gable's middle
  F.slab([[-17.8 - 0.4, H], [12.5 + 0.4, H], [(-17.8 + 12.5) / 2, RIDGE + 0.4]], WEST - 0.5, WEST);
  tynGable(F.sub(gm, WEST + 1.55));

  // ---- the towers: square shafts to the gallery, then the helmets
  for (const [i, [u0, u1]] of TOWERS.entries()) {
    const hu = (u1 - u0) / 2, hv = (TV1 - TV0) / 2, uc = (u0 + u1) / 2, vc = (TV0 + TV1) / 2;
    const T = F.sub(uc, vc);
    tynTower(T, hu, hv, H - 2, GAL, i);
    tynGallery(T, hu, hv);
    tynHelmet(kit, T, hu, hv, GAL, EAVES, {
      over: .6, rise: PEAK, tip: TIP, turretR: .85, turretTop: 63,
    });
    // the second ring of needles half way up each side of the helmet
    for (const [du, dv] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
      const yb = 58, k = 1 - (yb - EAVES) / (PEAK - EAVES) * 0.92;
      const [x, z] = T.xz(du * (hu + 0.25) * k, dv * (hv + 0.25) * k);
      tynNeedle(kit, x, z, yb, 2.2, .5, 69);
    }
  }
  lightTyn(F, start);
}

import { schoolHouse } from './landmarks-tynska-skola.js';
import { BACK, PIERS, PIER_BACK, schoolArcade } from './landmarks-tynska-arcade.js';
const SCHOOL = [[-16.4, -7, 0xeee4d5], [-7, 2.8, 0xe7d9c6]];
const FRONT = 58.3;

export function buildTynskaSkola(kit) {
  const F = frame(kit), street = F.sub(0, FRONT), v0 = 43.7;
  // The school is lit from the arcade and the street. Only the church
  // behind it has architectural floodlighting.
  kit.floodFn = null;
  schoolArcade(street);
  for (const [i, [a, b, hex]] of SCHOOL.entries())
    schoolHouse(street.sub((a + b) / 2, 0), i, (b - a) / 2, FRONT - v0, hex);
  // the lower houses behind, against the church
  kit.set(0xd2c3a3, K.plaster);
  F.box(-18.3, -5.6, 30.5, v0, 0, 9.5, { l: { pitch: 3, inset: 1, rows: [{ y: 1, h: 2, w: 1.1, glow: 0.3, hex: PANE }, { y: 5.2, h: 2, w: 1.1, glow: 0.3, hex: PANE }], seed: 95 }, f: false }, false);
  kit.set(0x9c4a36, K.tile);
  F.roof(-18.3, -5.6, 30.5, v0, 9.5, 13.5, { alongV: true, over: 0.2, hip0: 2 });
}

const ring = (u0, u1, v0, v1) => frame(null).ring(u0, u1, v0, v1);
export function tynSolids(f) {
  return [{ ring: f.o, holes: null, top: H, bot: 0 },
    ...TOWERS.map(([u0, u1]) => ({ ring: ring(u0, u1, TV0, TV1), holes: null, top: GAL - 1, bot: 0 }))];
}
export function skolaSolids() {
  const back = FRONT + BACK, left = SCHOOL[0][0], right = SCHOOL[1][1];
  return [
    { ring: ring(left, right, 43.7, back), holes: null, top: 13.2, bot: 0 },
    { ring: ring(left, right, back, FRONT), holes: null, top: 13.2, bot: 2.72 },
    { ring: ring(-18.3, -5.6, 30.5, 43.7), holes: null, top: 9.5, bot: 0 },
    { ring: ring(right - .07, right, back, FRONT + PIER_BACK), holes: null, top: 2.72, bot: 0 },
    ...PIERS.map(([l, r]) => ({
      ring: ring(l - .06, r + .06, FRONT + PIER_BACK - .06, FRONT + .16), holes: null, top: 2.72, bot: 0,
    })),
  ];
}
