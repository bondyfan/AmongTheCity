// Three independent recordings. Retain the actor's change of weight, adapt
// the reach and the two steps across the sill to this particular front seat.
import { Quaternion, Euler, MathUtils } from 'three';
import { SIT_DROP } from './seating.js';
import { setDoor } from './cardoor.js';
import { seatAnchor } from './vehicles.js';
import { opening, lowering, rising } from './car-entry-takes.js';
import { contacts, handle, plant, wheel } from './car-entry-contact.js';

const { lerp, smoothstep: ease } = MathUtils;
const v = new Float32Array(11), parent = new Quaternion(), q = new Quaternion(), e = new Euler();
const arc = k => Math.sin(Math.PI*k);
const wrap = a => Math.atan2(Math.sin(a),Math.cos(a));
const time = (record,duration) => Math.min(1,record.t/duration);

function sample(take,k) {
  const pos = MathUtils.clamp(k,0,1)*(take.length-1);
  const i = Math.min(take.length-2,Math.floor(pos));
  for (let j=0;j<v.length;j++) v[j] = lerp(take[i][j],take[i+1][j],pos-i)*.001;
  return v[0];
}

// The measured upper arm is relative to the figure, not to the turned
// shoulders. Remove both trunk rotations and the bind angle of the collar.
function perform(f,w,armWeight=w) {
  const j = f.j, mirror = -f.d.side;
  j.torso.rotation.x = lerp(j.torso.rotation.x,v[1],w);
  j.torso.rotation.y = lerp(j.torso.rotation.y,v[2]*mirror,w);
  j.torso.rotation.z = lerp(j.torso.rotation.z,v[3]*mirror,w);
  j.head.rotation.x = lerp(j.head.rotation.x,v[4]*.6,w);
  for (const side of [-1,1]) {
    const sd = side<0 ? 'L' : 'R', i = side===f.d.side ? 5 : 8;
    const arm = j['arm'+sd], elbow = j['elbow'+sd];
    parent.multiplyQuaternions(j.torso.quaternion,j.chest.quaternion).multiply(arm.parent.quaternion).invert();
    q.setFromEuler(e.set(v[i],0,v[i+1]*mirror)).premultiply(parent);
    arm.quaternion.slerp(q,armWeight);
    elbow.rotation.x = lerp(elbow.rotation.x,v[i+2],armWeight);
  }
}

export function startMotion(p,b) {
  // A legacy shell has no moving leaf or live wheel. Its old pose still
  // works, as do the separate locked-door and driver-removal actions.
  if (!p._cit.human || !b.veh.mesh?.userData?.carState?.body?.parent || b.locked || b.jack) return false;
  if (b.tx!=null && !b.ride && Math.abs(b.veh.speed) > 1) return false;
  const d = b.door, j=p._cit.parts, scale=p.mesh.scale.x;
  const links=contacts(p._cit), arm=d.side<0 ? links.L : links.R;
  return { j, scale, d, car:b.veh, seat:b.seat, leaving:b.tx!=null, links,
    // A shorter arm has to bring the door along earlier in the sit.
    lead:MathUtils.clamp((.486-(arm.upper+arm.fore)*scale)*1.6,0,.115),
    lift:b.seatLift ?? MathUtils.clamp(SIT_DROP/scale-j.legL.position.y,-.122,.05),
    x:0,y:0,z:0,yaw:0, initial:b.veh._door?.seat===b.seat ? b.veh._door.k : 0 };
}

function move(f,p,place,x,y,z,yaw,sit) {
  f.x=x; f.y=y; f.z=z; f.yaw=yaw;
  place(p,f.car,x,y,z,f.car.heading+yaw);
  p._sit(sit,f.seat===0 ? 1 : .52);
}

function reachDoor(p,b,place) {
  const f = b.motion, d = f.d, s = d.side;
  const reach = b.phase==='reach', k = time(b,reach ? .36 : .56);
  const r = reach ? ease(k,0,1) : 1, pull = reach ? 0 : k;
  const open = lerp(f.initial,1,ease(pull,0,1));
  const sway = sample(opening,reach ? .30*k : .30+.70*k);
  // Step behind the trailing edge as the handle passes the waist.
  const x = lerp(b.sx,d.stand.x-s*.064,r)+s*.064*ease(pull,0,.61);
  const z = lerp(b.sz,d.stand.z+.06,r)+.21*ease(pull,0,.45)-.21*ease(pull,.56,1);
  const face = s*1.04, yaw = face+wrap(b.fromH-f.car.heading-face)*(1-r)-s*.74*ease(pull,.44,1);
  move(f,p,place,x,b.sy+sway*r,z,yaw,0);
  perform(f,r);
  f.j.torso.rotation.y *= .58;
  // Use the height above the pavement, including a kerb or a low coupé.
  const low=MathUtils.clamp(.92+b.sy-d.handle.y,0,.32)*r*(1-ease(pull,.26,.88));
  f.j.torso.rotation.x -= low*1.72;
  f.j.body.position.y -= low*.44;
  f.j.head.rotation.y = s*.23*r*(1-ease(pull,.42,1));
  const front=ease(pull,.48,.98), rear=ease(pull,0,.43);
  plant(f,s,d.stand.x+s*.058,b.sy,d.stand.z-.17*front,r,.063*arc(front));
  plant(f,-s,d.stand.x-s*.058,b.sy,d.stand.z+.12+.18*rear,r,.051*arc(rear));
  if (!reach) setDoor(f.car,b.seat,open);
  handle(f,open,false,r*(1-ease(pull,.48,.78)));
  if (k===1) {
    b.phase = reach ? 'open' : 'enter';
    b.t = 0;
    if (reach) b.onDoor?.();
  }
}

// A fixed supporting shoe and one swinging shoe. The free ankle crosses
// the rocker at the top of its arc, then blends onto the seated pedals.
function cross(f,a,floor,stage,inside,weight) {
  const d=f.d, side=inside ? -d.side : d.side;
  const swing = ease(stage,0,1);
  const outside = d.stand.x+side*.058;
  const near = inside ? (f.leaving ? a.z+.09 : d.stand.z+.30) : d.stand.z-.17;
  const spec = f.car.mesh.userData.cabin?.userData.spec;
  const x = lerp(outside,a.x+side*.126,swing);
  const pedals = Math.max(a.z-.61,(spec?.cowlZ ?? d.zF)+.24);
  // Lead the inboard foot forward to clear the B-pillar before crossing.
  const z = lerp(near,pedals,inside ? swing : ease(swing,.12,1));
  const floorY = spec?.floorY ?? d.yLo-.04;
  const lift = Math.max(.09,d.yLo+.056-(floorY+floor)*.5)*arc(swing);
  plant(f,side,x,lerp(floor,floorY,swing),z,weight,lift);
}

// Start pulling while the hips are still in the doorway. At full extension
// the inside grab handle is beyond the seated driver's reach.
const halfOpen=.49;
function lean(f,w) {
  const s=f.d.side;
  f.j.torso.rotation.z -= s*.42*w;
  f.j.torso.rotation.y += s*.25*w;
  f.j.torso.rotation.x -= .51*w;
}

function seated(f) {
  f.j.body.position.y = f.lift;
  cross(f,f.anchor,0,1,false,1);
  cross(f,f.anchor,0,1,true,1);
}

function sit(p,b,a,place) {
  const f=b.motion, d=f.d, s=d.side, k=time(b,1.14);
  f.anchor=a;
  const drop = sample(lowering,(k-.09)/.80);
  const settle = ease(k,.65,1), across = ease(k,.20,.89);
  const x = lerp(d.stand.x,a.x,across);
  const z = lerp(d.stand.z+.06,a.z,ease(k,0,.75))-.085*arc(across);
  const yaw = s*(.30*(1-ease(k,0,.19))-.47*ease(k,0,.38)*(1-ease(k,.38,.9)));
  const y = lerp(b.sy,a.y-SIT_DROP,drop)-.06*arc(across);
  move(f,p,place,x,y,z,yaw,ease(k,.16,.89));
  const w = ease(k,0,.23)*(1-settle);
  // Continue the door take through the first step, then follow the sit.
  if (k<.23) {
    sample(opening,1);
    perform(f,1-w);
    sample(lowering,(k-.09)/.80);
  }
  perform(f,w,w*.43);
  f.j.body.position.y=f.lift*drop;
  const open=lerp(1,halfOpen,ease(k+f.lead,.56,.98));
  setDoor(f.car,b.seat,open);
  // Keep the head down until both shoulders are inside the roof rail.
  const stoop=ease(k,.29,.50)*(1-ease(k,.68,.94));
  f.j.torso.rotation.x = Math.min(f.j.torso.rotation.x,.16-.92*stoop);
  f.j.head.rotation.x += .25*w;
  lean(f,settle);
  cross(f,a,b.sy,k/.68,true,1);
  cross(f,a,b.sy,(k-.48)/.51,false,1);
  wheel(f,-s,ease(k,.17,.60));
  handle(f,open,true,ease(k,.09,.38));
  if (k<1) return;
  p.doorAnim = { veh:f.car, seat:b.seat, t:0, T:.53, pull:true, left:s<0, motion:f, onShut:b.onShut ?? null };
  p._finishBoard(b,f.car,a);
  if (p.inCar===f.car && p.doorAnim?.motion===f) closeFromSeat(p,f,0);
}

export function enterCar(p,b,a,place) {
  if (b.phase==='enter') sit(p,b,a,place);
  else reachDoor(p,b,place);
}

export function closeFromSeat(p,f,k) {
  const s=f.d.side, open=halfOpen*(1-ease(k,0,.86));
  setDoor(f.car,f.seat,open);
  p._sit(1,f.seat===0 ? 1 : .52);
  seated(f);
  lean(f,1-ease(k,.05,1));
  f.j.head.rotation.y -= s*.32*arc(k);
  handle(f,open,true,1-ease(k,.62,1));
  wheel(f,-s,1);
  wheel(f,s,ease(k,.62,1));
}

function pushDoor(p,x,place) {
  const f=x.motion, a=f.anchor, s=f.d.side, k=time(x,.46);
  const open=lerp(f.initial,1,ease(k,.2,1));
  setDoor(f.car,x.seat,open);
  move(f,p,place,a.x,a.y-SIT_DROP,a.z,0,1);
  seated(f);
  const w=ease(k,0,.32);
  lean(f,w);
  f.j.head.rotation.y -= s*.40*w;
  wheel(f,-s,1);
  wheel(f,s,1-w);
  handle(f,open,true,w*(1-ease(k,.59,.97)));
  if (k===1) { x.phase='out'; x.t=0; }
}

export function leaveCar(p,x,place,waitForPlayer) {
  const f=x.motion, car=f.car, d=f.d, s=d.side;
  const a=f.anchor ??= { ...seatAnchor(car,x.seat), x:x.ax };
  if (x.phase==='open') { pushDoor(p,x,place); return false; }
  const k=time(x,1.16), across=ease(k,.07,.82);
  x.stepProgress=k;
  const rise=sample(rising,(k-.12)/.77);
  // End at the collision-checked world point, even when parked by a wall.
  const dx=x.tx-car.x, dz=x.tz-car.z, c=Math.cos(car.heading), sn=Math.sin(car.heading);
  const floor=x.ty-(car.y ?? car.mesh.position.y);
  const finish=ease(k,.64,1);
  const px=lerp(lerp(a.x,d.stand.x,across),dx*c-dz*sn,finish);
  const pz=lerp(a.z-.07*arc(across),dx*sn+dz*c,finish);
  const y=lerp(a.y-SIT_DROP,floor,rise)-.04*arc(across);
  const turn=ease(k,0,.47)*(1-ease(k,.5,1));
  const yaw=-s*1.22*turn+wrap(x.toH-car.heading)*finish;
  move(f,p,place,px,y,pz,yaw,1-ease(k,.14,.87));
  const w=ease(k,.13,.43)*(1-ease(k,.78,1));
  perform(f,w,w*.48);
  f.j.body.position.y=f.lift*(1-rise);
  const push=1-ease(k,.08,.42);
  lean(f,push);
  f.j.torso.rotation.x = Math.min(f.j.torso.rotation.x,-.35*(1-ease(k,.38,.75))-.32*turn);
  f.j.head.rotation.y -= s*.4*push;
  f.j.head.rotation.x += .32*w;
  cross(f,a,floor,1-(k-.03)/.43,false,1-ease(k,.62,.86));
  cross(f,a,floor,1-(k-.28)/.54,true,1-ease(k,.80,1));
  wheel(f,-s,1-ease(k,.04,.32));
  // Scripted and moving exits still push the door during the last step.
  if (!waitForPlayer) {
    const open=1-.30*ease(k,.78,1);
    setDoor(car,x.seat,open);
    handle(f,open,false,ease(k,.55,.77)*(1-ease(k,.86,1)),-s);
  }
  if (k<1) return false;
  p.pos.x=x.tx; p.pos.z=x.tz; p.heading=x.toH;
  p.mesh.position.set(x.tx,x.ty,x.tz); p.mesh.rotation.y=x.toH;
  return true;
}

// Feet stay planted at the collision-checked exit point. Reach the trailing
// edge, give it a shove and let the leaf travel the last part on its own.
export function closeFromOutside(p,f,open,weight) {
  const s=f.d.side;
  p._sit(0);
  const low=MathUtils.clamp(1+f.y-f.d.yBelt,0,.32);
  f.j.torso.rotation.x -= (.32+low)*weight;
  f.j.torso.rotation.y += s*.32*weight;
  f.j.head.rotation.y += s*.23*weight;
  handle(f,open,false,weight,s);
}
