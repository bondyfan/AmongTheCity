import { pose } from '../../bodymoves.js';
import { WALK, INTERIOR } from '../../config.js';
import { BUS_FLOOR, CLOSE_TIME, OPEN_TIME, doorsOf } from '../../transitbody.js';
import { distance } from './network.js';

const smooth=t=>t<=0 ? 0 : t>=1 ? 1 : t*t*(3-2*t);
const rise={tx:-.19,hx:.09,llx:1.04,kl:-1.22,fl:.2,arx:.42,er:.54,alz:-.19};
const push={tx:-.095,lrx:.17,kr:-.87,fr:.15,alx:.38,el:.47};
const down={tx:-.08,hx:-.12,llx:.42,kl:-.26,lrx:.55,kr:-.99,alz:-.23,arz:.23};
const settle={tx:-.16,llx:.49,kl:-.74,er:.45};

// Carry the walk in the bus frame. A driver may pull away while we are
// still turning down the aisle, but never while we are on the step.
function local(v,p) {
  const x=p.x-v.x,z=p.z-v.z,c=Math.cos(v.heading),s=Math.sin(v.heading);
  return {x:x*c-z*s,z:x*s+z*c};
}
function street(v,x,z) {
  const c=Math.cos(v.heading),s=Math.sin(v.heading);
  return {x:v.x+x*c+z*s,z:v.z-x*s+z*c};
}

// Only the bus we are entering can be ignored in the approach corridor.
// The last few centimetres between pavement and step are often in the bay.
function clear(ctx,v,a,b) {
  const n=Math.max(1,Math.ceil(distance(a,b)/.28)), world=ctx.world;
  let prev;
  for (let j=0;j<=n;j++) {
    const t=j/n;
    const q=street(v,a.x+(b.x-a.x)*t,a.z+(b.z-a.z)*t);
    const y=world.walkY(q.x,q.z);
    if (!Number.isFinite(y) || Math.abs(y-v.y)>1.1 || (j && Math.abs(y-prev)>.34) ||
        ctx.waterPlay?.waters?.entry(q.x,q.z,y) || world.buildingHitAt(q.x,y+1.4,q.z) ||
        world.collide(q,WALK.radius,{interior:true,remoteProbe:true,ignoreVehicle:v,
          aboveY:y+.3,yLo:y+INTERIOR.stepUp-.06,yHi:y+INTERIOR.headroom})) return false;
    prev=y;
  }
  return true;
}

function plan(ctx,service,name,outside,exit) {
  const v=service.vehicle, edge=v.wid/2, z=doorsOf(v)[name]-v.len/2;
  const outer=local(v,outside), sill={x:edge+.63,z}, aisle={x:0,z};
  if (!exit && Math.abs(outer.z-z)<.25) sill.x=Math.min(sill.x,outer.x);
  // Walk up alongside the bus first, then turn squarely into the aperture.
  if (!clear(ctx,v,outer,sill)) return null;
  const centre={x:0,z:0};
  const points=[outer,sill,aisle,centre];
  if (exit) points.reverse();
  const lengths=points.slice(1).map((b,i)=>distance(points[i],b));
  const approach=lengths[0], cross=lengths[1];
  // Budget only until both feet have cleared the door. The remainder is
  // either safely inside the saloon or outside on the pavement.
  const available=service.left-CLOSE_TIME-.16;
  const passage=exit ? cross-.12 : cross-edge+.51;
  const speed=Math.max(1.48,(approach+passage)/available);
  if (speed>3.25 || available+.001<Math.max(0,OPEN_TIME-v.ai.standT)+passage/speed) return null;
  return {name,exit,edge,z,points,lengths,speed,spot:outside,i:service.i,part:0,s:0,
    x:points[0].x,along:points[0].z,clear:false,standT:v.ai.standT};
}

export function boardingPath(ctx,service,direct) {
  const p=ctx.player;
  const start={...p.pos,y:p.y,heading:p.heading};
  const people=ctx.cityLife.passengers?.people ?? [];
  const busy=name=>people.some(q=>q.key===service.key && (
    name==='front' && q.state==='board' && (q.inside || distance(q,p.pos)<1.6) ||
    name==='mid' && (q.state==='exit' || q.state==='ride' && q.ready)));
  for (const {name,distance:d} of service.doors) {
    if (direct && d>=2.8 || busy(name)) continue;
    const walk=plan(ctx,service,name,start,false);
    if (walk) return walk;
  }
  return null;
}

export function exitPath(ctx,service,findSpot) {
  const v=service.vehicle;
  const occupied=ctx.cityLife.passengers?.people.some(p=>p.key===service.key &&
    (p.state==='exit' || p.state==='ride' && p.ready));
  for (const name of occupied ? ['rear','mid','front'] : ['mid','rear','front']) {
    const z=doorsOf(v)[name]-v.len/2;
    const spot=findSpot(z);
    if (!spot) continue;
    const walk=plan(ctx,service,name,spot,true);
    if (walk) return walk;
  }
  return null;
}

function turn(p,h,dt) {
  const a=h-p.heading;
  p.heading+=Math.atan2(Math.sin(a),Math.cos(a))*(1-Math.exp(-dt*13));
  p.mesh.rotation.y=p.heading;
}

export function stride(ctx,walk,service,dt) {
  const {exit,edge,lengths,points}=walk;
  const p=ctx.player,v=walk.kerb ?? service.vehicle;
  // Do not chase a departed vehicle or walk out of a moving one.
  if (!walk.clear && (walk.i!==service.i || service.left<=CLOSE_TIME ||
      Math.abs(v.speed)>=.31)) return 'interrupted';
  if (!walk.clear) {
    // Traffic can advance several substeps between rendered frames.
    dt=Math.max(dt,Math.min(.12,v.ai.standT-walk.standT));
    walk.standT=v.ai.standT;
  }
  let moved=0, time=dt;
  while (time>0 && walk.part<3) {
    const i=walk.part;
    if (i===1 && !walk.clear && !service.open) break;
    const speed=i===2 ? 1.76 : i===1 ? walk.speed : Math.max(2.05,walk.speed);
    const step=Math.min(lengths[i]-walk.s,speed*time);
    walk.s+=step;
    time-=step/speed;
    moved+=step;
    const a=points[i],b=points[i+1],t=lengths[i] ? walk.s/lengths[i] : 1;
    walk.x=a.x+(b.x-a.x)*t;
    walk.along=a.z+(b.z-a.z)*t;
    if (step) {
      const h=Math.atan2(a.x-b.x,a.z-b.z);
      const next=points[i+2];
      const aim=next && lengths[i+1]>.06 ? Math.atan2(b.x-next.x,b.z-next.z) : exit ? -Math.PI/2 : 0;
      const delta=aim-h;
      turn(p,v.heading+h+Math.atan2(Math.sin(delta),Math.cos(delta))*.7*smooth(1-(lengths[i]-walk.s)/.38),step/speed);
    }
    if (walk.s<lengths[i]) break;
    walk.part++;
    walk.s=0;
  }
  const out=walk.x-edge;
  walk.clear=walk.part>=2 || walk.part===1 && (exit ? out>.45 : out<-.51);
  // Finish the last step relative to the pavement, even after departure.
  if (exit && walk.clear) walk.kerb ??= {x:v.x,y:v.y,z:v.z,heading:v.heading};
  const pos=street(v,walk.x,walk.along);
  const above=walk.part===1 ? smooth((.37-out)/.56) : +(exit ? walk.part===0 : walk.part>=2);
  const floor=v.y+BUS_FLOOR;
  const y=above===1 ? floor : ctx.world.walkY(pos.x,pos.z);
  p.y=y+(floor-y)*above;
  p.pos.x=pos.x; p.pos.z=pos.z;
  p.mesh.position.set(pos.x,p.y,pos.z);
  p.speed=moved/(dt||1);
  if (moved) {
    p.walkT=(p.walkT ?? 0)+moved*1.6;
    p._animate?.(p.walkT,Math.min(1,p.speed/WALK.jog),0,p.speed);
    if (walk.part===1 && p._cit?.parts) {
      // Lift the lead knee before shifting weight, then free the trailing foot.
      const k=exit ? 1-above : above;
      const weight=smooth((.64-out)/.27)*smooth((out+.55)/.36);
      pose(p._cit.parts,exit ? down : rise,weight*(1-k));
      pose(p._cit.parts,exit ? settle : push,weight*k);
    }
  } else {
    turn(p,v.heading+(exit ? -1 : 1)*Math.PI/2,dt);
    p._stand?.();
  }
  return walk.part===3 ? 'done' : 'walking';
}
