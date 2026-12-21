// The outline and markings all species share. Distance along each wing
// drives its bend. Feather zones also select the plumage in birdmodel.js.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from '../libs/BufferGeometryUtils.js';

export const ROOT_X = .026, ROOT_Y = .132, ROOT_Z = -.022;
export const PATTERN = { pigeon: 1, sparrow: 2, crow: 3, gull: 4, hawk: 5, eagle: 6 };

function part(geo, shade, zone, side = 0) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const pos = g.attributes.position;
  const col = new Float32Array(pos.count * 3), wing = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    col[i*3] = col[i*3+1] = col[i*3+2] = typeof shade === 'number' ? shade : shade[i];
    wing[i*3] = side;
    wing[i*3+1] = side ? (Math.abs(pos.getX(i)) - ROOT_X) / .31 : 0;
    wing[i*3+2] = zone;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aWing', new THREE.BufferAttribute(wing, 3));
  g.deleteAttribute('uv');
  return g;
}

function ellipsoid(rx, ry, rz, x, y, z, shade, zone, tilt = 0, ws = 7, hs = 4) {
  const g = new THREE.SphereGeometry(1, ws, hs).scale(rx, ry, rz);
  if (tilt) g.rotateX(tilt);
  return part(g.translate(x, y, z), shade, zone);
}

// Loft a continuous breast, nape and crown from the tail to the head.
// Each elliptical cross-section turns with the spine. Normals are shared
// across the rings, including where the plumage changes colour.
function body() {
  const rings = [
    // height, fore/aft, half width, depth, spine inclination
    [.065, .095, .002, .002, .43], [.078, .069, .022, .025, .43],
    [.093, .036, .039, .041, .46], [.108, .002, .05, .051, .49],
    [.119, -.025, .05, .048, .61], [.131, -.045, .044, .046, .91],
    [.151, -.057, .034, .035, 1.28], [.17, -.063, .027, .031, 1.39],
    [.184, -.069, .030, .036, 1.47], [.195, -.070, .031, .038, 1.57],
    [.205, -.070, .028, .033, 1.57], [.215, -.070, .019, .023, 1.57],
    [.220, -.070, .001, .001, 1.57],
  ];
  const pos = [], ix = [], n = 10;
  for (const [y,z,width,depth,angle] of rings) {
    const base = pos.length / 3;
    for (let i = 0; i < n; i++) {
      const theta = i * Math.PI * 2 / n, d = depth * Math.sin(theta);
      pos.push(width * Math.cos(theta), y + d * Math.cos(angle), z + d * Math.sin(angle));
      const a = base + i, b = base + ((i + 1) % n);
      if (base) ix.push(a-n,a,b, a-n,b,b-n);
    }
  }
  const end = (rings.length - 1) * n;
  for (let i = 1; i < n-1; i++) ix.push(0, i, i+1, end, end+i+1, end+i);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(ix);
  g.computeVertexNormals();
  return part(g, 1, 0);
}

// Sheets built of four-corner strips. Each vertex is x,y,z and reflectance.
function strip(zone, side = 0) {
  const pos = [], shade = [];
  function quad(a, b, c, d) {
    for (const [x, y, z, v] of (side < 0 ? [a, c, b, a, d, c] : [a, b, c, a, c, d])) {
      if (side) pos.push(side * (ROOT_X + x), ROOT_Y + y, ROOT_Z + z);
      else pos.push(x, y, z);
      shade.push(v);
    }
  }
  function finish() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    return part(g, shade, zone, side);
  }
  return { quad, finish };
}

function wing(side) {
  const sheet = strip(6, side);
  // Sculpted leading edge, raised wrist and trailing coverts.
  const stations = [
    [0, -.048, .058, .004, .96],
    [.071, -.061, .074, .011, .88],
    [.142, -.054, .069, .004, .82],
    [.191, -.037, .058, -.002, .68],
  ].map(([x, lead, back, y, shade]) => [
    [x, y, lead, shade], [x, y + .009, lead * .52 + back * .48, shade * 1.16], [x, y - .007, back, shade * .7],
  ]);
  for (let i = 1; i < stations.length; i++) {
    const l = stations[i-1], r = stations[i];
    for (let j = 0; j < 2; j++) sheet.quad(l[j], l[j+1], r[j+1], r[j]);
  }
  // Individually tapered, splayed outer flight feathers.
  const tips = [[.283,-.007], [.31,.018], [.304,.042], [.289,.061], [.264,.075], [.229,.082]];
  for (let i = 0; i < tips.length; i++) {
    const [x, z] = tips[i], base = -.037 + i * .0155, y = -.002 - i * .0012;
    const shade = .47 + (i % 2) * .09;
    const a = [.174, y, base, .73], b = [.174, y, base + .023, .51];
    const c = [x - .018, y - .003, z + .009, shade], d = [x - .018, y - .003, z - .012, shade * 1.2];
    sheet.quad(a, b, c, d);
    sheet.quad(d, c, [x - .006, y, z + .006, .31], [x, y + .002, z - .004, .43]);
  }
  return sheet.finish();
}

function tail() {
  const fan = strip(7);
  for (let i = -2; i <= 2; i++) {
    const x = i * .016, y = .05 - Math.abs(i) * .002, z = .167 - i*i * .004;
    fan.quad([x*.4 - .006, .095, .041, .95], [x - .009, y, z, .43],
      [x + .009, y, z, .59], [x*.4 + .006, .095, .041, .81]);
  }
  return fan.finish();
}

function bill() {
  const s = strip(3);
  for (const sign of [-1, 1]) {
    const a = [sign * .012,.187,-.091,.85], b = [sign * .006,.187,-.116,.44];
    s.quad(a, [0,.202,-.094,1], [0,.199,-.118,.74], b);
    s.quad(b, [0,.199,-.118,.74], [0,.19,-.131,.27], [sign * .002,.182,-.132,.17]);
    s.quad(a, [0,.179,-.094,.63], [0,.184,-.124,.32], b);
  }
  return s.finish();
}

export function plumeGeometry() {
  const parts = [body(), bill(), tail()];
  for (const side of [-1, 1]) {
    const x = side * .019;
    parts.push(wing(side),
      ellipsoid(.0048,.0068,.0068,side * .027,.194,-.082,1,8,0,5,3),
      ellipsoid(.002,.0038,.0038,side * .031,.194,-.083,1,9,0,4,2),
      part(new THREE.CylinderGeometry(.004,.003,.065,4,1,true).rotateX(.14).translate(x,.034,.006), .82, 4));
    const toes = strip(4);
    for (const toe of [-1, 1]) {
      toes.quad([x-.003,.005,.01,.88],[x+.003,.005,.01,.88],
        [x + .011 * toe + .001,.003,-.02,.52],[x + .011 * toe - .001,.003,-.02,.52]);
    }
    parts.push(toes.finish());
  }
  return mergeVertices(mergeGeometries(parts, false), 1e-5);
}
