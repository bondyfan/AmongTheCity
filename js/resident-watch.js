import { Vector3 } from 'three';
import { local } from './panel-plan.js';
import { roomUse } from './room-detail/scope.js';
import { roomAt } from './resident-life.js';
import { visitAccess } from './premium/visits/guest.js';
import { traceModels } from './interior-ray.js';
import { PLAYER_SCALE } from './config.js';
import { toast } from './toasts.js';
import { speakAt } from './audio.js';
import { voiceOf } from './chatter.js';
import { clipId } from './chatterlines.js';

function inUnit(u,v,r) {
  return r.u0<u && r.u1>u && r.v0<v && r.v1>v;
}

// The visual visit starts on the pavement, often metres before entry.
// Authorisation belongs to an address and, for apartments, one unit only.
export function residentAccess(sim,player,dt) {
  const {house:h,rooms}=sim.visit, m=h?.m ?? rooms?.model;
  if (!player || !m || m.quiet || m.damaged || !m.interiorBuilt || h?.ride) return;
  const {pos,y}=player,p=m.plan,fi=h?h.fi:rooms.fi,level=p.floors[fi];
  if (!level || y<level.y-.54 || y>=level.y+1.55 || sim.modelAt(pos.x,pos.z)!==m) return;
  const use=h?'flats':roomUse(p,fi,m.f);
  if (!['house','office','flats'].includes(use)) return;
  const {u,v}=local(p.fr,pos.x,pos.z);
  const unit=h?.floor.units.find(r=>inUnit(u,v,r) && (v-r.door.v)*r.side>.12);
  const room=h?null:roomAt(p,fi,pos);
  const flat=h?unit?.door.id:room?.flat;
  const invite=h?.invitation;
  if (invite) {
    if (invite.door.fi!==fi || h.read(invite.door).hp<100 ||
        (!invite.entered && ((invite.remaining-=dt)<=0 || !h.read(invite.door).open)) ||
        (invite.entered && unit?.door!==invite.door)) h.invitation=null;
    else if (unit?.door===invite.door) invite.entered=true;
  }
  if (use==='flats' && !flat) return;
  if (use==='office' && (room?.kind!=='office' || room.reception ||
      level.entryPath && inUnit(u,v,level.entryPath))) return;
  const home=player.home;
  const own=use!=='office' && home && home.buildingId===p.id &&
    (use==='house' || home.fi===fi && home.flat===flat);
  const key=p.id+'/'+(flat?fi+'/'+flat:use);
  const guest=h?.invitation?.entered || visitAccess(player,p.id,use,fi,flat);
  const access=own?'home':guest?'guest':'intrusion';
  return {m,fi,flat,unit,room,use,access,key};
}

const eyes=new Vector3();
function visible(o,player,moved) {
  const {x,z}=player.pos;
  const dx=x-o.x,dz=z-o.z,r=Math.hypot(dx,dz);
  if (r>10) return;
  const heading=o.seat?.heading ?? o.heading;
  const facing=-(dx*Math.sin(heading)+dz*Math.cos(heading));
  // A footstep can draw a glance behind the chair. A stationary, distant
  // visitor outside the field of view does not cause a turn or a report.
  if (!o.attention && facing<.14*r && r>(moved?5:1.55)) return;
  const cit=o.cit;
  if (cit?.eye) cit.parts.head.localToWorld(eyes.set(0,cit.eye.y,cit.eye.z));
  else eyes.set(o.x,o.mesh.position.y+((cit?.headTop??1.73)-.14)*PLAYER_SCALE,o.z);
  const vx=x-eyes.x,vy=player.y+1.37-eyes.y,vz=z-eyes.z,d=Math.hypot(vx,vy,vz);
  if (d>.02 && traceModels([o.model],eyes,{x:vx/d,y:vy/d,z:vz/d},d-.01)) return;
  return r;
}

function say(o,text,chatter,warning=false) {
  o.cit?.talk?.(1.75);
  toast('„'+text+'“',{kind:'warn',ms:2200,sub:o.unit?.door.name ??
    (o.model.plan.use==='office'?'Kancelář':'Obyvatel domu')});
  if (warning && chatter?.enabled && chatter.voiceOn) {
    const v=voiceOf(o.model.plan.id,o.cit.arch.key);
    speakAt('v/'+clipId('player_near_volam_policii',v.cast),o.x,o.z,{vol:chatter.volume,rate:v.pitch});
  }
}

function eligible(o,zone) {
  if (o.model!==zone.m || o.fi!==zone.fi || o.dead || o.flee || o.hang ||
      o.hp<=0 || !o.mesh.visible || o.state!=='walk') return false;
  if (zone.unit) return o.unit===zone.unit;
  if (zone.use==='flats') return o.flat===zone.flat;
  return true;
}

export class ResidentWatch {
  constructor(random=Math.random,speak=say) {
    this.random=random;
    this.speak=speak;
    this.cooldowns=new Map();
    this.time=0;
    this.elapsed=0;
  }
  clear() {
    if (this.actor) this.actor.attention=null;
    this.actor=null;
    this.seen=0;
  }
  step(sim,dt,player,law,chatter) {
    this.time+=dt;
    this.elapsed+=dt;
    if (this.elapsed<.1) return;
    const step=this.elapsed;
    this.elapsed=0;
    if (this.caller && !law?.calls.some(c=>c.kind==='vniknuti' && c.callers.includes(this.caller))) {
      this.caller.calling=false;
      this.caller=null;
    }
    const zone=residentAccess(sim,player,step);
    const moved=player && (Math.abs(player.speed)>.22 ||
      Math.hypot(player.pos.x-this.x,player.pos.z-this.z)>.034);
    this.x=player?.pos.x; this.z=player?.pos.z;
    if (this.key!==zone?.key || this.access!==zone?.access) {
      this.clear();
      this.access=zone?.access;
      this.key=zone?.key;
      this.stage=0;
      this.chance=null;
      for (const [k,end] of this.cooldowns) if (end<=this.time) this.cooldowns.delete(k);
    }
    if (this.access!=='intrusion') return;
    let actor,nearest=Infinity;
    for (const o of sim.occupants) {
      if (!eligible(o,zone)) continue;
      const d=visible(o,player,moved || o===this.actor);
      if (d==null) continue;
      if (o===this.actor) { actor=o; break; }
      if (d<nearest) { actor=o; nearest=d; }
    }
    if (actor!==this.actor) this.clear();
    if (!actor) return;
    this.actor=actor;
    this.seen+=step;
    if (this.seen<.26) return;
    actor.attention={x:this.x,z:this.z};
    if (this.cooldowns.has(this.key) || this.stage===3) return;
    if (this.stage===0 && this.seen>=.85) {
      this.stage=1;
      this.chance=this.random();
      const challenge=zone.use==='office'?'Sem smí jen zaměstnanci. Odejděte, prosím!':
        actor.seat?.activity==='bath'?'Okamžitě vypadněte z koupelny!':
        zone.use==='house' && this.chance<.5?'Běžte pryč z mého domu!':'Co tady děláš?';
      this.speak(actor,challenge,chatter);
    } else if (this.stage===1 && this.seen>=3.3) {
      this.stage=2;
      if (law) this.speak(actor,'Ještě krok a volám policii.',chatter,true);
      else this.speak(actor,'Říkám vám, běžte pryč!',chatter);
    } else if (this.stage===2 && this.seen>=5.9) {
      // One draw for the entire visit. Hesitant witnesses take longer.
      if (this.chance>=.86 && this.seen<10) return;
      this.stage=3;
      if (this.chance<.98 && law && !law.calls.some(c=>c.kind==='vniknuti') &&
          law.report('vniknuti',this.x,this.z,actor)==='call') {
        this.cooldowns.set(this.key,this.time+55);
        this.caller=actor;
        actor.calling=true;
      }
    }
  }
}

export function residentVisit(sim,dt,player,law,chatter) {
  (sim.residentWatch??=new ResidentWatch()).step(sim,dt,player,law,chatter);
}
