import { sameLevel } from '../../../../levelsep.js';
import { nearestLane } from '../../../../roadlaw.js';
import { reverseStep } from '../../../../traffic-clearance.js';
import { clearance, held, obstacles } from './traffic.js';
import { offset } from './site.js';

const pace=4.4, maxBack=5, aisle=40;
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));

// Two cosine tapers with zero lateral speed at all four joins. Keep the
// route coordinate, so signals and following distances survive a detour.
function bypass(road,start,shift,back) {
  const ramp=Math.max(6,Math.sqrt(Math.abs(shift)*25));
  const end=back+ramp;
  function at(s) {
    const p=road.at(s);
    if (s<=start || s>=end) return p;
    const t=Math.PI*Math.min(1,(s-start)/ramp,(end-s)/ramp);
    const slope=shift*Math.sin(t)*Math.PI/(2*ramp)*(s>back?-1:1);
    const q=offset(p,shift*(1-Math.cos(t))*.5,0);
    q.h-=Math.atan(slope);
    q.scale=Math.hypot(1,slope);
    return q;
  }
  return {start,end,at,blink:s=>Math.sign(shift)*(s<start+ramp ? 1 : s>back-1.5 ? -1 : 0)};
}

// Swept rectangles include approaching traffic for the time needed to
// get back into lane. Never rely on an oncoming driver braking for Kuba.
function sweep(c,time) {
  if (!c.speed) return c;
  const travel=c.speed*time;
  return {...offset(c,0,travel/2),heading:c.heading,len:c.len+Math.abs(travel),wid:c.wid};
}

export function paved(ctx,lead,p) {
  const world=ctx.world;
  for (const side of [-1,1]) {
    const {x,z}=offset(p,side*lead.wid/2,0);
    const surface=world.surfaceY(x,z,lead.y);
    if (surface.road===false || !sameLevel(surface.y,lead.y) ||
        world.buildingHitAt?.(x,surface.y+1,z)) return false;
  }
  return !world.poles?.near(p.x,p.z,lead.wid/2+.3).some(c=>sameLevel(c.y,lead.y));
}

function clear(ctx,lead,path,from,to,others,margin) {
  const count=Math.ceil(Math.abs(to-from)/.45);
  let prev;
  for (let i=0;i<=count;i++) {
    const p=path.at(from+(to-from)*i/(count || 1));
    if (prev && Math.abs(wrap(p.h-prev.h))>.13) return false;
    for (const c of others) if (clearance(lead,p,c)<margin) return false;
    if (!paved(ctx,lead,p)) return false;
    prev=p;
  }
  return true;
}

function canBack(ctx,lead,road,s,to) {
  const rear=[];
  for (const c of obstacles(ctx,lead,32,true)) {
    const ahead=(lead.x-c.x)*Math.sin(lead.heading)+(lead.z-c.z)*Math.cos(lead.heading);
    if (ahead<lead.len/2) rear.push(sweep(c,1+(s-to)/1.5));
  }
  return clear(ctx,lead,road,s,to,rear,.6);
}

function open(ctx,lead,pass) {
  // Paving can extend over the kerb. Where the graph is loaded, keep
  // both wheels on the carriageway and finish before a stop line.
  const near=ctx.traffic?.edgesNear?.bind(ctx.traffic);
  if (near) for (let d=pass.start;d<pass.end;d+=2) {
    const p=pass.at(d);
    const lane=nearestLane(near,p.x,p.z,-Math.sin(p.h),-Math.cos(p.h),{},lead.y,ctx.world.terrain);
    if (!lane) continue;
    if (lane.e.road?.w && lane.d+lead.wid/2>lane.e.road.w/2+.1) return false;
    if (lane.e.sig && Math.abs(lane.s-lane.e.sigStop)<lead.len) return false;
  }
  const time=(pass.end-pass.start)/pace+2;
  const others=[];
  for (const c of obstacles(ctx,lead,420,true)) {
    const reach=pass.end-pass.start+15+Math.abs(c.speed)*time;
    if (Math.hypot(c.x-lead.x,c.z-lead.z)<reach) others.push(sweep(c,time));
  }
  return clear(ctx,lead,pass,pass.start,pass.end,others,.4);
}

function plan(ctx,lead,car,road,s,blocker,wait) {
  // Find the last bumper of a short stationary queue. Do not start
  // between cars, overtake the Mazda or bypass a controlled queue.
  const row=[];
  for (const c of obstacles(ctx,lead,60,false)) {
    const q=road.project(c), a=road.at(q.s);
    const u=Math.abs(Math.cos(c.heading-a.h)), v=Math.abs(Math.sin(c.heading-a.h));
    const wide=(u*c.wid+v*c.len+lead.wid)/2;
    if (q.s<=s || Math.abs(q.side)>wide+.3) continue;
    const length=(u*c.len+v*c.wid)/2;
    row.push({c,front:q.s+length,rear:q.s-length,left:q.side-wide-.65,right:q.side+wide+.65});
  }
  row.sort((a,b)=>a.rear-b.rear);
  if (!row.length || row[0].c!==blocker) return;
  let front=row[0].front, left=0, right=0;
  for (const item of row) {
    if (item.rear>front+14) break;
    if (item.c===car || held(item.c) || Math.abs(item.c.speed)>.35) return;
    front=Math.max(front,item.front);
    left=Math.min(left,item.left);
    right=Math.max(right,item.right);
  }
  if (front-s>36 || (front>row[0].front && wait<6)) return;
  const back=front+lead.len/2+1.5;
  const start=Math.max(0,s-maxBack,Math.min(s,row[0].rear-lead.len/2-6.2));
  const sides=Math.abs(left)<=right+.1 ? [left,right] : [right,left];
  for (const from of [start,s]) {
    if (from<s && !canBack(ctx,lead,road,s,from)) continue;
    for (const shift of sides) {
      if (Math.abs(shift)>3.6) continue;
      const pass=bypass(road,from,shift,back);
      if (pass.end<road.length-aisle && open(ctx,lead,pass)) return pass;
    }
    if (start===s) break;
  }
}

export function recovery(ctx,lead,car,road,flow) {
  let blocker, wait=0, retry=0, pass, moving=false, pause=0;
  function reset() {
    blocker=pass=null;
    wait=retry=pause=0;
    moving=false;
    flow.refresh();
  }
  // Return a signed step only while stopping, reversing or checking the
  // gap. Forward travel always goes through the normal braking controller.
  function step(dt,s,v,allowed) {
    if (dt<=0) return 0;
    if (moving) {
      if (s>=pass.end) reset();
      return;
    }
    const other=flow.blocker;
    if (pass) {
      wait+=dt;
      if (flow.red || !allowed || held(blocker) || blocker!==other || Math.abs(blocker.speed)>.35) {
        reset();
        return 0;
      }
      if (s>pass.start+.001) {
        if (!canBack(ctx,lead,road,s,pass.start)) return 0;
        return -reverseStep(s-pass.start,v,dt,1.5);
      }
      if ((pause-=dt)>0) return 0;
      // The opposite lane can fill during the reverse. Check the whole
      // manoeuvre again. Keep the space gained instead of repeatedly
      // creeping up to the same bumper if the exit closes.
      if (pass.end && open(ctx,lead,pass)) moving=true;
      else {
        pause=.6;
        pass=plan(ctx,lead,car,road,s,other,wait) ?? {start:s};
      }
      return 0;
    }
    if (other!==blocker || !allowed || !other || other===car || held(other) || flow.red ||
        Math.abs(other.speed)>.35 || v>.4 || flow.limit>.5 || road.length-s<=aisle) {
      blocker=other;
      wait=retry=0;
      return;
    }
    wait+=dt;
    if (wait<(other.len>8 ? 10 : 2.5) || (retry-=dt)>0) return;
    retry=.6;
    pass=plan(ctx,lead,car,road,s,other,wait);
    // At a narrow junction a crossing vehicle may itself need the
    // space. Yield once even if there is no way round its broadside.
    if (!pass && s>3 && Math.cos(lead.heading-other.heading)<.7 &&
        canBack(ctx,lead,road,s,s-2.5)) pass={start:s-2.5};
    if (!pass) return;
    pause=.6;
    return 0;
  }
  return {
    step,reset,
    get active(){return !!pass;},
    get path(){return moving ? pass : null;},
    get limit(){return moving ? pace : Infinity;},
    blink(s){return pass?.blink?.(s);},
  };
}
