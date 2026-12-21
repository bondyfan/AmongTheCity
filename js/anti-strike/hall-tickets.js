import { baseUid } from '../identity.js';
import { nowMs } from '../worldclock.js';
import { charge } from '../playrules.js';
import * as wallet from '../wallet.js';
import { TICKET, atDesk, inLobby } from './hall-site.js';

export const MODES = {
  bomb: { name:'Demolice', detail:'Polož nálož na A nebo B, nebo ji jako policista zneškodni.' },
  elimination: { name:'Eliminace', detail:'Vyřaď soupeřův tým. Poslední tým ve hře vyhrává kolo.' },
};
const fresh = (at,now) => Number.isFinite(at) && now-at<3200 && at-now<900;
const nonce = () => globalThis.crypto.randomUUID();
const validUid = uid => typeof uid==='string' && uid.length>0 && uid.length<=40 && !!baseUid(uid);
const validToken = x => typeof x==='string' && /^[a-z0-9-]{8,48}$/i.test(x);
const same = (a,b) => Array.isArray(a) && a.length===b.length && b.every((v,i)=>a[i]===v);
const READY_MS = 2300;
export const DREAM_MS = 3200;

// A ticket belongs to this visit, inside the original player's local wallet.
// Network messages can never charge anyone. Only the player's own purchase
// button can reserve a seat. Backing out before admission returns its price.
export class Tickets {
  constructor({net, player, bank=wallet, clock=nowMs, localClock=()=>performance.now(), token=nonce, onDream, onEnter, onCancel}) {
    Object.assign(this,{net,player,bank,clock,localClock,token,onDream,onEnter,onCancel});
    this.peers=new Map();
    this.mode='bomb';
    this.phase='desk';
  }

  get online() { return !!this.net?.online && validUid(this.net.uid); }
  get price() { return charge(TICKET); }
  get affordable() { return this.bank.canPay(TICKET); }
  get paid() { return !!this.ticket; }
  get waiting() { return this.phase==='ready' || this.phase==='forming'; }
  get here() {
    const p=this.player;
    return atDesk(p.pos,p.y) && !p.inCar && !p.held && !p.ragdoll && !p.boarding;
  }

  peer(uid) {
    if (!this.online || !validUid(uid) || baseUid(uid)===baseUid(this.net.uid)) return;
    const r=this.net.remotes.get(uid), s=r?.state;
    // NetGame records arrival relative to page load, unlike shared event timestamps.
    if (s && fresh(r.lastSeen,this.localClock()) && (s.rg??'cz')==='cz' && !s.down && !s.veh && !s.aid &&
        !s.bike && !s.water && !s.boarding && inLobby(s)) return r;
  }

  nearby() {
    const players=[];
    if (this.online) for (const [uid,r] of this.net.remotes) {
      if (this.peer(uid)) players.push({uid,name:r.name || 'Spoluhráč',vote:this.peers.get(uid)});
    }
    return players;
  }

  choose(mode) {
    if (this.phase!=='desk' || !Object.hasOwn(MODES,mode)) return false;
    this.mode=mode;
    return true;
  }

  buy() {
    if (this.phase!=='desk' || !this.here || !this.nearby().length || !this.affordable) return false;
    const ticket=this.token(), cost=this.price;
    this.phase='pay';
    if (!this.bank.pay(TICKET,'Anti Strike')) { this.phase='desk'; return false; }
    this.cost=cost;
    this.ticket=ticket;
    this.phase='paid';
    this.announce();
    return true;
  }

  ready() {
    if (this.phase!=='paid' || !this.here || !this.nearby().length) return false;
    this.phase='ready';
    this.announce();
    return true;
  }

  send(to, kind, payload) {
    if (this.online) this.net.net.sendEvent({
      type:'anti-hall', kind, at:Math.round(this.clock()), joined:this.net.net.joined,
      ticket:this.ticket, mode:this.mode, ...payload,
    },to);
  }

  announce() {
    for (const {uid} of this.nearby()) this.send(uid,'ticket',{ready:this.phase!=='paid'});
    this.pulse=this.clock()+630;
  }

  // Every participant must see each of the others in the foyer, receive their
  // individual consent and agree on the very same sorted, bounded roster.
  group() {
    if (!this.paid || !this.online) return [];
    const ids=[this.net.uid];
    for (const [uid,v] of this.peers) {
      if (v.ready && v.mode===this.mode && this.peer(uid)) ids.push(uid);
    }
    const seen=new Set(), group=[];
    for (const uid of ids.sort()) {
      if (seen.has(baseUid(uid))) continue;
      seen.add(baseUid(uid));
      group.push(uid);
      if (group.length===8) break;
    }
    return group;
  }

  seats(players) {
    return players.map(uid=>uid===this.net.uid ? this.ticket : this.peers.get(uid)?.ticket);
  }

  receive(ev) {
    const now=this.clock(), uid=ev?.from, r=this.peer(uid);
    if (!r || ev.type!=='anti-hall' || (ev.rg??'cz')!=='cz' || !fresh(ev.at,now) ||
        ev.joined!==r.state.joined || !validToken(ev.ticket) || !Object.hasOwn(MODES,ev.mode)) return;
    if (ev.kind==='ticket' && typeof ev.ready==='boolean' && atDesk(r.state)) {
      this.peers.set(uid,{ready:ev.ready,mode:ev.mode,at:now,ticket:ev.ticket,joined:ev.joined});
      return;
    }
    if (this.peers.get(uid)?.ticket!==ev.ticket) return;
    if (ev.kind==='leave') { this.peers.delete(uid); return; }
    if (ev.mode!==this.mode || !this.waiting || !this.here || !validToken(ev.id)) return;
    if (ev.kind==='gather') {
      const players=this.group();
      if (players[0]!==uid || !players.includes(this.net.uid) || !same(ev.players,players) ||
          !same(ev.seats,this.seats(players)) || this.party && this.party.id!==ev.id) return;
      this.party={id:ev.id,players,seats:ev.seats,until:now+4200};
      this.phase='forming';
      this.send(uid,'ack',{id:ev.id});
      return;
    }
    const g=this.party;
    if (!g || g.id!==ev.id || !g.players.includes(uid)) return;
    if (ev.kind==='ack' && g.acks) g.acks.add(uid);
    if (ev.kind==='launch' && g.players[0]===uid && this.validParty() &&
        Number.isFinite(ev.start) && Math.abs(ev.start-now)<1500) this.dream(ev.start);
  }

  validParty() {
    const g=this.party;
    return this.here && this.online && g.players.every((uid,i)=>{
      if (uid===this.net.uid) return this.ticket===g.seats[i];
      const v=this.peers.get(uid);
      return v?.ready && v.mode===this.mode && v.ticket===g.seats[i] && this.peer(uid);
    });
  }

  dream(start) {
    this.phase='dream';
    this.start=start;
    this.onDream?.();
  }

  cancel(reason) {
    if (this.paid) for (const {uid} of this.nearby()) this.send(uid,'leave');
    const refund=this.cost;
    this.phase='desk';
    this.cost=0;
    this.ticket=this.party=this.groupKey=null;
    if (refund) this.bank.earn(refund,'Vrácené vstupné Anti Strike');
    if (reason) this.onCancel?.(reason);
  }

  update() {
    const now=this.clock();
    for (const [uid,v] of this.peers) {
      const r=this.peer(uid);
      if (!r || r.state.joined!==v.joined || !fresh(v.at,now) || !atDesk(r.state)) this.peers.delete(uid);
    }
    if (!this.paid) return;
    if (!this.here || !this.nearby().length || (this.party && !this.validParty()))
      return this.cancel('Skupina se rozpadla. Vstupenka se ruší.');
    if (now>=this.pulse) this.announce();
    if (this.phase==='dream') {
      if (now<this.start+DREAM_MS) return;
      const {id,players}=this.party;
      if (!this.onEnter({id,players,mode:this.mode})) return this.cancel('Aréna není dostupná. Vstupenka se ruší.');
      this.cost=0;
      this.phase='desk';
      this.ticket=this.party=this.groupKey=null;
      this.peers.clear();
      return;
    }
    if (!this.waiting) return;
    const players=this.group();
    const key=JSON.stringify([players,this.seats(players)]);
    if (this.groupKey!==key) { this.groupKey=key; this.stable=now; }
    if (this.party && now>=this.party.until) {
      this.party=null;
      this.phase='ready';
      this.stable=now;
    }
    if (!this.party && players.length>=2 && players[0]===this.net.uid && now-this.stable>=READY_MS) {
      this.phase='forming';
      this.party={id:this.token(),players,seats:this.seats(players),acks:new Set(),until:now+3600,ask:0};
    }
    const g=this.party;
    if (!g?.acks) return;
    if (g.acks.size===g.players.length-1) {
      const start=Math.round(now+220);
      for (const uid of g.players.slice(1)) this.send(uid,'launch',{id:g.id,start});
      this.dream(start);
    } else if (now>=g.ask) {
      const {id,players,seats}=g;
      for (const uid of players.slice(1)) if (!g.acks.has(uid)) this.send(uid,'gather',{id,players,seats});
      g.ask=now+530;
    }
  }
}
