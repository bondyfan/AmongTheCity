// ---- carwheels.js: a tyre, an alloy and a brake disc in one mesh -----------
// The old wheel was a 12-sided drum with a grey coin glued on, two meshes a
// corner. This one is a lathed tyre with a rounded shoulder and a sidewall, a
// rim with a lip and a barrel you can see into, a brake disc behind the spokes
// and one of four spoke designs, all merged into a single vertex-coloured
// geometry that rides the shared detail material: ONE draw call a corner and
// no child mesh.
//
// Local frame: the axle is the x axis (rolling = rotation.x, as vehicles.js
// always had it), the wheel is centred on the origin, the dressed face looks
// along +x. wheelGeo() hands back that or its mirror for the other flank.

import * as THREE from 'three';
import { Soup } from './carbody.js';

const lin = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
const RUBBER = { c: lin(0x131416), r: 0.93, m: 0 };
const WALL = { c: lin(0x191a1d), r: 0.80, m: 0 };
const ALLOY = { c: lin(0xc9ced4), r: 0.26, m: 0.85 };
const ALLOY_D = { c: lin(0x5f646b), r: 0.42, m: 0.8 };     // barrel, in its own shade
const GUN = { c: lin(0x2a2d32), r: 0.36, m: 0.75 };        // dark aero cover / diamond-cut pockets
const STEEL = { c: lin(0x8f959c), r: 0.48, m: 0.7 };
const DISC = { c: lin(0x7c8087), r: 0.38, m: 0.9 };
const VOID = { c: lin(0x050506), r: 0.95, m: 0 };
const WHITE = { c: lin(0xd9dbd8), r: 0.5, m: 0.1 };
const BRONZE = { c: lin(0xa26936), r: .29, m: .72 };
const CUT = { c: lin(0xd79c60), r: .19, m: .82 };

// ring of points at radius r, station x (the lathe's one primitive)
function ring(s, base, n, x, r, mat) {
  const ids = [];
  for (let k = 0; k < n; k++) {
    const a = Math.PI * 2 * k / n;
    ids.push(s.v(x, Math.cos(a) * r, Math.sin(a) * r, base + k, mat));
  }
  return ids;
}
// join two rings into a band whose faces look along (nx, nr): nx is the axle
// component, nr the radial one (+ away from the axle, - toward it)
function band(s, A, B, nx, nr) {
  const n = A.length, p = s.p;
  for (let k = 0; k < n; k++) {
    const k2 = (k + 1) % n, a = A[k];
    const y = p[a * 3 + 1], z = p[a * 3 + 2], l = Math.hypot(y, z) || 1;
    s.quad(A[k], A[k2], B[k2], B[k], nx, y / l * nr, z / l * nr);
  }
}
// a flat-ish spoke: quad from (r0, half width w0) to (r1, w1) at angle a,
// front face at x0 (hub) → x1 (rim), with two flanks going back `deep`
function spoke(s, a, r0, r1, w0, w1, x0, x1, deep, mat) {
  const ca = Math.cos(a), sa = Math.sin(a);
  const pt = (r, w, x) => [x, ca * r - sa * w, sa * r + ca * w];
  const b = s.base();
  const P = [pt(r0, -w0, x0), pt(r0, w0, x0), pt(r1, w1, x1), pt(r1, -w1, x1)];
  const f = P.map((q, k) => s.v(q[0], q[1], q[2], b + k, mat));
  s.quad(f[0], f[1], f[2], f[3], 1, 0, 0);
  if (deep > 0) {
    // flanks get their own vertices so the spoke edge is a hard chamfer
    for (const [i0, i1, sg] of [[1, 2, 1], [0, 3, -1]]) {
      const q0 = P[i0], q1 = P[i1];
      const v0 = s.v(q0[0], q0[1], q0[2], null, mat), v1 = s.v(q1[0], q1[1], q1[2], null, mat);
      const v2 = s.v(q1[0] - deep, q1[1], q1[2], null, mat), v3 = s.v(q0[0] - deep, q0[1], q0[2], null, mat);
      s.quad(v0, v1, v2, v3, 0, -sa * sg, ca * sg);
    }
  }
}

function build(R, W, design, lod) {
  const s = new Soup(true);
  const n = lod ? 8 : 24;
  const rr = design === 'wildtrak' ? .2286 : R * (design === 'patrol' ? .655 : design === 'transit' ? .624 : design === 'steel' ? .60 : design === 'roadster' ? .815 : design === 'aero' ? .765 : design === 'five' ? .70 : .727);          // rim radius
  const hw = W / 2, hgt = R - rr;
  if (lod) {
    // distance wheel: a chamfered drum and a bright disc, about 60 triangles
    const a = ring(s, s.base(), n, hw - 0.01, rr, WALL), b = ring(s, s.base(), n, hw - 0.02, R - 0.02, RUBBER);
    const c = ring(s, s.base(), n, -hw, R - 0.02, RUBBER);
    band(s, a, b, 1, 0); band(s, b, c, 0, 1);
    const face = design === 'bronze6' ? BRONZE : design === 'aero' ? GUN : design === 'steel' ? STEEL : ALLOY;
    const hub = s.v(hw - 0.015, 0, 0, null, face);
    const e = ring(s, s.base(), n, hw - 0.012, rr, face);
    for (let k = 0; k < n; k++) s.tri(hub, e[k], e[(k + 1) % n], 1, 0, 0);
    const g = s.build();
    g.userData.tyreEnd = hub;
    return g;
  }
  // ---- tyre: inner bead → sidewall → shoulder → tread → and back down ----
  const prof = [
    [-hw, rr + hgt * 0.30, WALL], [-hw * 0.66, R, RUBBER],
    [hw * 0.66, R, RUBBER], [hw * .95, R - .017, RUBBER], [hw, rr + hgt * .46, WALL],
    [hw * 0.88, rr, WALL],
  ];
  if (design === 'six' || design === 'bronze6') {
    // Two recessed circumferential grooves show at full countersteer.
    const grooves = [];
    for (const x of [-hw*.35, hw*.35]) {
      grooves.push([x-.009,R,RUBBER],[x-.005,R-.006,VOID],[x+.005,R-.006,VOID],[x+.009,R,RUBBER]);
    }
    prof.splice(2,0,...grooves);
  }
  let prev = null, px = 0, pr = 0;
  for (const [x, r, m] of prof) {
    const cur = ring(s, s.base(), n, x, r, m);
    // the profile runs inner bead → tread → outer bead, so its left-hand
    // normal (-dr, dx) is the outside of the tyre all the way round
    if (prev) band(s, prev, cur, -(r - pr), x - px);
    prev = cur; px = x; pr = r;
  }
  if (design === 'wildtrak') {
    // Staggered tread lugs stay in the tyre range for punctures.
    for(let i=0;i<24;i++)for(const side of [-1,1]){
      const a=(i+(side>0?.5:0))*Math.PI/12;
      const lug=new THREE.BoxGeometry(.091,.018,.047);
      lug.rotateY(side*.31).translate(side*.075,R-.008,0).rotateX(a);
      s.add(lug,WALL);
    }
  }
  const tyreEnd = s.p.length / 3;
  // ---- rim: lip, barrel, and a dark floor to stop the eye ----
  const xf = hw * 0.88;                                  // the wheel's face plane
  const lip = design === 'bronze6' ? CUT : ALLOY;
  const lip0 = ring(s, s.base(), n, xf, rr, lip), lip1 = ring(s, s.base(), n, xf - 0.004, rr - 0.016, lip);
  band(s, lip0, lip1, 1, 0);
  const bar0 = ring(s, s.base(), n, xf - 0.004, rr - 0.016, ALLOY_D), bar1 = ring(s, s.base(), n, xf - 0.075, rr - 0.022, ALLOY_D);
  band(s, bar0, bar1, 0, -1);
  // The barrel and the disc meet at the back. A shaded outer ring
  // replaces a second hidden full disc behind the brakes.
  const disc = ring(s, s.base(), n, xf - .05, rr*.75, DISC);
  const centre = s.v(xf - .05, 0, 0, null, GUN);
  band(s, bar1, disc, 1, 0);
  for (let k=0; k<n; k++) s.tri(centre,disc[k],disc[(k+1)%n],1,0,0);
  // ---- the face ----
  const rin = rr - 0.02, xh = xf - 0.022, xr = xf - 0.008;      // dished: hub sits back
  const hubR = rr * 0.24;
  const cap = (r, x, mat) => {
    const c = s.v(x + 0.004, 0, 0, null, mat), e = ring(s, s.base(), 10, x, r, mat);
    for (let k = 0; k < 10; k++) s.tri(c, e[k], e[(k + 1) % 10], 1, 0, 0);
  };
  if (design === 'wildtrak') {
    for (let i=0;i<6;i++) {
      const a=i*Math.PI/3;
      spoke(s,a,hubR*.78,.121,.023,.032,xh,xh+.008,.017,GUN);
      for(const sign of [-1,1]) {
        spoke(s,a+sign*.189,.092,rin+.008,.018,.022,xh+.01,xr,.02,ALLOY_D);
        spoke(s,a+sign*.243,.113,rin+.007,.004,.006,xh+.012,xr+.002,0,ALLOY);
      }
    }
    cap(hubR,xh+.008,GUN);
  } else if (design === 'bronze6') {
    // Forged, deep dish, with a bevel catching light as the wheel spins.
    for (let k=0;k<6;k++) {
      const a=k*Math.PI/3+.18;
      spoke(s,a,hubR*.68,rin+.008,.026,.022,xh-.012,xr-.003,.023,BRONZE);
      spoke(s,a+.029,hubR,rin-.001,.0035,.004,xh-.006,xr-.001,0,CUT);
    }
    cap(hubR*1.07,xh+.002,BRONZE);
  } else if (design === 'six') {
    // Recessed six-spoke silver wheel with an exposed outer lip.
    for (let k=0;k<6;k++) {
      const a=k*Math.PI/3;
      spoke(s,a,hubR*.7,rin+.008,.026,.021,xh-.01,xr-.017,.018,ALLOY);
      spoke(s,a,hubR,rin-.012,.009,.006,xh-.008,xr-.016,0,WHITE);
    }
    cap(hubR,xh-.006,ALLOY);
    cap(hubR*.46,xh-.002,GUN);
    for (let k=0;k<5;k++) {
      const a=k*2*Math.PI/5;
      spoke(s,a,.032,.045,.006,.006,xh,xh,.004,GUN);
    }
  } else if (design === 'roadster') {
    // Five tapered dark blades with a slim machined edge over pale aero panels.
    for(let i=0;i<5;i++){
      const a=i*Math.PI*2/5;
      for(let j=1;j<=4;j++) spoke(s,a+j*Math.PI*2/25,hubR*.76,rin,.016,.034,xh-.021,xr-.018,0,WHITE);
      spoke(s,a,hubR*.55,rin,.027,.044,xh,xr,.024,GUN);
      for(const side of [-1,1]) {
        spoke(s,a+side*.117,hubR*.82,rin,.003,.005,xh+.003,xr+.002,0,ALLOY_D);
      }
    }
    cap(hubR,xh+.004,GUN);
  } else if (design === 'five') {
    // five split spokes, each a slim V: the everyday Czech alloy
    for (let k = 0; k < 5; k++) {
      const a = Math.PI * 2 * k / 5 + 0.3;
      spoke(s, a - .155, hubR * .7, rin, .013, .010, xh, xr, .024, ALLOY);
      spoke(s, a + .155, hubR * .7, rin, .013, .010, xh, xr, .024, ALLOY);
    }
    cap(hubR, xh + 0.004, ALLOY);
  } else if (design === 'patrol') {
    // 16-inch service wheel with a deep tyre and broad silver blades.
    for (let k=0;k<15;k++) {
      spoke(s, Math.PI*2*k/15, hubR*.83, rin+.006, .012, .021, xh+.006, xr, .022, ALLOY);
    }
    cap(hubR*1.14, xh+.008, ALLOY);
  } else if (design === 'multi') {
    // ten thin blades: the German multi-spoke
    for (let k = 0; k < 10; k++) spoke(s, Math.PI * 2 * k / 10, hubR * 0.8, rin, 0.011, 0.013, xh, xr, 0.018, ALLOY);
    cap(hubR, xh + 0.004, ALLOY);
  } else if (design === 'star') {
    // five broad Y spokes, dark pockets: a sport wheel
    for (let k = 0; k < 5; k++) {
      const a = Math.PI * 2 * k / 5 + 0.1;
      spoke(s, a, hubR * 0.6, rin * 0.62, 0.030, 0.022, xh, xh + 0.006, 0.02, ALLOY);
      spoke(s, a - 0.16, rin * 0.56, rin, 0.014, 0.014, xh + 0.005, xr, 0.018, ALLOY);
      spoke(s, a + 0.16, rin * 0.56, rin, 0.014, 0.014, xh + 0.005, xr, 0.018, ALLOY);
    }
    cap(hubR, xh + 0.004, GUN);
  } else if (design === 'aero') {
    // Paired forged spokes and dark inserts around the perimeter.
    for (let k=0; k<5; k++) {
      const a = k*Math.PI*2/5;
      spoke(s,a,rin*.68,rin,.052,.066,xr-.008,xr,.012,GUN);
      for (const sign of [-1,1]) {
        spoke(s,a + sign*.195,hubR*.8,rin,.015,.013,xh,xr+.006,.021,ALLOY_D);
        spoke(s,a + sign*.205,hubR,rin,.004,.005,xh+.004,xr+.008,0,ALLOY);
      }
    }
    cap(hubR,xh+.004,ALLOY_D);
  } else {
    // steel: a dished disc, a ring of hand holes, a proud hub. Vans, trucks, buses.
    const m = design === 'steelw' ? WHITE : STEEL;
    const e0 = ring(s, s.base(), n, xr, rin, m), e1 = ring(s, s.base(), n, xh - 0.015, rr * 0.5, m);
    band(s, e0, e1, 1, 0);
    const c = s.v(xh + 0.02, 0, 0, null, m), e2 = ring(s, s.base(), n, xh - 0.015, rr * 0.5, m);
    for (let k = 0; k < n; k++) s.tri(c, e2[k], e2[(k + 1) % n], 1, 0, 0);
    for (let k = 0; k < 8; k++) {
      const a = Math.PI * 2 * k / 8, r = rr * 0.72;
      const h = s.v(xh - 0.004, Math.cos(a) * r, Math.sin(a) * r, null, VOID);
      const b = s.base(), q = [];
      for (let j = 0; j < 6; j++) {
        const t = Math.PI * 2 * j / 6;
        q.push(s.v(xh - 0.004 + (xr - xh) * 0.45, Math.cos(a) * r + Math.cos(t) * rr * 0.085, Math.sin(a) * r + Math.sin(t) * rr * 0.085, b + j, VOID));
      }
      for (let j = 0; j < 6; j++) s.tri(h, q[j], q[(j + 1) % 6], 1, 0, 0);
    }
  }
  if (design === 'transit') {
    // A projecting hub surrounded by ten steel lug nuts.
    const lip = ring(s,s.base(),16,xh+.013,.083,ALLOY_D);
    const end = ring(s,s.base(),16,xh+.041,.073,STEEL);
    band(s,lip,end,1,1);
    cap(.074,xh+.042,STEEL);
    cap(.051,xh+.047,GUN);
    for (let i=0;i<10;i++) {
      const a=i*Math.PI/5;
      const nut=new THREE.CylinderGeometry(.013,.015,.025,6);
      nut.rotateZ(Math.PI/2).translate(xh+.014,.11*Math.cos(a),.11*Math.sin(a));
      s.add(nut,ALLOY_D);
    }
  } else if (design !== 'steel' && design !== 'steelw') {
    cap(hubR*.59,xh+.012,GUN);
    const nuts = design === 'wildtrak' ? 6 : 5;
    for (let j=0; j<nuts; j++) {
      const a=j*2*Math.PI/nuts;
      spoke(s,a,hubR*.70,hubR*.94,.005,.005,xh+.011,xh+.011,0,VOID);
    }
  }
  const g = s.build();
  g.userData.tyreEnd = tyreEnd;
  return g;
}

const _cache = new Map();
// side: +1 dressed face toward +x (right-hand wheels), -1 toward -x
export function wheelGeo(R, W, design, side = 1, lod = false) {
  const key = `${R}|${W}|${design}|${side}|${lod ? 1 : 0}`;
  let g = _cache.get(key);
  if (g) return g;
  g = build(R, W, design, lod);
  if (side < 0) {
    // mirror through x and flip the winding with it
    g.scale(-1, 1, 1);
    const ix = g.index.array;
    for (let k = 0; k < ix.length; k += 3) { const t = ix[k + 1]; ix[k + 1] = ix[k + 2]; ix[k + 2] = t; }
    g.computeVertexNormals();
  }
  _cache.set(key, g);
  return g;
}
