// Týnská škola. Each house has its own frame, centred on the street face.
// Everything here goes into the existing worker-built landmark batch.
import { K, hash2 } from './landmarkskit.js';
import { BACK } from './landmarks-tynska-arcade.js';

const STONE = 0xc3b7a3, LIGHT = 0xe7dcca, SHADOW = 0x756457;
const FLOORS = [[5.28, 2.43], [9.56, 2.17]];
const R = .69;

// A return against a wall or a panel. Only the exposed faces are needed.
function trim(F, l, r, back, front, lo, hi, hex, kind = K.plaster) {
  F.k.set(hex, kind);
  F.box(l, r, back, front, lo, hi, { b: false }, true, true);
}

// Vary the limewash at the actual edges of the openings. The last bands of
// each panel are short, so runoff under the sill fades into the next storey.
function limewash(F, half, hex, seed) {
  const k = F.k, s = k.s;
  const xs = [-half, -.94, -R, R, .94, half];
  const levels = [4.26, 4.59, 5.01, 5.28, 7.71, 8.08, 8.65, 9.28, 9.56, 11.73, 12.06, 13.2];
  k.set(hex);
  const start = s.pos.length;
  for (let j = 0; j < levels.length - 1; j++) for (let i = 0; i < xs.length - 1; i++) {
    if (i === 2 && (j === 3 || j === 8)) continue;
    F.face('f', xs[i], xs[i + 1], 0, 0, levels[j], levels[j + 1]);
  }
  for (let i = start; i < s.pos.length; i += 3) {
    const [u] = F.local(s.pos[i], s.pos[i + 2]);
    const y = s.pos[i + 1] - k.ground, edge = Math.abs(u);
    const age = hash2(Math.round(s.pos[i] * 7), Math.round(y * 10), edge > 1 ? 0 : seed);
    let m = y >= 13.19 ? 1 : .90 + .10 * age;
    for (const [sill] of FLOORS) {
      const fall = sill - y;
      if (fall >= -.01 && fall < 1 && edge < 1)
        m *= 1 - (1 - fall) * (edge < .8 ? .49 : .24) * (.5 + age);
    }
    if (y < 4.3) m *= .72;
    s.col[i] *= m; s.col[i + 1] *= m ** 1.12; s.col[i + 2] *= m ** 1.23;
  }
}

function casement(F, h, id, upper) {
  const k = F.k, depth = -.23;
  // The head and jambs are deeper than the projecting moulding.
  k.set(0x706456);
  F.flat(-R, R, depth, 0, h, false);
  for (const side of [-1, 1]) {
    F.face(side < 0 ? 'r' : 'l', side * R, side * R, depth, 0, 0, h);
    const x = side * (R + .085);
    trim(F, x - .085, x + .085, 0, .08, 0, h + .14, STONE);
    trim(F, x - .044, x + .044, .08, .117, 0, h + .08, LIGHT);
    trim(F, x - .105, x + .105, 0, .145, h - .08, h + .16, 0xd4c5ad);
  }
  trim(F, -R, R, 0, .095, h, h + .14, STONE);
  trim(F, -.94, .94, 0, .155, h + .14, h + .215, LIGHT);
  trim(F, -.84, .84, 0, .12, -.23, -.09, SHADOW);
  trim(F, -.96, .96, depth, .235, -.115, .01, 0xcebea2, K.stone);

  // The lit transoms catch the sky. Below the crossbar the rooms are in
  // shade, with a few half-drawn linen curtains. Both use the city night mix.
  const bar = h * .65, lit = [0, .28, 0, .16, .32, 0, .21, 0, .38, 0, 0, .24][id];
  const frame = upper ? 0xede2ce : 0xe6d5bd;
  const stile = (a, b, y, top) => trim(F, a, b, depth, -.142, y, top, frame, K.wood);
  for (const side of [-1, 1]) {
    const l = side < 0 ? -R : 0, r = l + R;
    const linen = (id === 2 || id === 7 || id === 10) && side === -1;
    k.set([0x323234, 0x47474a, 0x31383b, 0x495056][(id + side + 1) % 4], K.metal);
    k.gl = lit;
    F.face('f', l, r, depth, depth, 0, bar);
    if (linen) {
      for (let n = 0; n < 7; n++) {
        const x = l + n * .067;
        k.set(n % 2 ? 0xb5a991 : 0x9d8b72, K.wood);
        k.gl = lit * .56;
        F.face('f', x, x + .067, depth, depth + .026, 0, bar);
      }
    }
  }
  // One light across the transom. The middle bar is real joinery, so the
  // shader's procedural border only meets the outer stiles.
  k.set(0x303a43, K.glassDark);
  k.gl = lit * .74;
  k.pane(F.P(-R, depth, bar), F.P(R, depth, bar), F.P(R, depth, h), F.P(-R, depth, h), F.nx, F.nz, 1, 1);
  for (const x of [-R + .044, 0, R - .044]) stile(x - .044, x + .044, 0, h);
  for (const y of [.04, bar / 2, bar, h - .04]) {
    const w = y === bar / 2 ? .022 : .04;
    trim(F, -R, R, depth, -.122, y - w, y + w, frame, K.wood);
  }
}

// The two recessed arches in each attic are shallow reliefs. The lower
// one opens onto timber louvres, the higher is a blind plaster niche.
function atticArch(F, radius, height, blind) {
  const k = F.k;
  const arc = (a, r) => [r * Math.cos(a), height + r * Math.sin(a)];
  const outline = [[-radius, 0], [radius, 0]];
  for (let j = 0; j <= 10; j++) outline.push(arc(j * Math.PI / 10, radius));
  k.set(blind ? 0xc8b79c : 0x241d19, blind ? K.plaster : K.slats);
  F.slab(outline, -.04, .025);
  for (let j = 0; j < 10; j++) {
    const a = j * Math.PI / 10, b = (j + 1) * Math.PI / 10;
    k.set(j === 4 || j === 5 ? LIGHT : STONE);
    F.slab([arc(a, radius), arc(a, radius + .115), arc(b, radius + .115), arc(b, radius)], 0, .145);
  }
  for (const x of [-radius - .055, radius + .055]) trim(F, x - .06, x + .06, 0, .145, 0, height, STONE);
  trim(F, -radius - .18, radius + .18, 0, .21, -.115, 0, LIGHT);
  if (!blind) for (let y = .09; y < height; y += .145)
    trim(F, -radius, radius, .022, .072, y, y + .045, 0x584135, K.wood);
}

function gable(F, w, hex, house) {
  const k = F.k;
  const steps = [[w, 2.3], [w * .62, 4.6], [w * .30, 7.4]];
  let base = 0;
  for (const [i, [r, y]] of steps.entries()) {
    k.set(hex);
    F.box(-r, r, -.45, 0, base, y, null, false);
    const inner = steps[i + 1]?.[0] ?? 0;
    for (const side of [-1, 1]) {
      const joint = !i && (house ? side < 0 : side > 0);
      const x = side * (joint ? r : r - .13);
      const l = side < 0 ? -r : inner, h = side < 0 ? -inner : r;
      trim(F, l, h, -.45, .095, y - .2, y - .1, 0xb09e82);
      trim(F, l, h, -.5, .15, y - .1, y, LIGHT);
      k.set(0x5c5144, K.metal);
      F.flat(l, h, -.5, .15, y + .016);
      if (joint && house) continue;
      trim(F, x - .09, x + .09, 0, .07, base, y - .17, 0xd1c2a8);
      k.set(STONE);
      F.box(x - .16, x + .16, -.41, .12, y, y + .23);
      k.set(LIGHT);
      F.pyramid(x - .148, x + .148, -.32, .04, y + .23, y + .98, .15);
      k.set(0x9d7542, K.metal);
      const tip = F.y + y + 1;
      k.lathe(...F.xz(x, -.14), [[0, tip - .09], [.088, tip], [0, tip + .12]], 6);
    }
    base = y;
  }
  atticArch(F.sub(0, 0, 2.0), .365, .84, false);
  atticArch(F.sub(0, 0, 3.84), .58, 1.03, true);
}

export function schoolHouse(F, i, w, depth, hex) {
  const k = F.k, pitch = (2 * w - .86) / 3;
  const rows = FLOORS.map(([y, h]) => ({ y, h, w: 1.25, hex: 0x2d3942, nx: 2, ny: 3, glow: .34, rev: .21 }));
  k.set(hex);
  F.box(-w, w, -depth, BACK, 0, 13.2, { f: false, l: i === 0 && { pitch: 3, inset: .95, rows, seed: 92 },
    r: i === 1 && { pitch: 3, inset: .95, rows, seed: 93 } }, false);
  if (k.terrain && !i) F.face('l', -w, w, -depth, BACK, -.85, 0);
  F.face(i ? 'r' : 'l', -w, w, BACK, 0, 4.26, 13.2);
  for (let col = 0; col < 3; col++) {
    const B = F.sub((col - 1) * pitch, 0);
    limewash(B, pitch / 2, hex, 3 * i + col);
    for (const [row, [y, h]] of FLOORS.entries()) casement(B.sub(0, 0, y), h, i * 6 + row * 3 + col, row);
  }
  for (const side of [-1, 1]) {
    const x = side * (w - .215);
    trim(F, x - .215, x + .215, 0, .042, 4.26, 13.2, i ? 0xd6c6af : 0xdcd2bf);
    trim(F, x - .19, x + .19, .042, .088, 4.26, 13.2, hex);
  }
  gable(F.sub(0, 0, 13.2), w, hex, i);
  if (!i) {
    // Patinated drain descending from the valley between the two roofs.
    const pipe = F.xz(w, .165);
    k.set(0x796354, K.metal);
    k.lathe(...pipe, [[.068, 4.38], [.068, 15.18], [.15, 15.38], [.15, 15.56]], 8);
    for (const y of [5, 8.3, 11.6, 14.8]) {
      k.set(0x514139, K.metal);
      k.lathe(...pipe, [[.089, y], [.089, y + .075]], 8);
    }
  }
  k.set(i ? 0xbd6743 : 0xa65538, K.tile);
  F.roof(-w, w, -depth, -.38, 13.2, 19.2, { alongV: true, over: .13, gableHex: hex });
  roofDetails(F, w, depth, i);
}

function roofDetails(F, w, depth, house) {
  const k = F.k;
  // Half-round ridge tiles. Divide at the individual joints so the caps
  // catch raking light along the whole ridge, even behind the stepped gable.
  const n = Math.round((depth-.38)/.43);
  for (let j = 0; j < n; j++) {
    const z = -depth + j*(depth-.38)/n;
    k.set(hash2(j,house,14) < .5 ? 0xc36b45 : 0xac5631, K.tile);
    for (const sign of [-1, 1]) {
      const [nx,nz] = F.dir(sign,0), end = z + (depth-.38)/n;
      k.quad(F.P(.17*sign,z,19.06),F.P(0,z,19.37),F.P(0,end,19.32),
        F.P(.17*sign,end,19.06), nx, 1, nz);
    }
  }
  for (const sign of [-1,1]) {
    const u = sign * (w+.11);
    k.set(0x65594d, K.metal);
    F.box(u-.095,u+.095,-depth,-.4,12.86,13.07,null,true,true);
    for (const z of [-4.3, -9.83]) {
      const D = F.sub(sign*w*.68,z,0,sign*Math.PI/2);
      const low = 15, top = 16.37;
      k.set(0xb49b7c);
      D.box(-.61,.61,-1.68,0,low,top,{ b:false, f:{ cols:1,
        rows:[{y:.29,h:.83,w:.71,rev:.16,hex:0x263344,nx:2,ny:2,dark:true}] } },false);
      k.set(0x695a4d, K.copper);
      D.roof(-.68,.68,-1.61,.09,top,top+.51,{ alongV:true, over:.06, gableHex:0xe1caaa });
      k.set(0x8e7962, K.metal);
      D.box(-.68,.68,-.08,.12,low+.18,low+.27,null,true,true);
    }
  }
  const C = F.sub(house ? -.83 : .87, house ? -6.32 : -11.84);
  k.set(0xcbb299);
  C.box(-.36,.36,-.56,.56,17.42,20.33,null,false);
  k.set(0x634339,K.brick);
  C.box(-.42,.42,-.64,.64,20.33,20.63,null,true,true);
  for (const v of [-.29,.29]) {
    const [x,z] = C.xz(0,v);
    k.set(0x944c32,K.tile);
    k.lathe(x,z,[[.23,20.63],[.18,20.97],[.21,21.06],[.16,21.06]],8);
    k.set(0x2d211b,K.metal);
    k.lathe(x,z,[[.16,21.06],[0,20.98]],8);
  }
}
