import { nowMs } from './worldclock.js';

export const UNUSED_MS=30*60000, EMPTY_MS=5*60000;
export const newLife = () => ({born:Math.floor(nowMs()), used:false, away:null});
export const validLife = v => v && typeof v.used==='boolean' && Number.isSafeInteger(v.born) &&
  v.born>=0 && v.born<=nowMs()+10000 &&
  (v.away===null || (Number.isSafeInteger(v.away) && v.away>=v.born && v.away<=nowMs()+10000));
const near=(a,b)=>a && (a.x-b.x)**2+(a.z-b.z)**2 < 1000**2;

// Use the room's real clock, independently of time of day and simulation speed.
export function expired(life,pos,player,remotes,now) {
  if (!life.used && now-life.born>=UNUSED_MS) return true;
  if (near(player.pos??player,pos)) { life.away=null; return false; }
  for (const r of remotes?.values()??[]) {
    if (near(r.state??r,pos)) { life.away=null; return false; }
  }
  life.away??=Math.max(life.born,Math.floor(now));
  return now-life.away>=EMPTY_MS;
}

const coord=x=>Number.isFinite(x) && Math.abs(x)<=1e7;
export function validTiming(t,now=nowMs()) {
  return t && coord(t.x) && coord(t.z) && !t.used && Number.isSafeInteger(t.born) &&
    t.born>=0 && t.born<=now+10000 && (t.away===null ||
    (Number.isSafeInteger(t.away) && t.away>=t.born && t.away<=now+10000));
}
const token=(kind,id)=>kind+'|'+id;
const validKey=key=>/^[a-z][a-z0-9-]{0,24}:[^|\x00-\x1f]{1,90}$/.test(key);
const validData=data=>data!=null && JSON.stringify(data)?.length<=500;

// A timer outlives streamed geometry. The callback looks up the current model
// by its stable key, so unloading a tile never pins it or restarts its timer.
export class WorldRepairs {
  constructor(clock=nowMs) {
    this.clock=clock;
    this.entries=new Map();
    this.listeners=new Map();
    this.handlers=new Map();
    this.next=0;
    this.bind('repair',(key,t,data)=>this.notify(key,data?.[0]??null,t));
  }
  stamp({x,z}) { return {x,z,born:Math.floor(this.clock()),away:null}; }
  bind(kind,reset,group) { this.handlers.set(kind,{reset,group}); }
  timing(kind,id) {
    const group=this.handlers.get(kind)?.group;
    if (group) [kind,id]=group(id);
    return this.entries.get(token(kind,id))?.time;
  }
  connect(changes) {
    this.changes=changes;
    changes.repairs=this;
    changes.register('repair',(key,data)=>validKey(key) && data.length===1 && validData(data[0]),()=>{});
  }
  valid(kind,t) { return this.handlers.has(kind) && this.fresh(t); }
  fresh(t) {
    const now=this.clock();
    return validTiming(t,now) && now-t.born<UNUSED_MS &&
      (t.away===null || now-t.away<EMPTY_MS);
  }
  // Existing protocols (glass, doors, etc.) keep their own merge and validation.
  // Reference the same stamp in snapshots, including the current absence clock.
  receive([kind,id,,,data,time]) {
    const group=this.handlers.get(kind)?.group;
    if (group) [kind,id]=group(id);
    const handler=this.handlers.get(kind)?.reset;
    if (!handler) return;
    if (!this.track(kind,id,time,()=>handler(id,time,null),time,data)) return;
    if (kind==='repair') handler(id,time,data);
  }
  track(kind,id,pos,reset,time=this.stamp(pos),data) {
    const key=token(kind,id),current=this.entries.get(key);
    if (current && current.time.born>time.born) return;
    this.entries.set(key,{kind,id,pos,time,reset,data});
    return time;
  }
  set(category,id,pos,data) {
    const key=category+':'+id;
    if (typeof id!=='string' || !validKey(key) || !validData(data)) return false;
    const time=this.stamp(pos);
    if (!this.valid('repair',time)) return false;
    const payload=[structuredClone(data)];
    if (this.changes) return this.changes.put('repair',key,payload,time);
    this.receive(['repair',key,0,'',payload,time]);
    return true;
  }
  notify(key,data,pos) {
    const i=key.indexOf(':');
    for (const fn of this.listeners.get(key.slice(0,i))??[]) fn(key.slice(i+1),data,{x:pos.x,z:pos.z});
  }
  watch(category,fn) {
    let list=this.listeners.get(category);
    if (!list) this.listeners.set(category,list=new Set());
    list.add(fn);
    for (const {kind,id,pos,data} of this.entries.values()) {
      if (kind==='repair' && id.startsWith(category+':')) fn(id.slice(category.length+1),data[0],{x:pos.x,z:pos.z});
    }
    return ()=>list.delete(fn);
  }
  tick(player,remotes,now=this.clock()) {
    if (now<this.next || !this.entries.size) return;
    this.next=now+200;
    for (const [key,e] of this.entries) {
      if (!expired(e.time,e.pos,player,remotes,now)) {
        this.next=Math.min(this.next,e.time.born+UNUSED_MS);
        if (e.time.away!=null) this.next=Math.min(this.next,e.time.away+EMPTY_MS);
        continue;
      }
      this.entries.delete(key);
      this.changes?.retire(e.kind,e.id);
      e.reset();
    }
  }
}
