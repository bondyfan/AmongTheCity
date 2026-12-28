import { TRANSIT_BODY } from '../../../transitbody.js';
import { DestSigns } from '../../../destsign.js';
import { group, ease } from './parts.js';
import { bodySurface, kindOf, makeCarMesh } from '../../../vehicles.js';
import { setDriver } from '../../../cardoor.js';
import { LOOK_FLEET } from '../../../carlook.js';
import { separateDoors } from './doors.js';
import { braking } from '../arrival/braking.js';

const trim = 0x18202a, rail = 0xffb634;
const K = kindOf('bus');
const { doors, halt } = TRANSIT_BODY.bus;
const front = doors.front - K.len/2, mid = doors.mid - K.len/2;

// Hlavní nádraží, westbound side of the island. Tile 0_-1 has line 90
// here. As in vehicles.js, the nose is at -Z and the doors are at +X.
export const stopX = 22.1 - halt;
export const laneZ = -131.46;
export const boardX = stopX + front;
export const exitX = stopX + mid;
// Preserve the approach mark used by the incoming flight. Start braking
// early enough for the standing passenger to brace before the sill drops.
const stop = 2.75, brakeAt = .65;
const speed = 2*11.44/(stop+brakeAt);
const approach = braking(brakeAt,stop,.32,speed);
const runIn = approach.distance(0);

// On a negative film clock the bus is still farther east than its
// opening mark. Limit that extra run if another service is queued there.
export function approachTime(cars, dx) {
  const start = stopX+dx+runIn;
  let room = Infinity;
  for (const car of cars ?? []) {
    if (car.x<=start || Math.abs(car.z-laneZ-.019*dx)>2.85) continue;
    const gap = TRANSIT_BODY[car.kind] ? 13.5 : 9.5;
    room = Math.min(room,Math.max(0,car.x-start-gap)/speed);
  }
  // Match the cruise velocity as t reaches zero, even on a short lead.
  return t => t>=0 || room>=3.1 ? t : room>0 ? room*Math.tanh(t/room) : 0;
}

// Read the westbound lane once. A scheduled service can already be at
// the pole, or on its approach. In that case queue farther up this island.
// Never hide or move a live vehicle, even with both berths occupied.
export function freeBerth(cars) {
  const shifts = [0,19,-18];
  for (const car of cars ?? []) {
    if (car.x<0 || car.x>83 || Math.abs(car.z-laneZ) > 2.85) continue;
    const distance = Math.max(0,car.speed || 0);
    const transit = TRANSIT_BODY[car.kind];
    const gap = transit ? 13.5 : 9.5;
    for (let i=shifts.length-1;i>=0;i--) {
      const halt = stopX+shifts[i];
      // Include the approach, braking and dwell. A coach may stop and
      // hold at the post, so allow both the stopped and rolling positions.
      const arrival = car.x - 1.75*distance;
      const end = car.x - 6*distance;
      if (car.x < halt-gap || end > halt+runIn+gap) continue;
      if (arrival > halt+runIn+gap && end > halt+gap) continue;
      if (transit && car.x>stopX && halt>stopX &&
          Math.max(stopX,arrival)<halt+runIn-gap && Math.max(stopX,end)<halt-gap) continue;
      shifts.splice(i,1);
    }
  }
  return shifts[0];
}

function shell(body, { batch, glass, light }, own) {
  const { panel, rod, finish } = batch(body);
  // Back the game shell with a floor and inside faces visible through
  // the opened leaves. Everything outside stays on the fleet material.
  panel(0x42464c, 0,.306,0,2.29,.068,10.48);
  panel(0xaaa79c,0,2.671,0,2.28,.062,10.5);
  for (const s of [-1,1]) {
    panel(0xffebcc, s*.6,2.63,0,.15,.025,9.3,light);
    panel(trim,s*.56,1.94,-5.27,1.105,1.15,.016);
  }
  panel(0x4e575d,-1.118,.827,0,.038,1,10.47);
  panel(0x344452,-1.111,1.94,0,.025,1.26,10.47);
  for (let z=-5;z<5;z+=1.38)
    rod(trim,-1.08,1.32,z,-1.08,2.56,z,.039);
  // A line of seat backs carries the depth beyond the kerb-side glass.
  for (const x of [-.78,.78]) {
    for (const z of [-1.57,-.62,.35,1.33,2.22,3.18,4.2]) {
      if (x>0 && Math.abs(z)<1) continue;
      panel(trim, x,.546,z,.109,.46,.092);
      panel(0x23556e, x,.84,z,.58,.128,.485);
      panel(0x1e4b6a, x,1.175,z+.218,.58,.74,.112,undefined,.103);
      rod(rail, x-.2,1.536,z+.25, x+.2,1.536,z+.25,.022);
    }
    rod(rail, x,2.21,-3.7, x,2.21,4.6,.03);
  }
  for (const z of [front+.69,mid-.72,mid+.72]) {
    rod(rail, .87,.33,z, .87,2.67,z,.035);
    panel(0x344152, .87,1.28,z,.152,.241,.124);
    panel(0x86eea6, .87,1.32,z-.064,.102,.069,.012,light);
  }
  panel(trim, -.61,.819,-4.342,.64,.14,.56);
  panel(0x363a42, -.61,.557,-4.342,.39,.45,.405);
  panel(0x37434c, -.58,.419,-4.99,.836,.16,.51);
  panel(0x343d48, -.6,1.321,-3.853,1.08,1.98,.058);
  panel(0x71868b, -.043,1.408,-4.07,.037,1.78,.44,glass);
  rod(rail, -.032,.366,-4.31, -.032,2.38,-4.31,.029);
  for (const z of [front,mid]) panel(rail,1.18,.346,z,.065,.016,1.19);
  panel(trim, -.61,1.19,-4.054,.64,.88,.107);
  panel(0x363a42, -.58,1.12,-4.99,1.02,.16,.431);
  rod(trim, -.61,.79,-4.91, -.61,1.216,-4.774,.053);
  const rim = a => [-.61+.221*Math.cos(a),1.216+.12*Math.sin(a),-4.774-.186*Math.sin(a)];
  for (let i=0;i<16;i++) {
    const a=i*Math.PI/8;
    rod(trim,...rim(a),...rim(a+Math.PI/8),.017);
    if (i%4===0) rod(trim,-.61,1.216,-4.774,...rim(a),.019);
  }
  finish();
  if (typeof document !== 'undefined') {
    const signs = new DestSigns();
    const sign = signs.attach(body,'bus',bodySurface('bus'),
      { ref:'90',dest:'Letiště, terminál' });
    for (const face of sign.children) own(face.geometry);
    own(sign.userData.sign.mat);
    own(sign.userData.sign.tex);
  }
}

function leaf(parent, kit, center, width, side) {
  const hinge = group(parent, 'terminal-door');
  hinge.position.set(1.21,0,center + side*width);
  const { panel, rod, finish } = kit.batch(hinge);
  const z = -side*width/2;
  panel(0x1b2b35, -.054,1.379,z,.023,2.135,width-.045);
  for (const a of [.5,-.5]) panel(trim, -.032,1.385,z+a*(width-.042),.128,2.17,.041);
  panel(rail, -.073,1.177,z,.022,.035,width);
  rod(rail, -.1,.63,z*1.69, -.1,1.951,z*1.69,.019);
  finish();
  return { hinge, side };
}

// The standard fleet wrapper registers instancing hooks when added. Use its
// body and individual wheels directly, keeping the shot out of traffic.
export function makeBus(parent, kit, own, ground) {
  const axle = group(parent, 'terminal-bus');
  const { group: vehicle, wheels } = makeCarMesh(0xb5271f,'bus',LOOK_FLEET);
  setDriver({mesh:vehicle},null); // the actor at the wheel replaces the stock glass silhouette
  const { body, lod } = vehicle.userData;
  body.name = 'terminal-cabin';
  body.remove(lod.far);
  axle.add(body,...wheels);
  const openings = [{z:front,width:.537,index:0},{z:mid,width:.724,index:2}];
  const leaves = openings.flatMap(({z,width})=>[-1,1].map(s=>leaf(body,kit,z,width,s)));
  const hinges = leaves.map(l=>l.hinge);
  for (const mesh of lod.near.children) separateDoors(mesh,openings,hinges,own);
  shell(body,kit,own);
  for (const w of wheels) {
    w.layers.set(0);
    w.name = 'terminal-wheel';
    const shade = kit.contact(axle,.87,1.21);
    shade.position.set(w.position.x,.029,w.position.z);
  }
  kit.contact(axle,4.2,15);
  function sample(t, travel = 0, close = 0) {
    const distance = approach.distance(t) - travel;
    const x = stopX + distance, z = laneZ + .0053*distance;
    const a = ground(x-K.axle,z), b = ground(x+K.axle,z);
    axle.position.set(x, (a+b)/2, z);
    axle.rotation.set(-Math.atan2(b-a,2*K.axle), Math.PI/2-.0053,0,'YXZ');
    const brake = approach.pressure(t-.09);
    const after = Math.max(0,t-stop);
    const bounce = Math.exp(-7*after)*Math.sin(14*after);
    const kneel = ease(stop,3.31,t)*(1-close);
    body.rotation.x = -.009*brake+.004*bounce;
    body.rotation.z = -.019*kneel;
    body.position.y = -.054*kneel-.012*brake+.006*bounce;
    for (const hub of wheels) hub.rotation.x = distance*Math.hypot(1,.0053)/K.wheelR;
    const angle = 1.52*ease(2.9,3.6,t)*(1-close);
    for (const { hinge, side } of leaves) hinge.rotation.y = side*angle;
    return brake-.45*bounce;
  }
  return { axle, body, sample, startX:stopX+runIn };
}
