// ---- semitrailer.js: the articulated lorry's trailer, and every car's indicators ----
// Vehicles builds the shared tractor. Its 13.6 m trailer can carry a
// curtain body, a tanker or two decks of cars. The kingpin sits on the
// tractor's fifth wheel and the trailer follows its path around curves.
//
// The trailer is one kinematic link: the kingpin rides the tractor, the
// trailer's axle group trails it, and its heading relaxes towards the
// tractor's at v / L per second (the bicycle model of a trailer: dpsi/dt =
// v/L sin(theta - psi)). Purely visual and local: traffic.js drives the
// tractor's pose, nothing reads the trailer's angle back.
//
// The indicators live here too: every AI car (traffic.js sets car.blink to
// -1 left, +1 right, 0 off) flashes amber at its four corners, the phase
// taken from the SHARED clock so two co-op screens blink together, and the
// lamp meshes only exist on a car that has blinked at least once.

import * as THREE from 'three';
import { Soup } from './carbody.js';
import { detailMat, tailMat, brakeMat } from './carpaint.js';
import { mergeBody } from './carmerge.js';
import { bodyMatFor } from './carbodymat.js';
import { worldT } from './worldclock.js';
import { trailerType } from './traffic-models.js';
import { F, FRONT as T_FRONT, LENGTH as T_LEN, WIDTH as T_W, FLOOR as T_FLOOR,
  CENTRE, REAR, TOP, trailerBody, curtain } from './trailer-body.js';
import { tanker } from './trailer-tanker.js';
import { carrier } from './trailer-carrier.js';

export const SEMI_LEN = 16.5;     // m, tractor + trailer overall (what physics and the follow model see)
export const SEMI_WID = T_W;     // m, the trailer's width (the widest part)
const TRACTOR_LEN = 6.2;          // vehicles.js KIND.semi.len
const TR_OFF = -(SEMI_LEN - TRACTOR_LEN) / 2;   // tractor centre in the car's frame (nose at -SEMI_LEN/2)
const KINGPIN = TR_OFF + 1.4;     // fifth wheel, car frame (KIND.semi.axle - 0.45)
const AXLES = [8.75, 10.1, 11.45];  // trailer frame, from the kingpin
const AXLE_C = 10.1;              // m kingpin to the axle group's centre: the link length
const WHEEL_R = 0.5;

// curtain colours: fleet white mostly, the odd blue, red, grey, green
const SKINS = [0xe2e3df, 0xe2e3df, 0xd3d6d8, 0x2f5597, 0xa8291f, 0x9aa0a6, 0x3d6b45, 0xe2e3df];
const boxG = (w, h, l, x, y, z) => { const g = new THREE.BoxGeometry(w, h, l); g.translate(x, y, z); return g; };

let _amber = null;
function amberMat() {
  if (_amber) return _amber;
  _amber = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0xff8a00).multiplyScalar(3.2), toneMapped: false,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
  });
  // Match the instanced lamp's depth (carbodymat.js, rung 2, pull 1.6e-4).
  // Pull along the view ray so the strip stays on the same pixels. Without
  // this the distant lens hides the amber despite its smaller camera distance.
  _amber.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      gl_Position = projectionMatrix * vec4(mvPosition.xyz * (1.0 - 3.2e-4), 1.0);`);
  };
  return _amber;
}
let _marker = null;
const markerMat = () => (_marker ??= new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff7a10).multiplyScalar(1.4), toneMapped: false }));

const _tgeo = new Map();
function trailerGeo(type, skin) {
  const key = type === 'curtain' ? SKINS[skin] : type;
  let g = _tgeo.get(key);
  if (g) return g;
  const shotParts = [];
  const parts = trailerBody(), {d:D, box, face, beam, close} = parts;
  const zc = CENTRE, zr = REAR;
  if (type === 'carrier') carrier(parts);
  else if (type === 'tanker') tanker(parts);
  else curtain(parts, SKINS[skin]);
  // chassis, landing legs, side guards, rear under-run, mudguards
  box(F.steel,2.412,.097,.18,0,1.164,1.9);
  D.add(boxG(1.1, 0.30, T_LEN - 0.4, 0, T_FLOOR - 0.17, zc + 0.1), F.dark);
  for (const sg of [1, -1]) {
    // Landing gear travels retracted, the sole 45 cm clear of the road.
    box(F.dark,.149,.56,.149,sg*.95,.94,1.9);
    box(F.steel,.108,.174,.108,sg*.95,.586,1.9);
    box(F.dark,.29,.056,.29,sg*.95,.478,1.9);
    beam(F.steel,sg*.95,.74,1.93,1.185,2.47,.058);
    box(F.hub,.04,.095,5.6,sg*1.216,.62,5);
    box(F.hub,.04,.095,5.6,sg*1.216,.86,5);
    for (const z of [2.41,5,7.59]) box(F.steel,.09,.63,.084,sg*1.153,.89,z);
    box(F.rubber,.6,.62,.041,sg*.976,.751,12.075);
    close(()=>box(F.white,.47,.045,.009,sg*.976,.519,12.099));
    D.add(boxG(0.62, 0.05, AXLES[2] - AXLES[0] + 1.3, sg * (T_W / 2 - 0.31), WHEEL_R * 2 + 0.12, AXLE_C), F.dark);
    for (const z of AXLES) {
      const w = new THREE.CylinderGeometry(WHEEL_R, WHEEL_R, 0.42, 16);
      w.rotateZ(Math.PI / 2); w.translate(sg * (T_W / 2 - 0.25), WHEEL_R, z);
      const start = D.p.length / 3;
      D.add(w, F.rubber);
      const wheel = 4+AXLES.indexOf(z)*2+Number(sg>0);
      shotParts.push([start,D.p.length/3,'tyre',wheel]);
      const rim = D.p.length/3;
      const h = new THREE.CylinderGeometry(0.24, 0.24, 0.44, 10);
      h.rotateZ(Math.PI / 2); h.translate(sg * (T_W / 2 - 0.25), WHEEL_R, z);
      D.add(h, F.hub);
      close(()=>{
        D.add(new THREE.CylinderGeometry(.115,.115,.045,10).rotateZ(Math.PI/2).translate(sg*1.246,WHEEL_R,z),F.steel);
        for(let i=0;i<8;i++){
          const a=i*Math.PI/4;
          const y=WHEEL_R+.183*Math.cos(a), t=z+.183*Math.sin(a), x=sg*1.251;
          face(F.dark,sg,0,0,[[x,y-.029,t],[x,y,t+.029],[x,y+.029,t],[x,y,t-.029]]);
        }
      });
      shotParts.push([rim,D.p.length/3,'rim',wheel]);
    }
  }
  D.add(boxG(2.3, 0.12, 0.10, 0, 0.58, zr - 0.25), F.dark);
  D.add(boxG(2.4, 0.16, 0.06, 0, 0.95, zr + 0.01), F.dark);                      // lamp bar
  box(F.satin,2.25,.067,.053,0,.58,zr-.197);
  box(F.white,.51,.114,.015,0,.952,zr+.043);
  for (const s of [-1,1]) {
    box(F.red,.39,.066,.015,.865*s,.58,zr-.166);
    box(F.dark,.12,.43,.09,s*.61,.769,zr-.24);
    box(F.dark,.086,.099,.085,s*1.213,1.173,zr-.006);
  }
  // rear lamps: tail (lit with the car's own night gate), brake beside
  const T = new Soup(); T.g = [];
  for (const sg of [1, -1]) T.add(boxG(0.46, 0.17, 0.03, sg * 0.88, 0.95, zr + 0.05), null, 1);
  const outline = type === 'curtain' ? TOP-.12 : type === 'carrier' ? 2.635 : 1.173;
  for (const sg of [1, -1]) T.add(boxG(.065,.057,.032,sg*(type === 'carrier' ? 1.167 : 1.215),outline,zr+.04),null,1);
  const B = new Soup();
  for (const sg of [1, -1]) B.add(boxG(0.18, 0.15, 0.035, sg * 0.50, 0.95, zr + 0.055));
  // amber side markers along the floor rail
  const M = new Soup(), markerX = type === 'carrier' ? 1.246 : 1.265;
  for (let z = 0.6; z < T_LEN - 1; z += 2.4) for (const sg of [1, -1])
    M.add(boxG(.03,.06,.10,sg*markerX,T_FLOOR-.02,T_FRONT+z));
  g = { detail: parts.build(), glazing: parts.glazing, tail: T.build(), brake: B.build(), marker: M.build() };
  g.detail.userData.shotParts = shotParts;
  _tgeo.set(key, g);
  return g;
}

/**
 * Hang a trailer on a freshly made 'semi' car (vehicles.js add): the car
 * becomes SEMI_LEN long and SEMI_WID wide, its tractor parts move to the
 * front of that length, and the trailer group is added at the kingpin.
 */
export function attachTrailer(car) {
  const m = car.mesh, ud = m.userData;
  ud.body.position.z = TR_OFF;
  for (const w of car.wheels) w.position.z += TR_OFF;
  // the skin follows the tractor's paint, so one lorry is always one lorry
  const skin = ((car.color ?? 0) >>> 0) % SKINS.length;
  const type = trailerType(car.look);
  const g = trailerGeo(type, skin);
  const grp = new THREE.Group();
  grp.position.set(0, 0, KINGPIN);
  const mk = (geo, mat, cast) => { const o = new THREE.Mesh(geo, mat); o.castShadow = cast; o.receiveShadow = true; o.matrixAutoUpdate = false; o.updateMatrix(); grp.add(o); return o; };
  let br = null, body = null;
  if (ud.carState) {
    // Keep the lights and silhouette first. WebGPU can then drop the
    // fine fittings at distance without swapping this mesh or its damage.
    if (!g.body) {
      g.body = mergeBody([{geo:g.tail,kind:'tail'}, {geo:g.brake,kind:'brake'}, {geo:g.detail,kind:'detail'}]);
      g.body.userData.responseBaseCount = g.tail.index.count + g.brake.index.count + g.detail.userData.responseBaseCount;
      // Use the glass finish without making a cargo window a breakable
      // pane of the tractor's cab or a sight line to its driver.
      const offset = g.tail.attributes.position.count + g.brake.attributes.position.count;
      for (const [a,b] of g.glazing) for (let i=a;i<b;i++) g.body.attributes.cpbr.setZ(offset+i,2.4);
    }
    body = mk(g.body, bodyMatFor('trailer', 0xffffff, null, true, false), true);
  } else {
    mk(g.detail, detailMat, true);
    mk(g.tail, tailMat, false).userData.shotPart = 'tail';
    br = mk(g.brake, brakeMat, false);
    br.userData.shotPart = 'brake';
    br.visible = false;
  }
  mk(g.marker, markerMat(), false);
  m.add(grp);
  car.len = SEMI_LEN; car.wid = SEMI_WID;
  car._tr = { type, grp, br, body, st: -1, psi: car.heading, init: false };
}

const angWrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/** Pose the trailer for this frame (vehicles.js update, after the tractor's pose). */
export function updateTrailer(car, dt) {
  const t = car._tr;
  if (!t.init) { t.psi = car.heading; t.init = true; }
  let d = angWrap(car.heading - t.psi);
  // a teleport, a respawn, a spin: no trailer swings through 60 degrees
  if (d > 1.05 || d < -1.05) { t.psi = car.heading; d = 0; }
  const k = Math.abs(car.speed) * dt / AXLE_C;
  t.psi = angWrap(t.psi + Math.sin(d) * (k < 1 ? k : 1));
  t.grp.rotation.y = angWrap(t.psi - car.heading);
  if (t.body) {
    const s = car.mesh.userData.carState, lit = s ? s.lit : true, on = s ? s.brake : false;
    const st = (lit ? 1 : 0) + (on ? 2 : 0);
    if (t.st !== st) { t.st = st; t.body.material = bodyMatFor('trailer', 0xffffff, null, lit, on); }
    return;
  }
  const bl = car.mesh.userData.brake;
  const on = !!bl && bl.visible;
  if (t.br.visible !== on) t.br.visible = on;
}

// ---- indicators ------------------------------------------------------------
// Both ends are drawn on the body itself, so roll, pitch and the tractor
// offset move the indicators with their lenses. Mirror one geometry per LOD.
let trailerIndicator;
function makeBlink(car) {
  const { body, indicator } = car.mesh.userData;
  const out = { L: [], R: [] };
  function add(parent, geo, side) {
    const o = geo ? new THREE.Mesh(geo, amberMat()) : new THREE.Group();
    o.scale.x = side;
    o.visible = false;
    o.renderOrder = 1;
    o.matrixAutoUpdate = false;
    o.updateMatrix();
    parent.add(o);
    (side < 0 ? out.L : out.R).push(o);
  }
  for (const side of [-1, 1]) {
    add(body ?? car.mesh, indicator?.near, side);
    if (car._tr) {
      trailerIndicator ??= boxG(.18, .135, .006, 1, .95, T_FRONT + T_LEN + .067);
      add(car._tr.grp, trailerIndicator, side);
    }
  }
  return out;
}

/** Flash car.blink's side (vehicles.js update). Cheap when the car never blinks. */
export function updateBlink(car) {
  // (only while traffic drives it: a car the player or a police unit has
  // taken over mid lane change keeps the car.blink it had, and blinked on
  // for ever)
  const b = car.ai ? car.blink | 0 : 0;
  if (!b && !car._bl) return;
  const L = car._bl ??= makeBlink(car);
  // 1.5 Hz, from the shared clock: every screen's indicator is lit together
  const on = b !== 0 && (worldT() * 1.5) % 1 < 0.5;
  const l = on && b < 0, r = on && b > 0;
  const { lod, indicator } = car.mesh.userData;
  if (on && indicator) {
    const side = l ? 'L' : 'R', key = lod.far_ ? 'far' : 'near';
    L[side][0].geometry = indicator[side]?.[key]?.geometry ?? indicator[key];
  }
  if (L.L[0].visible !== l) for (const o of L.L) o.visible = l;
  if (L.R[0].visible !== r) for (const o of L.R) o.visible = r;
}
