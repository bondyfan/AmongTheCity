import { part } from '../../propkit.js';
import { ATLAS_PX, PANELS } from '../../signfaces.js';
import { SURF } from '../../surfaces.js';
import { display, signage } from './graphics.js';

const STEEL = 0xa2adb6, LIP = 0xd8dfe0, GRAPHITE = 0x343d49, SEAM = 0x151d27;
const BLACK = 0x070d12, GREEN = 0x76ffc1;

// Local (right, up, forward) coordinates in metres, with z = 0 at the
// cabinet face. Only the safe behind the controls changes depth at a wall.
export function terminal(sink, site, col, [paint, accent], deco) {
  const { y, h, nx, nz, bottom, host } = site;
  const front = host ? .145 : .19, back = host ? -.165 : -.58;
  const x = site.x + front * nx, z = site.z + front * nz;
  const point = ([u, t, v]) => [x + nz * u + nx * v, y + t, z - nx * u + nz * v];
  const quad = (a, b, c, d, colour) =>
    sink.quad(...point(a), ...point(b), ...point(c), ...point(d), ...col(colour));
  // The unprinted foot of the timetable has white albedo and a half-strength
  // emission mask. Share its dusk control with the rest of the street.
  const light = (a, b, c, d, ink) => {
    if (!deco?.uv || !deco.quad) return quad(a, b, c, d, ink);
    const [u,v,w,t] = PANELS.timetable;
    const start = deco.uv.length;
    deco.quad('timetable', point(a), point(b), point(c), point(d));
    for (let i = start; i < deco.uv.length; i += 2) {
      deco.uv[i] = (u + w / 2) / ATLAS_PX;
      deco.uv[i+1] = 1 - (v + t - 4) / ATLAS_PX;
    }
  };
  const box = (u, t, a, b, w, height, colour) =>
    part(sink, x, y + t, z, h, u, (a + b) / 2, w, height, b - a, ...col(colour), true);
  const face = (u, t, v, w, height, colour) => {
    const l = u - w / 2, r = u + w / 2, a = t - height / 2, b = t + height / 2;
    quad([l,a,v], [r,a,v], [r,b,v], [l,b,v], colour);
  };
  // Four canted returns, with no rear face hidden inside the safe.
  function bezel(u, t, a, b, w, height, rim, edge, fill) {
    const l = u - w / 2, r = u + w / 2, lo = t - height / 2, hi = t + height / 2;
    const A = [l+rim,lo+rim,b], B = [r-rim,lo+rim,b], C = [r-rim,hi-rim,b], D = [l+rim,hi-rim,b];
    quad([l,lo,a],[r,lo,a],B,A,edge);
    quad([r,lo,a],[r,hi,a],C,B,edge);
    quad([r,hi,a],[l,hi,a],D,C,edge);
    quad([l,hi,a],[l,lo,a],A,D,edge);
    quad(A,B,C,D,fill);
  }

  const layer = sink.layer;
  if (site.pad) {
    // On an unmapped verge the paver surface also tells vergeHeights where
    // to leave a gap in the turf. Return the edges into the ground.
    sink.at(SURF.pavers);
    quad(...site.pad, 0xaaa79f);
    for (let i = 0; i < 4; i++) {
      const a = site.pad[i], b = site.pad[(i+1)%4];
      quad([a[0],a[1]-.16,a[2]], [b[0],b[1]-.16,b[2]], b, a, 0x726f68);
    }
  }
  sink.at(SURF.paint);
  // An inset toe kick runs below the lowest sampled corner, including on a
  // crossfall. The built-in variant keys its rear collar 2 cm into the wall.
  box(0, bottom - y, back, -.025, .764, y - bottom + .12, GRAPHITE);
  box(0, .12, back, 0, .816, 1.539, GRAPHITE);
  if (host) {
    box(0, .08, back, -.076, .892, 1.84, STEEL);
  } else {
    // The safe remains visible from behind on a square or a station apron.
    box(0, .22, back - .022, back + .02, .684, 1.37, 0x556272);
    for (let i = 0; i < 5; i++) {
      const t = 1.28 + i * .042, v = back - .041;
      quad([.22,t,v],[-.22,t,v],[-.22,t+.02,v],[.22,t+.02,v],SEAM);
    }
  }
  bezel(0, .424, 0, .034, .764, .539, .026, 0x525e6b, 0x44505c);
  for (let i = 0; i < 3; i++) face(0, .24 + i * .039, .053, .42, .017, SEAM);
  bezel(0, .827, 0, .057, .765, .244, .025, STEEL, 0x707e8e);
  // The cash shutter has a recessed dark throat, status strip and lower lip.
  bezel(0, .834, .057, .083, .405, .112, .02, GRAPHITE, BLACK);
  face(0, .884, .103, .278, .014, GREEN);
  box(0, .775, .057, .124, .383, .024, LIP);

  // Aluminium control panel framed by two privacy wings. The upper fascia
  // carries the mark just below the projecting weather hood.
  bezel(0, 1.301, 0, .025, .747, .69, .024, STEEL, LIP);
  for (const sign of [-1, 1]) {
    const u = sign * .38;
    box(u, .712, -.06, .105, .055, .947, paint);
    box(u, 1.267, .104, .136, .055, .391, STEEL);
  }
  box(0, 1.659, back, .054, .816, .231, paint);
  box(0, 1.89, back, .217, .9, .069, paint);
  box(0, 1.873, .054, .18, .601, .017, 0xf2fff9);
  face(0, 1.922, .236, .837, .024, accent);
  signage(quad, face, light, accent);

  bezel(-.073, 1.37, .025, .049, .468, .368, .022, GRAPHITE, SEAM);
  display(quad, face, light);
  // Receipt printer, card reader with illuminated guides and a tap target.
  face(.244, 1.535, .047, .127, .024, BLACK);
  bezel(.244, 1.381, .025, .086, .163, .141, .019, GRAPHITE, SEAM);
  face(.244, 1.381, .106, .11, .018, BLACK);
  for (const t of [1.357, 1.405]) face(.244, t, .106, .102, .013, GREEN);
  bezel(.244, 1.205, .025, .058, .15, .12, .016, STEEL, GRAPHITE);
  for (let i = 0; i < 3; i++) face(.212 + i * .032, 1.205, .077, .019, .023 + i * .019, 0xd9fbff);
  keyboard(quad, box);
  sink.at(layer);
}

function keyboard(quad, box) {
  // The deck slopes down towards the user. Caps and privacy guards share
  // the same pitch, so fingers would meet a real ledge at about one metre.
  const level = v => 1.124 - .49 * (v - .027);
  const slab = (x, v, u, w, lift, colour) => {
    const a = level(v) + lift, b = level(w) + lift;
    quad([x-u,b,w],[x+u,b,w],[x+u,a,v],[x-u,a,v],colour);
  };
  const rear = .025, tip = .253;
  slab(0, rear, .304, tip, 0, STEEL);
  quad([-.304,.947,tip],[.304,.947,tip],[.304,level(tip),tip],[-.304,level(tip),tip],GRAPHITE);
  quad([-.304,.947,rear],[.304,.947,rear],[.304,.947,tip],[-.304,.947,tip],SEAM);
  for (const sign of [-1,1]) {
    const x = sign * .304;
    const a = sign > 0 ? tip : rear, b = sign > 0 ? rear : tip;
    quad([x,.947,a],[x,.947,b],[x,level(b),b],[x,level(a),a],GRAPHITE);
    box(sign * .143, .982, rear, .215, .021, .165, GRAPHITE);
  }
  slab(0, .041, .125, .235, .006, SEAM);
  const actions = [0xff524b, 0xfacd47, 0x8493a3, 0x38d888];
  for (let row = 0; row < 4; row++) {
    const v = .05 + row * .046;
    for (let i = 0; i < 4; i++) {
      const x = -.092 + i * .061;
      slab(x, v, .025, v + .034, .014, i === 3 ? actions[row] : 0xe7eeed);
      const a = level(v + .034);
      quad([x-.025,a+.006,v+.034],[x+.025,a+.006,v+.034],
        [x+.025,a+.014,v+.034],[x-.025,a+.014,v+.034],0x758594);
    }
  }
}
