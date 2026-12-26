// Shared by the map worker and the interactive shell. ATC1 has no date of
// construction. Infer an idiom, never an age, from the roof, scale and site.
import { rnd } from './typologycells.js';
import { levelsOf, pitchedTag } from './typologyshape.js';
import { WALL_MATERIALS } from './tiledata.js';
import { hexOf, wallTone } from './roofdata.js';

// Limewash, stone surround, substructure and painted recess. Keep the four
// pigments together, including the houses with dark trim on pale plaster.
const colours = {
  burgher: [
    [0xddad72, 0xffedcd, 0x907963, 0xad6a48],
    [0xe8dbc0, 0xb77b5d, 0x887262, 0xf6e9ce],
    [0xbdcec1, 0xf1dfbb, 0x82786a, 0x768276],
    [0xd48e72, 0xf6e5c4, 0x937961, 0xaf6954],
  ],
  baroque: [
    [0xe4b961, 0xfff0cc, 0x947f6d, 0xbd874c],
    [0xe7a695, 0xffebce, 0x886e60, 0xb77966],
    [0xa7bebf, 0xf7eedb, 0x847b71, 0x66868c],
    [0xbcc98b, 0xfaf0d4, 0x8c8068, 0x819364],
  ],
  empire: [
    [0xf0e3c9, 0xc3ac8b, 0x887766, 0xa4896d],
    [0xdfbd8b, 0xffefd4, 0x947f67, 0xbe966b],
    [0xc6cebc, 0xf7edd7, 0x848078, 0x929f90],
    [0xd8c6b8, 0xf4eadc, 0x80766b, 0xb09d8e],
  ],
  historicist: [
    [0xc5886f, 0xf5dfbd, 0x876b5c, 0xb47756],
    [0xe1c38f, 0xf7ebce, 0x9a846c, 0xb39873],
    [0xe6d5bd, 0xb99572, 0x846956, 0x996c51],
    [0xb1b5b3, 0xefe1c9, 0x796f63, 0x798486],
  ],
  secession: [
    [0xb9cbb9, 0xf9eac5, 0x78776c, 0x4d807c],
    [0xe6c6b9, 0xffead1, 0x896e65, 0x955952],
    [0xe9dfbd, 0xf9eed5, 0x777566, 0x628079],
    [0x9eb7c6, 0xf4e7ca, 0x797875, 0x556b82],
  ],
};

// The two interactive façades in staromak/square.js keep their own finish.
// Only lime, brick and stone can carry this relief (tiledata.WALL_MATERIALS).
export function classicalProfile(f, kind, seed, wall, ink) {
  const material = WALL_MATERIALS[f.bm] || f.bm;
  if (f._lm || f.n === 'palác Kinských' || f.n === 'U Kamenného zvonu' ||
      (material && material !== 'plaster' && material !== 'brick' && material !== 'stone')) return null;
  const floors = levelsOf(f), choice = rnd(seed, 181);
  let order;
  if (material === 'brick') order = 'historicist';
  else if (kind === 'core') {
    if (floors <= 2 || (floors <= 4 && f.r === 'gabled' && choice < .38)) order = 'burgher';
    else order = f.r === 'mansard' || choice < .76 ? 'baroque' : 'empire';
  } else if (floors < 3 || (!pitchedTag(f) && choice < .62)) order = 'empire';
  else order = choice < .44 ? 'historicist' : choice < .83 ? 'secession' : 'empire';

  const palette = colours[order];
  const [lime, trim, base, accent] = palette[Math.floor(rnd(seed, 182) * palette.length)];
  // buildingWallHex owns tagged paints and materials. Keep some of the
  // original Prague pastels interspersed among the period colours.
  const paint = hexOf(f.c) ?? wallTone(f, rnd(seed, 0)) ?? (f.bm || seed % 4 === 0 ? wall : lime);
  return { kind, seed, wall: paint, classical: true, order, trim, base, ink, accent };
}

// These are the only three rows the distant mesh visits. The same courses
// are split across breakable supports by pragueNear. Leave the shop fascia
// below the belt, and split the plinth at every entrance, even on a slope.
export function classicalCourses(style, L, h, levels, fi, role, doors, put) {
  const { order, trim, accent, base } = style;
  const plain = order === 'empire', tiled = order === 'secession';
  const rich = order === 'baroque' || order === 'historicist';
  // Spend one additional strip on the emphasized storey or the eaves.
  const double = L <= 44 && levels > 2 && !plain;
  const belt = tiled || order === 'historicist';
  const band = (y, height, d, colour) => put(L / 2, y, L - .024, height, d, colour);
  if (!fi && role === 0) {
    const height = Math.min(h * .22 - .116, rich ? .58 : plain ? .35 : .47);
    let start = 0;
    const plinth = end => {
      if (end - start > .13) put((start + end) / 2, height / 2, end - start - .018, height, .118, base);
    };
    for (const door of doors) {
      plinth(door.t * L - door.w / 2 - .06);
      start = Math.max(start, door.t * L + door.w / 2 + .06);
    }
    plinth(L);
  }
  if (fi === 1 && (levels > 2 || L <= 90)) {
    band(.235, rich ? .21 : .13, rich ? .216 : .185, tiled ? accent : trim);
    if (double && belt) band(.371, .079, .31, trim);
  }
  if (fi && fi === levels - 1) {
    band(h - .145, plain ? .135 : .21, rich ? .32 : .258, trim);
    if (double && !belt) band(h - .322, .124, .169, accent);
  }
}

// Centre a giant order on the principal bay (or pair), or frame the two
// ends of a rental block. Every reveal follows the actual atlas opening.
export function classicalBays(style, L, h, levels, fi, row, rows, doors, n, put) {
  if (!row.band || row.solid || L / n < 1.6) return;
  const { order, trim, base, accent } = style;
  const pw = L / n, w = pw * row.frac, margin = (pw - w) / 2;
  const low = h * row.band[0], top = h * row.band[1];
  const plain = order === 'empire', tiled = order === 'secession';
  const grand = order === 'baroque', ends = order === 'historicist';
  const last = fi === levels - 1;
  const first = fi === 1;
  const clear = (x, span) => fi || !doors.some(d => Math.abs(x - d.t * L) < (span + d.w) / 2 + .055);
  const middle = Math.floor((n - 1) / 2);
  const axis = ends || n < 3 ? 0 : middle;
  const frieze = !plain && !tiled && !ends && L <= 44 && levels > 2;
  const cap = last && fi ? h - (frieze ? .39 : .26) : h - .025;
  // Reserve the split courses from the 36 attachments per floor. Thin out
  // whole rows together so even the longest street keeps both end bays.
  const bands = (first ? 1 : 0) + (last && fi ? 1 : 0);
  const reserve = fi ? bands * (L <= 44 && levels > 2 ? 2 : 1) : 1;
  let left = 36 - reserve * Math.ceil(L / 5.5) - (fi ? 0 : doors.length);
  if (!plain && n >= 3 && margin > .33 && left >= 8) {
    // On broad tenements the outer bays read as projecting wings. Keep
    // those piers a full window pitch in from the existing corner trim.
    const wings = ends && n >= 5;
    const edge = !wings && (!fi || ends || order === 'burgher');
    const offset = edge ? Math.min(.195, margin * .32) : wings ? pw : axis * pw;
    for (const x of [offset, L - offset]) {
      const width = edge ? offset * 1.85 : wings ? Math.min(.49, margin) : .36;
      if (!clear(x, width)) continue;
      if (!fi && !tiled) {
        const step = (h - .61) / 4;
        for (let j = 0; j < 4; j++) {
          put(x, .61 + step * (j + .5), width * (j % 2 ? .74 : 1), step - .03, .146, trim);
        }
        left -= 4;
      } else {
        const foot = first ? (ends || tiled ? .41 : .34) : fi ? .012 : .51;
        put(x, (foot + cap) / 2, width, cap - foot, .127, trim);
        left--;
        if (tiled) {
          put(x, cap - .5, .087, .96, .157, accent);
          put(x, cap - 1.08, Math.min(.235, width), .235, .178, accent);
          left -= 2;
        } else if (last || grand || wings) {
          put(x, cap - .084, edge ? 2 * offset : width + .15, .16, .225, trim);
          left--;
        }
      }
    }
  }
  const rim = Math.min(.16, margin * .38);
  const span = Math.min(pw - .09, w + 2 * rim + .15);
  const frame = !plain && (first || !fi && ends || grand && !last) && left >= n * 3;
  const hood = left >= n * (frame ? 3 : 1);
  const extra = left - n * (frame ? 3 : hood ? 1 : 0);
  const room = cap - top;
  const principal = axis === (n - 1) / 2 ? 1 : 2;
  const cost = ends ? 3 : 2;
  let crowns = 0;
  if (first && hood && !plain && room > .4) {
    if (extra >= n * cost) crowns = n;
    else if (extra >= principal * cost) crowns = principal;
  }
  const free = extra - crowns * cost;
  const panels = fi && !plain && !last && low > (first ? .8 : .58);
  for (let i = 0; i < n; i++) {
    const x = (i + .5) * pw;
    if (!clear(x, pw) || rows.blank?.[i % 4] || rows.balc?.[i % 4]) continue;
    const major = i === axis || i === n - 1 - axis;
    if (frame) {
      for (const sign of [-1, 1]) {
        put(x + sign * (w + rim) / 2, (low + top) / 2, rim, top - low, .106, trim);
      }
    }
    if (hood && room >= .16) {
      put(x, top + .084, span, .157, first ? .252 : .151, tiled && major ? accent : trim);
    } else if (hood) {
      put(x, low - .065, span, .126, .209, trim);
    }
    if (crowns === n || (major && crowns)) {
      if (ends) {
        // Paired console blocks supporting a deep square hood.
        for (const side of [-1, 1]) put(x + side * w * .41, top + .203, .15, .159, .197, base);
      } else {
        put(x, top + .207, span * (grand ? .74 : .53), .092, .19, accent);
      }
      put(x, top + .302, span * (grand && !major ? .55 : 1), .096, .294, trim);
    }
    if (panels && ((tiled || order === 'burgher') && free >= n * 2 || major && free >= 2 * principal)) {
      const height = first ? .264 : Math.min(.415, low - .24);
      const y = low - .125 - height / 2;
      put(x, y, w * .92, height, .097, trim);
      put(x, y, w * .73, height - .135, .132, accent);
    }
  }
}
