import { laneAt } from './ailane.js';
import { crewPresent } from './police-presence.js';
import { sameLevel } from './levelsep.js';
import { PursuitAudio, shootTyre } from './ambient-pursuit-effects.js';

const distance = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);
const STOP_GAP = 8; // centre to centre, enough room for both crews

// Use the very trip the civilian is driving, including the last turn.
// The ordinary police dispatch checks the actual hull before admitting it.
function candidates({traffic,player}) {
  const choices = [], eye = player.pos;
  for (const car of traffic.cars) {
    const p = car.ai;
    if (!p?.route?.length || !crewPresent(car,p) || car.police || p.fixed || p.police ||
        p.edge.mw || p.edge.road.w<5.5 || p.pass || p.refuge || p.meet || p.reverse ||
        car._rammedT>0 || car.flats || car.len>5.2 || car.speed<6 || p.nwait>0) continue;
    const d = distance(car,eye);
    if (d>165 || !sameLevel(eye.y,car.y,d)) continue;
    // Prefer a quick car about to cross the player's path. A car already
    // disappearing down a side street makes for a siren with nothing to see.
    const ahead = (car.x-eye.x)*Math.sin(car.heading)+(car.z-eye.z)*Math.cos(car.heading);
    if (ahead < -12) continue;
    const miss = Math.sqrt(Math.max(0,d*d-ahead*ahead));
    if (miss>85) continue;
    const score = miss + .45*Math.abs(ahead-car.speed*5) - ((p.cityK ?? p.vK)>=1.08 ? 16 : 0);
    for (const gap of [22,30,38]) {
      const arc = p.bArc-gap;
      if (arc<p.route[0].base) continue;
      const entry = laneAt(p.route,p.ri,p.seg,arc,0,{});
      const {e,base} = p.route[entry.i], s = arc-base;
      if (e.mw || e.road.w<5.5 || s<3 || e.len-s<3 || distance(entry,eye)<38 ||
          traffic._visibleForAttach(entry.x,entry.z)) continue;
      choices.push({car,route:{e,s},index:entry.i,score:score+gap});
    }
  }
  return choices.sort((a,b)=>a.score-b.score);
}

// A moving assignment for Police.dispatchScene. The normal controller owns
// the siren, driving, yielding, collision checks, crew and departure. This
// assignment never becomes a player sighting, a warrant or a stop order.
class Pursuit {
  constructor({car,route,index},roll) {
    this.car = car;
    this.driver = car.ai;
    this.route = route;
    this.index = index;
    this.next = new Map();
    this.stops = new Map();
    this.phase = 'chasing';
    this.tryShot = roll<.32;
    this.escapes = roll>=.8;
    this.posts = [{},{}];
    this.shot = false;
    this.age = this.elapsed = this.retry = 0;
  }

  get x() { return this.car.x; }
  get z() { return this.car.z; }

  follow() {
    const p = this.driver, u = this.unit, path = p.route;
    // Advance only along edges the target drove. Do not cut across an
    // overpass or continue on a different arm after an impact.
    while (this.index<p.ri && path[this.index].e!==u.edge) this.index++;
    const here = path[this.index];
    if (here?.e!==u.edge || u.edge.mw || p.edge.mw) return false;
    for (let i=this.index; i<=p.ri && path[i+1]; i++)
      this.next.set(path[i].e,path[i+1].e);
    // End the emergency corridor BEFORE the suspect. Only the surrounding
    // traffic should pull over for the siren while the suspect is fleeing.
    const stop = p.bArc-here.base-STOP_GAP;
    this.stops.set(u.edge,stop);
    return stop-u.s > -5 && stop-u.s < 85;
  }

  speedLimit(u) {
    const room = Math.max(0,this.stops.get(u.edge)-u.s);
    const v = Math.max(0,this.car.speed);
    return Math.min(Math.sqrt(v*v+10*room), .58*v + room*.6);
  }

  near(u) {
    return this.phase==='stopping' && Math.abs(this.car.speed)<.35 &&
      distance(this,u)<13 && sameLevel(this.car.y,u.y);
  }

  // The driver walks up to the window. The partner covers the other side
  // from the rear quarter. The officers' own solver handles obstructions.
  post(r) {
    const h = this.car.heading;
    const across = (this.car.wid/2+.63)*(r.slot ? 1 : -1);
    const along = r.slot ? -this.car.len/2-.6 : .32;
    const pt = this.posts[r.slot];
    pt.x = this.x + Math.cos(h)*across - Math.sin(h)*along;
    pt.z = this.z - Math.sin(h)*across - Math.cos(h)*along;
    pt.speed = Math.min(2.85,3*distance(r,pt));
    if (pt.speed<.3) pt.speed=0;
    return pt;
  }
  heading(r) { return Math.atan2(r.x-this.x,r.z-this.z); }
  pose() {} // The standing officer keeps the normal posture.
}

export class AmbientPursuit {
  constructor(ctx) {
    this.ctx = ctx;
    this.random = ctx.random ?? Math.random;
    this.audio = new PursuitAudio(ctx);
    this.event = null;
  }

  get active() { return !!this.event; }
  get patrol() { return this.event?.unit.car ?? null; }
  get suspect() { return this.event?.car ?? null; }
  get phase() { return this.event?.phase ?? 'idle'; }
  get shot() { return !!this.event?.shot; }

  available() {
    const {police,traffic,wanted} = this.ctx;
    return police && !police.tier && !wanted.stars() && !police.vitals?.down?.() &&
      !traffic.street && traffic.patrolP!==0;
  }

  start() {
    if (this.active || !this.available()) return false;
    const {police,traffic} = this.ctx;
    const roll = this.random();
    for (const choice of candidates(this.ctx).slice(0,8)) {
      const event = new Pursuit(choice,roll);
      const u = police.dispatchScene(event);
      if (!u) continue;
      event.unit = u;
      // When a lane is occupied, dispatch can move the start up to 34 m
      // back along a bend. Check the actual position before the first frame.
      if (traffic._visibleForAttach(u.x,u.z) || !event.follow()) {
        police.releaseScene(event,true);
        continue;
      }
      // The patrol is joining a moving column from outside the camera.
      if (police.officers.staffPatrol(u)===false) {
        police.releaseScene(event,true);
        return false;
      }
      u.speed = u.car.speed = Math.min(u.edge.speed*1.14,event.car.speed+2);
      const p = event.driver;
      event.cruise = p.vK;
      p.ambientChase = true;
      p.vK = Math.max(1.13,p.vK,p.cityK ?? 0);
      p.vMax = traffic._desire(p,p.route[p.ni].e);
      this.event = event;
      this.audio.prepare();
      return true;
    }
    return false;
  }

  update(dt) {
    const e = this.event;
    if (!e) return false;
    const {player,traffic} = this.ctx;
    const {unit:u,car,driver:p} = e;
    if (!this.available() || u.cordon!==e || !u.car || u.dead || u.release ||
        car.ai!==p || !traffic.cars.has(car) || !crewPresent(car,p) ||
        car._rammedT>0 || u.car._rammedT>0 || distance(player.pos,car)>210 || !e.follow())
      return this.clear();
    if (!(dt>0)) return true;
    this.audio.update();
    e.age += dt;
    e.elapsed += dt;
    if (e.phase==='chasing') {
      if (e.age>15) return this.clear();
      const d = distance(car,u);
      if (e.age>1 && d<40 && !e.warned) {
        this.audio.say('voice_police_driver_stop',u,true);
        e.warned = e.age;
      }
      if (e.escapes || !e.warned || e.age-e.warned<3.2 || d>38 ||
          !sameLevel(car.y,u.y,d) || Math.cos(car.heading-u.heading)<.8) return true;
      if (e.tryShot && car.speed>4 && e.age-e.warned<6.2) {
        if (e.age<e.retry) return true;
        e.retry = e.age+.32;
        e.shot = shootTyre(this.ctx,u.car,car);
        if (!e.shot) return true;
      }
      p.ambientStop = true;
      e.phase = 'stopping';
      e.elapsed = 0;
    } else if (e.phase==='stopping') {
      if (e.elapsed>9) return this.clear();
      if (u.mode==='parked' && e.near(u)) {
        e.phase = 'talking';
        e.elapsed = 0;
        this.audio.say('voice_police_out',u,true);
      }
    } else {
      // Allow time for the roadside check. Never lock a lane indefinitely
      // when the player parks beside it. Traffic keeps the puncture, tyre
      // drag and its 9 m/s speed limit after the patrol lets the driver go.
      if (e.elapsed>(e.shot ? 18 : 8)) return this.clear();
      if (e.elapsed>3.5 && !e.spoke) {
        const officer = this.ctx.police.officers.out.find(r=>r.unit===u && r.state==='cordon');
        if (officer && distance(officer,car)<5) {
          e.spoke = true;
          this.audio.say('voice_police_hands',officer,false);
        }
      }
    }
    return true;
  }

  clear(reset=false) {
    const e = this.event;
    if (!e) return false;
    this.event = null;
    this.audio.stop();
    const p = e.driver;
    p.ambientStop = p.ambientChase = false;
    p.vK = e.cruise;
    if (p.route?.[p.ni]) p.vMax = this.ctx.traffic._desire(p,p.route[p.ni].e);
    // Police may already have handed this unit over to a live pursuit.
    if (e.unit.cordon===e) this.ctx.police.releaseScene(e,reset);
    return false;
  }
}
