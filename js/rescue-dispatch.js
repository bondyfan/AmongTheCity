import { approach } from './rescue-route.js';
import { RescueCrew } from './rescue-crew.js';
import { FootCrew } from './rescue-relief.js';

const distance = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);
const departure = car => ({car,x:car.x,z:car.z});

// One ticket per person, including a re-dispatch after theft and the handover
// to the funeral service. The ticket also pins a downed body in the crowd.
export class RescueDispatch {
  constructor(service) {
    this.service = service;
    this.jobs = new Set();
    this.departing = new Set();
    this.delay = 0;
  }

  admit(r) {
    const b = r.body;
    if (!b?.group || this.jobs.size>=8) return false;
    const p = {
      x:r.x, z:r.z, y:0, heading:r.heading, lieY:b.group.position.y-r.y,
      mesh:b.group, cit:b, arch:b.arch?.key ?? 'm30', pid:r.pid ?? r.gen,
      dispose:b.dispose, ragdollPose:b.ragdollPose, standPose:b.standPose,
      free:1, state:'dead', dead:true, hp:0, deadT:60, speed:0, hitCd:1,
      vx:0, vy:0, vz:0, avx:0, avz:0, _robbed:1,
    };
    if (!this.request(p)) return false;
    this.service.peds.peds.push(p);
    return true;
  }

  request(p) {
    if (!p?.mesh || !p.free || !['ko','rag','down','dead'].includes(p.state)) return false;
    if (p.rescueCase) return true;
    if (this.jobs.size >= 8) return false;
    const job = { p, age:0, attempt:0, delay:.5, unit:null, confirmed:false, loaded:false };
    this.jobs.add(job);
    p.rescueCase = job;
    return true;
  }

  finish(job, transfer = false) {
    if (!job || !this.jobs.delete(job)) return;
    const p = job.p;
    p.rescueCase = null;
    this.release(job);
    job.departure = null;
    if (job.unit) job.unit.job = null;
    if (transfer) this.service.peds.transfer(p);
    else this.putDown(job);
    job.unit = null;
  }

  putDown(job) {
    const p = job.p;
    if (!p.carried) return;
    const v = job.unit?.car;
    if (job.loaded && v) {
      p.x = v.x + Math.sin(v.heading)*3.65;
      p.z = v.z + Math.cos(v.heading)*3.65;
      p.heading = v.heading;
    }
    const y = this.service.peds.groundAt(p.x,p.z);
    p.mesh.visible = true;
    if (p.state === 'down' && p.cit?.actDur?.('hitBack')) {
      // The ragdoll is flat via the recorded pose now. Relinquish it on recovery.
      p.lieY = 0;
    }
    p.mesh.position.set(p.x,y+(p.lieY || 0),p.z);
    p.carried = job.loaded = false;
  }

  release(j) {
    if (!j.foot) return;
    j.foot.leave();
    this.departing.add(j.foot);
    j.foot = null;
  }

  interrupt(u, stolen = false) {
    const j = u.job;
    if (stolen && j && u.crew && !u.playerAid) {
      j.foot = new FootCrew(u);
      if (!u.funeral) j.departure = departure(u.car);
      this.service.announce(j.p,'Posádka zůstává u pacienta');
    } else {
      u.crew?.dispose();
      u.crew = null;
    }
    if (!j) return;
    // Losing a replacement en route must not drop a patient already in
    // the hands of the crew waiting for it.
    if (!j.foot) {
      // The hospital leg can be older than a fresh dispatch deadline.
      if (j.loaded) j.age = 0;
      this.putDown(j);
    }
    j.unit = u.job = null;
    j.delay = 3;
    j.attempt++;
    if (j.attempt>3 && !j.foot) this.finish(j);
  }

  handover(j) {
    this.release(j);
    // This can also be the replacement sent before the patient deteriorated.
    const u = j.unit;
    if (u) {
      j.unit = u.job = null;
      j.departure = departure(u.car);
      this.service._homeward(u);
    }
    j.delay = 2;
    j.attempt = 0;
    j.blocked = null;
    j.age = 0;
  }

  update(dt, ctx) {
    for (const team of this.departing) {
      if (!team.departing(dt,ctx)) continue;
      team.crew.dispose();
      this.departing.delete(team);
    }
    if (!this.jobs.size) return;
    this.delay -= dt;
    for (const j of this.jobs) {
      j.age += dt;
      const p = j.p;
      if (j.unit && !j.foot) continue;
      if ((!j.unit && j.age>240) || distance(p,ctx)>360 || !this.service.peds.peds.includes(p)
          || !['ko','rag','down','dead'].includes(p.state)) {
        if (j.unit) this.service._drop(j.unit);
        this.finish(j);
        continue;
      }
      // Observe the actual vehicle, never its recyclable slot. A stolen
      // van abandoned here must not block pickup indefinitely. Count the
      // grace period from handover, not from the start of CPR.
      const d = j.departure;
      if (d && (distance(d,d.car)>7 || !d.car.mesh?.parent ||
          (j.confirmed && !j.foot && !d.car.rescue && ctx.car!==d.car && j.age>25))) {
        j.departure = null;
      }
      if (j.foot) {
        const team = j.foot;
        if (team.crew.actors.some(a=>a.body.casualty.dead)) {
          this.putDown(j);
          this.release(j);
        } else if (j.attempt>3 && team.ready && p.carried) {
          if (team.setDown(dt)) this.finish(j);
          continue;
        } else {
          const state = team.step(dt);
          team.ready = state==='ready';
          if (state==='handover') this.handover(j);
          else if (!team.ready) continue;
        }
      }
      if (j.unit || (j.confirmed && j.departure)) continue;
      if (j.attempt>3) {
        if (!j.foot || !p.carried) this.finish(j);
        continue;
      }
      j.delay -= dt;
      if (j.delay>0 || this.delay>0 || p.state==='rag') continue;
      let busy = 0, near = false;
      for (const u of this.service.units) {
        if (!u.job || u.job.loaded) continue;
        busy++;
        if (distance(u.job.p,p)<16) near = true;
      }
      if (near || busy>=2) continue;
      // A stalled approach can be blocked right up to a junction. Try the
      // other streets before reusing a road that may have cleared by now.
      const call = j.confirmed && j.funeralCall;
      const target = call && distance(call,p)<.01 ? call : p;
      const route = approach(this.service.traffic,target,j.attempt,j.blocked)
        ?? (j.blocked && approach(this.service.traffic,target,j.attempt));
      if (route && this.service.dispatch(j,route)) {
        this.delay = 2;
        if (!j.confirmed) this.service.announce(p,'Sanitka je na cestě');
      } else {
        this.delay = .5;
        j.delay = 4;
        if (!route) j.attempt++;
      }
    }
  }

  scene(u,dt) {
    const j = u.job;
    if (j.foot) {
      if (!j.foot.ready) return;
      j.foot.attach(u);
      j.foot = j.departure = null;
    }
    if (!u.crew) u.crew = new RescueCrew(this.service,u);
    if (u.crew.actors?.some(a=>a.body?.casualty?.dead)) {
      // The team cannot complete a lift. Keep the patient and their ticket.
      u.crew.disabledFor=(u.crew.disabledFor??0)+dt;
      if (u.crew.disabledFor>5) { this.interrupt(u); this.service._homeward(u); }
      return;
    }
    if (!u.crew.update(dt)) return;
    u.crew.dispose();
    u.crew = null;
    if (j.confirmed && !u.funeral) {
      // Only the medical team can request the second vehicle.
      this.handover(j);
      return;
    }
    this.service.announce(j.p,u.funeral ? 'Pohřební služba odváží zesnulého' : 'Převoz do nemocnice');
    this.service._homeward(u);
  }

  reset() {
    for (const j of this.jobs) this.finish(j);
    for (const team of this.departing) team.crew.dispose();
    this.departing.clear();
    this.delay = 0;
  }
}
