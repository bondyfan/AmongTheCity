import { walkPlayer, playing } from './match-rules.js';
import { move } from './match-map.js';
import { preparing } from './match-route.js';

export const STEP_MS=1000/60;
const HISTORY_MS=350, BUFFER_MS=100, EXTRA_MS=75;
const pose=p=>({x:p.x,z:p.z,yaw:p.yaw,pitch:p.pitch,speed:p.speed});
const stopped=s=>s.phase==='result'||s.phase==='end';
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const arc=x=>Math.atan2(Math.sin(x),Math.cos(x));

// Display only. Never advance a Round, an Armory, the team scanner or an effect.
function remote(a,b,i,time) {
  const p=a.players[i],q=b.players[i];
  const span=b.at-a.at;
  if (!q.hp || !p.hp || stopped(b) || span<=0 || span>350 || distance(p,q)>2.5) {
    const out=pose(q);
    if(time-b.at>=EXTRA_MS)out.speed=0;
    return out;
  }
  const t=Math.max(0,(time-a.at)/span);
  if (t<=1) return {
    x:p.x+(q.x-p.x)*t,z:p.z+(q.z-p.z)*t,
    yaw:arc(p.yaw+arc(q.yaw-p.yaw)*t),pitch:p.pitch+(q.pitch-p.pitch)*t,
    speed:p.speed+(q.speed-p.speed)*t,
  };
  const out={...pose(q),team:q.team};
  const extra=time-b.at;
  // Limit both the time and the speed. Do not stride through a closed door.
  const k=Math.min(extra,EXTRA_MS)*Math.min(1/span,.00635/Math.max(.001,distance(p,q)));
  if(q.speed>0)move(out,(q.x-p.x)*k,(q.z-p.z)*k,preparing(b)?b:null);
  if(extra>=EXTRA_MS)out.speed=0;
  return pose(out);
}

export class MatchMotion {
  constructor(index) {
    this.index=index;
    this.inputs=[];
    this.frames=[];
  }
  input(data,at) {
    this.inputs.push({data,at});
    if(this.inputs.length>64)this.inputs.shift();
  }
  accept(state,now) {
    const i=this.index,prev=this.frames.at(-1),q=state.players[i];
    const reset=!prev || state.round!==prev.round || state.at-prev.at>500 || state.at<=prev.at ||
      stopped(state)!==stopped(prev) || preparing(state)!==preparing(prev);
    const before=!reset && this.own(now);
    if(reset)this.frames.length=0;
    this.frames.push(state);
    if(this.frames.length>5)this.frames.shift();
    this.received=now;
    this.offset=null;
    // Keep only the acknowledged held state and inputs newer than it. The
    // host reports how long that state has already run, never a client clock.
    while(this.inputs.length && (this.inputs[0].data.seq<q.ack ||
          this.inputs[0].data.round!==state.round)) this.inputs.shift();
    const ack=this.inputs[0];
    if(ack && ack.data.seq===q.ack && q.age!==undefined) {
      const lag=Math.max(-100,Math.min(200,state.at-ack.at-q.age-STEP_MS));
      this.lag=this.lag===undefined||reset ? lag : this.lag+(lag-this.lag)*.12;
    }
    this.anchor=Math.min(now,Math.max(now-HISTORY_MS,state.at-(this.lag??0)));
    if(!before || !q.hp || q.team!==prev.players[i].team)return;
    const target=this.own(now);
    if(distance(before,target)<1.25)this.offset={x:before.x-target.x,z:before.z-target.z};
  }
  own(now) {
    const state=this.frames.at(-1),q=state.players[this.index];
    if(!q.hp || stopped(state))return pose(q);
    const p={...q};
    const end=Math.min(now,this.anchor+HISTORY_MS);
    for(let i=0;i<this.inputs.length;i++) {
      const {at,data:c}=this.inputs[i];
      if(c.round!==state.round || c.seq<q.ack || at>end)continue;
      let start=Math.max(this.anchor,at);
      const until=Math.min(end,this.inputs[i+1]?.at??end);
      const cmd={...c,aim:playing(state)&&c.aim};
      // A sub-frame tap lasts one step. The confirmed tap is already in q.
      if(c.seq>q.ack && start<at+STEP_MS && (c.tapForward||c.tapSide)) {
        const to=Math.min(until,at+STEP_MS);
        walkPlayer(state,p,{...cmd,forward:c.forward||c.tapForward||0,side:c.side||c.tapSide||0},(to-start)/1000);
        start=to;
      }
      while(start<until) {
        const ms=Math.min(STEP_MS,until-start);
        walkPlayer(state,p,cmd,ms/1000);
        start+=ms;
      }
    }
    if(this.offset) {
      const k=Math.exp(-Math.max(0,now-this.received)/85);
      move(p,k*this.offset.x,k*this.offset.z,preparing(state)?state:null);
    }
    if(now>end)p.speed=0;
    return pose(p);
  }
  sample(now) {
    const last=this.frames.at(-1);
    if(!last)return;
    const time=now-(last.phase==='teams'?200:BUFFER_MS);
    let hi=this.frames.length-1;
    while(hi>1 && this.frames[hi-1].at>=time)hi--;
    const b=this.frames[hi],a=this.frames[hi-1]??b;
    return last.players.map((p,i)=>i===this.index ? this.own(now) :
      (!p.hp || stopped(last)) ? pose(p) : remote(a,b,i,time));
  }
}

// The host already has every authoritative tick. Only fill the remainder
// between the last simulated instant and a faster display refresh.
export function hostPoses(game,ms) {
  return game.players.map(p=>{
    const v={...pose(p),team:p.team,hp:p.hp};
    if(ms>0)walkPlayer(game,v,p.controls,Math.min(STEP_MS,ms)/1000);
    return pose(v);
  });
}
