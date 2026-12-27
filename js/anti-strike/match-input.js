import { phases } from './match-rules.js';

export const hasEdge=c=>c.pressed||c.reload||c.usePressed||c.tapForward||c.tapSide;
const staleMs=420;
const axis=n=>n===1||n===-1;
export function takeControls(c,seq) {
  const cmd={seq,round:c.round,phase:c.phase,slot:c.slot,forward:c.forward,side:c.side,yaw:c.yaw,pitch:c.pitch};
  for(const name of ['aim','held','use','pressed','reload','usePressed'])if(c[name]===true)cmd[name]=true;
  if(axis(c.tapForward))cmd.tapForward=c.tapForward;
  if(axis(c.tapSide))cmd.tapSide=c.tapSide;
  c.pressed=c.changed=c.reload=c.usePressed=false;
  c.tapForward=c.tapSide=0;
  return cmd;
}

// An addressed event can be dropped by the relay. Carry recent, unconfirmed
// edges in regular control packets without increasing the packet rate.
export class Edges {
  pending=[];
  packet(data,now,ack) {
    this.pending=this.pending.filter(e=>e.data.seq>ack && e.data.round===data.round && now-e.at<240);
    const packet=this.pending.length ? {...data,edges:this.pending.map(e=>e.data)} : data;
    if(hasEdge(data)) {
      this.pending.push({at:now,data});
      if(this.pending.length>3)this.pending.shift();
    }
    return packet;
  }
}

// Receipt time is local to the authority. Never let a sender pick a tick,
// a duration, a position, or how often a weapon is stepped.
export class InputQueue {
  queue=[];
  push(data,now,ack) {
    if(!Number.isSafeInteger(data?.seq) || data.seq<=ack || data.seq<1 ||
      !Number.isSafeInteger(data.round) || data.round<1 || !phases.includes(data.phase))return;
    if(data.edges!==undefined) {
      if(!Array.isArray(data.edges) || data.edges.length>3)return;
      for(const edge of data.edges) {
        if(edge && edge.edges===undefined && edge.seq<data.seq && edge.round===data.round && hasEdge(edge))
          this.push(edge,now,ack);
      }
    }
    if(this.queue.some(e=>e.data.seq===data.seq))return;
    this.queue.push({data,now});
    if(this.queue.length>16)this.queue.shift();
  }
  apply(game,p,at) {
    while(this.queue.length && this.queue[0].now<=at) {
      const {data,now}=this.queue.shift();
      if(at-now>staleMs || data.seq<=p.seq)continue;
      // Preserve a down/up pair in one tick without leaving a held action.
      const cmd={...data,use:data.use===true||data.usePressed===true};
      if(!game.input(p.i,cmd,now))continue;
      this.applied=at;
      if(data.round!==game.round || !p.hp)continue;
      const c=p.controls;
      if(!data.forward && axis(data.tapForward))c.forward=data.tapForward;
      if(!data.side && axis(data.tapSide))c.side=data.tapSide;
      if(data.tapForward || data.tapSide || (data.usePressed && !data.use))this.tap={data,c};
      // A fresh direction or edge gets at least one step. Collapse redundant
      // held samples so queued heartbeats never delay a release.
      if(hasEdge(data) || this.queue[0]?.data.forward!==data.forward ||
          this.queue[0]?.data.side!==data.side || !!this.queue[0]?.data.held!==!!data.held ||
          !!this.queue[0]?.data.use!==!!data.use)return;
    }
  }
  release(p) {
    if(!this.tap)return;
    const {c,data}=this.tap;
    if(c===p.controls) {
      c.forward=data.forward;c.side=data.side;
      if(data.usePressed && !data.use)c.use=p.using=false;
    }
    this.tap=null;
  }
}
