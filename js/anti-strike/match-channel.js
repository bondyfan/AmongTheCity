import { Round, validSnapshot } from './match-rules.js';
import { Edges, InputQueue, takeControls, hasEdge } from './match-input.js';
import { hostPoses, MatchMotion, STEP_MS } from './match-motion.js';

// Match payload only. The city envelope and relay protocol stay unchanged.
const fields=['x','z','yaw','pitch','speed','team','hp','progress','kills','slot','mag','reserve','reload','draw','kick','zoom','armed','ack','age'];
export function pack(state) {
  return {...state,v:1,players:state.players.map(p=>fields.map(k=>k==='age'?(p.age??0):p[k]))};
}
function unpack(packet,count,now) {
  if(packet?.v!==1 || !Array.isArray(packet.players) || packet.players.length!==count ||
     packet.players.some(row=>!Array.isArray(row)||row.length!==fields.length))return;
  const at=packet.at===undefined?now:packet.at;
  if(!Number.isFinite(at)||Math.abs(at-now)>9000)return;
  const players=packet.players.map(row=>Object.fromEntries(fields.map((k,i)=>[k,row[i]])));
  if(players.some(p=>!Number.isInteger(p.age) || p.age<0 || p.age>9000 || p.speed<0 || p.speed>6.351))return;
  return {...packet,at,players};
}

const maxCatchUp=6;
const encoder=new TextEncoder();
const backlogged=net=>(net.net._ws?.bufferedAmount??0)>32*1024;

export class MatchChannel {
  constructor(net,session,now,apply,exit) {
    Object.assign(this,{net,session,apply,exit});
    this.ids=[...session.players].sort();
    this.index=this.ids.indexOf(net.uid);
    this.joined=this.ids.map(uid=>net.remotes.get(uid)?.state?.joined);
    this.host=this.index===0 ? new Round(session,now) : null;
    this.inputs=this.ids.map(()=>new InputQueue());
    this.motion=new MatchMotion(this.index);
    this.edges=new Edges();
    this.batches=[];
    this.effects=[];
    this.sentAt=-Infinity;
    this.next=this.seq=this.received=this.controlSeq=this.tick=0;
    this.last=this.origin=this.simAt=now;
  }
  // The host timer runs between display frames. update can also drain due
  // ticks when the browser coalesces timers. Both use the same tick counter.
  start(clock,poll) {
    if(!this.host || this.timer!==undefined || this.closed)return;
    const wake=()=>{
      const now=clock();
      if(!this.connected(now))return;
      // The DOM can deliver a press and a release between two slow frames.
      // Read changes without advancing camera rotation or replaying a click.
      const c=poll?.(),p=this.host.players[0];
      if(c && (c.changed || hasEdge(c) || c.yaw!==p.yaw || c.pitch!==p.pitch))
        this.localInput(c,now);
      this.pump(now);
      if(!this.closed) {
        const due=Math.min(this.next,this.origin+(this.tick+1)*STEP_MS);
        this.timer=setTimeout(wake,Math.max(1,Math.ceil(due-clock())));
      }
    };
    this.timer=setTimeout(wake,Math.ceil(STEP_MS));
  }
  localInput(c,now) {
    this.inputs[0].push(takeControls(c,++this.controlSeq),now,this.host.players[0].seq);
  }
  stop() {
    this.closed=true;
    clearTimeout(this.timer);
    this.timer=undefined;
  }
  disconnect(reason) {
    this.stop();
    this.exit(reason);
  }
  connected(now) {
    if(this.closed)return false;
    if(!this.net.online || this.ids.some((uid,i)=>i!==this.index && (
        !this.net.remotes.has(uid) || this.net.remotes.get(uid).state?.joined!==this.joined[i]))) {
      this.disconnect('Spoluhráč se odpojil.');
      return false;
    }
    const lost=this.host ? this.host.players.some(p=>p.i!==0 && now-p.last>9000) : now-this.last>9000;
    if(lost) this.disconnect('Spojení s arénou bylo přerušeno.');
    return !lost;
  }
  send(i,kind,data) {
    this.net.net.sendEvent({type:'anti-match',id:this.session.id,kind,data},this.ids[i]);
  }
  leave() {
    this.stop();
    for(let i=0;i<this.ids.length;i++) if (i!==this.index)this.send(i,'leave',null);
  }
  receive(ev,now) {
    if(this.closed || ev?.id!==this.session.id || ev.type!=='anti-match'||(ev.rg??'cz')!=='cz')return;
    const i=this.ids.indexOf(ev.from);
    if(i<0 || i===this.index || !this.net.remotes.has(ev.from) ||
        this.net.remotes.get(ev.from).state?.joined!==this.joined[i])return;
    if(ev.kind==='leave')return this.disconnect('Spoluhráč opustil arénu.');
    if(this.host) {
      if(ev.kind==='controls' && ev.data?.v===1)this.inputs[i].push(ev.data,now,this.host.players[i].seq);
    } else if (i===0 && ev.kind==='state') {
      const state=unpack(ev.data,this.ids.length,now);
      if(!validSnapshot(state,this.ids.length,this.received))return;
      const prev=this.motion.frames.at(-1);
      if(prev && (state.round<prev.round || state.at<prev.at ||
          state.players.some((p,i)=>p.ack<prev.players[i].ack)))return;
      this.last=now;
      this.received=state.seq;
      this.ack=state.players[this.index].ack;
      this.motion.accept(state,now);
      this.apply(state,now);
    }
  }
  update(dt,now,controls) {
    if(!this.connected(now))return;
    if(!this.host) {
      // Regular controls at most every 50 ms. Changes may go out early,
      // with a short guard against bursts from high-refresh-rate displays.
      const interval=controls.changed||hasEdge(controls) ? 16 : 50;
      if(backlogged(this.net) || now-this.sentAt<interval)return;
      const data=takeControls(controls,++this.controlSeq);
      this.sentAt=now;
      this.motion.input(data,now);
      this.send(0,'controls',{v:1,...this.edges.packet(data,now,this.ack??0)});
      return;
    }
    this.localInput(controls,now);
    this.pump(now);
  }
  pump(now) {
    const game=this.host;
    const due=Math.floor((now-this.origin)/STEP_MS+1e-6);
    this.tick=Math.max(this.tick,due-maxCatchUp);
    while(this.tick<due) {
      this.simAt=this.origin+(++this.tick)*STEP_MS;
      for(const p of game.players)this.inputs[p.i].apply(game,p,this.simAt);
      game.step(STEP_MS/1000,this.simAt);
      for(const p of game.players)this.inputs[p.i].release(p);
    }
    const send=now>=this.next;
    if(!send && !game.effects.length && game.phase===this.phase)return;
    const state=game.snapshot(++this.seq);
    this.phase=game.phase;
    if(state.round!==this.round || now-this.effectAt>250)this.effects.length=0;
    this.round=state.round;
    if(!this.effects.length)this.effectAt=now;
    this.effects.push(...state.effects.slice(0,16-this.effects.length));
    if(send)state.players.forEach((p,i)=>{
      p.age=Math.min(9000,Math.round(this.simAt-(this.inputs[i].applied??this.simAt)));
    });
    this.apply(state,now);
    if(!send || this.closed)return;
    const data=pack({...state,at:Math.round(this.simAt),effects:this.effects});
    // Budget one complete addressed batch, including UTF-8 envelope, a
    // maximum length UID and the region. Reserve the rest for city traffic.
    const size=encoder.encode(JSON.stringify({t:'event',to:'x'.repeat(40),
      ev:{type:'anti-match',id:this.session.id,kind:'state',data,rg:'cz'}})).length;
    const bytes=size*(this.ids.length-1);
    this.next=now+Math.max(state.phase==='teams'?175:100,Math.ceil(bytes/65));
    this.batches=this.batches.filter(b=>now-b.at<1000);
    if(size>4096 || backlogged(this.net) || this.batches.reduce((n,b)=>n+b.bytes,bytes)>65*1024)return;
    this.batches.push({at:now,bytes});
    this.effects=[];
    for(let i=1;i<this.ids.length;i++)this.send(i,'state',data);
  }
  sample(now) {
    if(this.closed)return;
    return this.host ? hostPoses(this.host,now-this.simAt) : this.motion.sample(now);
  }
}
