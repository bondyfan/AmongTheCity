import { nearestLane } from '../../../../roadlaw.js';
import { held, obstacles } from './traffic.js';
import { paved } from './recovery.js';
import { offset } from './site.js';

const shift=-3.25;
const along=(p,c)=>(p.x-c.x)*Math.sin(p.h)+(p.z-c.z)*Math.cos(p.h);
const side=(p,c)=>(c.x-p.x)*Math.cos(p.h)-(c.z-p.z)*Math.sin(p.h);

// Hermite lane change. Even an aborted pass starts the return from the
// current lateral position and tangent, never a jump to the right lane.
function change(road,start,length,to,from=0,slope=0) {
  function at(s) {
    const p=road.at(s);
    const t=Math.max(0,Math.min(1,(s-start)/length)), u=1-t;
    const x=from+(to-from)*t*t*(3-2*t)+slope*length*t*u*u;
    const dx=6*(to-from)*t*u/length+slope*u*(1-3*t);
    const q=offset(p,x,0);
    q.h-=Math.atan(dx);
    q.scale=Math.hypot(1,dx);
    return q;
  }
  return {at,end:start+length};
}

// The surveyed sight lines are only candidates. Check the streamed
// carriageway, intersections and stop lines before committing.
function openRoad(ctx,lead,road,s,end) {
  const near=ctx.traffic?.edgesNear?.bind(ctx.traffic);
  const first=road.at(s);
  for (let d=s;d<=end;d+=4) {
    const p=road.at(d), left=offset(p,shift,0);
    if (Math.cos(p.h-first.h)<.998 || !paved(ctx,lead,left) || !paved(ctx,lead,p)) return false;
    if (!near) continue;
    const q=nearestLane(near,left.x,left.z,-Math.sin(p.h),-Math.cos(p.h),{},lead.y,ctx.world.terrain);
    if (!q?.aligned || q.d+lead.wid/2+.15>(q.e.road?.w ?? 6)/2 || q.e.road?.rb ||
        (q.e.sig && Math.abs(q.e.sigStop-q.s)<8) || (q.e.b?.deg>=3 && q.e.len-q.s<8)) return false;
  }
  return true;
}

// Project other drivers through the *whole* time needed to pull out,
// pass and merge. Include a faster car coming up from behind on the left.
function trafficClear(ctx,lead,p,other,speed,time) {
  for (const c of obstacles(ctx,lead,Math.max(650,(speed+50)*time+60),true)) {
    if (c===other) continue;
    const x=side(p,c), d=along(p,c);
    const angle=c.heading-p.h;
    const lateral=x-Math.sin(angle)*c.speed*time;
    const edge=(lead.wid+c.wid)/2+.65;
    if (Math.max(x,lateral)<shift-edge || Math.min(x,lateral)>edge) continue;
    const velocity=Math.cos(angle)*c.speed;
    const half=(lead.len+c.len)/2;
    if (d<0) {
      if (Math.min(x,lateral)>-1 && velocity<=speed && d< -half-3) continue;
      if (d+Math.max(0,velocity-lead.speed)*time> -half-12) return false;
    } else {
      const closing=Math.max(0,speed-velocity);
      if (d-closing*time<half+speed+closing) return false;
    }
  }
  return true;
}

// A new car may have filled the space behind the vehicle we are
// passing. Do not steer back across it, including on an aborted pass.
function mergeClear(ctx,lead,p,other,time) {
  for (const c of obstacles(ctx,lead,120,true)) {
    if (c===other || Math.abs(side(p,c))>(lead.wid+c.wid)/2+.4) continue;
    const d=along(p,c);
    const end=d+(Math.cos(c.heading-p.h)*c.speed-lead.speed)*time;
    if (d*end<=0 || Math.min(Math.abs(d),Math.abs(end))<(lead.len+c.len)/2+4) return false;
  }
  return true;
}

function plan(ctx,lead,car,road,s,other,desired) {
  if (!other || other===car || held(other) || other.police || other.speed<3 ||
      desired<other.speed+7 || lead.speed<other.speed-1 || lead.speed<10) return;
  const window=road.straights.find(([a,b])=>s>a && s<b-110);
  if (!window) return;
  const p=road.at(s), d=along(p,other), v=lead.speed;
  const closing=Math.max(0,v-other.speed), half=(lead.len+other.len)/2;
  if (Math.cos(other.heading-p.h)<.99 || Math.abs(side(p,other))>.65 ||
      d<half+5+1.85*closing || d>1.6*v+2.7*closing+12) return;
  const speed=Math.max(v,Math.min(desired,other.speed+15));
  const clear=half+4+.85*other.speed;
  // Allow for the initial acceleration from following speed, both lane
  // changes, a short signal before moving, and space after the merge.
  const time=Math.max(2.8,(d+clear+(speed-v)**2/5)/(speed-other.speed))+2.6;
  const end=s+time*speed+15;
  if (end>=window[1] || !trafficClear(ctx,lead,p,other,speed,time) ||
      !openRoad(ctx,lead,road,s,end)) return;
  return {other,speed,clear,half,end,path:change(road,s+.4*v,2.2*speed,shift)};
}

export function overtake(ctx,lead,car,road,flow) {
  let pass, review=0;
  function reset() {
    pass=null;
    review=0;
    flow.refresh();
  }
  function step(dt,s,desired,allowed) {
    if (pass?.returning && s>=pass.path.end) return reset();
    if (pass?.returning || (review-=dt)>0) return;
    if (!pass) {
      review=.2;
      if (allowed && !flow.red && !flow.police) pass=plan(ctx,lead,car,road,s,flow.blocker,desired);
      return;
    }
    review=.08;
    const {other,speed,half,end,path}=pass;
    const p=road.at(s), d=along(p,other);
    const time=Math.max(2,(end-s)/speed);
    const closed=!allowed || flow.red || flow.police || held(other) || other.speed>=speed-2 ||
      !trafficClear(ctx,lead,p,other,speed,time) || end-s<speed*2.35;
    const behind=d>half+3+Math.max(0,lead.speed-other.speed)*1.6;
    // Drop back instead of staying abreast of a driver who accelerates.
    if (closed && d>=-half-3 && other.speed>lead.speed-2)
      pass.speed=Math.max(5,Math.min(speed,other.speed-6));
    // Merge behind if we can still give way. Once alongside, clear
    // the front bumper before steering back, even if a gap has closed.
    if (other.gone || d< -(closed ? half+3 : pass.clear) || (closed && behind)) {
      const q=path.at(s), x=side(p,q);
      if (Math.abs(x)<.001) return reset();
      const length=Math.max(10,speed*(closed ? 1.65 : 2.2)*Math.sqrt(Math.abs(x/shift)));
      if (!mergeClear(ctx,lead,p,other,length/Math.max(lead.speed,5))) return;
      pass.path=change(road,s,length,0,x,Math.tan(p.h-q.h));
      pass.returning=true;
      if (behind) pass.speed=Math.min(speed,Math.max(5,other.speed));
    }
  }
  return {
    reset,step,
    get path(){return pass?.path;},
    get limit(){return pass?.speed ?? Infinity;},
    blink(s){if (pass) return pass.returning ? 1 : s<pass.path.end ? -1 : 0;},
  };
}
