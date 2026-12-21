// ---- trammesh.js: the bodies of the Prague trams, made in code -------------------
// One BufferGeometry per SECTION TYPE (the 15T's cab section A, middle B and
// tail C, and the Tatra T3 car), drawn once and shared by every tram through
// an InstancedMesh per type (js/trams.js): sixty trams round the Old Town are
// four instanced draws per material, not two hundred meshes.
//
// A section is a LOFT: one cross-section profile (skirt, window band, cornice,
// roof) swept along the car, pinched and raked over the last metre and a half
// into a nose. The bands of the profile are the livery: DPP red below the
// windows, the glass band, white (15T) or cream (T3) over it, a light grey
// roof. The glass is its own material (dark and glossy by day, lit warm from
// inside at night) and the lamps theirs (unlit, turned up after dark); every
// other colour rides in the vertex colours of one PBR paint.
//
// Frames as js/trambody.js says: origin midway between the section's two
// bogies, nose towards -z, door side +x, y up from the rail panel.

import { TRAM_BODY, sectionSpan } from './trambody.js';
import { C, MAT_PAINT, MAT_GLASS, Soup } from './tramgeometry.js';
import { cab, sides, rooftop } from './tramtrim.js';

export { MAT_GLASS, MAT_PAINT, MAT_LAMP } from './tramgeometry.js';

// ---- the cross-sections --------------------------------------------------------------
// [x, y, band]: the right half bottom to top; the band colours the strip from
// this vertex to the next. The left half is the mirror.
function profileOf(body) {
  if (body === '15T') {
    return [[1.14,.233,'dark'], [1.209,.322,'red'], [1.23,1.04,'glass'], [1.19,2.46,'dark'],
      [1.178,2.555,'white'], [1.142,2.837,'red'], [1.09,2.926,'roof'], [.81,3.126,'roof'], [0,3.2,null]];
  }
  return [[1.122,.49,'red'], [1.205,.654,'red'], [1.25,1.324,'cream'], [1.25,1.52,'glass'],
    [1.217,2.474,'cream'], [1.174,2.691,'cream'], [1.088,2.796,'red'], [1.038,2.848,'roof'],
    [.88,2.949,'roof'], [.596,3.021,'roof'], [0,3.06,null]];
}
const sillOf = (body) => body==='T3' ? 1.324 : 1.04;
const bandMat = (b) => (b === 'glass' ? MAT_GLASS : MAT_PAINT);
const bandHex = (b, body) => (b === 'glass' ? 0x9aa4ab : b === 'white' ? (body === 'T3' ? C.cream : C.white) : C[b] ?? C.dark);

// The rings of a nose, from the tip back: u metres in, x pinched by k, and the
// part over the sill raked back by r per metre of height (the 15T's wrap-round
// windscreen leans back; the T3's rounded front hardly does).
const NOSE = {
  '15T': [{ u: 0, k: 0.84, r: 0.32, t: 0.16 }, { u: 0.3, k: 0.92, r: 0.16, t: 0.08 }, { u: 0.8, k: 0.98, r: 0.03, t: 0.02 }, { u: 1.5, k: 1, r: 0 }],
  T3: [{ u: 0, k: 0.59, r: 0.104 }, { u: 0.09, k: 0.73, r: 0.071 }, { u: 0.244, k: 0.845, r: 0.038 }, { u: 0.456, k: 0.922, r: 0.014 }, { u: 0.9, k: 0.97, r: 0 }, { u: 1.5, k: 1, r: 0 }],
};
const TAIL15 = [{ u: 0, k: 0.84, r: 0.12 }, { u: 0.3, k: 0.93, r: 0.05 }, { u: 0.8, k: 0.98, r: 0 }, { u: 1.4, k: 1, r: 0 }];

// one ring: the profile at z, pinched by k (and by t more towards the top:
// the 15T's angular nose narrows over the sill) and raked by r towards +dir
function ring(prof, z, k, r, dir, sill, t = 0) {
  const out = [];
  const kx = (y) => k * (1 - t * Math.max(0, y - sill) / 2.2);
  const zr = (y) => z + dir * r * Math.max(0, Math.min(y, 2.9) - sill);
  for (const [x, y] of prof) out.push([x * kx(y), y, zr(y)]);
  for (let i = prof.length - 2; i >= 0; i--) out.push([-prof[i][0] * kx(prof[i][1]), prof[i][1], zr(prof[i][1])]);
  return out;
}

// sweep between two rings (ra ahead at smaller z, rb behind), outward faces
function sweep(S, prof, ra, rb, body) {
  const n = prof.length, m = ra.length;
  for (let i = 0; i < m - 1; i++) {
    // the band of this strip: right half i, left half mirrored
    const band = i < n - 1 ? prof[i][2] : prof[m - 2 - i][2];
    S.quad(bandMat(band), ra[i], ra[i + 1], rb[i + 1], rb[i], bandHex(band, body));
  }
  S.quad(MAT_PAINT, ra[m - 1], ra[0], rb[0], rb[m - 1], C.dark);       // the underside
}

// the flat face closing a ring, in horizontal bands (the windscreen is a band
// right across the front); `out` is +1 when the face looks along +z
function cap(S, prof, R, out, body) {
  const n = prof.length, m = R.length;
  for (let i = 0; i < n - 1; i++) {
    const band = prof[i][2];
    const a = R[i], b = R[i + 1], c = R[m - 2 - i], d = R[m - 1 - i];
    if (out > 0) S.quad(bandMat(band), a, b, c, d, bandHex(band, body));
    else S.quad(bandMat(band), d, c, b, a, bandHex(band, body));
  }
}

function endRings(prof, shape, zEdge, dir, sill) {
  // dir -1: a nose at the front (z grows into the body); +1: a tail at the back
  return shape.map((s) => ring(prof, zEdge - dir * s.u, s.k, s.r, -dir, sill, s.t ?? 0));
}

/**
 * The geometry of one section type: 'A', 'B', 'C' (15T) or 'T' (T3).
 */
export function sectionGeometry(type) {
  const body = type === 'T' ? 'T3' : '15T';
  const B = TRAM_BODY[body];
  const sec = B.sections.find((s) => s.type === type);
  const { mid, front, back } = sectionSpan(body, sec);
  const prof = profileOf(body), sill = sillOf(body);
  const S = new Soup();
  const atFront = sec.z0 === 0, atBack = sec.z1 === B.len;
  // the body ends 0.32 m short of a joint, where the bellows takes over
  const zf = atFront ? front : front + 0.32, zb = atBack ? back : back - 0.32;
  const rings = [];
  if (atFront) for (const r of endRings(prof, NOSE[body], zf, -1, sill)) rings.push(r);
  else rings.push(ring(prof, zf, 1, 0, 1, sill));
  const tail = atBack ? endRings(prof, body === 'T3' ? NOSE.T3 : TAIL15, zb, 1, sill).reverse() : [ring(prof, zb, 1, 0, 1, sill)];
  for (const r of tail) rings.push(r);
  for (let i = 0; i < rings.length - 1; i++) sweep(S, prof, rings[i], rings[i + 1], body);
  cap(S, prof, rings[0], -1, body);
  cap(S, prof, rings[rings.length - 1], 1, body);
  // Overlap the two half gaiters so the outside of a bend stays closed.
  function bell(z, dir) {
    const p = [[1.17,.302,'dark'], [1.17,2.694,'dark'], [.997,2.944,'dark'], [0,2.944,null]];
    let prev = ring(p,z,1,0,1,sill);
    for (let j=1; j<=12; j++) {
      const next = ring(p,z+dir*j*.045,j%2 ? .94 : .99,0,1,sill);
      sweep(S,p,dir>0?prev:next,dir>0?next:prev,body);
      prev = next;
    }
    cap(S,p,prev,dir,body);
  }
  const classic = body==='T3';
  if (!atFront) bell(zf,-1);
  else cab(S,classic,front,-1,NOSE[body][0].r,sill,classic ? .729 : 1.021);
  if (!atBack) bell(zb,1);
  else cab(S,classic,back,1,(classic ? NOSE.T3 : TAIL15)[0].r,sill,classic ? .729 : 1.021);
  sides(S,B,sec,mid,zf,zb,classic);
  rooftop(S,B,sec,classic);
  return S.geometry();
}

/**
 * Where the displays of a body hang, in the frame of the section that carries
 * them: { sec, x, y, z, ry, rx, w, h } for 'front', 'side' and 'rear'.
 */
export function signFrames(body) {
  const B = TRAM_BODY[body], sg = B.sign, prof = profileOf(body), sill = sillOf(body);
  const first = B.sections[0], last = B.sections[B.sections.length - 1];
  const sf = sectionSpan(body, first), sl = sectionSpan(body, last);
  const rake = (body === '15T' ? NOSE['15T'][0].r : NOSE.T3[0].r);
  const tailR = body === '15T' ? TAIL15[0].r : NOSE.T3[0].r;
  const kN = body === '15T' ? NOSE['15T'][0].k : NOSE.T3[0].k;
  return {
    front: { sec: 0, x: 0, y: sg.front.y, z: sf.front + rake * (Math.min(sg.front.y, 2.9) - sill) - 0.025, ry: Math.PI, rx: -Math.atan(rake), w: Math.min(sg.front.w, 2 * prof[2][0] * kN - 0.2), h: sg.front.h },
    side: { sec: 0, x: prof[2][0] + 0.02, y: sg.side.y, z: sg.side.at - sf.mid, ry: Math.PI / 2, rx: 0, w: sg.side.w, h: sg.side.h },
    rear: { sec: B.sections.length - 1, x: 0.45, y: sg.rear.y, z: sl.back - tailR * (Math.min(sg.rear.y, 2.9) - sill) + 0.025, ry: 0, rx: -Math.atan(tailR), w: sg.rear.w, h: sg.rear.h },
    _last: last,
  };
}

export const SECTION_TYPES = ['A', 'B', 'C', 'T'];

/**
 * The FAR body (js/tramdraw.js, beyond the near ring): one section as the bare
 * loft of the 15T profile, a metre long (z -0.5..0.5) so a single geometry
 * stretched by the instance matrix stands for every section of every body.
 * Only the livery bands, glazing and caps survive at this distance.
 */
export function farGeometry() {
  const prof = [[1.2,.24,'red'], [1.23,1.02,'glass'], [1.19,2.46,'white'],
    [1.12,2.86,'roof'], [.8,3.12,'roof'], [0,3.2,null]];
  const sill = prof[1][1], S = new Soup();
  const ra = ring(prof, -0.5, 1, 0, 1, sill), rb = ring(prof, 0.5, 1, 0, 1, sill);
  sweep(S, prof, ra, rb, '15T');
  cap(S, prof, ra, -1, '15T');
  cap(S, prof, rb, 1, '15T');
  return S.geometry();
}
