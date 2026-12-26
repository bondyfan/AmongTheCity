import { venueActor } from './npc-impact.js';
import { watchMedic } from './rescue-alert.js';
import { footPath } from './rescue-walk.js';
import { makeCitizen } from './citizen.js';
import { PLAYER_SCALE } from './config.js';
import { laneSide } from './regions.js';
import { setDoor, setDriver } from './cardoor.js';
import { cargoDoors, makeLitter } from './rescue-kit.js';
import { emergencyCare } from './rescue-care.js';
import { carePose, palms } from './rescue-pose.js';
import { warmRescue, stopVoice } from './rescue-voices.js';

const clamp = t => Math.max(0, Math.min(1,t));
const ease = t => clamp(t)**2 * (3 - 2*clamp(t));
const mix = (a,b,t) => a+(b-a)*t;
const delta = (a,b) => Math.atan2(Math.sin(b-a), Math.cos(b-a));
const distance = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);
const needsCPR = u => !u.playerAid && (u.job.p.dead || (u.job.cpr?.revived && !u.job.cpr.done));

function offset(p, side, back) {
  const c = Math.cos(p.heading), s = Math.sin(p.heading);
  return {x:p.x + c*side + s*back, z:p.z - s*side + c*back, heading:p.heading};
}

function walk(actor, dest, dt, speed, ground, face) {
  const d = distance(actor,dest), step = Math.min(d, speed*dt);
  const a = d > .05 ? Math.atan2(actor.x-dest.x,actor.z-dest.z) : face ?? dest.heading;
  actor.heading += delta(actor.heading,a)*Math.min(1,dt*11);
  if (d > .001) {
    actor.x += (dest.x-actor.x)*step/d;
    actor.z += (dest.z-actor.z)*step/d;
  }
  actor.stride += step*1.6;
  const b = actor.body, v = d > .05 ? speed : 0;
  b.group.position.set(actor.x,ground(actor.x,actor.z),actor.z);
  b.group.rotation.y = actor.heading;
  b.walk(actor.stride,Math.min(1,v/1.4),v > 2.8 ? .65 : 0,v);
  return d < .09;
}

function attend(actor, k, pulse) {
  const b = actor.body, j = b.parts;
  b.standPose();
  const hip = j.legR.position.y;
  j.body.position.y = -hip * (.46 + pulse*.052)*k;
  j.legL.rotation.x = 1.53*k;
  j.kneeL.rotation.x = -1.6*k;
  j.legR.rotation.x = .18*k;
  j.kneeR.rotation.x = -1.75*k;
  j.torso.rotation.x = -(.87+pulse*.15)*k;
  j.head.rotation.x = -.3*k;
  for (const sign of [-1,1]) {
    const arm = sign<0 ? j.armL : j.armR;
    arm.rotation.set(1.03*k,0,-sign*.17*k);
    (sign<0 ? j.elbowL : j.elbowR).rotation.x = (.26-.2*pulse)*k;
  }
}

function grip(actor, sign) {
  const j = actor.body.parts;
  j.armL.rotation.set(.28,0,-sign*.36);
  j.armR.rotation.set(.28,0,-sign*.36);
  j.elbowR.rotation.x = j.elbowL.rotation.x = .37;
}

export class RescueCrew {
  constructor(service,u) {
    this.service = service;
    this.u = u;
    this.p = u.job.p;
    this.p.cit?.setLod?.('near');
    this.van = u.car;
    this.funeral = u.funeral;
    if (!u.playerAid && !u.funeral && this.p.dead) warmRescue();
    this.ground = (x,z) => service.peds.groundAt(x,z);
    this.doors = cargoDoors(this.van, u.funeral);
    this.doors.set(0);
    this.bed = makeLitter(u.funeral);
    this.bed.visible = false;
    service.scene.add(this.bed);
    this.actors = [-1,1].map((sign,i) => {
      const body = makeCitizen({ archetype:i ? 'f30' : 'm30', seed:325+i, indoors:true,
        ...(u.funeral ? {avatar:i ? 'bm02' : 'bm01'} : {role:'medic'}) },{faceDetail:true});
      body.group.scale.setScalar(PLAYER_SCALE);
      body.group.visible = false;
      service.scene.add(body.group);
      const person = venueActor(service.scene,body);
      if (!u.funeral) watchMedic(service,person);
      const side = sign*laneSide();
      return { ...offset(this.van,side*.54,-.54), body, stride:0, side };
    });
    this.go('exit');
  }

  go(phase, message) {
    if (this.phase==='aid') {
      stopVoice(this);
      if (this.examCPR) palms(this.actors[0],0);
      if (this.actors[1].phone) this.actors[1].phone.visible = false;
    }
    this.phase = phase;
    for (const actor of this.actors) actor.route = null;
    this.time = 0;
    if (message && !this.u.playerAid) this.service.announce(this.p,message);
  }

  approach(a, dest, dt, speed, face) {
    if (!a.route || distance(a.route.at(-1),dest)>.42) a.route = footPath(this.service,a,dest);
    const last = a.route.length===1;
    if (!walk(a,last ? dest : a.route[0],dt,speed,this.ground,face)) return false;
    if (last) return true;
    a.route.shift();
    return false;
  }

  cab(dt, entering) {
    const t = entering ? 2-this.time : this.time;
    const seat = t < 1 ? 0 : 1;
    const f = t-seat;
    setDoor(this.van,seat,clamp(Math.min(f,1-f)*4));
    for (let i=0; i<2; i++) {
      const a = this.actors[i], k = ease((t-i-.21)/.57);
      if (i===0 && (k>0) !== !!this.empty) {
        this.empty = k>0;
        setDriver(this.van,this.empty ? null : undefined);
      }
      a.body.group.visible = k>0;
      const at = offset(this.van,a.side*(.54+1.06*k),-.54);
      a.x = at.x; a.z = at.z;
      a.heading = at.heading-a.side*k*1.4;
      a.body.group.rotation.y = a.heading;
      a.body.group.position.set(a.x,mix(this.van.y,this.ground(a.x,a.z),k),a.z);
      a.body.sitPose(1-k);
      if (k===1) a.body.standPose();
    }
    if (this.time<2) return false;
    setDoor(this.van,seat,0);
    return true;
  }

  // Lift from the two ends. Keep the centre clear while the litter slides
  // under the body, then round the corners to take the side handles.
  reachLitter(dt,t,returning) {
    for (let i=0;i<2;i++) {
      const actor = this.actors[i], side = i ? 1 : -1;
      const back = side*1.22;
      const face = this.site.heading + (i ? 0 : Math.PI);
      if (returning) {
        const at = offset(this.site,side*.59,t<1.46 ? back : 0);
        if (t>.89) walk(actor,at,dt,1.93,this.ground,this.site.heading);
        if (t<=.89) attend(actor,1-ease(t/.79),0);
        else grip(actor,side);
      } else {
        const at = offset(this.site,t<.64 ? 1.04+side*.59 : 0,back);
        walk(actor,at,dt,2.25,this.ground,face);
        if (t>1.45) {
          const lift = ease((t-2)/.4)*(1-ease((t-3.63)/.54));
          attend(actor,ease((t-1.45)/.56)*(1-.32*lift),0);
          const j = actor.body.parts;
          j.armL.rotation.x += .86*lift;
          j.armR.rotation.x += .86*lift;
        }
      }
    }
  }

  // Set a lying citizen directly over the mattress. Carry the original mesh,
  // including its clothes and pose, until the rear doors shut.
  patient(x,y,z,heading) {
    const p = this.p;
    p.x = x; p.z = z; p.heading = heading;
    p.cit?.releaseFall?.();
    const b = p.cit, dur = b?.actDur?.('hitBack');
    if (dur) {
      b.act('hitBack',dur,1,'full',.08,true);
      p.mesh.rotation.set(0,heading,0);
      p.mesh.position.set(x,y,z);
    } else {
      p.mesh.rotation.set(Math.PI/2,heading,0,'YXZ');
      p.mesh.position.set(x-.77*Math.sin(heading),y+.15,z-.77*Math.cos(heading));
    }
  }

  litter(x,y,z,heading,loaded) {
    this.bed.visible = true;
    this.bed.position.set(x,y,z);
    this.bed.rotation.y = heading;
    if (loaded) this.patient(x,y+.045,z,heading);
  }

  move(dt,loaded) {
    const to = this.path[this.index], r = this.rig, d = distance(r,to);
    const speed = loaded ? 1.46 : 2.05;
    const k = d>.001 ? Math.min(1,speed*dt/d) : 1;
    r.x = mix(r.x,to.x,k); r.z = mix(r.z,to.z,k);
    const terminal = this.index===this.path.length-1;
    const yaw = d>1.3 || !terminal ? Math.atan2(r.x-to.x,r.z-to.z) : to.heading;
    r.heading += delta(r.heading,yaw)*Math.min(1,dt*3);
    const y = this.ground(r.x,r.z)+.68;
    this.litter(r.x,y,r.z,r.heading,loaded);
    let ready = d < .04 && (!terminal || Math.abs(delta(r.heading,to.heading))<.05);
    for (let i=0;i<2;i++) {
      const sign = i ? 1 : -1;
      const a = this.actors[i];
      const there = walk(a,offset(r,sign*.59,0),dt,speed+1.35,this.ground,r.heading);
      grip(a,sign);
      ready = ready && (there || !terminal);
    }
    if (ready) this.index++;
    return this.index===this.path.length;
  }

  update(dt) {
    this.time += dt;
    const p = this.p, v = this.van, t = this.time, [a,b] = this.actors;
    const lid = this.bed.userData.lid;
    switch (this.phase) {
      case 'exit':
        if (this.cab(dt,false)) this.go(this.funeral ? 'fetch' : 'approach');
        break;
      case 'approach': {
        const cpr = needsCPR(this.u);
        if (cpr && Number.isFinite(p.lyingHeading)) p.heading = p.lyingHeading;
        const first = this.approach(a,offset(p,cpr ? -.48 : -.64,cpr ? .32 : .24),dt,3.3,p.heading-Math.PI/2);
        const second = this.approach(b,offset(p,cpr ? .51 : .71,cpr ? .7 : .12),dt,3.15,p.heading+Math.PI/2);
        if (first && second && p.state !== 'rag' && !(cpr && p.state==='ko')) {
          this.examCPR = cpr;
          if (cpr) warmRescue();
          this.go('examine','Záchranáři vyšetřují zraněného');
        }
        break;
      }
      case 'examine':
      case 'aid': {
        if (p.state === 'rag' || distance(a,p)>1.45) { this.go('approach'); break; }
        const helping = this.phase==='aid';
        const cpr = needsCPR(this.u);
        if (cpr && !this.examCPR) { this.go('approach'); break; }
        // Finish turning before leaning over the patient.
        for (const actor of this.actors) {
          const aim = cpr ? p.heading+(actor===a ? -1 : 1)*Math.PI/2
            : Math.atan2(actor.x-p.x,actor.z-p.z);
          actor.heading += delta(actor.heading,aim)*Math.min(1,dt*9);
          actor.body.group.rotation.y = actor.heading;
        }
        if (cpr) {
          if (helping) emergencyCare(this,dt);
          else carePose(this,null,0,29);
        } else {
          attend(a,helping ? 1 : ease(t*1.8),helping ? .5-.5*Math.cos(t*10.4) : .15);
          attend(b,helping ? 1 : ease((t-.3)*2),.12*Math.sin(t*3));
        }
        if (!helping && t>2.6) this.go('aid','Záchranáři poskytují první pomoc');
        if (!cpr && helping && t>5.4) {
          if (this.u.playerAid) return true;
          this.go('fetch','Pacient stabilizován. Připravují nosítka.');
        }
        break;
      }
      case 'fetch': {
        if (!this.funeral && p.dead) { this.go('approach'); break; }
        let here = true;
        for (const actor of this.actors) {
          const side = actor.side;
          if (!actor.pastCab) {
            actor.pastCab = this.approach(actor,offset(v,side*1.66,1.8),dt,2.4);
            here = false;
          } else if (!walk(actor,offset(v,side*.62,3.98),dt,2.4,this.ground,v.heading)) here = false;
        }
        if (here) {
          for (const actor of this.actors) actor.pastCab = false;
          this.go('unload');
        }
        break;
      }
      case 'unload':
      case 'load': {
        const loading = this.phase==='load', f = loading ? 3.1-t : t;
        this.doors.set(ease(f/.71));
        const k = ease((f-.72)/2.35), pos = offset(v,0,1.18+2.8*k);
        this.litter(pos.x,mix(v.y+.72,this.ground(pos.x,pos.z)+.68,k),pos.z,v.heading,loading);
        a.body.parts.torso.rotation.x = b.body.parts.torso.rotation.x = -.35*Math.sin(k*Math.PI);
        if (t<3.1) break;
        if (loading) {
          p.mesh.visible = false;
          this.bed.visible = false;
          this.u.job.loaded = true;
          this.go('return');
        } else {
          this.site = {x:p.x,z:p.z,heading:p.heading};
          const target = offset(p,1.04,0);
          const rear = offset(v,0,3.98);
          this.path = [rear,...footPath(this.service,rear,target,.91)];
          this.rig = {...this.path[0]};
          this.index = 0;
          this.go('bring');
        }
        break;
      }
      case 'bring':
        if (this.move(dt,false)) this.go('lift');
        break;
      case 'lift': {
        if (!p.carried) {
          if (p.state==='rag' || distance(p,this.site)>.95 || p.dead !== this.funeral) {
            this.bed.visible = false;
            this.doors.set(0);
            this.go(this.funeral ? 'fetch' : 'approach');
            break;
          }
          p.carried = true;
        }
        const k = ease((t-2.46)/1.26);
        const y = this.ground(this.site.x,this.site.z);
        const h = .68-.49*ease(t/.72);
        const pos = offset(this.site,1.04*(1-k),0);
        this.litter(pos.x,y+h,pos.z,pos.heading,false);
        if (lid) lid.rotation.z = -1.68*ease((t-.88)/.75);
        this.reachLitter(dt,t,false);
        const lift = .24*ease((t-1.97)/.48)
          + (lid ? .36 : .1)*ease((t-1.97)/.48)*(1-ease((t-3.63)/.54));
        this.patient(this.site.x,y+lift,this.site.z,this.site.heading);
        if (t>4.22) this.go('secure');
        break;
      }
      case 'secure': {
        const k = ease((t-2.08)/.95);
        if (lid) lid.rotation.z = -1.68*(1-ease(t/.86));
        const r = this.rig;
        r.x = p.x; r.z = p.z;
        this.litter(r.x,this.ground(r.x,r.z)+.19+.49*k,r.z,r.heading,true);
        this.reachLitter(dt,t,true);
        if (t>3.1) {
          this.path.reverse();
          this.index = 1;
          this.go('carry');
        }
        break;
      }
      case 'carry':
        if (this.move(dt,true)) this.go('load');
        break;
      case 'return': {
        let ready = true;
        for (const actor of this.actors) {
          if (this.u.job.loaded && !actor.around) {
            actor.around = walk(actor,offset(v,actor.side*1.65,2.85),dt,2,this.ground);
            ready = false;
          } else if (!this.approach(actor,offset(v,actor.side*1.6,-.54),dt,2.25)) ready = false;
        }
        if (ready) this.go('board');
        break;
      }
      case 'board':
        return this.cab(dt,true);
    }
    return false;
  }

  releaseEquipment() {
    stopVoice(this);
    this.p.cit?.setLod?.(null);
    this.bed.removeFromParent();
    this.doors.remove();
    if (this.van._door && !this.u.boarding) setDoor(this.van,0,0);
  }

  // The retreat owns the survivor and the original falling body from here on.
  abandon() {
    this.go('startle');
    this.releaseEquipment();
    if (!this.u.boarding && this.van.rescue) setDriver(this.van,null);
    this.p = {};
  }

  dispose() {
    this.releaseEquipment();
    for (const actor of this.actors) actor.body.dispose();
    if (!this.u.boarding) setDriver(this.van,undefined);
  }
}
