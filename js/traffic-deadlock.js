// A reciprocal bumper stop needs a different manoeuvre from a blocked
// junction turn. Both drivers must have actually tried to move and failed.
import { AI, kinStep } from './aidriver.js';
import { laneFoot } from './ailane.js';
import { laneSide } from './regions.js';
import { sameLevel } from './levelsep.js';
import { holdIfBlocked, reverseStep } from './traffic-clearance.js';

const SIDE=laneSide();
const WAIT=1.6, RETRY=1, REVERSE=1.1, CRAWL=1.4;
const PREVIEW_DT=.1, BACK_STEP=REVERSE*PREVIEW_DT;
const point={};

function unavailable(p) {
  return !p.car || p.car.ai!==p || p.motion || p.wreck || p.car.driver?.dead ||
    p.car._rammedT>0 || !p.route?.length || p.edge.mw || p.refuge;
}

function waiting(p) {
  return p.sigQ || p.nwait>0 || p.ctlHold || p.atStop>=0 || p.pass || p.footWait ||
    p.gaveWay || p.reverse>0;
}

// A bus or lorry needs more space to reverse. Stable trip IDs break
// even a seed tie, independently of the order of the simulation steps.
function goesFirst(a,b) {
  const large=a.body.len>6, other=b.body.len>6;
  if (large!==other) return large;
  if (a.seed!==b.seed) return (a.seed>>>0)>(b.seed>>>0);
  return a.key>b.key;
}

function cleared(b,other) {
  const along=(other.x-b.x)*Math.sin(b.heading)+(other.z-b.z)*Math.cos(b.heading);
  return along>(b.len+other.len)/2+.8;
}

// The same low-speed bicycle controller drives both the preview and the
// actual car. Reverse changes the sign of yaw feedback. Measure the flank
// including overhang, so a bus cannot swing its tail over a kerb.
function steer(sys,p,b,arc,v,dt) {
  const pt=laneFoot(p.route,p.ri,p.seg,arc,b.x,b.z,0,b.r0,point,arc-1,arc+1);
  const e=p.route[pt.i].e;
  if (e.mw || pt.arc<p.route[0].base || pt.arc>=p.routeEnd) return false;
  const lane=(b.z-pt.z)*pt.dx-(b.x-pt.x)*pt.dz;
  const yaw=Math.sin(b.heading)*pt.dz-Math.cos(b.heading)*pt.dx;
  const kerb=sys.kerbOf?.(e.road);
  const edge=e.road.w/2;
  const intrusion=kerb ? (sys.kerbIntrudes ?? 0) : 0;
  const room=edge-(kerb===-e.offSign*SIDE ? intrusion : 0)-b.wid/2;
  const goal=SIDE*Math.min(room-.38,b.wid/2+.38);
  if (room<.45 || Math.abs(lane)+(b.wid+Math.abs(yaw)*b.len)/2+.07>
    edge-(kerb===-e.offSign*Math.sign(lane) ? intrusion : 0)) return false;
  const gain=b.len>6 ? .42 : .73;
  const k=pt.k+gain*gain*(goal-lane)-2*gain*yaw*Math.sign(v);
  const limit=Math.tan(.75)/(AI.WHEELBASE*b.len);
  kinStep(b,Math.max(-limit,Math.min(limit,k)),v,dt,AI.A_LAT);
  b.phys=false;
  return true;
}

function probe(p) {
  return {body:{...p.body},meet:true,edge:p.edge,sy:p.sy,arc:p.bArc};
}

function parked(b) {
  return {body:b,px:b.x,pz:b.z,ph:b.heading,sx:b.x,sz:b.z,sh:b.heading};
}

function advance(sys,p,q,near,v) {
  const b=q.body;
  q.sx=b.x; q.sz=b.z; q.sh=b.heading;
  if (!steer(sys,p,b,q.arc,v,PREVIEW_DT) || holdIfBlocked(sys,q,near)) return false;
  q.arc=point.arc;
  return true;
}

// Check all the way past the rear bumper with the yielding car in its
// proposed resting pose. Never reverse speculatively into a blind alley.
function canPass(sys,first,back,others) {
  const q=probe(first), b=back.body;
  const near=others.concat(parked(b));
  const end=(b.len+q.body.len+14)/(PREVIEW_DT*CRAWL);
  for (let i=0;i<end;i++) {
    if (!advance(sys,first,q,near,CRAWL)) return false;
    if (cleared(q.body,b)) return true;
  }
  return false;
}

function plan(sys,first,second,others,requests) {
  const back=probe(second);
  const near=others.concat(first);
  // Try about two metres first, then one more metre at a time, up to 9.7 m.
  for (let i=1;i<=88;i++) {
    if (!advance(sys,second,back,near,-REVERSE)) {
      const car=back.blocker;
      if (requests && car && car!==first && !car.meet && !unavailable(car) && !waiting(car) &&
          Math.abs(car.body.speed)<.1 && Math.cos(car.sh-second.sh)>.96 &&
          (car.sx-second.sx)*Math.sin(second.sh)+(car.sz-second.sz)*Math.cos(second.sh)>0)
        requests.push({first,second,car});
      return;
    }
    if (i<18 || (i-18)%10) continue;
    if (canPass(sys,first,back,others)) {
      return {first,second,left:i*BACK_STEP};
    }
  }
}

// Two queues may already have closed up. Ask just the car that actually
// blocked the reverse, only after trying both directions without help.
// Validate the full sequence before moving anybody in the queue.
function withFollower(sys,others,{first,second,car}) {
  const q=probe(car), rest=others.filter(o=>o!==car);
  const near=rest.concat(first,second);
  for (let i=1;i<=50;i++) {
    if (!advance(sys,car,q,near,-REVERSE)) return;
    if (i%10) continue;
    const m=plan(sys,first,second,rest.concat(parked(q.body)));
    if (m) return {...m,helper:car,extra:i*BACK_STEP};
  }
}

export function noteBlock(sys,p,other,dt) {
  if (!other || p.meet || other.meet || unavailable(p) || unavailable(other) ||
      waiting(p) || waiting(other) || Math.abs(other.body.speed)>.3 ||
      Math.cos(p.sh-other.sh)>-.8 ||
      (p.sx-other.sx)*Math.sin(p.sh)+(p.sz-other.sz)*Math.cos(p.sh)<=0) {
    p.nose=null;
    return;
  }
  if (p.nose!==other) {
    p.nose=other;
    p.noseTime=0;
  }
  p.noseTime+=dt;
  if (p.noseTime<WAIT || other.nose!==p || other.noseTime<WAIT) return;

  // Only a confirmed stand-off pays for a preview. Include the far end of
  // the exit, which can extend beyond the usual 24 m neighbourhood.
  p.noseTime=other.noseTime=WAIT-RETRY;
  const first=goesFirst(p,other) ? p : other;
  const second=first===p ? other : p;
  if (p.edge.road===other.edge.road && p.edge.road.w<p.body.wid+other.body.wid+.2) return;
  const others=[];
  for (const car of sys.cars) {
    const o=car.ai;
    if (o && o!==p && o!==other && Math.abs(o.sx-p.sx)<45 && Math.abs(o.sz-p.sz)<45 &&
        sameLevel(o.sy,p.sy,12)) others.push(o);
  }
  const requests=[];
  let m=plan(sys,first,second,others,requests) || plan(sys,second,first,others,requests);
  for (const request of requests) {
    if (m) break;
    m=withFollower(sys,others,request);
  }
  if (m) {
    p.meet=other.meet=m;
    if (m.helper) m.helper.meet=m;
    p.nose=other.nose=null;
  }
}

export function cancelMeeting(p) {
  const m=p.meet;
  if (!m) return;
  m.first.meet=m.second.meet=null;
  if (m.helper) m.helper.meet=null;
}

// Until the two drivers have picked a side, keep a manoeuvring gap
// behind both of them. Then reserve only the remaining reverse travel.
export function reserveBehind(p) {
  if (p.nose?.nose===p) return 7;
  if (p.meet?.second===p) return p.meet.left;
  if (p.meet?.helper===p) return p.meet.extra;
  return 0;
}

// Count only motion that has passed the final swept collision check.
export function backedUp(p,dt) {
  const m=p.meet;
  if (m.helper===p) m.extra=Math.max(0,m.extra+p.body.speed*dt);
  else m.left=Math.max(0,m.left+p.body.speed*dt);
}

// The winner waits while the other car backs up. Do not start returning
// to the lane on a timer, or when just the two noses are alongside.
export function driveMeeting(sys,p,dt,vN) {
  const m=p.meet, {first,second}=m;
  if (unavailable(first) || unavailable(second) || (m.helper && unavailable(m.helper)) ||
      !sameLevel(first.sy,second.sy,12) ||
      cleared(first.body,second.body)) {
    cancelMeeting(p);
    return false;
  }
  const b=p.body, helping=m.extra>1e-5;
  const left=helping ? m.extra : m.left;
  let v=0;
  if (left>1e-5 && p===(helping ? m.helper : second) && !waiting(p)) {
    v=-reverseStep(left,b.speed,dt)/dt;
  } else if (left<=1e-5 && p===first) {
    v=Math.max(0,Math.min(vN,CRAWL,b.speed+2*dt));
  }
  if (v && steer(sys,p,b,p.bArc,v,dt)) {
    p.car.blink=SIDE;
  } else {
    b.speed=b._lat=b.yaw=b.kappa=0;
  }
  return true;
}
