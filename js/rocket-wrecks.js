import { carId } from './room-cars.js';
import { isJet, isRotor, disableVehicle } from './rocket-impact.js';
import { wreckEffects, scorch, fireAt } from './rocket-wreck-fx.js';
import { airCrashDamage } from './vitals.js';
import { sfxAt } from './audio.js';
import { driveStep } from './vehicles.js';
import { expired } from './world-repairs.js';

const brakes={gas:0,steer:0,brake:true,both:true};
const typeOf = c=>isRotor(c)?'heli':isJet(c)?'gripen':c.kind;
const aircraft = c=>isRotor(c)||isJet(c);
const coord=(v,m)=>Number.isFinite(v) && Math.abs(v)<=m;
const validKey=id=>/^(?:h:\d{1,3}|j:\d{1,3}|ride:\d+-\d+-\d+|[puklts]:[\w:#,/-]{1,84})$/.test(id);
function valid(id,a) {
  const [kind,born,direct,x,y,z,h,air,impact,flight,vx,vy,vz,rpm]=a;
  return validKey(id) && a.length===14 && typeof kind==='string' && /^\w{1,32}$/.test(kind) &&
    Number.isSafeInteger(born) && born>0 && (direct===0 || direct===1) &&
    coord(x,1e6) && coord(y,2e4) && coord(z,1e6) && coord(h,4) && (air===0 || air===1) &&
    coord(impact,850) && impact>=0 && Number.isSafeInteger(flight) && flight>=0 &&
    coord(vx,100) && coord(vy,800) && coord(vz,100) && coord(rpm,65);
}

function packet(c,born,direct,flight=c.flightId??0) {
  const h=Math.atan2(Math.sin(c.heading),Math.cos(c.heading));
  return [typeOf(c),born,+direct,c.x,c.y,c.z,h,+!!c.airborne,c.wreckImpact??0,flight,
    c.vx??0,c.vy??0,c.vz??0,c.rotorSpeed??0];
}

function place(c,a) {
  const [,,,x,y,z,heading,air,impact,,vx,vy,vz,rotorSpeed]=a;
  Object.assign(c,{x,y,z,heading,airborne:!!air,vy, wreckImpact:impact});
  if (isRotor(c)) Object.assign(c,{vx, vz, rotorSpeed});
  c.mesh.position.set(x,y,z);
  c.mesh.rotation.y=heading;
}

// Patrol models use the cabin centre as their origin. There are no player
// seats, and the dispatcher is local to the pursuit.
function descendPatrol(c,dt,world) {
  const step=Math.min(.05,dt);
  if (!c.airborne && !c.rotorSpeed) return;
  c.rotorSpeed=Math.max(0,c.rotorSpeed-step*(c.airborne?16:36));
  if (c.airborne) {
    const rpm=c.rotorSpeed/62;
    c.vy-=9.81*(1-.82*rpm*rpm)*step;
    c.vx*=1-.14*step; c.vz*=1-.14*step;
    c.heading+=c.side*.6*rpm*step;
    c.roll+=(c.side*.26-c.roll)*2*step;
    c.pitch+=(-.17-c.pitch)*2*step;
    const p={x:c.x+c.vx*step,z:c.z+c.vz*step};
    if (world.collide?.(p,2,{aboveY:c.y-1.42,ignoreVehicle:c,remoteProbe:true})) {
      c.vx*=.1; c.vz*=.1;
    }
    c.x=p.x; c.z=p.z;
    const base=world.supportY?.(c.x,c.z,c.y-1.42)??world.heightAt(c.x,c.z);
    c.y+=c.vy*step;
    if (c.y<=base+1.79) {
      c.wreckImpact=Math.hypot(c.vy,.84*c.vx,.84*c.vz);
      c.y=base+1.79;
      c.airborne=false;
      c.speed=c.vx=c.vy=c.vz=0;
      c.roll=c.side*.11;
      c.pitch=-.04;
    }
  }
  c.model.aim?.(c,step,null);
  c.model.update(c,step,{});
}

// A single timestamp covers ignition, flight and touchdown. Packets change
// the pose, never the ignition time. Room catch-up is state only.
export class RocketWrecks {
  constructor(ctx) {
    this.ctx=ctx;
    this.repairs=ctx.world.repairs;
    this.repairs.bind('wreck',id=>this.reset(id));
    this.records=new Map();
    this.attached=new Map();
    this.patrol=new Set();
    this.effects=ctx.scene && ctx.camera ? wreckEffects(ctx) : null;
    this.next=0;
  }
  connect(changes) {
    this.changes=changes;
    changes.register('wreck',valid,(id,a,replay)=>{
      const time=changes.rows.get('wreck|'+id)?.[5];
      if (!time || time.born!==a[1]) return;
      this.accept(id,a,time,replay);
    });
  }
  key(c) {
    if (c.cid && aircraft(c)) return c.cid;
    if (isRotor(c)) {
      const i=c.proxy ? c.padIndex : this.ctx.helis.indexOf(c);
      if (Number.isInteger(i) && i>=0 && !this.ctx.helis[i]?.spawnLife) return 'h:'+i;
    } else if (isJet(c)) {
      const i=this.ctx.fighters.indexOf(c);
      if (i>=0) return 'j:'+i;
    } else return carId(c) ?? c.wreckKey;
  }
  ignite(c,direct) {
    if (c.rocketWreck) return;
    if (c.patrolAir) {
      c.patrolAir.loseAircraft(c);
      if (this.patrol.size>=6) this.drop(this.patrol.values().next().value);
      this.patrol.add(c);
    }
    const time=this.repairs.stamp(c), id=this.key(c);
    const data=packet(c,time.born,direct);
    if (!id || !valid(id,data)) {
      this.attach(c,{data,time,grounded:!data[7]},true);
      return;
    }
    const r=this.publish(id,data,time);
    this.attach(c,r,true);
  }
  publish(id,data,time) {
    if (!this.changes?.put('wreck',id,data,time))
      this.repairs.track('wreck',id,time,()=>this.reset(id),time);
    return this.accept(id,data,time,false);
  }
  accept(id,data,time,replay) {
    const old=this.records.get(id);
    if (old && (old.time.born>time.born || (old.time.born===time.born && !old.data[7] && data[7]))) return old;
    // Two shooters may resolve the same target before either peer's row
    // arrives. Keep the crew and effects guard on the existing record.
    const r=old && old.data[9]===data[9] ? old : {id,time,replay};
    r.data=data;
    r.grounded=!data[7];
    r.time=time;
    this.records.set(id,r);
    this.next=0;
    return r;
  }
  attach(c,r,localShot=false) {
    const a=r.data;
    const {game,player,traffic,world}=this.ctx;
    if (typeOf(c)!==a[0] || r.excluded?.has(c)) return;
    if (c.flightId && c.flightId!==a[9]) {
      // Releasing the controls clears flightId. An old shot must remain
      // invalid when this other pilot eventually parks the aircraft.
      (r.excluded??=new WeakSet()).add(c);
      return;
    }
    const seated=c===player.inCar;
    if (seated && (r.replay || Math.hypot(c.x-a[3],c.y-a[4],c.z-a[5])>120) && !c.rocketWreck) return;
    let v=this.attached.get(c);
    if (v && (v.r!==r || v.mesh!==c.mesh)) { this.drop(c); v=null; }
    if (!v) {
      if (!localShot || !(c.damage>=1.2)) disableVehicle(c);
      c.rocketWreck=r;
      v={r,mesh:c.mesh,restore:scorch(c)};
      this.attached.set(c,v);
      if (c===game.car && !c.proxy && !c.ai && Math.hypot(c.speed,c._lat||0)>.05) v.braking=8;
      if (c.ai || c.pursuit) {
        const lost=traffic?.driverHealth?.(c,0,undefined,true);
        if (lost && c.ai && localShot) traffic.sharedDriverHit?.(c);
        if (c.ai && !c.ai.wreck) traffic?._wreck?.(c.ai);
      } else if (!aircraft(c) && !c.proxy && c!==game.car) c.speed=0;
      if (!r.replay && !r.debris && c.mesh?.visible!==false && this.age(r)<2) {
        r.debris=true;
        world.crashDebris?.(c.x,c.y+.48,c.z,0x423e38,10,6);
      }
    }
    if (v.applied===a) return;
    v.applied=a;
    if (!aircraft(c)) return;
    // The pilot owns the flight integrator, peers the drawn proxy. Only
    // unoccupied copies inherit a stored trajectory or final resting pose.
    if (!c.proxy && c!==game.heli && c!==game.jet && !localShot) {
      place(c,a);
      if (isRotor(c) && r.replay && !a[7] && this.age(r)>8) c.rotorSpeed=0;
    }
    if (c.proxy && !a[7]) place(c,a);
  }
  age(r) { return Math.max(0,(this.repairs.clock()-r.time.born)*.001); }
  drop(c) {
    const v=this.attached.get(c);
    if (!v) return;
    v.restore();
    if (this.patrol.delete(c)) c.model.dispose();
    this.attached.delete(c);
    delete c.rocketWreck;
    delete c.wreckImpact;
  }
  reset(id) {
    this.records.delete(id);
    for (const [c,v] of this.attached) if (v.r.id===id) {
      if (aircraft(c)) {
        c.damage=0;
        c.roll=c.pitch=c.yawRate=0;
        if (c._body) c._body.rotation.set(0,0,0);
      }
      this.drop(c);
    }
  }
  refresh() {
    const {vehicles,helis,fighters,ghosts}=this.ctx;
    const visit=c=>{
      const r=this.records.get(this.key(c));
      if (r) this.attach(c,r);
    };
    for (const list of [vehicles.cars,helis,fighters,ghosts?.proxies()??[]]) for (const c of list) visit(c);
    ghosts?.eachHeli(visit);
  }
  update(dt) {
    const {player,world,damage,release}=this.ctx;
    if (!this.records.size && !this.attached.size && !this.running) return;
    const now=this.repairs.clock();
    // Both the final wreck row and the driver's departure may arrive
    // between ticks. The occupied seat still identifies the retired proxy.
    const ride=player.inCar;
    if (ride) {
      const r=this.records.get(this.key(ride));
      if (r) this.attach(ride,r);
    }
    if (this.records.size && now>=this.next) {
      this.next=now+200;
      this.refresh();
    }
    const fires=[];
    for (const [c,v] of this.attached) {
      const {r}=v;
      if (c.patrolAir) {
        if (expired(r.time,c,player,null,now)) { this.drop(c); continue; }
        descendPatrol(c,dt,world);
      }
      if (!(c.damage>=1) && r.id && this.records.get(r.id)===r) {
        // A garage repair or the public parts timer can win this frame.
        // Retire the ignition as well, so streaming cannot attach it anew.
        this.changes?.retire('wreck',r.id);
        this.reset(r.id);
        continue;
      }
      if ((c!==ride && (c.gone || !c.mesh?.parent)) || !(c.damage>=1) || c.sinking) {
        this.drop(c);
        continue;
      }
      if (c.mesh.visible) { r.time.x=c.x; r.time.z=c.z; }
      if (r.data[7] && !c.airborne && !c.proxy && c.mesh.visible && c.wreckImpact!=null) {
        const a=packet(c,r.time.born,r.data[2],r.data[9]);
        if (r.id) this.publish(r.id,a,r.time);
        else { r.data=a; r.grounded=true; }
      }
      if (r.data[8]>3 && !r.landed && !r.replay && c.mesh.visible) {
        r.landed=true;
        world.crashDebris?.(c.x,c.y,c.z,0x373531,14,Math.min(14,r.data[8]*.45));
        sfxAt('debris_crash',Math.min(1,r.data[8]/15),c.x,c.z,170);
      }
      if (player.inCar===c && !r.replay) {
        if (!r.injured) {
          r.injured=true;
          damage?.(r.data[2] ? (aircraft(c)?58:92) : 34,'výbuch');
        }
        if (player.inCar===c && !c.airborne && r.grounded && !r.released) {
          r.released=true;
          if (aircraft(c) && r.data[8]>0) damage?.(airCrashDamage(r.data[8]),'havárie');
          if (player.inCar===c && !isRotor(c)) release?.(c);
        }
      }
      if (c.gone || !c.mesh.parent) { this.drop(c); continue; }
      if (v.braking && c!==this.ctx.game.car) {
        // The driver can have died in damage(), which releases the car
        // synchronously. Finish its motion even after the door has closed.
        driveStep(c,brakes,dt,world,this.ctx.obstacles?.());
        v.braking-=dt;
        if (v.braking<=0 || Math.hypot(c.speed,c._lat)<.05) {
          v.braking=c.speed=c._lat=c.yaw=c.vGround=0;
          this.ctx.settled?.(c);
        }
      }
      const fire=fireAt(c,this.age(r));
      if (fire && !fires.some(f=>f.id===r)) fires.push(fire);
    }
    if (fires.length) this.running=9;
    if (this.running>0) {
      this.effects?.update(dt,fires);
      this.running=Math.max(0,this.running-dt);
    }
  }
  dispose() {
    for (const c of this.attached.keys()) this.drop(c);
    this.effects?.dispose();
    this.records.clear();
  }
}
