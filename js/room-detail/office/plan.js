// Plan coordinates are left-handed. In a room x follows u, z runs from
// the hall to the windows. A furnishing's front is its local positive Z.
import { planToWorld } from '../../interiors.js';
import { INTERIOR } from '../../config.js';

const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi,n));
const reveal = INTERIOR.extT+INTERIOR.linT+.055;
const agendas = new WeakMap();

function agenda(plan, floor, fi) {
  const {fr,entrance:e} = plan;
  const entry = !fi && e && {
    u:(e.x-fr.cx)*fr.ux+(e.z-fr.cz)*fr.uz,
    v:(e.x-fr.cx)*fr.vx+(e.z-fr.cz)*fr.vz,
  };
  const rooms = [];
  for (const r of floor.rooms) {
    if (r.kind !== 'office') continue;
    const w=r.u1-r.u0, d=r.v1-r.v0;
    const mid=planToWorld(fr,r.u0+w/2,r.v0+d/2,{});
    if (!plan._foot(mid.x,mid.z,.28)) continue;
    const dist = entry ? Math.hypot(entry.u-clamp(entry.u,r.u0,r.u1),
      entry.v-clamp(entry.v,r.v0,r.v1)) : 0;
    rooms.push({r,area:w*d,w,d,dist});
  }
  const roles = new Map();
  // Prioritise the front office, then keep at least half the rooms for work.
  // Shallow bays suit a coffee point, deeper ones take a conference table.
  function take(role, list) {
    const chosen=list.find(a=>!roles.has(a.r));
    if (chosen) roles.set(chosen.r,role);
  }
  const n=rooms.length, seed=(plan.id+fi*17)>>>0;
  if (entry && (n>1 || rooms[0]?.area>=17))
    take('reception',rooms.slice().sort((a,b)=>a.dist-b.dist || b.area-a.area));
  if (n>=4 || (fi && n>=2 && seed%2)) {
    take('meeting',rooms.filter(a=>a.w>=3.65 && a.d>=3.55)
      .sort((a,b)=>Math.abs(a.area-26)-Math.abs(b.area-26) || a.dist-b.dist));
  }
  if (n>=5 || (fi && n>=2 && !roles.size)) {
    take('kitchen',rooms.filter(a=>a.area>=9).sort((a,b)=>a.area-b.area || b.dist-a.dist));
  }
  if (n>=8) take('archive',rooms.slice().sort((a,b)=>a.area-b.area || b.dist-a.dist));
  const result={roles,entry};
  agendas.set(floor,result);
  return result;
}

const overlap = (a,b) => a.x0<b.x1 && a.x1>b.x0 && a.z0<b.z1 && a.z1>b.z0;
const rect = (x,z,w,d) => ({x0:x-w/2,x1:x+w/2,z0:z-d/2,z1:z+d/2});

export function workspace({plan,floor,room,fi,out,push}) {
  const {roles,entry} = agendas.get(floor) ?? agenda(plan,floor,fi);
  const w=room.u1-room.u0, d=room.v1-room.v0, {fr}=plan;
  const corridor=room.kind==='corridor';
  const side=corridor || room.v0>=(floor.corridorV??0) ? 1 : -1;
  const edge=side>0 ? room.v0 : room.v1;
  const toWorld=(x,z)=>planToWorld(fr,room.u0+x,edge+side*z,{});
  const seed=(Math.imul(plan.id+fi*37,2654435761)^Math.round(room.u0*113+room.v0*29))>>>0;
  let role=corridor ? 'corridor' : room.officeRole ?? roles.get(room) ??
    (w>=4.15 && d>=4.7 && w*d>=23 && (d>8 || seed%5) ? 'open' : 'office');
  const blocked=[], doors=[];
  const block=(x,z,width,depth)=>blocked.push(rect(x,z,width,depth));
  for (const wall of floor.walls) {
    if (!wall.gaps?.length || wall.u1<room.u0 || wall.u0>room.u1) continue;
    for (const [a,b] of wall.gaps) {
      const t=(a+b)/2;
      const x=wall.u0+t*(wall.u1-wall.u0)-room.u0, z=(wall.v0+t*(wall.v1-wall.v0)-edge)*side;
      if (x<-.01 || x>w+.01 || z<-.01 || z>d+.01) continue;
      const across=wall.v0===wall.v1;
      const gap=(b-a)*Math.hypot(wall.u1-wall.u0,wall.v1-wall.v0), span=gap+.36;
      block(x,z,across?span:2.24,across?2.24:span);
      // The directory stands proud of the wall. Keep the folded door and
      // its handle accessible on either side of the opening in the hall.
      if (corridor && across) block(x,z,3*gap+.46,.92);
      if (across && z<.01) doors.push(x);
    }
  }
  for (const r of [plan.core?.shaft,plan.lift?.shaft,...floor.open]) {
    if (r) block((r.u0+r.u1)/2-room.u0,((r.v0+r.v1)/2-edge)*side,r.u1-r.u0+.36,r.v1-r.v0+.36);
  }
  const door=doors[0]??w/2;
  const path=floor.entryPath;
  if (path) block((path.u0+path.u1)/2-room.u0,((path.v0+path.v1)/2-edge)*side,path.u1-path.u0,path.v1-path.v0);
  if (entry) {
    const x=entry.u-room.u0, z=(entry.v-edge)*side;
    // Open leaves and a clear turn just beyond the street threshold. Allow
    // an offset route to the corridor, even through a gable or skew entrance.
    block(x,z,2.52,2.52);
    if (!corridor && doors.length && x>=-.48 && x<=w+.48 && z>=-.48 && z<=d+.48) {
      const aisle=clamp(x,.76,w-.76);
      block((x+aisle)/2,z,Math.abs(x-aisle)+1.15,1.15);
      block(aisle,z/2,1.15,Math.abs(z)+1.15);
      block((aisle+door)/2,.72,Math.abs(door-aisle)+1.15,1.04);
    }
  }
  if (corridor) block(w/2,d/2,w,1.18);
  // A shallow plan can have units spanning the entire building, in which
  // case corridorLayout also declares a corridor through those same rooms.
  else if (floor.corridorV>room.v0 && floor.corridorV<room.v1)
    block(w/2,(floor.corridorV-edge)*side,w,1.17);

  const fits = (a) => {
    if (a.x0<.19 || a.x1>w-.19 || a.z0<.19 || a.z1>d-.19 || blocked.some(b=>overlap(a,b))) return false;
    // The true polygon can cut diagonally through a bay. Keep whole groups
    // together, especially chairs, screens and their desks.
    const split=plan.holes?.length || plan.ring.length>4;
    const xs=split ? [a.x0,(a.x0+a.x1)/2,a.x1] : [a.x0,a.x1];
    const zs=split ? [a.z0,(a.z0+a.z1)/2,a.z1] : [a.z0,a.z1];
    for (const x of xs) for (const z of zs) {
      const p=toWorld(x,z);
      if (!plan._foot(p.x,p.z,reveal)) return false;
    }
    return true;
  };
  // The perimeter lining is thicker than a partition. Move outer groups
  // inward together before checking the real polygon, including courtyards.
  const border=(a,b)=>Math.max(.195,reveal+.025-Math.abs(a-b));
  const left=border(room.u0,-fr.hu), right=border(room.u1,fr.hu);
  const near=border(edge,-side*fr.hv), far=border(edge+side*d,side*fr.hv);
  let variant=seed;
  function place(x,z,face,width,depth,build) {
    const across=face%2;
    const dx=across?depth:width, dz=across?width:depth;
    if (dx+left+right>w || dz+near+far>d) return false;
    x=clamp(x,left+dx/2,w-right-dx/2);
    z=clamp(z,near+dz/2,d-far-dz/2);
    const bounds=rect(x,z,dx,dz);
    if (!fits(bounds)) return false;
    blocked.push(bounds);
    const yaw=fr.yaw+(side>0?2-face:face)*Math.PI/2;
    const origin=toWorld(x,z), c=Math.cos(yaw), s=Math.sin(yaw);
    variant=(Math.imul(variant,1664525)+1013904223)>>>0;
    const office={role,variant,fi};
    const piece=(type,u,y,v,b,h,t,col,turn=0)=>{
      const b0=push(out,origin.x+c*u+s*v,floor.y+y+h/2,origin.z-s*u+c*v,
        b/2,h/2,t/2,yaw+turn,col,'prop',true,.94,1.04);
      if (type==='desk' && role!=='open') office.role=role='office';
      b0.propType=type;
      b0.office=office;
      return b0;
    };
    build(piece,variant);
    return true;
  }
  return {w,d,door,role,seed,place};
}
