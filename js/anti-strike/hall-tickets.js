import { baseUid } from '../identity.js';
import { nowMs } from '../worldclock.js';
import { charge } from '../playrules.js';
import * as wallet from '../wallet.js';
import { HALL, TICKET, DRAWER_MS, deskAt, inLobby, stationAt } from './hall-site.js';
import { DREAM_MS, TIMEOUT, receiveParty, stepParty } from './hall-party.js';

export { DREAM_MS };
export const MODES={
  bomb:{name:'Demolice',detail:'Polož nálož na A nebo B, nebo ji jako policista zneškodni.'},
  elimination:{name:'Eliminace',detail:'Vyřaď soupeřův tým. Poslední tým ve hře vyhrává kolo.'},
};
export const MAPS=[{id:'dead-dust',number:'01',name:'Dead Dust',modes:['bomb','elimination']}];
const fresh=(at,now)=>Number.isFinite(at) && now-at<3200 && at-now<900;
const nonce=()=>globalThis.crypto.randomUUID();
const validUid=uid=>typeof uid==='string' && /^[a-zA-Z0-9_:-]{1,40}$/.test(uid) && !!baseUid(uid);
const validToken=x=>typeof x==='string' && /^[a-z0-9-]{8,48}$/i.test(x);
const active=(p,y)=>inLobby(p,y) && !p.veh && !p.down && !p.aid && !p.bike && !p.water && !p.boarding;

export class Tickets {
  constructor({net,player,bank=wallet,clock=nowMs,localClock=()=>performance.now(),token=nonce,
    onPrepare,onDream,onEnter,onCancel}) {
    Object.assign(this,{net,player,bank,clock,localClock,token,onPrepare,onDream,onEnter,onCancel});
    this.peers=new Map();
    this.map=MAPS[0];
    this.mode=this.map.modes[0];
    this.phase='desk';
  }

  get online(){return !!this.net?.online && validUid(this.net.uid) && Number.isFinite(this.net.net?.joined);}
  get price(){return charge(TICKET);}
  get affordable(){return this.bank.canPay(TICKET);}
  get paid(){return !!this.ticket;}
  get carried(){return this.paid && this.phase!=='paid';}
  get waiting(){return this.phase==='ready' || this.phase==='forming';}
  get used(){return this.waiting || this.phase==='dream';}
  get here(){
    const p=this.player;
    return active(p.pos,p.y) && !p.inCar && p.held==null && !p.ragdoll && !p.boarding && !p.bike;
  }
  get desk(){return deskAt(this.player.pos,this.player.y);}
  get station(){return stationAt(this.player.pos,this.player.y);}
  get progress(){return this.phase==='dream'?Math.max(0,Math.min(1,(this.clock()-this.start)/DREAM_MS)):0;}
  get drawer(){return this.phase==='paid'?Math.max(0,Math.min(1,(this.localClock()-this.bought)/DRAWER_MS)):0;}

  peer(uid) {
    if(!this.online || !validUid(uid) || baseUid(uid)===baseUid(this.net.uid))return;
    const r=this.net.remotes.get(uid),s=r?.state;
    if(s && Number.isFinite(s.joined) && fresh(r.lastSeen,this.localClock()) &&
       (s.rg??'cz')==='cz' && active(s,s.y))return r;
  }

  nearby() {
    const players=[];
    if(this.online)for(const [uid,r] of this.net.remotes) {
      if(this.peer(uid))players.push({uid,name:r.name || 'Spoluhráč',vote:this.peers.get(uid)});
    }
    return players;
  }

  choose(mode) {
    if(this.phase!=='desk' || !this.map.modes.includes(mode))return false;
    this.mode=mode;
    return true;
  }

  buy() {
    if(this.phase!=='desk' || this.receipt!=null || !this.here || !this.desk ||
       !this.nearby().length || !this.affordable)return false;
    const ticket=this.token(),cost=this.price, machine=this.desk;
    this.phase='pay';
    if(!this.bank.pay(TICKET,'Anti Strike')) {this.phase='desk';return false;}
    Object.assign(this,{cost,ticket,machine,phase:'paid',bought:this.localClock(),joined:this.net.net.joined,uid:this.net.uid});
    this.announce();
    return true;
  }

  take() {
    if(this.drawer<1 || !this.here || this.desk!==this.machine || !this.nearby().length)return false;
    this.phase='carry';
    this.taken=this.localClock();
    this.announce();
    return true;
  }

  get companion() {
    for(const [uid,v] of this.peers) {
      const s=this.peer(uid)?.state;
      if(s && s.joined===v.joined && v.carried && v.mode===this.mode && fresh(v.at,this.clock()) &&
         s.z<HALL.z+130)return true;
    }
    return false;
  }

  occupied(pad) {
    for(const [uid,v] of this.peers) {
      // Simultaneous claims use the same ordering as the admission roster.
      if(v.ready && v.pad===pad && (this.pad!==pad || uid<this.uid))return true;
    }
    return false;
  }

  ready() {
    if(this.phase!=='carry' || this.station==null || !this.here || !this.companion || this.occupied(this.station))return false;
    this.phase='ready';
    this.pad=this.station;
    this.activated=this.localClock();
    this.announce();
    return true;
  }

  send(to,kind,payload) {
    if(!this.online)return;
    try {
      this.net.net.sendEvent({type:'anti-hall',kind,at:Math.round(this.clock()),joined:this.net.net.joined,
        ticket:this.ticket,mode:this.mode,mapId:this.map.id,...payload},to);
    } catch { /* Revalidate on the next tick. A broken transport cannot block a local refund. */ }
  }

  announce() {
    const g=this.party;
    const transition=this.phase==='dream'?{id:g.id,start:this.start}
      :this.phase==='forming'?{id:g.id,prepared:g.prepared,loading:g.progress.get(this.uid)??0}:{};
    for(const {uid} of this.nearby())this.send(uid,'ticket',{carried:this.carried,ready:this.used,...transition});
    this.pulse=this.clock()+540;
  }

  group() {
    if(!this.paid || !this.online)return [];
    const ids=[this.net.uid];
    for(const [uid,v] of this.peers) {
      if(v.ready && v.mode===this.mode && this.peer(uid))ids.push(uid);
    }
    const seen=new Set(),group=[];
    for(const uid of ids.sort()) {
      if(seen.has(baseUid(uid)))continue;
      seen.add(baseUid(uid));
      group.push(uid);
      if(group.length===8)break;
    }
    return group;
  }

  seats(players){return players.map(uid=>uid===this.net.uid?this.ticket:this.peers.get(uid)?.ticket);}

  receive(ev) {
    const now=this.clock(),uid=ev?.from,r=this.peer(uid);
    if(!r || ev.type!=='anti-hall' || (ev.rg??'cz')!=='cz' || !fresh(ev.at,now) ||
       ev.joined!==r.state.joined || !validToken(ev.ticket) || ev.mapId!==this.map.id ||
       !this.map.modes.includes(ev.mode))return;
    const v=this.peers.get(uid);
    if(ev.kind==='ticket' && typeof ev.ready==='boolean' && typeof ev.carried==='boolean') {
      const pad=ev.ready?stationAt(r.state):null;
      if(ev.ready && (!ev.carried || pad==null) || v?.stamp>ev.at)return;
      this.peers.set(uid,{pad,ready:ev.ready,carried:ev.carried,mode:ev.mode,at:now,stamp:ev.at,ticket:ev.ticket,joined:ev.joined});
      const g=this.party;
      if(g && ev.id===g.id && this.phase==='forming')receiveParty(this,ev);
      if(g && ev.id===g.id && ev.ready && ev.start===this.start && this.phase==='dream' &&
         g.players.includes(uid) && this.validParty())g.seen.add(uid);
      return;
    }
    if(v?.ticket!==ev.ticket || v.joined!==ev.joined)return;
    if(ev.kind==='leave'){
      const timedOut=ev.timeout===true && this.phase==='forming' && ev.id===this.party.id &&
        this.party.players.includes(uid) && this.validParty();
      this.peers.delete(uid);
      if(timedOut)this.cancel(TIMEOUT);
      return;
    }
    if(ev.mode===this.mode && this.used && this.here && this.station===this.pad && validToken(ev.id))
      receiveParty(this,ev);
  }

  validParty() {
    const g=this.party,ids=this.group();
    return this.here && this.online && ids.length===g.players.length && g.players.every((uid,i)=>{
      if(ids[i]!==uid)return false;
      if(uid===this.net.uid)return this.ticket===g.seats[i] && this.station===this.pad;
      const v=this.peers.get(uid),r=this.peer(uid);
      return v?.ready && v.mode===this.mode && v.ticket===g.seats[i] && r &&
        v.joined===r.state.joined && stationAt(r.state)===v.pad && fresh(v.at,this.clock());
    });
  }

  release() {
    this.phase='desk';
    this.cost=0;
    this.ticket=this.party=this.groupKey=this.machine=this.pad=null;
  }

  finish(failed) {
    const refund=this.receipt;
    this.receipt=null;
    if(failed && refund)this.bank.earn(refund,'Vrácené vstupné Anti Strike');
  }

  cancel(reason) {
    if(!this.paid)return;
    const refund=this.cost;
    const cause=reason===TIMEOUT && this.party?{id:this.party.id,timeout:true}:{};
    for(const {uid} of this.nearby())this.send(uid,'leave',cause);
    this.release();
    if(refund)this.bank.earn(refund,'Vrácené vstupné Anti Strike');
    this.onCancel?.(reason);
  }

  update() {
    const now=this.clock();
    for(const [uid,v] of this.peers) {
      const r=this.peer(uid);
      if(!r || r.state.joined!==v.joined || !fresh(v.at,now) || v.ready && stationAt(r.state)!==v.pad)
        this.peers.delete(uid);
    }
    if(!this.paid)return;
    if(this.used && this.occupied(this.pad))return this.cancel('Stanici už používá někdo jiný. Vstupenka se ruší.');
    if(!this.online || this.net.net.joined!==this.joined || this.net.uid!==this.uid || !this.here ||
       !this.nearby().length || this.used && (this.pad!==this.station || !this.companion) || this.party && !this.validParty())
      return this.cancel('Vstup zrušen. Skupina nebo místo se změnily.');
    if(now>=this.pulse)this.announce();
    stepParty(this,now);
  }
}
