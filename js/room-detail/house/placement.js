import { INTERIOR as I, WALK } from '../../config.js';
import { planToWorld } from '../../interiors.js';
import { local } from '../../panel-plan.js';

const lining = I.extT + I.linT;
const inside = (p, r, pad = 0) => p.u >= r.u0-pad && p.u <= r.u1+pad && p.v >= r.v0-pad && p.v <= r.v1+pad;
const intersects = (a, b, d) => a.u0 < b.u1+d && a.u1 > b.u0-d && a.v0 < b.v1+d && a.v1 > b.v0-d;
const rect = (u,v,x,z) => ({u0:u-x, u1:u+x, v0:v-z, v1:v+z});

// A straight walk between an opening and the free part of the room. Include
// the player's shoulders even when the path is diagonal.
function crosses(a, b, r) {
  const pad = WALK.radius + .074;
  let lo=0, hi=1;
  for (const axis of ['u','v']) {
    const delta=b[axis]-a[axis], x=r[axis+'0']-a[axis]-pad, y=r[axis+'1']-a[axis]+pad;
    if (Math.abs(delta)<.00001) {
      if (x>0 || y<0) return false;
    } else {
      lo=Math.max(lo,(delta>0 ? x : y)/delta);
      hi=Math.min(hi,(delta>0 ? y : x)/delta);
    }
    if (lo>hi) return false;
  }
  return true;
}

function openings(plan, floor, fi) {
  const list=[];
  for (const wall of floor.walls) {
    const du=wall.u1-wall.u0, dv=wall.v1-wall.v0;
    for (const [a,b] of wall.gaps) {
      const t=(a+b)/2, u=wall.u0+t*du, v=wall.v0+t*dv;
      list.push({u,v,clear:rect(u,v,du ? Math.abs(du)*(b-a)/2+.13 : .85,
        dv ? Math.abs(dv)*(b-a)/2+.13 : .85)});
    }
  }
  if (!fi && plan.entrance) {
    const {x,z,nx,nz,w}=plan.entrance, fr=plan.fr;
    const a=local(fr,x-nx*.74,z-nz*.74);
    const du=Math.abs(nx*fr.ux+nz*fr.uz), dv=Math.abs(nx*fr.vx+nz*fr.vz);
    const half=w*.5+.14;
    list.push({...a,entry:true,clear:rect(a.u,a.v,.98*du+half*dv,.98*dv+half*du)});
  }
  return list;
}

// A large OBB cell can be mostly outside an L-shaped home, or over the
// stairs. Rank rooms by an estimate of usable area before picking functions.
// Only used once per floor. Every actual placement gets a full check below.
function usable(plan,room) {
  const {shaft}=plan.core ?? {};
  const width=room.u1-room.u0, depth=room.v1-room.v0, size=width*depth;
  if (!shaft && !plan.holes && plan.area>plan.fr.hu*plan.fr.hv*3.94) return size;
  let valid=0;
  const pos={};
  for (let i=0;i<4;i++) for (let j=0;j<4;j++) {
    const u=room.u0+width*(i+.5)/4, v=room.v0+depth*(j+.5)/4;
    if (shaft && inside({u,v},shaft,.17)) continue;
    planToWorld(plan.fr,u,v,pos);
    if (plan._foot(pos.x,pos.z,lining)) valid++;
  }
  return size*valid/16;
}

// A bungalow can have fewer than five rooms. Use a quiet room for sleeping
// and move the coat rack to the real entrance. Keep the plan itself intact.
export function programme(plan, floor, fi) {
  const doors=openings(plan,floor,fi), rooms=floor.rooms;
  const entry=doors.find(d=>d.entry);
  const foyer=entry && rooms.find(r=>inside(entry,r));
  const roles=new Map(rooms.map(r=>[r,r.kind]));
  if (plan.use==='house' && rooms.every(r=>['living','kitchen','hall','bath','bedroom'].includes(r.kind))) {
    const spaces=rooms.map(r=>({r,area:usable(plan,r),ports:doors.filter(d=>inside(d,r,.03)).length}))
      .sort((a,b)=>b.area-a.area);
    const available=spaces.filter(s=>s.area>=4.2).map(s=>s.r);
    const quiet=spaces.filter(s=>s.area>=4.2 && s.r!==foyer)
      .sort((a,b)=>a.ports-b.ports || a.area-b.area).map(s=>s.r);
    const bath=available.length>=3 ? quiet.shift() : undefined;
    const bed=!fi && plan.storeys===1 && available.length>=3 ? quiet.shift() : undefined;
    const day=available.filter(r=>r!==bath && r!==bed);
    const lounge=!fi && day[0], kitchen=!fi && (day.find(r=>r!==lounge && r!==foyer) ?? day[1]);
    let beds=bed ? 1 : 0;
    for (const {r,area} of spaces) {
      let role;
      if (r===bath) role='bath';
      else if (r===bed) role='bedroom';
      else if (r===lounge) role='living';
      else if (r===kitchen) role='kitchen';
      else if (r===foyer || area<6) role='hall';
      else if (beds++<(!fi && plan.storeys>1 ? 1 : 3)) role='bedroom';
      else role=beds%2 ? 'study' : 'utility';
      roles.set(r,role);
    }
  }
  return {doors,foyer,roles};
}

// Local +Z points into the room, +X along the back of the furniture.
// The plan's V axis points opposite the mesh's +Z.
const axis = [[0,-1],[1,0],[0,1],[-1,0]];
export function offset(p, x, z, turn=0) {
  const [du,dv]=axis[p.side];
  return { u:p.u-dv*x+du*z, v:p.v+du*x+dv*z, side:(p.side+turn)&3 };
}

export function placement({plan,floor,fi,room,push,out}, doors, seed) {
  const {fr}=plan, probe={};
  const fits = (u,v,pad) => {
    planToWorld(fr,u,v,probe);
    return plan._foot(probe.x,probe.z,pad);
  };
  const shafts = [plan.core?.shaft,plan.lift?.shaft,...floor.open].filter(Boolean);
  const ports = doors.filter(d=>inside(d,room,.05));
  const u=(room.u0+room.u1)/2, v=(room.v0+room.v1)/2;
  const w=room.u1-room.u0, d=room.v1-room.v0;
  let hub={u,v};
  for (const [x,z] of [[0,0],[0,.25],[0,-.25],[.25,0],[-.25,0],[.25,.25],[-.25,-.25],[-.25,.25],[.25,-.25]]) {
    const a={u:u+x*w,v:v+z*d};
    if (!fits(a.u,a.v,lining+.45) || shafts.some(r=>inside(a,r,.6))) continue;
    hub=a;
    if (ports.every(p=>!shafts.some(r=>crosses(a,p,r) && !inside(p,r,.05)))) break;
  }
  const placed=[], access=[];
  function add(name, p, width, depth, height, colour, variant=name, base=.015) {
    const {u,v,side}=p, a=(side%2 ? depth : width)/2, b=(side%2 ? width : depth)/2;
    const r=rect(u,v,a,b);
    if (r.u0<room.u0+.15 || r.u1>room.u1-.15 || r.v0<room.v0+.15 || r.v1>room.v1-.15 ||
        (floor.entryPath && intersects(r,floor.entryPath,.1)) || shafts.some(s=>intersects(r,s,.21)) || doors.some(o=>intersects(r,o.clear,.025)) ||
        placed.some(s=>intersects(r,s,.065)) || access.some(o=>inside(o,r,.41)) ||
        (ports.length>1 && (ports.some(o=>crosses(o,hub,r)) || inside(hub,r,.43)))) return;
    // A long thin worktop fits against a wall where a circle enclosing it
    // would fail. Check the centre and the edges against the real polygon.
    if (!fits(u,v,lining+.05)) return;
    for (const x of [u-a,u+a]) for (const z of [v-b,v+b]) if (!fits(x,z,lining+.05)) return;
    if ((plan.holes || plan.ring.length>4) &&
        (!fits(u-a,v,lining+.05) || !fits(u+a,v,lining+.05) ||
         !fits(u,v-b,lining+.05) || !fits(u,v+b,lining+.05))) return;
    const choices=name==='chair' ? [offset(p,width/2+.61,0),offset(p,-width/2-.61,0)] :
      [offset(p,0,depth/2+.5)];
    if (name==='bed' || name==='table')
      choices.push(offset(p,width/2+.5,0),offset(p,-width/2-.5,0));
    const approach=choices.find(a=>inside(a,room,-.48) && fits(a.u,a.v,lining+.4) &&
      !shafts.some(s=>inside(a,s,.55)) && !placed.some(s=>inside(a,s,.41)));
    if (!approach) return;
    planToWorld(fr,u,v,probe);
    const box=push(out,probe.x,floor.y+base+height/2,probe.z,width/2,height/2,depth/2,
      fr.yaw+side*Math.PI/2,colour,'prop',true,.95,1.03);
    box.propType=name;
    box.household={fi,variant,backed:!!p.backed};
    placed.push(r);
    access.push(approach);
    return {...p,width,depth,base,box};
  }

  const sides=[0,1,2,3].map(i=>{
    const side=(seed+i)&3;
    const span=side%2 ? d : w, reach=side%2 ? w : d;
    const origin=offset({u,v,side},0,-reach/2);
    const outer=side%2 ? Math.abs(origin.u)>fr.hu-.02 : Math.abs(origin.v)>fr.hv-.02;
    return {origin,span,reach,outer};
  });
  function wall(name,width,depth,height,colour,variant,preferred,base) {
    const order=sides.slice().sort((a,b)=> {
      const score=s=>(s.origin.side===preferred ? 100 : 0)+(s.outer ? 0 : 6)+Math.min(s.span,9);
      return score(b)-score(a);
    });
    for (const extra of [0,.5,1.1]) for (const {origin,span,reach,outer} of order) {
      const z=depth/2+(outer ? lining+.12 : .205)+extra;
      if (span<width+.3 || reach<z+depth/2+(name==='bed' ? .15 : .98)) continue;
      const end=(span-width)/2;
      for (const x of [0,end-.64,.64-end,end-.22,.22-end,end*.44,-end*.44]) {
        if (Math.abs(x)>end-.15) continue;
        const p=offset(origin,x,z);
        p.backed=!outer && extra===0;
        const hit=add(name,p,width,depth,height,colour,variant,base);
        if (hit) return hit;
      }
    }
  }
  return {add,wall};
}
