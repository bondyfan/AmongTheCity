import { PLAYER_SCALE } from './config.js';
import { hasTrafficDriver } from './shot-driver.js';
import { mix32 } from './characters/cast.js';
import { driverArch } from './driver-voice.js';
import { pedestrianAtLevel, sameLevel } from './levelsep.js';
import { bodyGap } from './traffic-clearance.js';
import { makeRoute, planRound } from './carhull.js';
import { parkMotion } from './carcontrol.js';
import { setDriver, takeInjuredDriver, doorSpec, shutDoors } from './cardoor.js';
import { exitStep, doorStep } from './carentry.js';
import { seatX, SIT_DROP } from './seating.js';
import { seatAnchor, detachCabin } from './vehicles.js';

// Stable for this trip. Some drivers lose patience only on a second hit.
export function driverTemper(seed) {
  const roll = mix32(seed, 0x5ca1) % 100;
  return roll < 35 ? 1 : roll < 57 ? 2 : Infinity;
}

function civilian(tr, car) {
  const p = car?.ai;
  return p?.body && tr.cars.has(car) && hasTrafficDriver(car) &&
    !p.fixed && !p.police && !p.wreck && !p.ambientChase && !p.ambientStop &&
    !car.police && !car.pursuit && !car.service && !car.home && !car.loan && !car.securityCopy &&
    !car.spawnLife && !car.armourKind && !car.remoteCoast && !car.driverExit &&
    !car._victim && car._driverIn !== false && !car.seats?.some(Boolean) &&
    !car.sinking && !car.gone && !(car.damage >= 1) && (car.driver?.hp ?? 100) > 0;
}

function canStop(car) {
  const p = car.ai, e = p.edge;
  return Math.abs(car.speed) <= 4.5 && car.len < 6 && (car.driver?.hp ?? 100) > 30 &&
    !e.mw && !e.road.rb && !e.road.br && !p.pass?.moving && !p.meet && !p.reverse &&
    !p.refuge && !p.gunfire && !p.motion && !(car._rammedT > 0) && !car.air &&
    !(e.a.deg >= 3 && p.s < 6) && !(e.b.deg >= 3 && e.len-p.s < 6) && doorSpec(car.kind);
}

function localPoint(car,x,z) {
  const c=Math.cos(car.heading), s=Math.sin(car.heading);
  return {x:car.x+x*c+z*s, z:car.z+z*c-x*s};
}

function blocked(world,q,y) {
  const band={interior:true,yLo:y+.24,yHi:y+1.7,aboveY:y+.3};
  return world?.collide?.(q,.31,band) || Math.abs((world?.supportY?.(q.x,q.z,y+.32) ?? y)-y)>.4;
}

// Test the driver's actual side, including the space swept by the door.
// Project approaching vehicles through the time it takes to step down.
function landing(tr,car,door,player,peds) {
  const world = tr.world, y = car.y, h = car.heading;
  const x = door.side*(car.wid/2+.77), z = door.stand.z+.12;
  const feet = localPoint(car,x,z);
  const zone = {...localPoint(car,x,(door.zF+z)/2), y, heading:h, wid:1.28, len:z-door.zF+.85};
  const gap = (q,len,wid,heading=0) =>
    bodyGap(zone.x,zone.z,h,zone.len,zone.wid,q.x,q.z,heading,len,wid);
  if (gap(player.pos,.74,.74)<0) return;
  for (const group of [peds.peds,tr.busPassengers?.people,tr.walkers]) if (group)
    for (const w of group) if (pedestrianAtLevel(w,y) && gap(w,.8,.8)<0) return;
  for (const group of [tr.cars,tr.actors,tr.blockers,tr.parkedHulls,tr.responses?.keys()]) if (group)
    for (const item of group) {
      const c=item.hull ?? item;
      if (c===car || !sameLevel(c.y,y)) continue;
      const travel=c.footId!=null ? 0 : (c.speed || 0)*1.9, a=c.heading || 0;
      if (Math.hypot(c.x-zone.x,c.z-zone.z)>Math.abs(travel)+(c.len || 1)+4) continue;
      const centre={x:c.x-Math.sin(a)*travel/2,z:c.z-Math.cos(a)*travel/2};
      if (gap(centre,(c.len || 1)+Math.abs(travel),c.wid || 1,a)<.18) return;
    }

  const ty=peds.groundAt(feet.x,feet.z);
  if (!(Math.abs(ty-y)<.42)) return;
  if (blocked(world,feet,ty) || blocked(world,localPoint(car,x,door.zF+.25),ty)) return;
  // A clear landing is not enough if the only way to the player is
  // straight through the bonnet or through another car in the queue.
  const c=Math.cos(h), s=Math.sin(h), dx=player.pos.x-car.x, dz=player.pos.z-car.z;
  const route=planRound(car.wid/2,car.len/2,.44,x,z,dx*c-dz*s,dz*c+dx*s,makeRoute());
  let u=x,v=z;
  for (let i=0;i<route.n;i++) {
    const du=route.x[i]-u, dv=route.z[i]-v, n=Math.ceil(Math.hypot(du,dv)/.35);
    for (let k=1;k<=n;k++)
      if (blocked(world,localPoint(car,u+du*k/n,v+dv*k/n),ty)) return;
    u+=du; v+=dv;
  }
  return {tx:feet.x,ty,tz:feet.z,zone};
}

// People may walk into the gap after the door starts moving. Keep the
// step on the same side, behind the leaf, or wait at the sill for room.
function stepClear({player,peds,traffic},car,exit) {
  const near=(x,z)=>{
    if (sameLevel(player.y,car.y) && Math.hypot(player.pos.x-x,player.pos.z-z)<.66) return true;
    for (const w of peds.peds)
      if (Math.hypot(w.x-x,w.z-z)<.66 && pedestrianAtLevel(w,car.y)) return true;
    return false;
  };
  if (!near(exit.tx,exit.tz) && !blocked(traffic.world,{x:exit.tx,z:exit.tz},exit.ty)) return true;
  const d=exit.door;
  for (const [out,back] of [[0,0],[0,.8],[.72,0],[.5,.75]]) {
    const q=localPoint(car,d.side*(car.wid/2+.77+out),d.stand.z+.12+back);
    if (near(q.x,q.z)) continue;
    const y=peds.groundAt(q.x,q.z);
    if (Math.abs(y-car.y)>.4 || blocked(traffic.world,q,y)) continue;
    exit.tx=q.x; exit.tz=q.z; exit.ty=y;
    return true;
  }
  return false;
}

export class DriverReactions {
  constructor({traffic, player, peds, combat, chatter, carjack, parked, room, ready, sound}) {
    Object.assign(this,{traffic,player,peds,combat,chatter,carjack,parked,room,ready,sound});
    this.active = new Map();
  }

  hit(car) {
    const tr=this.traffic, player=this.player;
    if (!civilian(tr,car) || this.room()?.taken(car) || !this.ready()) return;
    const p=car.ai;
    let r=car.provoked;
    if (!r) {
      const across=(player.pos.x-car.x)*Math.cos(car.heading)-(player.pos.z-car.z)*Math.sin(car.heading);
      r=car.provoked={trip:p, age:0, hits:0, stop:false, tried:false, pid:p.seed,
        away:Math.abs(across)>.15 ? -Math.sign(across) : 0,
        target:tr.actors?.[0]?.footId ?? 'me', arch:driverArch(car,p.seed)};
      this.active.set(car,r);
    }
    if (++r.hits>=driverTemper(p.seed) && !r.tried && !r.backed && canStop(car)) {
      r.stop=r.tried=true;
      r.stopAt=r.age;
      r.check=r.age+.48;
    }
    const u=this.chatter.driverStrike(car,r.stop);
    if (u) r.line=u;
    return (r.arch[0]==='f' ? 'Řidička' : 'Řidič') + (r.stop ? ' se zlobí' : ' se snaží ujet');
  }

  update(dt) {
    if (!this.active.size) return;
    for (const [car,r] of this.active) {
      r.age+=dt;
      if (r.exit) {
        if (this._stepOut(car,r,dt)) this.active.delete(car);
        continue;
      }
      if (car.ai!==r.trip || !civilian(this.traffic,car) || r.age>12 || this.room()?.taken(car)) {
        car.provoked=null;
        this.active.delete(car);
        continue;
      }
      if (!r.stop) continue;
      const d=canStop(car);
      if (!d || !this._near(car) || r.age-r.stopAt>2.6) { r.stop=false; continue; }
      if (r.age<r.check || Math.hypot(car.speed,car.ai.body._lat)>.06) continue;
      r.check=r.age+.18;
      const spot=landing(this.traffic,car,d,this.player,this.peds);
      if (spot) this._leave(car,r,d,spot);
    }
  }

  _near(car) {
    const {pos,y}=this.player;
    return this.ready() && sameLevel(y,car.y) && Math.hypot(pos.x-car.x,pos.z-car.z)<6;
  }

  _leave(car,r,door,spot) {
    // Take the injured rig before clearing the glass. Burn exactly this
    // generation and retain the same hull, damage and public vehicle id.
    const cit=takeInjuredDriver(car) ?? this.carjack.makeBody(car,r.pid);
    r.hp=car.driver?.hp ?? 100;
    this.traffic.steal(car);
    parkMotion(car);
    car.driver=car.provoked=null;
    car._driverIn=false;
    car._litT=2;
    car.ignition='off';
    car.blink=0;
    setDriver(car,null);
    car.driverExit=spot.zone;
    if (!this.parked.includes(car)) this.parked.push(car);
    this.room()?.park(car);
    const a=seatAnchor(car), ax=seatX(a.x), seat=localPoint(car,ax,a.z);
    r.exit={veh:car,door,seat:0,phase:'open',t:0,ax,toH:car.heading,
      fx:seat.x,fy:car.y+a.y-SIT_DROP,fz:seat.z,...spot};
    const mesh=cit.group;
    mesh.scale.setScalar(PLAYER_SCALE);
    mesh.rotation.set(0,car.heading,0,'XYZ');
    this.peds.scene.add(mesh);
    r.actor={mesh,_cit:cit,_sit:cit.sitPose,pos:{}};
    exitStep(r.actor,r.exit,0);
    this.sound('open',car);
  }

  _stepOut(car,r,dt) {
    const actor=r.actor;
    if (!car.mesh?.parent || car.gone || car.sinking || this.room()?.taken(car)) {
      if (!r.ped) actor._cit.dispose();
      shutDoors(car);
    } else if (!r.ped) {
      if (r.exit.phase==='out' && !stepClear(this,car,r.exit)) return false;
      if (!exitStep(actor,r.exit,dt*1.35)) return false;
      const cit=actor._cit;
      cit.standPose();
      const p=r.ped=this.peds.adoptDriver(cit,r.pid,driverArch(car,r.pid,cit),r.hp);
      if (r.line) { r.line.car=null; r.line.ped=p; }
      if (!this._near(car) || !this.combat.crowd.challenge(p,this.player)) p.calm=3;
      return false;
    } else if (doorStep(actor,dt)) return false;
    else this.sound('slam',car);
    car.driverExit=null;
    detachCabin(car);
    return true;
  }
}
