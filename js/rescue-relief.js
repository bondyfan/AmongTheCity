import { setDriver } from './cardoor.js';
import { cargoDoors } from './rescue-kit.js';
import { footPath } from './rescue-walk.js';

const noDoors = { set() {}, remove() {} };
const distance = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);
function offset(p,side,back) {
  const c=Math.cos(p.heading), s=Math.sin(p.heading);
  return {x:p.x+c*side+s*back, z:p.z-s*side+c*back, heading:p.heading};
}

// Keep the *same* people, animation clock, litter and patient. Neither the
// player's car nor the reusable fleet record belongs to this scene any more.
export class FootCrew {
  constructor(u) {
    const c = this.crew = u.crew;
    const {x,y,z,heading} = u.car;
    c.doors.remove();
    c.doors = noDoors;
    c.van = {x,y,z,heading};
    c.u = {job:u.job, funeral:u.funeral};
    u.crew = null;
    this.elapsed = 0;
    for (const a of c.actors) {
      a.route = null;
      a.pastCab = a.around = false;
    }
    // Reverse a partial entry at the original door, never at the player's
    // moving door. A completed entry has already left the scene.
    if (c.phase==='board') this.exitTime = 2-c.time;
    if (c.phase==='unload' && !c.bed.visible) c.go('fetch');
    if (u.job.loaded || c.phase==='load') {
      u.job.loaded = false;
      c.p.mesh.visible = c.bed.visible = true;
      this.pull = c.bed.position.clone();
      this.rear = offset(c.van,0,3.98);
      this.pullTime = 0;
      c.go('carry');
    }
  }

  // Finish care, including the phone call, even if the fleet is full.
  // Only fetch and carry actually need a new destination.
  step(dt) {
    const c = this.crew;
    this.elapsed += dt;
    if (this.exitTime != null) {
      c.time = this.exitTime += dt;
      if (c.cab(dt,false)) {
        this.exitTime = null;
        if (c.phase==='board') c.go('return');
      }
      return;
    }
    if (c.phase==='return') return 'handover';
    if (c.phase==='fetch' && (c.funeral || !c.p.dead)) {
      for (const a of c.actors) {
        const target = offset(c.p,a.side*1.12,.28);
        const face = Math.atan2(a.x-c.p.x,a.z-c.p.z);
        c.approach(a,target,dt,2.1,face);
        a.body.parts.head.rotation.y = .32*Math.sin(this.elapsed*1.8+a.side);
      }
      return 'ready';
    }
    if (c.phase!=='carry') {
      c.update(dt);
      return;
    }
    if (this.pull) {
      // The van leaves during a slide or just after loading. Draw the
      // original bed back to the handles without snapping it to the kerb.
      const r = this.rear;
      let here = true;
      for (const a of c.actors) {
        if (!c.approach(a,offset(r,a.side*.59,0),dt,2.4,r.heading)) here = false;
      }
      if (!here) return;
      this.pullTime += dt;
      const k = Math.min(1,this.pullTime*1.5/Math.max(.01,distance(this.pull,r)));
      const pos = c.bed.position.copy(this.pull);
      pos.x += (r.x-pos.x)*k;
      pos.z += (r.z-pos.z)*k;
      pos.y += (c.ground(r.x,r.z)+.68-pos.y)*k;
      c.litter(pos.x,pos.y,pos.z,r.heading,true);
      if (k<1) return;
      c.rig = {...r};
      this.pull = null;
    }
    // Hold the litter where it was when the van left. Keep the existing
    // grip pose and let anyone still rounding a corner reach their handle.
    if (!this.hold) {
      this.hold = {...c.rig};
      c.path = [this.hold];
    }
    c.index = 0;
    c.move(dt,true);
    return 'ready';
  }

  attach(u) {
    const c = u.crew = this.crew;
    c.u = u;
    c.van = u.car;
    c.doors = cargoDoors(u.car,c.funeral);
    c.empty = true;
    setDriver(u.car,null);
    c.go(c.phase);
    const carrying = c.phase==='carry';
    c.doors.set(carrying ? 1 : 0);
    if (carrying) {
      c.path = footPath(c.service,c.rig,offset(u.car,0,3.98),.91);
      c.index = 0;
    }
  }

  // All approaches failed. Lower the patient before releasing the ticket,
  // then slide the empty bed clear so the pair can walk away with it.
  setDown(dt) {
    const c = this.crew, p = c.p, y = c.ground(p.x,p.z);
    this.start ??= p.mesh.position.clone();
    const t = this.lowering = (this.lowering ?? 0)+dt;
    const ramp = from => Math.min(1,Math.max(0,(t-from)/.85));
    const slide = ramp(.85), down = ramp(0)-ramp(1.7);
    const lid = c.bed.userData.lid;
    if (lid) lid.rotation.z = -1.68*down;
    const r = c.rig = offset(this.hold,1.14*slide,0);
    c.litter(r.x,y+.68-.49*down,r.z,r.heading,false);
    const lie = p.state==='down' && p.cit?.actDur?.('hitBack') ? 0 : p.lieY || 0;
    p.mesh.position.set(p.x,y+lie,p.z).lerp(this.start,1-.65*ramp(0)-.35*slide);
    for (const a of c.actors) {
      c.approach(a,offset(r,a.side*.59,0),dt,1.9,r.heading);
      a.body.parts.torso.rotation.x = -.52*down;
    }
    return t>=2.55;
  }

  // After handing over a death, the medics leave on foot. They must no
  // longer change the patient's LOD when the bearers are already at work.
  leave() {
    const c = this.crew;
    c.go('leave');
    c.p.cit?.setLod?.(null);
    c.p = {};
    c.u.job = null;
  }

  departing(dt,ctx) {
    const c = this.crew;
    const hidden = a => distance(a,ctx)>20 &&
      (c.service.peds._hidden?.(a.x,a.z,ctx.x,ctx.z) ?? distance(a,ctx)>150);
    if (c.actors.every(a=>hidden(a.body.group.position)) &&
        (!c.bed.visible || hidden(c.bed.position))) return true;
    const leader = c.actors.find(a=>!a.body.casualty.dead);
    if (!leader) return false;
    const carrying = c.bed.visible && c.rig && c.actors.every(a=>!a.body.casualty.dead);
    if (!this.goal) {
      const start = {x:leader.x,z:leader.z,heading:c.van.heading};
      this.goal = offset(start,0,-12);
      if (carrying) {
        c.path = footPath(c.service,c.rig,this.goal,.91);
        c.index = 0;
      }
    }
    if (carrying) {
      if (c.move(dt,false)) this.goal = null;
    } else {
      let reached = true;
      for (const a of c.actors) {
        if (a.body.casualty.dead) continue;
        const target = offset(this.goal,a===leader ? 0 : 1.15,0);
        if (!c.approach(a,target,dt,1.65)) reached = false;
      }
      if (reached) this.goal = null;
    }
    return false;
  }
}
