// ---- airliner-body.js: the fuselage skin, its livery, windows and the L1 door ----
// The skin is a single lofted tube from the nose tip to the tail cone, built from
// the same cross-section function the walls use (skinSection in the layout), so
// the outside and the cabin lining can never drift apart. It is FrontSide: from
// inside the cabin the back of the skin is culled, which is exactly why the
// passenger sees the sky through the window openings and not a grey wall.
//
// The door is cut out of the tube (quads inside the door's outline are skipped),
// and the L1 door is a separate panel that pivots on its forward edge, so it can
// swing open. Windows are dark quads laid on the skin just outside it.

import * as THREE from 'three';
import { AIRLINER as A, DOOR_L1, WINDOW, shadeOf, skinSection, skinHalfWidth } from './airliner-layout.js';
import { PAINT, tube } from './airliner-geom.js';
import { COAT } from './airliner-finish.js';

const SEGMENTS = 56;

// Concentrate rings at high curvature, including the door edges for a flush cut.
export const BODY_STATIONS = (() => {
  const zs = [];
  for (let i = 0; i < 21; i++) zs.push(A.noseZ + (A.noseCylinderZ - A.noseZ) * (i / 21) ** 2);
  for (let z = A.noseCylinderZ; z < A.tailZ; z += z < 7 ? 1 : .4) zs.push(z);
  zs.push(A.tailZ, DOOR_L1.z - DOOR_L1.w / 2, DOOR_L1.z + DOOR_L1.w / 2);
  zs.sort((p, q) => p - q);
  return zs.filter((z, i) => i === 0 || z - zs[i - 1] > 1e-6);
})();

// A quad on the skin is skipped when its centre is inside the door's outline.
// Left side only (x < 0), from just below the sill to just above the head.
function skipDoor(zc, xc, yc) {
  return xc < -1.0 && Math.abs(zc - DOOR_L1.z) <= DOOR_L1.w / 2 + 1e-3 &&
    yc > DOOR_L1.sill - 0.03 && yc < DOOR_L1.sill + DOOR_L1.h + 0.03;
}

// The same section and ring spacing close the gap when L1 is latched.
function shell(zs, skip) {
  return tube(zs, (z) => ({ xc:0, ...skinSection(z) }), SEGMENTS, skip);
}

export function fuselageGeometry() {
  return shell(BODY_STATIONS, skipDoor);
}

// A point on the skin at longitudinal z and ellipse angle th (0 = right side,
// pi/2 = top), lifted `off` metres off the skin so the glass does not z-fight.
function skinPoint(z, th, off = 0.03) {
  const s = skinSection(z);
  return [(s.a + off) * Math.cos(th), s.yc + (s.b + off) * Math.sin(th), z];
}

// A flat quad from four points, wound so its normal faces away from the tube's
// axis at that point. The window faces out, where it can be seen, and its back
// is culled, so from inside it is see-through like the skin.
function quadGeom(p) {
  const cx = (p[0][0] + p[1][0] + p[2][0] + p[3][0]) / 4;
  const cy = (p[0][1] + p[1][1] + p[2][1] + p[3][1]) / 4;
  const cz = (p[0][2] + p[1][2] + p[2][2] + p[3][2]) / 4;
  const oy = cy - skinSection(cz).yc;
  const a = p[0], b = p[1], c = p[2];
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const flip = n[0] * cx + n[1] * oy < 0;
  const order = flip ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3];
  const pos = [];
  for (const i of order) pos.push(p[i][0], p[i][1], p[i][2]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

// A rounded rectangle on the skin. Follow each station individually, as the
// rear windows run into the upsweep. FrontSide keeps the view clear from 14A.
function windowPane(z, side, rim) {
  const pos = [], mid = A.floorY + WINDOW.centreAbove;
  const w = WINDOW.width * .435 + (rim ? .031 : 0);
  const h = WINDOW.height * .44 + (rim ? .031 : 0);
  const corner = (i, radius) => {
    const a = i * Math.PI / 8;
    const arc = v => Math.sign(v) * Math.pow(Math.abs(v), .66);
    const y = mid + h * radius * arc(Math.sin(a));
    const at = z + side * w * radius * arc(Math.cos(a));
    const s = skinSection(at);
    const x = s.a * Math.sqrt(1 - ((y - s.yc) / s.b) ** 2);
    return [side * (x + (rim ? .016 : .029)), y, at];
  };
  for (let i = 0; i < 16; i++) pos.push(...corner(0,0), ...corner(i+1,1), ...corner(i,1));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.computeVertexNormals();
  return g;
}

// Windscreen to sliding windows in continuous (z, angle) coordinates. Both
// the rubber gasket and the inset glass follow the compound curvature.
const PANES = [
  [[-19.69,1.55],[-18.66,.594],[-17.95,.99],[-18.48,1.54]],
  [[-18.61,.59],[-17.85,.518],[-17.53,.897],[-17.90,.98]],
  [[-17.81,.508],[-17.12,.483],[-17.29,.818],[-17.49,.89]],
];

export function addGlass(dark, rowZ) {
  for (const side of [-1,1]) {
    for (const [index,z] of rowZ.entries()) {
      dark.part(windowPane(z,side,true), 0xa8afb4, COAT.metal);
      const shade = shadeOf(index+1,side);
      const mid = A.floorY + WINDOW.centreAbove;
      const tint = (_,y) => shade && y >= mid + (.5-shade)*WINDOW.height ? 0x536273 : PAINT.glass;
      dark.part(windowPane(z,side,false), tint, COAT.glass);
    }
    for (const corners of PANES) {
      for (const frame of [true,false]) {
        const at = (u,v) => {
          if (!frame) { u = .038 + u*.924; v = .066 + v*.868; }
          const interp = k => (1-v)*((1-u)*corners[0][k]+u*corners[1][k])
            + v*((1-u)*corners[3][k]+u*corners[2][k]);
          const theta = interp(1);
          return skinPoint(interp(0),side===1 ? theta : Math.PI-theta,frame ? .024 : .039);
        };
        for (let i = 0; i < 8; i++) for (let j = 0; j < 3; j++) {
          const u = i/8, v = j/3, a = (i+1)/8, b = (j+1)/3;
          const g = quadGeom([at(u,v),at(a,v),at(a,b),at(u,b)]);
          dark.part(g, frame ? 0x1d2b37 : 0x091727, frame ? COAT.metal : COAT.glass);
        }
      }
    }
  }
}

/** The tail cap: a disc closing the open end of the tube, so it is not hollow. */
export function tailCapGeometry() {
  const s = skinSection(A.tailZ);
  const pos = [];
  const seg = SEGMENTS;
  for (let j = 0; j < seg; j++) {
    const t0 = (j / seg) * Math.PI * 2, t1 = ((j + 1) / seg) * Math.PI * 2;
    pos.push(0, s.yc, A.tailZ,
      s.a * Math.cos(t0), s.yc + s.b * Math.sin(t0), A.tailZ,
      s.a * Math.cos(t1), s.yc + s.b * Math.sin(t1), A.tailZ);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/** The L1 door panel in a frame whose origin is its forward hinge, on the skin's
 *  line, running aft to +z. rotation.y of the mesh swings it out. */
export function doorGeometry() {
  const zs = BODY_STATIONS.filter(z => Math.abs(z-DOOR_L1.z) < DOOR_L1.w/2 + .001);
  return shell(zs, (...args) => !skipDoor(...args)).translate(-DOOR_HINGE.x,0,-DOOR_HINGE.z);
}

/** Where the door's hinge sits in plane-local metres: just outside the skin. */
export const DOOR_HINGE = {
  x: -(skinHalfWidth(DOOR_L1.z) + 0.03),
  y: 0,
  z: DOOR_L1.z - DOOR_L1.w / 2,
};
