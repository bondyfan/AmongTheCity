// One writer per patient, the same client that owns their HP. A call is a
// request for one specific fall. Only the resulting state can spawn a crew.
import { nowMs } from './worldclock.js';
import { regionId } from './regions.js';
import { SERVER_URL } from '../server-config.js';
import { RoomAmbulances, approachLine, readLine } from './room-ambulance.js';

// Subtracting fractional map coordinates can put an exact 10 m step a few
// ulps above 10. Allow one nanometre for floating-point roundoff.
const CALL_RANGE=10+1e-9;
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
const point=p=>p && Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z);
const at=p=>({x:p.pos.x,y:p.y,z:p.pos.z,h:p.heading});
const validId=id=>typeof id==='string' && /^[a-z0-9-]{8,48}$/.test(id);

export function witness(peds,p) {
  for (const q of peds.peds) {
    if (q.state!=='walk' || q.dead || !(q.hp>0) || q.carried || q.rescueCase ||
        q.pose===2 || q.mesh?.visible===false || Math.abs(q.x-p.x)>CALL_RANGE || Math.abs(q.z-p.z)>CALL_RANGE) continue;
    const y=(q.gy ?? peds.groundAt(q.x,q.z))+(q.y ?? 0);
    if (distance(p,{x:q.x,y,z:q.z})<=CALL_RANGE) return q;
  }
}

function validCall(a,now) {
  return Number.isSafeInteger(a.called) && a.called<=now+2000 &&
    Number.isSafeInteger(a.eta) && a.eta-a.called>=30000 && a.eta-a.called<=70000 &&
    typeof a.by==='string' && a.by.length<=64;
}

export class RoomAid {
  constructor({net,player,vitals,service,hospital,revive,send,show,clock=nowMs,random=Math.random}) {
    Object.assign(this,{net,player,vitals,service,hospital,revive,send,show,clock,random});
    this.units=new RoomAmbulances(service);
    this.key=['atc-aid-v1',SERVER_URL,net.net.code,regionId(),net.uid].join('|');
    this.mine=null;
    this.retry=0;
  }

  // Local reconnects keep the original deadline. A different character,
  // server or map never inherits this record. Offline storage is optional.
  save() {
    if (this.replaced) return;
    try {
      const owner=JSON.parse(localStorage.getItem(this.key))?.joined;
      if (owner>this.net.net.joined) return;
      if (this.mine) localStorage.setItem(this.key,JSON.stringify({
        joined:this.net.net.joined,time:this.clock(),p:at(this.player),aid:this.mine,
      }));
      else localStorage.removeItem(this.key);
    } catch {}
  }

  resume() {
    let saved;
    try { saved=JSON.parse(localStorage.getItem(this.key)); } catch {}
    if (!saved) return;
    const {p,aid,time}=saved, now=this.clock();
    if (!point(p) || !Number.isFinite(p.h) || !validId(aid?.id) ||
        !Number.isFinite(time) || time>now+2000 || now-time>900000 ||
        (aid.eta!=null && (!validCall(aid,now) || !readLine(aid.line,p)))) return;
    this.mine=aid;
    Object.assign(this.player.pos,{x:p.x,z:p.z});
    this.player.y=p.y;
    this.player.heading=p.h;
    this.vitals.damage(400,'zranění');
  }

  down() {
    this.mine ??= {id:crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint32Array(3))).join('-')};
    this.witnessAt=this.clock();
    this.save();
  }

  dispatch(by) {
    const a=this.mine;
    if (this.detached || !a || a.eta || !this.vitals.down()) return false;
    const called=Math.ceil(this.clock());
    const eta=called+30000+Math.floor(this.random()*40001);
    const line=approachLine(this.service,at(this.player));
    this.mine={id:a.id,called,eta,by,line};
    this.save();
    return true;
  }

  receive(ev) {
    const r=this.net.remotes.get(ev.from), s=r?.state;
    if (!this.mine || this.mine.id!==ev.id || this.mine.eta || !point(s) || s.down || s.aid ||
        performance.now()-r.lastSeen>1500 || distance(at(this.player),s)>CALL_RANGE) return false;
    return this.dispatch(r.name || 'Hráč');
  }

  nearest(p) {
    let best=null, dist=Infinity;
    for (const r of this.net.remotes.values()) {
      const s=r.state;
      if (!s?.down || !validId(s.aid?.id) || !point(s)) continue;
      const d=distance(p,s);
      if (d>CALL_RANGE || (best && !best.state.aid.eta && s.aid.eta)) continue;
      if (d<dist || (best?.state.aid.eta && !s.aid.eta)) { best=r; dist=d; }
    }
    return best;
  }

  press() {
    if (this.vitals.down()) {
      if (this.mine) this.finish(true);
      return true;
    }
    if (this.detached) return false;
    const r=this.nearest(at(this.player));
    if (!r) return false;
    const a=r.state.aid, now=this.clock();
    if (!a.eta && (a.id!==this.pending || now>=this.retry)) {
      this.pending=a.id;
      this.retry=now+1200;
      this.send(r.uid,a.id);
    }
    return true;
  }

  finish(toHospital) {
    if (!this.mine) return;
    this.mine=null;
    this.save();
    this.units.drop(this.net.uid);
    this.show(null);
    if (this.vitals.down()) {
      if (toHospital) this.hospital();
      else this.revive();
    }
  }

  tick(dt) {
    if (this.mine && !this.vitals.down()) this.finish(false);
    if (this.detached) {
      this.show(this.mine ? {mine:true,offline:true,remaining:null} : null);
      return;
    }
    if (!this.mine && !this.net.remotes.size && !this.units.active.size) {
      this.show(null);
      return;
    }
    const now=this.clock(), p=at(this.player), uid=this.net.uid;
    if (this.mine && !this.mine.eta && now>=this.witnessAt) {
      this.witnessAt=now+200;
      if (witness(this.service.peds,p)) this.dispatch('Kolemjdoucí');
    }
    for (const id of this.units.active.keys()) {
      if (id===uid) continue;
      const s=this.net.remotes.get(id)?.state;
      if (!s?.down || !s.aid?.eta || !validCall(s.aid,now) || !point(s) || distance(p,s)>420) this.units.drop(id);
    }
    for (const r of this.net.remotes.values()) {
      const s=r.state, a=s?.aid;
      if (!s?.down || !a?.eta || !validId(a.id) || !validCall(a,now) || !point(s) ||
          !Number.isFinite(s.h) || distance(p,s)>420) continue;
      this.units.draw(r.uid,s,a,now,dt);
    }
    if (this.mine?.eta && this.units.draw(uid,p,this.mine,now,dt)==='done') {
      this.finish(false);
      return;
    }
    const r=this.mine ? null : this.nearest(p);
    const a=this.mine ?? r?.state.aid;
    if (!a) { this.show(null); return; }
    const response=this.units.active.get(r?.uid ?? uid);
    const phase=response?.unit?.crew?.phase;
    const eta=response?.eta ?? a.eta;
    const remaining=eta ? Math.max(0,Math.ceil((eta-now)/1000+(response?.delay ?? 0))) : null;
    this.show({mine:!!this.mine,name:r?.name,by:a.by,remaining,phase,
      calling:a.id===this.pending && now<this.retry,meters:r && distance(p,r.state)});
  }

  leave(replaced=false) {
    if (this.detached) return;
    this.replaced=replaced;
    this.detached=true;
    if (this.mine) this.save();
    this.units.clear();
    this.show(null);
  }
}
