// ---- Victoria's landmarks ----
// The tiles extrude every footprint OSM has in Victoria, which gives the town
// its blocks and nothing that tells you it is Victoria. These are the pieces a
// visitor would name, built by hand where the map puts them
// (public/data/regions/mahe/landmarks.json, scripts/mahe/extras.mjs):
//
//   the Clock Tower   "Lorloz", the silver cast-iron clock in the middle of the
//                     crossing of Independence Avenue and Albert Street, a copy
//                     of the one at Vauxhall Bridge in London (1903)
//   the cathedral     the Immaculate Conception's free-standing white bell tower
//   the temple        the gopuram of Arul Mihu Navasakthi Vinayagar, its tiers
//                     painted red, yellow, blue and green
//   the market        the Sir Selwyn Selwyn-Clarke Market's name over its gate
//
// Low-poly, vertex-coloured Lambert like the rest of the town, one merged mesh,
// standing on the terrain. Static: nothing here runs per frame.

import * as THREE from 'three';
import { mergeGeometries } from '../../libs/BufferGeometryUtils.js';
import { dataUrl } from '../regions.js';

const _c = new THREE.Color();
function painted(geo, hex) {
  const n = geo.getAttribute('position').count, col = new Float32Array(n * 3);
  _c.setHex(hex);
  for (let i = 0; i < n; i++) { col[i * 3] = _c.r; col[i * 3 + 1] = _c.g; col[i * 3 + 2] = _c.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo.index ? geo.toNonIndexed() : geo;
}
function box(w, h, d, x, y, z, hex) { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y + h / 2, z); return painted(g, hex); }
function cyl(r0, r1, h, x, y, z, hex, seg = 8) { const g = new THREE.CylinderGeometry(r1, r0, h, seg); g.translate(x, y + h / 2, z); return painted(g, hex); }
function cone(r, h, x, y, z, hex, seg = 4, rot = Math.PI / 4) { const g = new THREE.ConeGeometry(r, h, seg); g.rotateY(rot); g.translate(x, y + h / 2, z); return painted(g, hex); }

// The Clock Tower: about 6.5 m. A white stepped plinth, a fluted iron column,
// the clock box with a face on each side, a small lantern and a finial.
function clockTower() {
  const silver = 0xbec5c8, edge = 0x757f84, white = 0xf6f5eb, ink = 0x17222b;
  const p = [];
  const step = (w,y,h,c) => p.push(box(w,h,w,0,y,0,c));
  step(2.42,-.45,.64,white);
  step(2.08,.19,.18,silver);
  step(1.76,.37,.14,white);
  step(1.24,.51,.14,edge);
  step(1.08,.65,.82,silver);
  step(1.25,1.47,.13,white);
  p.push(cyl(.47,.32,2.38,0,1.6,0,silver,16));
  for (let k=0;k<12;k++) {
    const a=k*Math.PI/6;
    const rib=cyl(.032,.024,2.29,0,0,0,white,6);
    rib.rotateX(-.058).translate(0,1.69,.448).rotateY(a);
    p.push(rib);
  }
  for (const [y,r] of [[1.63,.52],[1.84,.49],[3.57,.39],[3.81,.46]])
    p.push(cyl(r,r,.082,0,y,0,edge,16),cyl(r,r+.016,.045,0,y+.082,0,white,16));
  step(1.28,3.98,.14,edge);
  step(1.16,4.12,1.15,silver);
  step(1.33,5.27,.105,white);
  for (let i=0;i<4;i++) {
    const face = (g,c) => p.push(painted(g.rotateY(i*Math.PI/2),c));
    face(new THREE.CircleGeometry(.525,40).translate(0,4.7,.587),edge);
    face(new THREE.CircleGeometry(.462,40).translate(0,4.7,.594),white);
    for(let k=0;k<12;k++)
      face(new THREE.PlaneGeometry(k%3 ? .022 : .044,.1).translate(0,.388,0)
        .rotateZ(k*Math.PI/6).translate(0,4.7,.602),ink);
    for(const [a,len,w] of [[.98,.253,.046],[-1.21,.36,.025]])
      face(new THREE.PlaneGeometry(w,len+.042).translate(0,len/2-.021,0)
        .rotateZ(a).translate(0,4.7,.614),ink);
    p.push(box(.72,.53,.024,0,.788,.546,edge).rotateY(i*Math.PI/2),
      box(.59,.435,.032,0,.834,.56,silver).rotateY(i*Math.PI/2),
      cyl(.058,.04,1.32,.56,4.1,.56,white,8).rotateY(i*Math.PI/2),
      cone(.09,.34,.56,5.42,.56,edge,8).rotateY(i*Math.PI/2));
  }
  p.push(cone(.888,.49,0,5.375,0,edge), cyl(.26,.26,.38,0,5.78,0,silver,12),
    cyl(.32,.33,.06,0,6.16,0,white,12),cone(.32,.45,0,6.22,0,edge,12),
    cyl(.032,.022,.28,0,6.63,0,white),cyl(.068,.036,.105,0,6.91,0,silver));
  return p;
}

// The cathedral's bell tower: white, square, three stages and a pyramid roof.
function bellTower() {
  const WHITE = 0xf4f2ec, TRIM = 0xd9d3c4, ROOF = 0x6f7378, DARK = 0x3a3c40;
  const p = [box(5, 9, 5, 0, 0, 0, WHITE), box(5.4, 0.4, 5.4, 0, 9, 0, TRIM), box(4.4, 6, 4.4, 0, 9.4, 0, WHITE),
    box(4.8, 0.4, 4.8, 0, 15.4, 0, TRIM), box(3.8, 4, 3.8, 0, 15.8, 0, WHITE)];
  for (const [dx, dz, w, d] of [[0, 1.92, 1.2, 0.05], [0, -1.92, 1.2, 0.05], [1.92, 0, 0.05, 1.2], [-1.92, 0, 0.05, 1.2]])
    p.push(box(w, 2.2, d, dx, 16.6, dz, DARK));                           // the louvred openings
  p.push(cone(3.0, 5.0, 0, 19.8, 0, ROOF), cyl(0.05, 0.05, 1.6, 0, 24.8, 0, DARK, 4), box(0.9, 0.08, 0.08, 0, 25.8, 0, DARK));
  return p;
}

// A gopuram: a tapering tower of painted tiers over a gate, crowned with a
// barrel roof and its row of finials.
function gopuram() {
  const BANDS = [0xd94b3a, 0xf2c14e, 0x3f7fc1, 0x4caf6a, 0xe8783a, 0xb04fa6];
  const p = [box(7, 4.5, 4.4, 0, 0, 0, 0xf1e6cf), box(2.2, 3.2, 4.5, 0, 0, 0, 0x5a3b2a)];
  let y = 4.5, w = 7, d = 4.4;
  for (let i = 0; i < 6; i++) {
    const h = 1.5;
    p.push(box(w, h, d, 0, y, 0, BANDS[i % BANDS.length]));
    // the little sculpted niches along each tier, as alternating blocks
    for (let k = -2; k <= 2; k++) p.push(box(0.5, h * 0.7, 0.2, k * w / 5.5, y + h * 0.15, d / 2 + 0.05, BANDS[(i + k + 7) % BANDS.length]));
    y += h; w *= 0.84; d *= 0.86;
  }
  const roof = new THREE.CylinderGeometry(d / 2, d / 2, w, 10, 1, false, 0, Math.PI);
  roof.rotateZ(Math.PI / 2); roof.translate(0, y, 0);
  p.push(painted(roof, 0xd94b3a));
  for (let k = -2; k <= 2; k++) p.push(cone(0.22, 0.9, k * w / 5, y + d / 2 - 0.1, 0, 0xf2c14e, 6, 0));
  return p;
}

// The market's name over its gate.
function marketSign(name) {
  const cv = typeof document !== 'undefined' ? document.createElement('canvas') : null;
  if (!cv) return null;
  cv.width = 1024; cv.height = 128;
  const g = cv.getContext('2d');
  g.fillStyle = '#1f5f3f'; g.fillRect(0, 0, 1024, 128);
  g.fillStyle = '#f6efd8'; g.font = 'bold 54px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText((name || 'Sir Selwyn Selwyn-Clarke Market').toUpperCase(), 512, 66, 980);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(9, 1.1), new THREE.MeshLambertMaterial({ map: tex }));
  return m;
}

/** Build every landmark the data places. Returns the group (added to the scene). */
export async function buildLandmarks(scene, terrain) {
  let marks = {};
  try { marks = await (await fetch(dataUrl('landmarks.json'))).json(); } catch { return null; }
  const group = new THREE.Group();
  group.name = 'mahe-landmarks';
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  // ground under a point: the drawn terrain, asked for until its tile is in
  const ground = (x, z) => terrain?.heightAt?.(x, z) ?? 0;
  const place = (parts, x, z, h) => {
    const g = mergeGeometries(parts.filter(Boolean));
    const mesh = new THREE.Mesh(g, mat);
    mesh.position.set(x, ground(x, z), z);
    mesh.rotation.y = h ?? 0;
    mesh.castShadow = true; mesh.receiveShadow = true;
    mesh.userData.ground = [x, z];
    group.add(mesh);
    return mesh;
  };
  if (marks.clocktower) place(clockTower(), marks.clocktower.p[0], marks.clocktower.p[1], 0);
  if (marks.cathedral) {
    // the tower stands at the end of the church's long axis, just clear of it
    const c = marks.cathedral, hd = c.h ?? 0, o = c.o ?? [c.p];
    let far = 0;
    for (const q of o) far = Math.max(far, (q[0] - c.p[0]) * -Math.sin(hd) + (q[1] - c.p[1]) * -Math.cos(hd));
    place(bellTower(), c.p[0] - Math.sin(hd) * (far + 4), c.p[1] - Math.cos(hd) * (far + 4), hd);
  }
  if (marks.temple) {
    // the gopuram is the GATE: it stands at the street front of the temple, not
    // over its hall. The front is taken as the side facing the town centre
    // (the Clock Tower), just clear of the footprint, its gate facing out.
    const t = marks.temple, c = marks.clocktower?.p ?? [t.p[0], t.p[1] + 1];
    let dx = c[0] - t.p[0], dz = c[1] - t.p[1];
    const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    let far = 0;
    for (const q of t.o ?? []) far = Math.max(far, (q[0] - t.p[0]) * dx + (q[1] - t.p[1]) * dz);
    place(gopuram(), t.p[0] + dx * (far + 3.2), t.p[1] + dz * (far + 3.2), Math.atan2(dx, dz));
  }
  if (marks.market) {
    const s = marketSign(marks.market.name);
    if (s) {
      const m = marks.market, hd = m.h ?? 0;
      s.position.set(m.p[0], ground(m.p[0], m.p[1]) + 5.2, m.p[1]);
      s.rotation.y = hd;
      s.userData.ground = [m.p[0], m.p[1], 5.2];
      group.add(s);
    }
  }
  scene.add(group);
  return group;
}

/** Stand every piece back on the ground once the terrain under it has arrived. */
export function settleLandmarks(group, terrain) {
  if (!group) return;
  for (const m of group.children) {
    const g = m.userData.ground;
    if (g) m.position.y = (terrain?.heightAt?.(g[0], g[1]) ?? 0) + (g[2] ?? 0);
  }
}
