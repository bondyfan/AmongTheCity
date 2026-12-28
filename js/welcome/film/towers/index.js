import { Color, MathUtils, Mesh, Object3D } from 'three';
import { makeBirdMesh, REST_TILT } from '../../../birdmodel.js';
import { CHUNK } from '../../../config.js';
import { landmarkOf } from '../../../landmarks.js';
import { fitFrame, Frame } from '../../../landmarksframe.js';
import { K, Kit, LandmarkSink, ringArea } from '../../../landmarkskit.js';
import { buildFarGround } from '../../../landmarks-farground.js';
import { groundFor } from '../../../terrain.js';
import { byName, ease } from '../cut.js';

const END = byName.towers.duration;
const SPIRE = 1.24, BELL = 3.02;
const cells = ['12,-7', '13,-7', '12,-6', '13,-6'];
const { lerp, clamp } = MathUtils;

// CityWorld holds the view towards the Green Gate during chapter zero.
// Neither the old tile's height tag nor a ground-only chunk has a spire.
function available(world) {
  return cells.every(key => world?.built?.get(key)?.visible && world._detail?.get(key) === 'full');
}

function survey(world, ground) {
  const { terrain, city, mats } = world;
  if (!city?.chunkIndex || !mats?.landmark || !terrain?.ready?.(1522, -790)) return null;
  function mark(key, id, nx, nz, u = 0, v = 0) {
    const block = world.built.get(key);
    if (!block.getObjectByProperty?.('material', mats.landmark)?.visible) return null;
    const cell = city.chunkIndex.get(key);
    const f = cell?.buildings.find(b => b._home === key &&
      (b._lm === id || (b._lm === undefined && landmarkOf({ ...b })?.id === id)));
    if (!f) return null;
    const [x,z] = fitFrame(null, f.o, nx, nz).F.xz(u, v);
    const y = f._gy ?? groundFor({ o: f.o }, terrain);
    return Number.isFinite(y) && Math.abs(ground(x,z) - y) < 4 ? { x, y, z } : null;
  }
  // The actual roof centres in landmarks-kostely, including the offset
  // of the ridge turret from the centre of the irregular nave.
  const a = mark(cells[0], 'bartolomej', -.95, .3, .4, 1);
  const b = mark(cells[0], 'zvonice', .22, .97);
  const gate = mark(cells[3], 'zelena-brana', .907, -.421);
  if (!a || !b || !gate) return null;
  const span = Math.hypot(b.x-a.x, b.z-a.z);
  if (span < 38 || span > 50 || Math.abs(a.y-b.y) > 3) return null;
  const dx = (b.x-a.x)/span, dz = (b.z-a.z)/span;
  const point = (s, side, y) => [a.x + dx*s - dz*side, y, a.z + dz*s + dx*side];
  return { a, b, gate, span, dx, dz, point };
}

// Integrated speed. Both close passes keep moving at 8 m/s with zero
// acceleration at the join. The fastest section is over the open court.
function travel(t, span) {
  const ramp = u => u*u*u*(1-.5*u);
  if (t < SPIRE) return 8*(t-SPIRE) - 23*SPIRE*ramp(1-t/SPIRE);
  if (t > BELL) return span + 8*(t-BELL) + 18*(END-BELL)*ramp((t-BELL)/(END-BELL));
  const u = (t-SPIRE)/(BELL-SPIRE), tau = Math.PI*2;
  return 8*(t-SPIRE) + (span-8*(BELL-SPIRE))*(u-Math.sin(tau*u)/tau);
}

function flight(site, t, to, compact, reduced) {
  const { a, b, gate, span, point } = site;
  if (reduced) {
    return { eye: point(-24+t, 8, a.y+41), target: point(3, 1, a.y+35), fov: 47 };
  }
  const s = travel(t, span);
  // Cross the roof above its 28.75 m stepped gable. Pass on opposite
  // sides of the two axes, descending to the 26 m lantern over the dome.
  const side = lerp(2.42, -2.72, ease(s, 0, span)) + .007*Math.min(0,s)**2;
  const y = lerp(a.y+33.55, b.y+26.6, s/span) + .008*Math.min(0,s)**2;
  const eye = point(s, side, y);
  // Pan ahead before each shoulder crosses the lens. Aim by direction,
  // never at a point the eye overtakes, including a seek during rehearsal.
  const first = ease(t, .14, .92), release = ease(t, .89, 1.68);
  const second = ease(t, 1.94, 2.75), exit = ease(t, 2.75, END);
  const pan = -.16 - .16*first + .29*release + .32*second;
  const drop = .18 + .19*first - .16*release + .05*second;
  const ahead = point(s+12, side+12*pan, y-12*drop);
  const distance = Math.hypot(gate.x-eye[0], gate.z-eye[2]);
  const look = [gate.x, gate.y+14, gate.z];
  const target = ahead.map((v,i) => lerp(v, eye[i]+(look[i]-eye[i])*12/distance, exit));
  // The next view is 1.7 km away. Match its angle of view on the cut,
  // keeping every metre of this shot over the old town.
  const endFov = Number.isFinite(to?.fov) ? clamp(to.fov, 41, 52) : 47;
  const fov = lerp(47 + 4*first - 4*release + 3*second + (compact ? 2 : 0), endFov, exit);
  return { eye, target, fov, near: .11 };
}

const phase = Math.PI/8;

// Standing seams follow the corners of the existing eight-sided copper
// sheets. A folded ridge catches light from either side on the way past.
function seams(k, { x, z }, profile) {
  for (let i=0; i<8; i++) {
    const angle = phase + i*Math.PI/4;
    const nx = Math.cos(angle), nz = Math.sin(angle);
    const strip = new Frame(k, x, z, nx, nz);
    for (let j=1; j<profile.length; j++) {
      const [r0,h0] = profile[j-1], [r1,h1] = profile[j];
      for (const sign of [-1,1]) {
        k.set(sign < 0 ? 0x386f60 : 0x77ae91, K.copper);
        k.quad(strip.P(0,r0+.042,h0), strip.P(sign*.055,r0-.035,h0),
          strip.P(sign*.055,r1-.035,h1), strip.P(0,r1+.042,h1), nx, 0, nz);
      }
    }
  }
}

function flashing(k, { x, z }, h, r) {
  // Return both lips into the metal even where the eave flares abruptly.
  k.set(0x30574e, K.copper);
  k.lathe(x,z,[[r*.63,h-.13],[r+.04,h-.08],[r+.04,h+.02]],8,phase);
  k.set(0x84b9a2, K.copper);
  k.lathe(x,z,[[r+.04,h+.02],[r+.085,h+.035],[r+.085,h+.075],[r*.63,h+.135]],8,phase);
}

function louvres(k, { x, z }, r, base, height, count) {
  const face = r*Math.cos(phase), half = r*Math.sin(phase);
  const pitch = (height-.16)/count;
  for (let i=0; i<8; i++) {
    const a = i*Math.PI/4;
    const wall = new Frame(k, x, z, Math.cos(a), Math.sin(a));
    const w = half-.058;
    k.set(0x211c19,K.wood);
    wall.box(-w,w,face-.024,face+.024,base+.05,base+height-.05);
    k.set(0x467c69,K.copper);
    wall.box(w-.012,half+.01,face-.024,face+.071,base,base+height);
    for (let j=0; j<count; j++) {
      const h = base+.08+j*pitch;
      k.set(j%3 ? 0x624b37 : 0x523e2f,K.wood);
      wall.slab([[face+.016,h+pitch], [face+.097,h+.023],
        [face+.097,h], [face+.016,h+pitch-.023]], -w, w, true);
    }
  }
}

function metalwork(site, mobile) {
  const { a, b } = site;
  const sink = new LandmarkSink();
  const k = new Kit(sink, a.y);
  k.floodFn = () => .5;
  // Half-round lips and a shaded vent beneath the wide skirt of the needle.
  louvres(k,a,.9,30.2,1.6,mobile ? 6 : 9);
  flashing(k,a,30.16,1);
  flashing(k,a,31.98,1.242);
  seams(k,a,[[1.242,31.98],[.18,46.5]]);
  for (const h of [32.68,34.24,36.4,39.12,42.5]) {
    const r = lerp(1.242,.18,(h-31.98)/14.52);
    flashing(k,a,h,r);
  }
  k.ground = b.y;
  k.floodFn = () => .25;
  // onion() uses a 1.75 m bulb with its base on the 23.2 m roof.
  seams(k,b,[[1.96,23.2],[2.1,23.8125],[1.785,24.775],[.875,25.7375],[.63,26]]);
  louvres(k,b,.595,26,1.225,mobile ? 5 : 7);
  flashing(k,b,23.81,2.1);
  flashing(k,b,26,.66);
  flashing(k,b,27.23,.91);
  seams(k,b,[[.91,27.225],[.98,27.575],[.525,28.3625],[.1225,30.025]]);
  return sink.geo();
}

// Behind the four live city blocks the stream still follows the player
// at the station. Continue the silhouette from this same tile's footprints
// and height field. One distant batch, no extra stream requests.
function skyline(world) {
  const sink = new LandmarkSink(), k = new Kit(sink, 0);
  for (let cx=11; cx<=15; cx++) for (let cz=-7; cz<=-4; cz++) {
    const key = cx+','+cz;
    if (world._streamHold?.cells.has(key) || world.built.has(key)) continue;
    const x = cx*CHUNK, z = cz*CHUNK;
    if (!world.terrain.ready(x,z)) continue;
    k.ground = 0;
    buildFarGround(k, world.terrain, [x,z,x+CHUNK,z+CHUNK]);
    for (const f of world.city.chunkIndex.get(key)?.buildings ?? []) {
      if (f._home !== key || !(f.h > 5) || f.y > 1 || f.o.length < 3) continue;
      const area = Math.abs(ringArea(f.o));
      if (area < 48) continue;
      const [px,pz] = f.o[0];
      k.ground = world.terrain.heightAt(px,pz);
      k.set(f.c ? parseInt(f.c.slice(1),16) : 0xc3b6a2, K.plaster);
      k.ringWalls(f.o, -2, f.h);
      const { F, hu, hv } = fitFrame(k, f.o, 0, 1);
      const flat = f.r === 'flat' || f.i?.length || area < 3.3*hu*hv;
      const roof = f.rc ? parseInt(f.rc.slice(1),16) : flat ? 0x796f63 : 0x9a4933;
      k.set(roof, flat ? K.slate : K.tile);
      if (flat) k.cap(f.o, f.i, f.h);
      else {
        const hip = Math.min(hu,hv,4);
        F.roof(-hu,hu,-hv,hv,f.h,f.h+.86*hip,{ alongV:hv>hu, hip0:hip, hip1:hip });
      }
    }
  }
  return sink.geo();
}

// Two pigeons already in flight cut across the courtyard below the camera.
// The curve's derivatives drive pitch, heading and the bank into the turn.
function crossing(root, site, mobile) {
  const { a, point, dx, dz } = site;
  const { mesh, kind, flap } = makeBirdMesh(mobile ? 1 : 2);
  const pose = new Object3D();
  mesh.count = mobile ? 1 : 2;
  mesh.castShadow = mesh.receiveShadow = true;
  for (let i=0; i<mesh.count; i++) {
    kind.setX(i,1);
    mesh.setColorAt(i, new Color(i ? 0xa2a0a5 : 0x585965));
  }
  root.add(mesh);
  function sample(t) {
    for (let i=0; i<mesh.count; i++) {
      const q = t-1.8-.14*i, speed = 10.4-i;
      const beat = t*(36+3*i)+i*2;
      const stroke = .8-.69*ease(q,-.18,.16)+.64*ease(q,.56,.88);
      const h = a.y + 27 + .48*i - .75*q + .56*q*q + .026*stroke*Math.sin(beat);
      pose.position.fromArray(point(22+4*q+1.12*q*q+3*i, -speed*q, h));
      const along = 4+2.24*q, v = Math.hypot(along,speed);
      const yaw = Math.atan2(-dx*along-dz*speed, -dz*along+dx*speed);
      pose.rotation.set(Math.atan2(1.12*q-.75,v)-REST_TILT, yaw,
        -Math.atan2(2.24*speed/v,9.81), 'YXZ');
      pose.updateMatrix();
      mesh.setMatrixAt(i,pose.matrix);
      flap.setXYZW(i,beat,1,stroke,.27*i);
    }
    flap.needsUpdate = mesh.instanceMatrix.needsUpdate = true;
  }
  function dispose() {
    mesh.removeFromParent();
    mesh.dispose();
    mesh.geometry.dispose();
  }
  return { sample, dispose };
}

export function createShot({ ctx, root, ground, mobile, reduced }) {
  const { world } = ctx;
  const meshes = [];
  let site, birds, closed = false;
  function attach(geometry, name, shadows) {
    if (!geometry) return;
    const mesh = new Mesh(geometry, world.mats.landmark);
    mesh.name = name;
    mesh.receiveShadow = mesh.castShadow = shadows;
    meshes.push(mesh);
    root.add(mesh);
  }
  function sample(t, from, to) {
    if (closed || !Number.isFinite(t) || !available(world)) return null;
    // Rehearsal can request 1.3 s before 0 s. Lock placement only once
    // the roof, bell tower and background have actually been streamed.
    if (!site) {
      site = survey(world, ground);
      if (!site) return null;
      attach(metalwork(site, mobile), 'Bartoloměj • měď a žaluzie', true);
      attach(skyline(world), 'Pardubice • střechy za bránou', false);
      if (!reduced) birds = crossing(root, site, mobile);
    }
    t = clamp(t, 0, END);
    birds?.sample(t);
    return flight(site, t, to, mobile, reduced);
  }
  function dispose() {
    if (closed) return;
    closed = true;
    birds?.dispose();
    for (const mesh of meshes) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
    }
    meshes.length = 0;
  }
  return { sample, dispose };
}
