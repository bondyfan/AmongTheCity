// Dispatch only has a report and subsequent observations. Never retain the
// vehicle, its navigation route, or a reference to Police.P between reports.
import { nearestLane } from './roadlaw.js';
import { laneAt } from './ailane.js';
import { through } from './patrol-drive.js';
import { dispatchOrder } from './policetune.js';

const clamp = (x,lo,hi) => Math.max(lo,Math.min(x,hi));
const major = e => e.mw === 1 || ['motorway','trunk','primary'].includes(e.road.t);
const link = e => e.mw === 2 || e.road.t?.endsWith('_link');
const usable = e => e?.cum && e.len > 0 && !e.cul && !e.road._serviceLoop &&
  e.road.t !== 'service' && e.speed >= 5;

function continuity(a,b) {
  const dot = a.ldx*b.fdx + a.ldz*b.fdz;
  return dot*3 + (major(b) ? 1 : 0) + (a.road.t === b.road.t ? .6 : 0)
    + (a.road.n && a.road.n === b.road.n ? .5 : 0) - (link(b) && !link(a) ? 1 : 0);
}

// Choose a roundabout exit by the bearing on ENTRY. The tangent at
// each little piece of the circle tends to favour another lap.
function exitArm(path,e,arms) {
  let i=path.length-1;
  while (i>=0 && path[i].e.road.rb) i--;
  if (i<0) return;
  const approach=path[i].e;
  let best,score=-Infinity;
  const visited=new Set();
  for (let ring=e;ring && !visited.has(ring) && visited.size<24;) {
    visited.add(ring);
    let next;
    for (const n of ring.b.out) {
      if (!usable(n) || !through(ring,n)) continue;
      if (n.road.rb) { next=n; continue; }
      const value=continuity(approach,n);
      if (value>score) { score=value; best=n; }
    }
    ring=next;
  }
  return arms.includes(best) ? best : arms.find(n=>n.road.rb);
}

// Follow only actual driving connections, even at flyovers, separated
// carriageways and parallel ramps. Distances are along the road from the fix.
function extend(path,e,base,end,forks) {
  const visited = new Set(path.map(p=>p.e));
  while (e && path.length < 96 && base < end && !visited.has(e)) {
    visited.add(e);
    path.push({e,base});
    base += e.len;
    const arms = e.b.out.filter(n=>usable(n) && !visited.has(n) && through(e,n));
    arms.sort((a,b)=>continuity(e,b)-continuity(e,a));
    if (forks && base >= 12 && base < end && !e.road.rb) {
      for (const n of arms.slice(1)) {
        const exit = link(n) || major(n);
        forks.push({e:n,base,index:path.length,kind:exit ? 'exit' : 'side'});
      }
    }
    e = (e.road.rb && arms.length>1 ? exitArm(path,e,arms) : null) ?? arms[0];
  }
  return path;
}

function approach(lane) {
  const path = [];
  let e = lane.e, base = -lane.s;
  while (base > -880 && path.length < 40) {
    const incoming = e.a.inn?.filter(a=>usable(a) && through(a,e) && !path.some(p=>p.e===a));
    if (!incoming?.length) break;
    incoming.sort((a,b)=>continuity(b,e)-continuity(a,e));
    e = incoming[0];
    base -= e.len;
    path.unshift({e,base});
  }
  return path;
}

function task(kind,path,goal,from=0) {
  const last = path.at(-1);
  goal = Math.min(goal,last.base+last.e.len-1);
  const {x,z,i} = laneAt(path,0,0,goal,0,{});
  const next = new Map(), offsets = new Map();
  for (let k=0;k<path.length;k++) {
    const {e,base} = path[k];
    offsets.set(e,base);
    // A unit outside the camera can start beyond the predicted point.
    // Keep rolling along its corridor past that point, even at a ramp.
    if (k+1<path.length && (kind!=='local' || k<i)) next.set(e,path[k+1].e);
  }
  return {kind,path,goal,from,x,z,next,offsets};
}

function plan(tr,fix,age,count) {
  if (!fix.driving || fix.speed < 6 || !tr.edgesNear) return null;
  const {x,z,fx,fz,y} = fix;
  const lane = nearestLane((a,b,visit)=>tr.edgesNear(a,b,visit),x,z,fx,fz,{},y,tr.world?.terrain);
  if (!lane?.aligned || !usable(lane.e) || lane.d > lane.e.road.w/2+.5) return null;
  const v = Math.min(60,fix.speed);
  // The estimate slows and then stops moving. A late reinforcement cannot
  // extend it by resetting the age of the sighting.
  const estimate = v*(Math.min(age,12)+clamp(age-12,0,14)*.45);
  const lead = estimate + clamp(v*12,180,620);
  const forks = [];
  const path = extend(approach(lane),lane.e,-lane.s,Math.max(1050,lead+450),forks);
  const main = task('main',path,lead);
  const local = task('local',path,0);
  const fast = major(lane.e) || link(lane.e) || v >= 18;
  const arms = [];
  const score = f => Math.abs(f.base-lead*.72) - (f.kind==='exit' ? 100 : 0);
  forks.sort((a,b)=>score(a)-score(b));
  for (const f of forks) {
    if (arms.length >= Math.min(4,count-2)) break;
    if (f.base > lead+220 || arms.some(a=>Math.abs(a.from-f.base)<40)) continue;
    const branch = extend(path.slice(0,f.index),f.e,f.base,f.base+350);
    const arm = task(f.kind,branch,f.base+clamp(v*6,90,270),f.base);
    if (arm.goal-f.base > 45) arms.push(arm);
  }
  const outer = count>3 ? task('main',path,lead+290) : main;
  return {main,outer,local,arms,fast,estimate,age};
}

// Build one bounded reverse tree per prediction for units arriving from
// another street or passing in the opposite direction. Every transition
// still goes forward on a real road. Never snap to a nearby parallel lane.
function approaches(main,estimate) {
  const queue=[], next=new Map(main.next), costs=new Map();
  for (const {e,base} of main.path) {
    if (base+e.len<estimate-240 || base>estimate+550) continue;
    const cost=Math.abs(base-estimate-90)*.55;
    queue.push({e,cost});
    costs.set(e,cost);
  }
  for (let k=0;queue.length && k<240;k++) {
    let i=0;
    for (let j=1;j<queue.length;j++) if (queue[j].cost<queue[i].cost) i=j;
    const {e,cost}=queue[i];
    queue[i]=queue.at(-1);
    queue.pop();
    if (cost!==costs.get(e)) continue;
    for (const a of e.a.inn ?? []) {
      if (!usable(a) || main.offsets.has(a) || !through(a,e)) continue;
      const d=cost+a.len+12*(1-a.ldx*e.fdx-a.ldz*e.fdz);
      if (d>1050 || d>=(costs.get(a)??Infinity)) continue;
      costs.set(a,d);
      next.set(a,e);
      queue.push({e:a,cost:d});
    }
  }
  return {...main,next};
}

export class PatrolSearch {
  constructor() { this.reset(); }

  reset() {
    this.fix = this.plan = null;
    this.nextPlan = this.rotateAt = 0;
  }

  observe(P,t) {
    const fix = this.fix ??= {};
    const sign = P.car?.speed < 0 ? -1 : 1;
    const fx = P.fx*sign, fz = P.fz*sign;
    if (fix.t == null || t-fix.t > .6 || fix.driving !== !!P.car || fix.fx*fx+fix.fz*fz < .85 ||
        (fix.speed<6)!==(P.speed<6))
      this.nextPlan = 0;
    fix.x=P.x; fix.z=P.z; fix.y=P.y; fix.t=t;
    fix.fx=fx; fix.fz=fz; fix.speed=P.speed; fix.driving=!!P.car;
  }

  update(tr,t,count) {
    if (!this.fix) return;
    const lost = t>this.fix.t;
    if (t < this.nextPlan && this.slots.length === count && this.lost===lost) return;
    this.lost = lost;
    this.slots = dispatchOrder(count).filter(s=>s<count);
    this.nextPlan = t+.6;
    this.plan = plan(tr,this.fix,t-this.fix.t,count);
  }

  assignment(slot) {
    if (!this.plan) return null;
    const i = this.slots.indexOf(slot);
    const {local,main,outer,arms} = this.plan;
    if (!i && this.slots.length>1) return local;
    return arms[i-2] ?? (i>1 && i%2===0 ? outer : main);
  }

  // A pursuit can start on a city street with all slots already occupied
  // when the driver reaches the express road. Relieve one distant car only
  // after a replacement has actually accepted its assignment.
  relief(pool,t) {
    if (!this.plan || t<this.rotateAt || t-this.fix.t>7) return;
    const {main,estimate} = this.plan;
    if (this.slots.length>=7) {
      let candidate, worst=0;
      for (const u of pool) {
        if (u.free || u.release || u.cordon || u.dead || u.sees || u.mode!=='rail' ||
            u.slot>=this.slots.length || t-u.startedAt<6) continue;
        const arc=main.offsets.get(u.edge)+u.s-estimate;
        const d=Math.hypot(u.x-this.fix.x,u.z-this.fix.z);
        const stuck=u.stuckT>4 && d>95;
        const unreachable=!Number.isFinite(arc) && d>180 &&
          !this.assignment(u.slot).offsets.has(u.edge) &&
          !(this.plan.join ??= approaches(main,estimate)).next.has(u.edge);
        // A blocker ahead, even at a distance, still covers the road.
        if (!stuck && !unreachable && !(arc < -340 || (!Number.isFinite(arc) && d>450))) continue;
        const rank=d+(stuck ? 650 : 0)+(u.kind==='patrol' ? 350 : 0);
        if (rank>worst) { worst=rank; candidate=u; }
      }
      return candidate;
    }
    if (!this.plan.fast || this.fix.speed<18) return;
    let tail;
    for (const u of pool) {
      if (u.free || u.release || u.cordon || u.dead) continue;
      const arc = main.offsets.get(u.edge)+u.s;
      if (arc>estimate+55) return;
      if (u.sees || u.mode!=='rail' || u.slot!==(this.slots[1] ?? this.slots[0])) continue;
      const behind = (this.fix.x-u.x)*this.fix.fx+(this.fix.z-u.z)*this.fix.fz;
      if (arc-estimate < -140 || (!Number.isFinite(arc) && behind>180)) tail = u;
    }
    return tail;
  }

  // An existing patrol may have committed to a turn already. Only claim
  // coverage if its actual direction can still take it to this branch.
  route(u,seen) {
    if (!this.plan || u.release || u.mode !== 'rail') return null;
    const previous = u.search;
    if (!seen && previous?.from) {
      const along = previous.offsets.get(u.edge)+u.s;
      if (along>=previous.from && along<previous.goal) return previous;
    }
    let job = this.assignment(u.slot);
    const urgent=this.slots.length>=7 && this.plan.age<7;
    if (urgent && (u.slot===0 || u.slot===2 || u.sees)) job=this.plan.main;
    if (job.kind==='local' && seen) return null;
    const e = u.committed?.at(-1) ?? u.nextEdge ?? u.edge;
    if (!job.offsets.has(e)) {
      if (!urgent) return null;
      const join=this.plan.join ??= approaches(this.plan.main,this.plan.estimate);
      return join.next.has(e) ? join : null;
    }
    const along = job.offsets.get(u.edge)+u.s;
    if (!urgent && u.sees && seen && !(along > 60)) return null;
    if (job.from && along>job.goal+40) return null;
    return job;
  }

  // A forward sweep should let a fast driver catch up, not race away
  // with the siren on. Keep a local car near the last junction.
  speed(u) {
    const job = u.search;
    const along = job.offsets.get(u.edge)+u.s;
    if (this.slots.length>=7 && this.plan.age<7 && job.kind==='main' && along>this.plan.estimate+10) {
      // Match the escape speed as the suspect draws level. A distant
      // interceptor still leaves enough of a speed difference to meet.
      const gap=along-this.plan.estimate;
      return clamp(this.fix.speed-(gap-10)*.10,Math.min(14,this.fix.speed*.45),this.fix.speed);
    }
    if (job.kind==='local' && along > -50) return 5;
    if (along >= this.plan.estimate+50 || along >= job.goal-40)
      return clamp(this.fix.speed*.35,5,14);
    return Infinity;
  }

  // Bypass a queue via a connected approach, even if a divided road
  // or a roundabout adds several short links before the merge.
  feeder(tr,pool,accept) {
    let jam=false;
    for (const u of pool) {
      if (u.free || u.release || u.dead || u.cordon) continue;
      const d=Math.hypot(u.x-this.fix.x,u.z-this.fix.z);
      if (d<80 && u.speed>4) return;
      if (d<220 && u.stuckT>2) jam=true;
    }
    if (!jam) return;
    const {main,estimate}=this.plan;
    const join=this.plan.join ??= approaches(main,estimate);
    for (const [e,to] of join.next) {
      if (main.offsets.has(e) || e.mw || e.road.br || e.road.rb || e.road.tunnel) continue;
      let n=to, left=0;
      while (n && !main.offsets.has(n) && left<250) {
        left+=n.len;
        n=join.next.get(n);
      }
      const junction=main.offsets.get(n)-estimate;
      if (!(junction>=-30 && junction<300)) continue;
      for (let d=25; d<=Math.min(250-left,e.len-12); d+=25) {
        const s=e.len-d;
        const p=laneAt([{e,base:0}],0,0,s,1.6,{});
        if (Math.hypot(p.x-this.fix.x,p.z-this.fix.z)<105 || tr._visible?.(p.x,p.z)) continue;
        if (pool.some(u=>!u.free && Math.hypot(p.x-u.x,p.z-u.z)<55)) continue;
        if (!accept || accept(e,s)) return {e,s};
      }
    }
  }

  // The camera is only a veto on creating new bodies. Neither the player
  // position nor the view is input to the route prediction.
  entry(tr,slot,pool,behind=false,accept) {
    const job = this.assignment(slot);
    if (!job) return;
    if (this.slots.length>=7 && this.plan.age<2 && slot<7) {
      const side=this.feeder(tr,pool,accept);
      if (side) return side;
    }
    behind ||= job.kind==='local';
    const near = Math.max(220,this.plan.estimate+this.fix.speed*7);
    const closeTail=behind && (slot===0 || slot===2) && this.slots.length>=7 && this.plan.age<2;
    const start = behind ? (closeTail ? 105 : 210) : job.from ? Math.max(200,job.from-95)
      : near + (job===this.plan.outer && job!==this.plan.main ? 245 : 0);
    const sign = behind ? -1 : 1;
    const path = job.path;
    for (let d=start; d<=start+760; d+=34) {
      const arc = sign*d;
      if (arc < path[0].base || arc > path.at(-1).base+path.at(-1).e.len ||
          (job.from && arc>job.goal-25)) break;
      const p = laneAt(path,0,0,arc,1.6,{});
      const {e,base} = path[p.i];
      const s = arc-base;
      if (s < 12 || s > e.len-12 || e.road.br || e.road.rb || e.road.tunnel) continue;
      if (Math.hypot(p.x-this.fix.x,p.z-this.fix.z)<(closeTail ? 100 : 170) || tr._visible?.(p.x,p.z)) continue;
      if (pool.some(u=>!u.free && Math.hypot(p.x-u.x,p.z-u.z)<55)) continue;
      if (accept && !accept(e,s)) continue;
      return {e,s};
    }
  }
}
