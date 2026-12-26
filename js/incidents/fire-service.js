import { Group } from 'three';
import { makeEngine, warning } from './fire-service-engine.js';
import { deployment, makeCrew } from './fire-service-crew.js';
import { distance, inView, occupied, poseAt, responseRoute, unsafe } from './fire-service-route.js';

const fleetSize=2, maxAttempts=7;
const burning=f=>f && f.phase!=='out' && f.intensity>0;

function release(u) {
  u.sound.stop();
  u.root.removeFromParent();
  u.root.traverse(o=>{
    if (o.isInstancedMesh) o.dispose();
    o.skeleton?.dispose();
    o.geometry?.dispose();
    o.material?.map?.dispose();
    o.material?.dispose();
  });
}

function phase(u,name) {
  u.phase=u.root.userData.phase=name;
  u.time=0;
  u.blocked=0;
}

function dispatch(ctx,f,route) {
  const root=new Group(),engine=makeEngine();
  root.name='HZS';
  root.userData.incidentId=f.id;
  root.add(engine.root);
  const u={root,engine,sound:warning(),id:f.id,route,path:route.path,
    pose:poseAt(route.path,0),s:0,travel:0,speed:7,age:0,crew:null};
  u.fadeIn=inView(ctx.camera,u.pose);
  phase(u,'approach');
  ctx.scene.add(root);
  return u;
}

function leave(u,reverse) {
  u.sound.stop();
  u.reverse=reverse || !u.route.leave;
  // If a traffic queue made us stop short, try to continue along the
  // untravelled part after packing up. Only back out if it is still blocked.
  if (!u.reverse && u.path.at(-1).s-u.s<.015) {
    u.path=u.route.leave;
    u.s=0;
  }
  if (u.reverse) u.speed=0;
  phase(u,'leave');
}

function deploy(ctx,u,f) {
  const plan=deployment(ctx,u.pose,f);
  if (!plan) return false;
  u.speed=0;
  u.crew=makeCrew(ctx,u.root,u.pose,plan);
  u.sound.stop();
  phase(u,'deploy');
  return true;
}

// Look along the lane for a braking distance. Check again at the actual
// proposed pose, including when a pedestrian steps between two samples.
function drive(ctx,u,dt,fires,units) {
  const direction=u.reverse ? -1 : 1;
  const left=u.reverse ? u.s : u.path.at(-1).s-u.s;
  const preview=Math.min(left,2+u.speed*u.speed/8);
  const blocked=p=>unsafe(ctx,p,fires) || occupied(ctx,p,units,u);
  let room=left, obstacle=null;
  for (let d=preview;d>0;d-=3) {
    const p=poseAt(u.path,u.s+direction*d);
    if (blocked(p)) { room=Math.max(0,d-1.6); obstacle=p; }
  }
  const cap=u.reverse ? 5 : u.phase==='leave' ? 12 : 17;
  const desired=Math.min(cap,u.pose.limit,Math.sqrt(7*room));
  u.speed+=Math.max(-5*dt,Math.min(2.7*dt,desired-u.speed));
  const move=direction*Math.min(room,u.speed*dt);
  const next=poseAt(u.path,u.s+move);
  if (!move || blocked(next)) {
    u.speed=0;
    u.blocked+=dt;
    u.obstacle=obstacle ?? next;
  } else {
    u.s+=move;
    u.travel+=move;
    u.pose=next;
    u.blocked=0;
  }
  return (u.reverse ? u.s : u.path.at(-1).s-u.s)<.015;
}

function advance(ctx,u,dt,f,fires,units) {
  u.age+=dt;
  u.time+=dt;
  if (u.phase==='approach') {
    if (!burning(f)) leave(u,false);
    else {
      u.sound.update(u.pose,u.age);
      const arrived=drive(ctx,u,dt,fires,units);
      if (arrived || u.blocked>4 || u.time>44) {
        const usable=!unsafe(ctx,u.pose,fires) && distance(u.pose,f)<50;
        if (!usable || !deploy(ctx,u,f)) {
          u.avoid=(u.obstacle ?? u.pose).e;
          leave(u,true);
        }
      }
    }
  } else if (u.phase==='leave') {
    const arrived=drive(ctx,u,dt,fires,units);
    if (!u.reverse && u.path===u.route.path && (arrived || u.blocked>4)) {
      leave(u,!arrived);
    } else if (arrived || u.blocked>7 || u.time>56) phase(u,'retire');
  } else if (u.phase==='retire') {
    if (!inView(ctx.camera,u.pose) || u.time>=1.35) return false;
  } else {
    if (u.phase==='deploy' && !burning(f)) phase(u,'return');
    if (u.phase==='water' && !burning(f)) phase(u,'inspect');
    if (u.phase==='inspect' && burning(f)) phase(u,'deploy');
    const flow=u.phase==='water';
    const result=u.crew.update(dt,u.phase==='return',flow,f,
      u.phase==='inspect' ? .53*Math.sin(2.4*u.time) : 0);
    if (u.phase==='deploy' && u.crew.ready) phase(u,'water');
    else if (flow) {
      if (!burning(f)) phase(u,'inspect');
      else {
        u.blocked=result>0 ? 0 : u.blocked+dt;
        if (u.blocked>1.5 || u.time>22) {
          u.avoid=u.pose.e;
          phase(u,'return');
        }
      }
    } else if (u.phase==='inspect' && u.time>3.6) phase(u,'return');
    else if (u.phase==='return' && u.crew.aboard) leave(u,false);
  }
  const departing=u.phase==='leave' || u.phase==='retire';
  const alpha=u.phase==='retire' ? 1-u.time/1.35 : u.fadeIn ? Math.min(1,u.age/1.25) : 1;
  u.engine.show(u.pose,u.travel,u.age,!departing,u.crew?.side,u.crew?.door ?? 0,alpha);
  return true;
}

export function createLayer(ctx) {
  const jobs=new Map(), units=[];
  let disposed=false,clock=0,next=0;
  function reset() {
    for (const u of units) release(u);
    units.length=0;
    jobs.clear();
    clock=next=0;
  }

  function schedule(fires) {
    for (const id of jobs.keys()) if (!fires.some(f=>f.id===id)) jobs.delete(id);
    for (const f of fires) if (burning(f) && !jobs.has(f.id))
      jobs.set(f.id,{after:clock+1.6,attempts:0,avoid:new Set()});
    if (units.length>=fleetSize || clock<next || !ctx.traffic || !ctx.scene) return;
    // At most one search per tick. Unreachable sites do not reserve a unit
    // and newer calls can pass them while the next tiles stream in.
    for (const f of fires) {
      const job=jobs.get(f.id);
      if (!burning(f) || !job || clock<job.after || job.attempts>=maxAttempts ||
          units.some(u=>u.id===f.id && u.phase!=='leave' && u.phase!=='retire')) continue;
      const route=responseRoute(ctx,f,fires,units,job.avoid,p=>deployment(ctx,p,f));
      job.attempts++;
      job.after=clock+Math.min(14,job.attempts*2.7);
      next=clock+.38;
      if (route) units.push(dispatch(ctx,f,route));
      else job.avoid.clear();
      break;
    }
  }

  function update(dt,incidents) {
    if (disposed || !Number.isFinite(dt) || dt<=0) return;
    if (!incidents.length && !units.length && !jobs.size) return;
    clock+=dt;
    schedule(incidents);
    // Keep sweeps smaller than the truck's width, even on a slow frame.
    for (let remaining=Math.min(1,dt);remaining>1e-8;remaining-=.08) {
      for (let i=units.length-1;i>=0;i--) {
        const u=units[i],f=incidents.find(f=>f.id===u.id);
        if (!advance(ctx,u,Math.min(.08,remaining),f,incidents,units)) {
          release(u);
          units.splice(i,1);
        } else if (u.avoid && jobs.has(u.id)) {
          jobs.get(u.id).avoid.add(u.avoid);
          u.avoid=null;
        }
      }
    }
  }
  return {update,reset,dispose(){ disposed=true; reset(); }};
}
