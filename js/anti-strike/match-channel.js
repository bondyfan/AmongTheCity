import { Round, validSnapshot } from './match-rules.js';

// Repeated field names would consume most of the relay budget at eight seats.
const fields=['x','z','yaw','pitch','speed','team','hp','progress','kills','slot','mag','reserve','reload','draw','kick','zoom'];
export function pack(state) {
  return {...state,players:state.players.map(p=>fields.map(k=>p[k]))};
}
function unpack(packet,count) {
  if(!Array.isArray(packet?.players) || packet.players.length!==count ||
     packet.players.some(row=>!Array.isArray(row)||row.length!==fields.length))return;
  return {...packet,players:packet.players.map(row=>Object.fromEntries(fields.map((k,i)=>[k,row[i]])))};
}

// Address each packet to a ticket holder. At eight seats the host sends at
// most 84 snapshots a second, leaving headroom for the city relay.
export class MatchChannel {
  constructor(net,session,now,apply,exit) {
    this.net=net;
    this.session=session;
    this.apply=apply;
    this.exit=exit;
    this.ids=[...session.players].sort();
    this.index=this.ids.indexOf(net.uid);
    this.joined=this.ids.map(uid=>net.remotes.get(uid)?.state?.joined);
    this.host=this.index===0 ? new Round(session,now) : null;
    this.next=this.seq=this.received=this.controlSeq=0;
    this.last=now;
  }
  send(i,kind,data) {
    this.net.net.sendEvent({type:'anti-match',id:this.session.id,kind,data},this.ids[i]);
  }
  leave() {
    for(let i=0;i<this.ids.length;i++) if (i!==this.index)this.send(i,'leave',null);
  }
  receive(ev,now) {
    if (ev?.id!==this.session.id || ev.type!=='anti-match'||(ev.rg??'cz')!=='cz') return;
    const i=this.ids.indexOf(ev.from);
    if(i<0 || i===this.index || this.net.remotes.get(ev.from)?.state?.joined!==this.joined[i]) return;
    if(ev.kind==='leave')return this.exit('Spoluhráč opustil arénu.');
    if(this.host) {
      if(ev.kind==='controls') this.host.input(i,ev.data,now);
    } else if (i===0 && ev.kind==='state') {
      const state=unpack(ev.data,this.ids.length);
      if(!validSnapshot(state,this.ids.length,this.received))return;
      this.last=now;
      this.received=ev.data.seq;
      this.apply(state,now);
    }
  }
  update(dt,now,controls) {
    if(!this.net.online || this.ids.some((uid,i)=>i!==this.index && (
        !this.net.remotes.has(uid) || this.net.remotes.get(uid).state?.joined!==this.joined[i])))
      return this.exit('Spoluhráč se odpojil.');
    const lost=this.host ? this.host.players.some(p=>p.i!==0 && now-p.last>9000) : now-this.last>9000;
    if(lost)return this.exit('Spojení s arénou bylo přerušeno.');
    if(!this.host && now<this.next && !controls.changed) return;
    const data={...controls,seq:++this.controlSeq};
    controls.pressed=controls.changed=controls.reload=false;
    if(!this.host) {
      this.next=now+50;
      this.send(0,'controls',data);
      return;
    }
    this.host.input(0,data,now);
    this.host.step(dt,now);
    if(now<this.next)return;
    const state=this.host.snapshot(++this.seq);
    const packet=pack(state);
    // Allow 65 KiB/s for snapshots, keeping 31 KiB/s for concurrent city
    // events. Include envelope overhead and the longest destination UID.
    const bytes=(JSON.stringify(packet).length+this.session.id.length+150)*(this.ids.length-1);
    this.next=now+Math.max(state.phase==='teams'?175:84,Math.ceil(bytes/66));
    for(let i=1;i<this.ids.length;i++)this.send(i,'state',packet);
    this.apply(state,now);
  }
}
