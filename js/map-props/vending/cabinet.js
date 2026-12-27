import { at, drum, part } from '../../propkit.js';
import { shelves } from './stock.js';

const rubber = 0x182028, steel = 0x828d93, trim = 0xb9c2c2, recess = 0x10191f;
const screen = 0x194350, text = 0x9ccac8;

// All measurements are in metres in the caller's right/up/front frame.
// Small printed details use only a front face. The door, shelf lips, rain
// cover and the parts a player can look under are solid.
export function model(sink, {x,y,z,h,scale}, col, deco) {
  const c = Math.cos(h)*scale, s = Math.sin(h)*scale;
  const point = ([u,b,v]) => [x+c*u+s*v, y+b, z-s*u+c*v];
  const tri = (a,b,c,ink) => sink.tri(...point(a), ...point(b), ...point(c), ...col(ink));
  const quad = (a,b,c,d,ink) => sink.quad(...point(a), ...point(b), ...point(c), ...point(d), ...col(ink));
  function face(u, b, v, w, height, ink) {
    const l = u-w/2, r = u+w/2;
    quad([l,b,v], [r,b,v], [r,b+height,v], [l,b+height,v], ink);
  }
  function block(u, b, v, w, height, depth, ink) {
    part(sink, x, y+b, z, h, u*scale, v*scale, w*scale, height, depth*scale, ...col(ink), true);
  }
  function glass(u, b, v, w, height) {
    const [px,pz] = at(x,z,h,u*scale,v*scale);
    deco?.panel('glass', px, y+b+height/2, pz, w*scale, height, Math.sin(h), Math.cos(h));
  }
  function round(u, b, v, r0, r1, height, ink) {
    const [px,pz] = at(x,z,h,u*scale,v*scale);
    drum(sink,px,pz,y+b,y+b+height,r0*scale,r1*scale,8,...col(ink));
  }
  return { block, face, tri, quad, glass, round };
}

// Contactless reader, a vertical coin slit, selection keys and change cup.
export function payment({ block, face }, u, b, v, keys) {
  block(u, b, v+.016, .169, .195, .042, rubber);
  face(u-.024, b+.061, v+.052, .085, .099, 0x48535e);
  face(u-.024, b+.135, v+.067, .055, .011, 0x73b784);
  face(u+.05, b+.077, v+.052, .028, .084, trim);
  face(u+.05, b+.09, v+.067, .012, .057, recess);
  face(u, b+.015, v+.052, .106, .02, steel);
  if (!keys) return;
  for (let j = 0; j < 4; j++) for (let i = 0; i < 3; i++)
    face(u+(i-1)*.045, b-.188+j*.044, v+.016, .033, .031,
      i === 2 && !j ? 0x5ca171 : i === 0 && !j ? 0xbd5142 : trim);
  block(u, b-.43, v+.02, .113, .102, .056, steel);
  face(u, b-.412, v+.062, .087, .069, recess);
}

function hatch({ block, face }, u, b, w) {
  block(u, b, .259, w, .165, .144, rubber);
  face(u, b+.026, .346, w-.04, .119, 0x444e53);
  block(u, b+.114, .361, w-.048, .022, .052, steel);
  block(u, b-.018, .288, w+.016, .018, .232, 0x49535a);
}

function cupIcon({ quad, face }, u, b, v, ink) {
  quad([u-.042,b,v], [u+.042,b,v], [u+.055,b+.105,v], [u-.055,b+.105,v], ink);
  face(u, b+.105, v, .12, .016, trim);
}

function tap(m, coffee) {
  const { block, face, glass, round } = m;
  const ink = coffee ? 0xa97750 : 0x448497;
  block(-.11, .234, .28, .62, .422, .20, rubber);
  block(-.11, 1.046, .28, .62, .565, .20, rubber);
  for (const u of [-.35,.13]) block(u, .656, .281, .14, .39, .198, ink);
  // Open bay, stainless drain and a recessed nozzle. Bring your own
  // container to the water / milk dispensers.
  block(-.11, .656, .29, .34, .028, .23, steel);
  block(-.11, .994, .29, .071, .052, .064, trim);
  if (coffee) {
    round(-.11, .684, .29, .034, .047, .108, 0xd7b886);
    round(-.11, .792, .29, .049, .049, .012, trim);
    round(-.11, .804, .29, .04, .04, .004, 0x613621);
  }
  face(-.11, 1.18, .396, .394, .319, screen);
  if (coffee) cupIcon(m, -.11, 1.307, .412, 0xd6ac7d);
  else face(-.11, 1.33, .412, .205, .054, text);
  for (let i = -1; i <= 1; i++) face(-.11+i*.116, 1.213, .413, .091, .043, ink);
  glass(-.11, 1.18, .427, .398, .322);
}

export function cabinet(m, kind, color, rnd) {
  const { block, face, quad } = m;
  // Back shell, rubber reveal, side jambs and slightly overhanging lid.
  block(0, .09, -.1, .936, 1.684, .56, 0x36434c);
  // Vent slots on the rear compressor cover and folded side rails.
  for (let i=0;i<5;i++) {
    const b=.186+i*.038;
    quad([.31,b,-.397], [-.31,b,-.397], [-.31,b+.018,-.397], [.31,b+.018,-.397], recess);
  }
  face(-.11, .226, .193, .63, 1.42, recess);
  for (const u of [-.45,.45]) {
    block(u, .09, .282, .06, 1.684, .204, color);
    const x=Math.sign(u)*.484;
    const side=[[x,.28,.18],[x,.44,.18],[x,1.66,-.32],[x,1.5,-.32]];
    quad(...(u>0 ? side.reverse() : side),color);
  }
  block(0, 1.774, 0, .968, .05, .806, rubber);
  block(0, 1.611, .282, .84, .163, .204, color);
  block(0, .09, .278, .84, .144, .196, 0x414951);
  for (let i = 0; i < 4; i++) face(-.11, .116+i*.027, .392, .519, .014, recess);
  // Painted angular band continuing the side trim across the fascia.
  quad([-.42,1.636,.4], [-.118,1.636,.4], [.04,1.749,.4], [-.42,1.749,.4], 0x24313b);
  quad([-.083,1.636,.4], [-.019,1.636,.4], [.139,1.749,.4], [.075,1.749,.4], trim);
  block(.31, .234, .282, .22, 1.377, .204, 0x424e56);
  face(.31, 1.381, .4, .159, .104, screen);
  face(.31, 1.421, .416, .1, .022, text);
  payment(m, .31, 1.126, .384, true);
  if (kind === 'hot' || kind === 'refill') {
    tap(m, kind === 'hot');
    return;
  }
  block(-.11, .234, .282, .62, .047, .204, color);
  block(-.11, .464, .282, .62, .102, .204, color);
  hatch(m, -.11, .299, .608);
  shelves(m, kind, rnd);
}
