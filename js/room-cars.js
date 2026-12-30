import { mergeCracks } from './room-changes.js';
import { parkMotion } from './carcontrol.js';
import { normalizeKind, detachCabin } from './vehicles.js';
import { setDoor, shutDoors } from './cardoor.js';
import { budgetColor } from './netvehicles.js';
import { unlock } from './carlocks.js';
import { tierOf } from './theft/access.js';
import { isStationCarId, spawnStationCar } from './police-station/parking.js';
import { restoreParts } from './shot-car.js';
import { nowMs } from './worldclock.js';
import { aircraft, spawnKinds } from './spawn-space.js';
import { bikeKinds } from './bike-spawn.js';
import { addAircraft, removeSpawn, expired, newLife, validLife, spawnId } from './spawn-life.js';

const trafficId=/^t:(-?\d+,-?\d+\/-?\d+|bus:\d+:-?\d+)#g(-?\d+)$/;
const validId=id=>typeof id==='string' && id.length<=84 &&
  (spawnId(id) || trafficId.test(id) || /^(p:\d{1,6}|[kl]:-?\d+,-?\d+|u:[\w:-]{1,60})$/.test(id));
const round=v=>Math.round(v*100)/100;
// Keep ordinary off/running and the timed-spawn array layout intact.
// Public parking can pass on a hot engine, never the right to sell it.
const OPEN=2, HOT=3, HOT_OFF=4, SOLD=5;
const streetId=id=>/^[pklu]:/.test(id);
function motor(c) {
  const live=c.ignition==='running';
  if (!c.theftAccess) return live ? 1 : 0;
  return c.theftAccess==='open' || c.theftAccess==='starting' ? OPEN : live ? HOT : HOT_OFF;
}
const scalar=(v,max)=>Number.isFinite(v) && Math.abs(v)<=max;
const mask=(v,max)=>Number.isInteger(v) && v>=0 && v<=max;
const kind=k=>typeof k==='string' && /^[a-zA-Z0-9_]{1,32}$/.test(k) && normalizeKind(k)===k && !Object.hasOwn(Object.prototype,k);
const xyz=v=>Array.isArray(v) && v.length===3 && v.every(x=>scalar(x,25));

export function carId(c) {
  if (!c || c.owned || c.testDrive || c.securityCopy || c.story || c.rescue) return;
  if (Number.isInteger(c.parkIdx)) return 'p:'+c.parkIdx;
  return c.cid || (c.ai?.trip ? 't:'+c.ai.trip : undefined);
}

export class RoomCars {
  constructor(changes,ctx) {
    Object.assign(this,ctx);
    this.changes=changes;
    this.moved=new Set();
    this.active=new Map();
    this.rolling=new Set();
    this.swings=new Map();
    this.dirty=true;
    this.painted=new WeakMap();
    // A traffic trip keeps its generation when it becomes a wreck. Never
    // apply the driver's health to a parked copy or to the player taking it.
    if (this.traffic) {
      this.traffic.sharedDriverHit = c => {
        if (changes.put('driver','t:'+c.ai.trip,[c.driver.hp]) && c.driver.dead)
          this.traffic.street?.reportWreck?.(c,this.traffic.now());
      };
      this.traffic.sharedDriverHealth = trip => changes.rows.get('driver|t:'+trip)?.[4][0];
      changes.register('driver',(id,a)=>trafficId.test(id) && !id.startsWith('t:bus:') &&
        a.length===1 && mask(a[0],99),(id,[hp],replay,incoming)=>{
        const trip=id.slice(2), c=this.traffic._liveTrips?.get(trip)?.car;
        if (c) this.traffic.driverHealth(c,hp,undefined,replay);
        else if (!replay && incoming?.[4][0]===0)
          this.traffic.street?.expectWreck?.(trip,incoming[3],this.traffic.now());
      },(a,b)=>[Math.min(a[0],b[0])]);
    }
    changes.register('park',(id,a)=>validId(id) && (a.length===0 ||
      (spawnId(id) ? a.length===9 && validLife(a[8]) && spawnKinds.includes(a[0]) && !bikeKinds.includes(a[0]) && mask(a[7],1)
        : (a.length===7 || a.length===8 && mask(a[7],streetId(id) && tierOf({kind:a[0]}) ? SOLD : 1)) && kind(a[0])) &&
      mask(a[1],0xffffff) && mask(a[2],255) && a.slice(3,7).every(x=>scalar(x,1e6)) &&
      scalar(a[4],5000) && scalar(a[6],4)),id=>{this.reserve(id);this.dirty=true;});
    changes.register('parts',(id,[k,d,t,l])=>validId(id) && kind(k) && mask(d,1200) &&
      mask(t,1023) && mask(l,31),()=>this.dirty=true,(a,b)=>a[0]!==b[0] ? a :
        [a[0],Math.max(a[1],b[1]),a[2]|b[2],a[3]|b[3]]);
    changes.register('pane',(key,[k,hits])=>{
      const i=key.lastIndexOf('/');
      return validId(key.slice(0,i)) && /^\d{1,2}:-?1$/.test(key.slice(i+1)) && kind(k) &&
        Array.isArray(hits) && hits.length>=1 && hits.length<=3 &&
        hits.every(h=>xyz(h?.p) && xyz(h?.n) && Object.keys(h).length===2);
    },()=>this.dirty=true,(a,b)=>a[0]===b[0] ? [a[0],mergeCracks(a[1],b[1])] : a);
  }
  // Only the person opening a door publishes the swing. A short pose on
  // the existing state stream expires naturally, even on a lost socket.
  doorPose() {
    const c=this.player.doorCar,d=c?._door,id=carId(c);
    if (id && d?.k>0 && !this.swings.has(c)) return [id,d.seat,Math.round(d.k*100)];
  }
  doors() {
    const now=performance.now();
    const local=this.player.doorCar;
    for (const [uid,r] of this.changes.net.remotes) {
      const row=r.state?.door;
      if (!Array.isArray(row) || row.length!==3 || now-r.lastSeen>850) continue;
      const [id,seat,k]=row;
      if (!validId(id) || !mask(seat,3) || !mask(k,100) || !k ||
          Math.hypot(r.x-this.player.pos.x,r.z-this.player.pos.z)>95) continue;
      const match=c=>carId(c)===id;
      const c=match(this.game.car) ? this.game.car : this.ghosts.proxies().find(match) ??
        this.handoff?.waiting.get(uid)?.car ?? this.parked.find(match);
      if (!match(c) || c===local || !c.mesh.visible || Math.hypot(c.x-r.x,c.z-r.z)>10) continue;
      if (setDoor(c,seat,k/100)) {
        if (!this.swings.has(c)) this.doorSound?.('open',c);
        this.swings.set(c,this.doorFrame);
      }
    }
    for (const [c,frame] of this.swings) {
      if (frame===this.doorFrame) continue;
      this.swings.delete(c);
      if (local===c) continue;
      shutDoors(c);
      if (this.cabin?.()!==c) detachCabin(c);
      if (c.mesh.parent && c.mesh.visible && !c.gone) this.doorSound?.('slam',c);
    }
    this.doorFrame=!this.doorFrame;
  }
  reserve(id) {
    const m=trafficId.exec(id);
    if (m) this.traffic.claimSlot(m[1],+m[2]);
    if (/^[kl]:/.test(id) || isStationCarId(id)) this.moved.add(id);
  }
  start(c) {
    if (c.owned || c.securityCopy || c.story || c.rescue) {
      // Private vehicles never create public parking entries. Only this
      // ride can be hit, even if the driver changes to an identical car.
      c.wreckKey='ride:'+crypto.getRandomValues(new Uint32Array(3)).join('-');
      return;
    }
    if (c.spawnLife) { c.spawnLife.used=true; c.spawnLife.away=null; }
    // A previous login's cars may still be parked in this room when the
    // same account reconnects, even before its first snapshot arrives.
    c.cid=carId(c) || 'u:'+crypto.getRandomValues(new Uint32Array(3)).join('-');
    this.reserve(c.cid);
  }
  taken(c) {
    const id=carId(c);
    if (!id) return false;
    for (const active of this.active.values()) if (id===active) return true;
    const row=this.changes.rows.get('park|'+id);
    return !!row && row[3]!==this.changes.net.uid;
  }
  // Two durable positions (release and rest). Between them only the
  // releasing peer simulates the vehicle. Tie samples to the release row
  // so an old packet cannot move a parked or newly occupied car.
  coastPose() {
    if (!this.driverless?.active.size) return;
    const out=[];
    for (const c of this.driverless.active.keys()) {
      const id=carId(c), row=c.parkRecord;
      if (!id || !row || row[3]!==this.changes.net.uid || this.changes.rows.get('park|'+id)!==row) continue;
      out.push([id,row[2],round(c.x),round(c.y),round(c.z),round(Math.atan2(Math.sin(c.heading),Math.cos(c.heading))),
        round(c.speed),round(c._lat??0)]);
      if (out.length===4) break;
    }
    return out.length ? out : undefined;
  }
  followCoasts(dt) {
    const now=performance.now();
    for (const [uid,r] of this.changes.net.remotes??[]) {
      const poses=r.state?.coast, age=(now-r.lastSeen)/1000;
      if (!Array.isArray(poses) || poses.length>4 || !(age>=0 && age<.6)) continue;
      for (const a of poses) {
        if (!Array.isArray(a) || a.length!==8) continue;
        const [id,n,x,y,z,h,v,l]=a;
        if (!validId(id) || !scalar(x,1e6) || !scalar(z,1e6) || !scalar(y,5000) ||
            !scalar(h,4) || !scalar(v,105) || !scalar(l,65)) continue;
        const row=this.changes.rows.get('park|'+id);
        if (!row || row[3]!==uid || row[2]!==n || !row[4].length) continue;
        const c=this.parked.find(c=>carId(c)===id);
        if (!c || c.parkRecord!==row || c.ai || c.proxy || c.seats?.[0] || c.rocketWreck || c.sinking ||
            c===this.game.car || c===this.player.boarding?.veh || this.driverless?.active.has(c)) continue;
        const t=Math.min(.14,age), s=Math.sin(h), b=Math.cos(h);
        const w=1-Math.exp(-22*dt);
        c.x+=(x+(l*b-v*s)*t-c.x)*w;
        c.z+=(z-(v*b+l*s)*t-c.z)*w;
        c.y+=(y-c.y)*w;
        c.heading+=Math.atan2(Math.sin(h-c.heading),Math.cos(h-c.heading))*w;
        c.speed=v; c._lat=l; c.vGround=Math.hypot(v,l);
        c.remoteCoast=r.lastSeen;
        this.rolling.add(c);
      }
    }
    for (const c of this.rolling) {
      if (c.remoteCoast!=null && now-c.remoteCoast<650) continue;
      this.rolling.delete(c);
      if (c.remoteCoast!=null && c!==this.game.car && !c.ai) parkMotion(c);
      c.remoteCoast=null;
    }
  }
  spawn(c) {
    // A dev car exists before anyone takes the wheel. Publish its actual
    // paint, trim and ground position through the normal parked-car record.
    if (c.owned || c.securityCopy || c.story || c.rescue || c.parkIdx!=null) return;
    c.cid='s:'+crypto.getRandomValues(new Uint32Array(3)).join('-');
    c.spawnLife=newLife();
    this.park(c);
  }
  drive(uid,v,proxy) {
    if (proxy && !v.cid && typeof v.ride==='string' && /^ride:\d{1,10}-\d{1,10}-\d{1,10}$/.test(v.ride))
      proxy.wreckKey=v.ride;
    if (!validId(v.cid) || (!proxy && !spawnId(v.cid))) return;
    if (proxy) proxy.cid=v.cid;
    if (this.active.get(uid)===v.cid) return;
    this.active.set(uid,v.cid);
    this.reserve(v.cid);
    this.dirty=true;
  }
  release(uid,v,disconnected=false) {
    const id=this.active.get(uid);
    this.active.delete(uid);
    if (!id) return;
    // The final driver packet is the fallback on a lost socket. A normal
    // dismount sends an exact park value, even before the exit animation.
    const prev=this.changes.rows.get('park|'+id);
    if ((!prev || disconnected) && v && !v.sunk) {
      const k=v.k==='jet'?'gripen':v.k==='heli'?'heli':v.kd;
      const data=[k,v.cl&0xffffff,v.cl>>>24,v.x,v.y??0,v.z,v.h,v.mix?.[5]===0 ? 1 : 0];
      if (spawnId(id)) data.push({...prev?.[4][8] ?? newLife(),used:true,away:null});
      this.changes.put('park',id,data);
    }
    this.dirty=true;
  }
  sell(c) {
    const id=carId(c), row=this.changes.rows.get('park|'+id);
    if (!id || !streetId(id) || c.theftAccess!=='started' || this.taken(c) ||
        row?.[4][0]!==c.kind || ![HOT,HOT_OFF].includes(row[4][7])) return false;
    return this.changes.put('park',id,[...row[4].slice(0,7),SOLD]);
  }
  park(c) {
    const id=carId(c);
    if (!id) return;
    if (c.sinking) {
      // The public fleet will send its dry recovery point on resurfacing.
      this.changes.put('park',id,[]);
      return;
    }
    this.reserve(id);
    const data=[c.spawnKind??c.kind,c.color&0xffffff,c.look??0,round(c.x),round(c.y),round(c.z),
      round(Math.atan2(Math.sin(c.heading),Math.cos(c.heading))),motor(c)];
    if (c.spawnLife) data.push(c.spawnLife);
    if (this.changes.put('park',id,data) && (c.rocketWreck || this.driverless?.active.has(c)))
      c.parkRecord=this.changes.rows.get('park|'+id);
    this.damage(c);
  }
  impact(c) {
    const id=carId(c),now=performance.now();
    if (!id || now<c.nextShunt) return;
    c.nextShunt=now+180;
    this.damage(c);
    if (c.ai) this.changes.net.net.sendEvent({type:'shunt',id,x:round(c.x),z:round(c.z),
      h:round(c.heading),speed:round(c.speed)});
    else if (c!==this.game.car && !c.pursuit && c.remoteCoast==null && !this.driverless?.active.has(c)) this.park(c);
  }
  shunt({id,x,z,h,speed},peer) {
    if (!peer || !validId(id) || !trafficId.test(id) || !scalar(x,1e6) || !scalar(z,1e6) ||
        !scalar(h,10) || !scalar(speed,60) || Math.hypot(peer.x-x,peer.z-z)>35) return;
    const c=this.traffic._liveTrips.get(id.slice(2))?.car;
    if (c && Math.hypot(c.x-x,c.z-z)<18) Object.assign(c,{x,z,heading:h,speed,_rammedT:2.5});
  }
  damage(c,pane) {
    const id=carId(c);
    if (!id) return;
    const d=Math.round((c.damage||0)*1000),t=c.flatTyres||0,l=c.brokenLamps||0;
    const old=this.changes.rows.get('parts|'+id)?.[4];
    const changed=(d||t||l) && (!old || old[1]<d || (old[2]&t)!==t || (old[3]&l)!==l);
    const time=(changed || pane) ? this.world?.carRepairs?.hit(c) : undefined;
    if (changed || pane) this.changes.put('parts',id,[c.kind,d,t,l],time);
    if (pane) {
      const hits=c.panes?.[pane.key]?.hits;
      if (hits) this.changes.put('pane',id+'/'+pane.i+':'+pane.sign,[c.kind,structuredClone(hits)],time);
    }
  }
  tick(dt, now=nowMs()) {
    this.followCoasts(dt);
    this.timer=(this.timer??0)-dt;
    if (!this.dirty && this.timer>0 && now<this.nextSweep) return;
    this.nextSweep=now+250;
    this.timer=.24;
    this.dirty=false;
    const mine=this.game.car;
    if (mine) this.damage(mine);
    if (!this.changes.rows.size) return;
    const cars=new Map(),busy=new Set(this.active.values());
    const add=c=>{const id=carId(c);if(id)cars.set(id,c);};
    for (const list of [this.helis,this.fighters]) for (const v of list??[]) if (v.spawnLife) add(v);
    for (const c of this.traffic.cars) add(c);
    let copies=0;
    for (let i=this.parked.length-1;i>=0;i--) {
      const c=this.parked[i];
      if (c.spawnLife && c.owned) this.adopt(c);
      if (c.roomCopy && !c.owned) {
        if (c!==mine && c!==this.player.boarding?.veh && c!==this.player.inCar && !this.driverless?.active.has(c) &&
            Math.hypot(c.x-this.player.pos.x,c.z-this.player.pos.z)>(c.spawnLife?1100:500)) {
          this.vehicles.remove(c);
          this.parked.splice(i,1);
          continue;
        }
        copies++;
      }
      add(c);
    }
    for (const c of this.ghosts.proxies()) add(c);
    if (mine) { add(mine); busy.add(carId(mine)); }
    if (mine?.spawnLife && mine.owned) this.adopt(mine);
    for (const c of [this.game.heli,this.game.jet,this.player.inCar]) if (c?.spawnLife) busy.add(c.cid);
    const boarding=new Set([carId(this.player.boarding?.veh),carId(this.player.exiting?.veh)]);
    for (const r of this.changes.net.remotes?.values()??[]) if (spawnId(r.state?.boarding)) boarding.add(r.state.boarding);
    // The timer lives with the shared pose, even outside the mesh streaming
    // radius. Catch-up therefore carries the original age and absence start.
    for (const row of this.changes.rows.values()) {
      if (row[0]!=='park') continue;
      const [,id,,,[k,color,look,x,y,z,h,running,life]]=row;
      let c=cars.get(id);
      if (busy.has(id)) {
        if (life) {
          life.used=true;
          life.away=null;
          if (c?.spawnKind && c!==this.player.inCar && !boarding.has(id)) removeSpawn(this,c);
        }
        continue;
      }
      if (boarding.has(id) || c?.seats?.some(Boolean) && life || this.driverless?.active.has(c)) continue;
      if (life && expired(life,c??{x,z},this.player,this.changes.net.remotes,now)) {
        this.changes.put('park',id,[]);
        if (c && !c.proxy) removeSpawn(this,c);
        cars.delete(id);
        continue;
      }
      if (c?.proxy || c?.sinking || c?.parkRecord===row) continue;
      if (running===SOLD) {
        if (c?.kind===k && !c.ai && !c.seats?.some(Boolean) && this.parked.includes(c)) {
          this.parked.splice(this.parked.indexOf(c),1);
          if (this.parkedFleet?.[c.parkIdx]===c) this.parkedFleet[c.parkIdx]=null;
          this.vehicles.remove(c);
          cars.delete(id);
        }
        continue;
      }
      if (!row[4].length) {
        if (c?.spawnKind) removeSpawn(this,c);
        else if (c && !c.ai && !id.startsWith('p:') && this.parked.includes(c)) {
          this.parked.splice(this.parked.indexOf(c),1);
          this.vehicles.remove(c);
        }
        continue;
      }
      if (!c) {
        if (id.startsWith('p:') || Math.hypot(x-this.player.pos.x,z-this.player.pos.z)>(life?1000:400)) continue;
        if (copies>=96) continue;
        copies++;
        if (aircraft(k)) c=addAircraft(this,k,x,z,h);
        else {
          if (isStationCarId(id)) {
            c=spawnStationCar(this.traffic,id,x,z,h);
            if (c.kind!==k) { this.vehicles.remove(c); continue; }
          } else c=this.vehicles.add(k,x,z,h,budgetColor(k,color),look);
          this.parked.push(c);
        }
        c.cid=id; c.roomCopy=true;
        cars.set(id,c);
      }
      if ((c.spawnKind??c.kind)!==k || c.ai) continue;
      if (life) c.spawnLife=life;
      if (!aircraft(k)) {
        parkMotion(c);
        this.rolling.delete(c);
        c.remoteCoast=null;
      }
      const localStart=row[3]===this.changes.net.uid && c.theftAccess==='started';
      if (running===OPEN) c.theftAccess='open';
      else if (running===HOT || running===HOT_OFF) c.theftAccess=localStart ? 'started' : 'shared';
      Object.assign(c,{x,y,z,heading:h,speed:0,parkRecord:row,ignition:running===1 || running===HOT ? 'running' : 'off'});
      c.mesh.position.set(x,y,z);
      c.mesh.rotation.y=h;
      // An impact can publish a cold, locked station car with no driver.
      if (!c.spawnKind && (!c.stationPatrol || running)) unlock(c);
    }
    for (const row of this.changes.rows.values()) {
      const [type,key,,,a]=row;
      if (type!=='parts' && type!=='pane') continue;
      const i=key.lastIndexOf('/');
      const c=cars.get(type==='pane'?key.slice(0,i):key);
      if (!c || c.kind!==a[0] || !c.mesh?.userData?.lod) continue;
      let seen=this.painted.get(c.mesh);
      if (!seen) this.painted.set(c.mesh,seen=new WeakSet());
      if (seen.has(row)) continue;
      seen.add(row);
      if (type==='parts') {
        restoreParts(c,{damage:Math.max(c.damage||0,a[1]/1000),flatTyres:a[2],brokenLamps:a[3]});
        if (row[5]) this.world?.carRepairs?.attach(c,key,row[5]);
      } else {
        const [j,sign]=key.slice(i+1).split(':').map(Number);
        const paneKey=j+'/'+sign;
        const old=c.panes?.[paneKey]?.hits;
        if (old && (old.length===3 || JSON.stringify(old)===JSON.stringify(a[1]))) continue;
        restoreParts(c,{damage:c.damage??0,panes:{[paneKey]:{i:j,sign,key:paneKey,hits:structuredClone(a[1])}}});
      }
    }
  }
  adopt(c) {
    // A garage purchase leaves the public room. Never remove the private car.
    this.changes.put('park',c.cid,[]);
    delete c.spawnLife;
    delete c.cid;
    delete c.roomCopy;
  }
}
