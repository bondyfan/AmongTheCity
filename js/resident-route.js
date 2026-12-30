import { local } from './panel-plan.js';
import { planToWorld } from './interiors.js';
import { turnWalker, travel } from './pedestrian-locomotion.js';

// Work in building coordinates. A 1 m door admits at least one sample for
// a 62 cm shoulder span. Share only intact, static floor data across people.
const step=.28;
const navigation=new WeakMap();
const routines={
  counter:['cooking',7], fridge:['groceries',3], table:['dining',4],
  sofa:['lounge',6], tv:['television',5], bed:['bedding',4], wardrobe:['dressing',5],
  desk:['work',8], reception:['reception',6], printer:['printing',4], server:['service',5],
  cabinet:['storage',3], shelf:['reading',4], whiteboard:['reading',5],
  mailbox:['mail',4], pram:['storage',3], bike:['storage',3], sink:['washing',4],
  watercooler:['break',3], vending:['break',3], board:['teaching',6], locker:['storage',4],
  gurney:['care',6], bench:['break',5], crate:['storage',3],rack:['storage',4]
};

export function clearSpot(model,x,z,y,pad=.31) {
  const pos={x,z};
  return (!model.plan._foot || model.plan._foot(x,z,pad)) &&
    Math.abs(model.supportY(x,z,y+.12)-y)<.045 &&
    !model.pushOut?.(pos,pad,y+.085,y+1.67);
}

function floorMap(o) {
  const {model:m,fi,y}=o;
  let floors=navigation.get(m);
  if (!floors) navigation.set(m,floors=[]);
  const old=floors[fi];
  if (old && old.leaves===m.entryLeaves && old.version===m._ver) return old;
  const {fr,floors:levels}=m.plan, points=new Map(), goals=[];
  for (const b of m.pieces) {
    if (b.dead || b.bot<y-.01 || b.bot>y+1.5 || !routines[b.propType]) continue;
    let [activity,time]=routines[b.propType];
    if (b.office?.role==='meeting' && b.propType==='table') activity='meeting';
    if (b.office && b.propType==='counter') activity='break';
    const c=Math.cos(b.yaw),s=Math.sin(b.yaw);
    const at=local(fr,b.x,b.z);
    const room=levels[fi].rooms.find(r=>at.u>=r.u0 && at.u<=r.u1 && at.v>=r.v0 && at.v<=r.v1);
    // Prefer the user side of a desk, worktop or wardrobe. Try the
    // flanks when a chair or another piece occupies that spot.
    const approaches=[[0,b.hz+.57]];
    if (b.office && (b.propType==='desk' || b.propType==='reception'))
      approaches.push([.61,b.hz+.57],[-.61,b.hz+.57],[0,b.hz+1.05]);
    approaches.push([b.hx+.56,0],[-b.hx-.56,0],[0,-b.hz-.57]);
    for (const [x,z] of approaches) {
      const px=b.x+x*c+z*s,pz=b.z+z*c-x*s;
      const {u,v}=local(fr,px,pz);
      if (room && (u<room.u0+.28 || u>room.u1-.28 || v<room.v0+.28 || v>room.v1-.28)) continue;
      if (!clearSpot(m,px,pz,y,.355)) continue;
      goals.push({x:px,z:pz,u,v,activity,time,b,flat:room?.flat});
      break;
    }
  }
  const point=(i,j)=>{
    const key=i*1048576+j;
    if (points.has(key)) return points.get(key);
    const p=planToWorld(fr,i*step,j*step,{i,j,key});
    const free=clearSpot(m,p.x,p.z,y,.325) ? p : null;
    points.set(key,free);
    return free;
  };
  return floors[fi]={goals,point,version:m._ver,leaves:m.entryLeaves};
}

function line(m,from,to,y) {
  const dx=to.x-from.x,dz=to.z-from.z;
  const count=Math.ceil(Math.hypot(dx,dz)/.16);
  for (let i=1;i<=count;i++)
    if (!clearSpot(m,from.x+dx*i/count,from.z+dz*i/count,y)) return false;
  return true;
}

// Limited breadth-first search, only when turning towards a new activity.
// Four neighbours keep diagonals from clipping corners. Collapse straight
// runs and then test actual shoulder clearance along any shortcut.
function path(o,goal,point) {
  const {model:m,y}=o;
  if (line(m,o,goal,y)) return [goal];
  const {u,v}=local(m.plan.fr,o.x,o.z);
  const start=point(Math.round(u/step),Math.round(v/step));
  if (!start || !line(m,o,start,y)) return;
  const prev=new Map([[start,null]]),queue=[start];
  for (let k=0;k<queue.length && k<680;k++) {
    const p=queue[k];
    if ((p.x-goal.x)**2+(p.z-goal.z)**2<.22 && line(m,p,goal,y)) {
      const turns=[goal,p];
      for (let b=p,a=prev.get(b);a;b=a,a=prev.get(a)) {
        const c=turns.at(-2);
        if (c.i===b.i && b.i===a.i || c.j===b.j && b.j===a.j) turns.pop();
        turns.push(a);
      }
      const route=[];
      let from=o;
      while (turns.length) {
        let i=turns.length-1;
        while (i>0 && line(m,from,turns[i-1],y)) i--;
        from=turns[i];
        turns.length=i;
        route.push(from);
      }
      return route;
    }
    for (const [a,b] of directions) {
      const n=point(p.i+a,p.j+b);
      if (!n || prev.has(n)) continue;
      prev.set(n,p);
      queue.push(n);
    }
  }
}
const directions=[[1,0],[0,1],[-1,0],[0,-1]];

function choose(o,others) {
  const map=floorMap(o);
  const candidates=map.goals.filter(q=>q.b!==o.at && q.flat===o.flat &&
    (q.x-o.x)**2+(q.z-o.z)**2<9**2 &&
    !others.some(a=>a!==o && a.model===o.model && a.fi===o.fi &&
      (a.task?.b===q.b || (a.x-q.x)**2+(a.z-q.z)**2<.8**2)));
  if (!candidates.length) return;
  const start=((o.turn??0)+Math.floor(o.walkT*2))%candidates.length;
  o.turn=(o.turn??0)+1;
  for (let i=0;i<Math.min(candidates.length,3);i++) {
    const goal=candidates[(start+i)%candidates.length];
    const route=path(o,goal,map.point);
    if (!route) continue;
    o.task=goal;
    o.route=route;
    o.at=null;
    o.activity='walking';
    return;
  }
}

function aim(o,x,z,dt) {
  if (x!==o.x || z!==o.z) turnWalker(o,Math.atan2(o.x-x,o.z-z),dt);
}

export function routineStep(o,dt,others,near) {
  if (o.attention) {
    aim(o,o.attention.x,o.attention.z,dt);
    o.mesh.rotation.y=o.heading;
    if (!o.idle || o.moving) o.cit?.standPose?.();
    o.idle=true;
    o.moving=false;
    o.pace=0;
    return;
  }
  if (!o.route?.length) {
    if (o.at) aim(o,o.at.x,o.at.z,dt);
    if (near && (o.wait-=dt)<=0) {
      choose(o,others);
      o.wait=2.3;
    }
  }
  const to=o.route?.[0];
  let stride=0;
  if (to && near) {
    const dx=to.x-o.x,dz=to.z-o.z,d=Math.hypot(dx,dz);
    const speed=o.route.length===1 ? Math.min(o.speed,Math.sqrt(7*d)) : o.speed;
    const move=Math.min(d,travel(o,speed,dt),.13),k=move/Math.max(.00001,d);
    const x=o.x+dx*k,z=o.z+dz*k;
    aim(o,to.x,to.z,dt);
    const busy=others.some(a=>a!==o && a.model===o.model && a.fi===o.fi &&
      (a.x-x)**2+(a.z-z)**2<.635**2 &&
      (a.x-x)**2+(a.z-z)**2<(a.x-o.x)**2+(a.z-o.z)**2);
    if (busy || !clearSpot(o.model,x,z,o.y)) {
      if ((o.stalled=(o.stalled??0)+dt)>.82) {
        o.task=o.route=null;
        o.wait=.46+(o.walkT%1);
        o.activity='waiting';
        o.stalled=0;
      }
    } else {
      o.stalled=0;
      o.x=x; o.z=z;
      stride=move;
      o.walkT+=move*1.6;
      if (d-move<.001) {
        o.route.shift();
        if (!o.route.length) {
          o.at=o.task.b;
          o.activity=o.task.activity;
          o.wait=o.task.time+o.walkT%1.5;
          o.task=null;
        }
      }
    }
  }
  o.tx=to?.x ?? o.x;
  o.tz=to?.z ?? o.z;
  o.mesh.position.set(o.x,o.y,o.z);
  o.mesh.rotation.y=o.heading;
  if (!stride) o.pace=0;
  if (stride) o.animate(o.walkT,.68,0,stride/dt);
  else if (o.moving || !o.idle) {
    o.cit?.standPose?.();
    o.idle=true;
  }
  o.moving=!!stride;
}
