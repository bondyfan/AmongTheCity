// Worker-safe. Both levels of detail share the folds, eaves and axes of the
// spires. The near builder supplies the upper four needles separately.
import { K, hash2 } from './landmarkskit.js';

// Palette key retained by both shared Gothic helpers. The Town Hall,
// Powder Tower and bridge towers use their own palettes.
export const TYN_SLATE = 0x26292e;
const SLATE = 0x414653, LEAD = 0x908679, TRIM = 0xc3a17a;
const PHASE = Math.PI / 8;

// uv1.y is spare on opaque slate and metal. Tag only the facets that reflect
// the sky, keeping the floodlight in uv1.x and the existing material batch.
function reflective(kit, start, strength = .5) {
  const uv = kit.s.uv1;
  for (let i = start + 1; i < uv.length; i += 2) uv[i] = strength;
}

function finial(kit, x, z, y, r, far) {
  const start = kit.s.uv1.length;
  kit.set(0xffb52f, K.metal);
  if (far) {
    kit.lathe(x, z, [[0, y - r], [r, y], [0, y + r]], 5);
  } else {
    kit.lathe(x, z, [[0, y - r], [.83*r, y - .59*r], [r, y], [.83*r, y + .59*r], [0, y + r]], r > .3 ? 8 : 5);
    kit.lathe(x, z, [[.13*r, y + .85*r], [.1*r, y + 2.45*r], [0, y + 3.35*r]], 4);
  }
  reflective(kit, start, 1);
}

// A lantern with a recessed dark core. The piers project in front of it and
// meet the overhanging drip edge. The upper tier sits on pointed corbels.
export function tynNeedle(kit, x, z, y, shaft, radius, tip, far = false) {
  const upper = radius < .7, r = upper ? .73 : radius * 1.09;
  const eave = y + shaft, knob = upper ? .235 : .275;
  const turn = (profile) => kit.lathe(x, z, profile, far ? 5 : 8, PHASE);
  if (!far) {
    kit.set(0x76604a, K.metal);
    if (upper) turn([[0, y - 1.26], [.65*r, y - .36], [r, y]]);
    else turn([[.35*r, y - 1.24], [r, y]]);
    turn([[r, y], [1.13*r, y + .23], [.91*r, y + .46]]);
    kit.set(0x221f21, K.metal);
    turn([[.76*r, y + .37], [.76*r, eave]]);
    kit.set(0xa38a6c, K.metal);
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4 + PHASE;
      // Two dressed faces meet on the arris. Both ends of the V are
      // let into the octagonal core, leaving no buried back faces.
      const c = Math.cos(a), s = Math.sin(a);
      const point = (u, v, h) => [x + r*(v*c - u*s), h, z + r*(v*s + u*c)];
      for (const sign of [-1, 1]) {
        const edge = (h, w) => point(sign*w, .724, h);
        const ridge = h => point(0, .956, h);
        kit.quad(edge(y+.4, .127), ridge(y+.4), ridge(eave-.46), edge(eave-.46, .127), c, 0, s);
        kit.quad(edge(eave-.46, .127), ridge(eave-.46), ridge(eave-.19), edge(eave-.19, .31), c, 0, s);
      }
    }
    kit.set(TRIM, K.metal);
    turn([[.74*r, eave - .41], [1.15*r, eave - .19], [1.32*r, eave]]);
  } else {
    kit.set(0x57504a, K.metal);
    turn([[r, y], [1.32*r, eave]]);
  }
  const start = kit.s.uv1.length;
  kit.set(0x414754, K.slate);
  turn([[1.32*r, eave], [1.02*r, eave + .84], [.082, tip - knob * .65]]);
  reflective(kit, start);
  finial(kit, x, z, tip, knob, far);
}

// Fields of replaced slate, lifted a little along the folded hips. Keep
// courses continuous across repairs with a common normal on each slope.
function slatePlanes(k, T, a, b, base, peak) {
  const edges = [-1, -.86, -.59, -.32, -.08, .11, .38, .69, .9, 1];
  const levels = [0, .13, .32, .62, 1];
  for (let side = 0; side < 4; side++) {
    const F = T.sub(0, 0, 0, side * Math.PI / 2);
    const w = side % 2 ? b : a, d = side % 2 ? a : b;
    function P(x, t) {
      const r = .97 - .89*t;
      return F.P(w*r*x, d*r, base + (peak-base)*t);
    }
    const start = k.s.pos.length;
    k.set(SLATE, K.slate);
    for (let j = 1; j < levels.length; j++) for (let i = 1; i < edges.length; i++) {
      const x = edges[i-1], u = edges[i], t = levels[j-1], v = levels[j];
      k.quad(P(x,t), P(u,t), P(u,v), P(x,v), F.nx, 1, F.nz);
    }
    const { pos, col } = k.s;
    for (let j = start; j < pos.length; j += 3) {
      const h = pos[j+1] - k.ground, [x, z] = F.local(pos[j],pos[j+2]);
      const edge = Math.abs(x*d / (z*w));
      const water = hash2(Math.round(x*11), Math.round(h*9), Math.round(T.ox));
      const shade = (.54 + water * .88) * (edge > .98 ? .52 : 1)
        * (1 - .65 * Math.max(0,1-Math.abs(x)/1.54) * Math.max(0,1-Math.abs(h-59)/6));
      for (let c = 0; c < 3; c++) col[j+c] *= shade;
    }
  }
}

// The four slopes break at a flared skirt. Narrow raised folds over the
// hips catch light on either side, even when the broad face is in shadow.
export function tynHelmet(kit, S, hu, hv, gallery, eave, o, far = false) {
  const { rise, tip, turretTop, turretR, over } = o;
  const a = hu + .25, b = hv + .25;
  const start = kit.s.uv1.length;
  kit.set(SLATE, K.slate);
  S.pyramid(-a * 1.07, a * 1.07, -b * 1.07, b * 1.07, eave - .24, eave + .86, .97 / 1.07);
  if (far) S.pyramid(-a*.97, a*.97, -b*.97, b*.97, eave+.86, rise, .08/.97);
  else slatePlanes(kit, S, a, b, eave+.86, rise);
  kit.set(LEAD, K.metal);
  for (const su of [-1, 1]) for (const sv of [-1, 1]) {
    const fold = (k, y, w) => [
      S.P(su * (a*k - w), sv * b*k, y),
      S.P(su * (a*k + .48*w), sv * (b*k + .48*w), y),
      S.P(su * a*k, sv * (b*k - w), y),
    ];
    const lo = fold(.97, eave + .86, .17), hi = fold(.08, rise, .09);
    const [nx, nz] = S.dir(su, sv);
    for (let i = 0; i < 2; i++) kit.quad(lo[i], lo[i+1], hi[i+1], hi[i], nx, 1, nz);
  }
  kit.set(SLATE, K.slate);
  kit.lathe(S.ox, S.oz, [[.64, rise - .52], [.38, rise + .24], [.115, tip - 1.52]], 8, PHASE);
  reflective(kit, start);
  const y = tip - 1.17;
  finial(kit, S.ox, S.oz, y, .43, far);
  if (!far) {
    kit.set(TRIM, K.metal);
    S.box(-a*1.07, a*1.07, -b*1.07, b*1.07, eave - .36, eave - .24, null, false, true);
    kit.set(0xe4b858, K.metal);
    S.box(-.34, .34, -.045, .045, y + .96, y + 1.06, null, true, true);
  }
  for (const su of [-1, 1]) for (const sv of [-1, 1]) {
    const [x, z] = S.xz(su * (hu + over - turretR * .75), sv * (hv + over - turretR * .75));
    tynNeedle(kit, x, z, gallery - .35, (turretTop - gallery) * .32, turretR, turretTop, far);
  }
  return tip;
}
