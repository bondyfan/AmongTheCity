import * as T from 'three';
import { reservedBay } from '../station-meet.js';
import { makeCitizen } from '../../citizen.js';
import { hullPushOut } from '../../carhull.js';
import { contactFloor } from '../../characters/ground-probe.js';
import { footprintClear } from '../../parkspot.js';
import { tilesReady } from '../../startplace.js';
import { hostSpot, metres } from './choices.js';

// All offsets are from the organizer, independent of the timing line.
const bays = [
  // Keep the fixed station fleet by the west flag. The BMW stands one
  // space farther down the same kerb when that spot is already in use.
  {dx:-9,alternate:-15,dz:2.9,h:-1.37,kind:'bmw',color:0x00a494},
  {dx:6.7,dz:3.05,h:1.36,kind:'golf4',color:0xe6482e},
];
const friends = [
  [0,0,1.1,'m10','wave'],
  [-3.6,3.8,-1.7,'m08','talk'],
  [-2.25,3.55,1.4,'f01','listen'],
  [3.4,1,-1.1,'m20','talk'],
  [4.67,.65,1.91,'m12','listen'],
  [1.35,3.35,.57,'f09','phone'],
];

function park(ctx, bay) {
  const {world, player, vehicles} = ctx;
  const x = hostSpot.x + bay.dx, z = hostSpot.z + bay.dz, at = {x,z};
  if (metres(player.pos,at) < 3.6 || world.poles?.near(x,z,2.8).length ||
      !footprintClear(world.city,x,z,bay.h,5,2.2,{rails:true})) return;
  for (const car of vehicles.cars)
    if (metres(at,car) < 2.85 + (car.len ?? 5)/2) return;
  const car = vehicles.add(bay.kind,x,z,bay.h,bay.color);
  // The station tiles sit above the driveable surface. Settle the parked
  // tyres once, then leave all movement and driving to the vehicle model.
  const paving = contactFloor(world,x,z,car.y);
  if (paving > car.y && paving - car.y < .45) {
    car.y = car.mesh.position.y = paving;
    car._grounded = true;
  }
  ctx.parked.push(car);
  return car;
}

// Small, double-sided feather banners. Artwork and geometry are shared by
// the two poles and released together when the square streams out.
function banners(root, ground) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 1024;
  const g = canvas.getContext('2d');
  g.fillStyle = '#13202a';
  g.fillRect(0,0,256,1024);
  g.fillStyle = '#00e2bb';
  g.fillRect(0,210,256,814);
  g.fillStyle = '#fff';
  for (let i=0;i<20;i++) if ((i + Math.floor(i/4)) % 2)
    g.fillRect(i%4*64,Math.floor(i/4)*64,64,64);
  g.fillStyle = '#102335';
  g.translate(177,969);
  g.rotate(-Math.PI/2);
  g.font = 'italic 900 163px system-ui';
  g.fillText('DUBINA',0,0,585);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  const cloth = new T.PlaneGeometry(.92,3.55,4,12);
  const pos = cloth.attributes.position;
  for (let i=0;i<pos.count;i++) {
    const u = pos.getX(i)+.46, y = pos.getY(i);
    pos.setXYZ(i,u,y+2.35-.48*u*u*Math.max(0,y-1),.115*u*Math.sin(3*y+u));
  }
  const fabric = new T.MeshBasicMaterial({map,side:T.DoubleSide});
  const pole = new T.CylinderGeometry(.015,.031,4.15,6);
  const foot = new T.CylinderGeometry(.24,.31,.11,10);
  const steel = new T.MeshStandardMaterial({color:0x222936});
  for (const side of [-1,1]) {
    const x = hostSpot.x+side*3, z = hostSpot.z+2.35;
    const flag = new T.Mesh(cloth,fabric);
    flag.position.set(x,ground(x,z),z);
    flag.rotation.y = Math.PI+side*.55;
    const mast = new T.Mesh(pole,steel), base = new T.Mesh(foot,steel);
    mast.position.y = 2.075;
    base.position.y = .055;
    flag.add(mast,base);
    root.add(flag);
  }
  return () => { for (const asset of [map,cloth,fabric,pole,foot,steel]) asset.dispose(); };
}

// Guests yield in their own pose space, without putting scripted actors
// in the street simulation or applying impulses to real vehicles.
function makeRoom(guest,ctx) {
  const p = guest.cit.group.position, player = ctx.player.pos;
  const x = p.x, z = p.z;
  p.x += (guest.x-x)*.12;
  p.z += (guest.z-z)*.12;
  const d = metres(p,player);
  if (!ctx.game.car && d < .96) {
    const yaw = Math.atan2(p.x-player.x,p.z-player.z);
    p.x = player.x+Math.sin(yaw)*.96;
    p.z = player.z+Math.cos(yaw)*.96;
  }
  if (ctx.game.car) hullPushOut(p,.55,ctx.game.car);
  for (const car of ctx.parked) {
    if (Math.abs(car.x-p.x)<4 && Math.abs(car.z-p.z)<4) hullPushOut(p,.43,car);
  }
  const step = Math.hypot(p.x-x,p.z-z);
  if (step > .002) p.y = ctx.world.walkY(p.x,p.z)+.01;
  return Math.min(1,step*9);
}

function gesture({cit,role,index},pos,t,step) {
  const j = cit.parts, time = t+index*2.35;
  cit.walk(time,step,0,step*1.6);
  const nod = Math.sin(time*3.1);
  if (role === 'wave') {
    const p = cit.group.position;
    const yaw = Math.atan2(p.x-pos.x,p.z-pos.z);
    cit.group.rotation.y = yaw;
    const reach = .5+.5*Math.sin(t*1.65);
    j.armR.rotation.set(.38+1.93*reach,0,.26+.47*reach);
    j.elbowR.rotation.set(.68,0,.43*nod*reach);
    j.head.rotation.x = nod*.075;
  } else if (role === 'talk') {
    j.armL.rotation.set(.3+.23*nod,.12,-.36);
    j.elbowL.rotation.x = 1.07+.4*Math.sin(time*2.2);
    j.head.rotation.y = .3*Math.sin(time);
    cit.mouth?.(Math.max(0,Math.sin(time*8)));
  } else if (role === 'listen') {
    j.head.rotation.x = .13*nod;
    j.head.rotation.y = .21*Math.cos(time);
  }
}

export function stationMeet(ctx) {
  const release = ctx.parkingLots?.reserveBays(reservedBay);
  let crowd, removeBanners, time = 0, poseAt = 0, checkAt = .2;
  const guests = [], cars = new Map(), taken = new Set();
  const {world, scene} = ctx;
  const ground = (x,z) => contactFloor(world,x,z,world.walkY(x,z))+.01;
  function arrive() {
    crowd = new T.Group();
    crowd.name = 'welcome-dubina';
    crowd.userData.worldSpaceContacts = true;
    scene.add(crowd);
    for (const bay of bays) {
      if (taken.has(bay)) continue;
      const car = park(ctx,bay) ?? (bay.alternate && park(ctx,{...bay,dx:bay.alternate}));
      if (car) cars.set(bay,car);
    }
    removeBanners = banners(crowd,ground);
    poseAt = 0;
  }
  function addGuest(index) {
    const [dx,dz,h,avatar,role] = friends[index];
    const x = hostSpot.x+dx, z = hostSpot.z+dz;
    const host = role==='wave';
    const cit = makeCitizen({avatar, archetype:avatar.startsWith('f')?'f30':'m30',
      seed:920+index, prop:role==='phone'?'phone':null}, {faceDetail:host});
    if (host) cit.group.name = 'dubina-organizer';
    guests.push({cit,role,index,x,z});
    cit.group.position.set(x,ground(x,z),z);
    cit.group.rotation.y = h;
    crowd.add(cit.group);
  }
  function leave() {
    crowd?.removeFromParent();
    crowd = null;
    for (const {cit} of guests) cit.dispose();
    guests.length = 0;
    removeBanners?.();
    removeBanners = null;
    for (const [bay,car] of cars) {
      const i = ctx.parked.indexOf(car);
      // A boarded, borrowed or purchased car now belongs to normal gameplay.
      if (i < 0 || car.owned || car.unlocked || car.seats?.some(Boolean) ||
          ctx.game.car === car || ctx.player.inCar === car || ctx.player.boarding?.veh === car) {
        taken.add(bay);
        continue;
      }
      ctx.parked.splice(i,1);
      if (ctx.vehicles.cars.has(car)) ctx.vehicles.remove(car);
    }
    cars.clear();
  }
  function update(dt,d) {
    time += dt;
    if (!crowd) {
      if (d > 62 || time < checkAt) return;
      checkAt = time+.6;
      if (!tilesReady(world.city,hostSpot.x,hostSpot.z,26) ||
          (world.terrain?.ready && !world.terrain.ready(hostSpot.x,hostSpot.z))) return;
      arrive();
    }
    if (d > 84) return leave();
    if (guests.length < friends.length) addGuest(guests.length);
    if (time < poseAt) return;
    poseAt = time+(d < 26 ? .045 : .16);
    for (const guest of guests) {
      const step = d < 22 ? makeRoom(guest,ctx) : 0;
      gesture(guest,ctx.player.pos,time,step);
    }
  }
  return {update,dispose() { leave(); release?.(); },get host() { return guests[0]?.cit; }};
}
