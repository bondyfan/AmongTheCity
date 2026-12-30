import { local } from './panel-plan.js';
import { roomUse } from './room-detail/scope.js';
import { seededRnd } from './wardrobe.js';

export function roomAt(plan,fi,pos) {
  const {u,v}=local(plan.fr,pos.x,pos.z);
  const rooms=plan.floors[fi].rooms;
  // A corridor can overlap an entire shallow office or flat.
  const inside=r=>r.u0<u && r.u1>u && r.v0<v && r.v1>v;
  return rooms.find(r=>r.kind==='corridor' && inside(r)) ?? rooms.find(inside);
}

const dist2=(b,c)=>(c.x-b.x)**2+(c.z-b.z)**2;
function offset(b,x,z) {
  const c=Math.cos(b.yaw),s=Math.sin(b.yaw);
  return {x:b.x+c*x+s*z,z:b.z-s*x+c*z};
}

function sofa(b,items,random,evening) {
  if (b.hx<.58) return;
  const spot=offset(b,0,.115);
  const tv=items.find(a=>a.propType==='tv' && Math.cos(a.yaw-b.yaw)<-.95 &&
    Math.cos(Math.atan2(a.x-b.x,a.z-b.z)-b.yaw)>.79);
  const activity=tv && random()<(evening ? .76 : .51) ? 'television' : random()<.56?'reading':'lounge';
  return {...spot,b,heading:b.yaw+Math.PI,cushion:.083,activity,
    target:activity==='television'?tv:null};
}

function workstation(b,items) {
  const office=b.office;
  let chair,monitor;
  if (office) {
    chair=items.find(a=>a.propType==='chair' && a.office===office);
    monitor=items.find(a=>a.propType==='monitor' && a.office===office);
    if (!monitor) return;
  } else {
    // At home the chair sits at the short end of a table, facing across it.
    chair=items.find(a=>a.propType==='chair' &&
      Math.abs(Math.sqrt(dist2(a,b))-b.hx-.31)<.025 &&
      Math.cos(Math.atan2(b.x-a.x,b.z-a.z)-a.yaw)>.98);
  }
  if (!chair) return;
  const heading=office?b.yaw:chair.yaw+Math.PI;
  const spot=offset(chair,0,office?-.099:.048);
  return {...spot,b:chair,heading,cushion:.036,activity:'work',target:b,monitor};
}

// The roster belongs to one activation, independent of which door the
// visitor uses. Keep assignments steady across an hour change in plain view.
export function residentRoster(m,hour) {
  const {plan:p}=m;
  if (m.damaged || !p.occupants || !['office','house','flats'].includes(p.use)) return;
  const office=p.use==='office', flats=p.use==='flats';
  if (!roomUse(p,0,m.f) && !(flats && roomUse(p,1,m.f))) return;
  const day=hour>=7 && hour<18, evening=hour>=17 && hour<23;
  const random=seededRnd((p.id ^ 0x12840af)>>>0);
  const night=hour<6 || hour>=23;
  if (office && !day && (night || random()>.24)) return [];
  const rooms=new Map();
  for (const b of m.pieces) {
    const fi=b.office?.fi ?? b.household?.fi;
    if (fi==null || b.dead || (flats && !b.flat) || !roomUse(p,fi,m.f)) continue;
    const r=roomAt(p,fi,b);
    if (!r || r.kind==='corridor') continue;
    if (!rooms.has(r)) rooms.set(r,[]);
    rooms.get(r).push(b);
  }

  const seats=[];
  for (const [room,items] of rooms) {
    for (const b of items) {
      let seat,weight;
      const fi=b.office?.fi ?? b.household?.fi;
      if (b.propType==='sofa') {
        seat=sofa(b,items,random,evening);
        weight=1.1;
      } else if (b.propType==='tub' && b.household?.variant==='tub' && b.hx>.79) {
        seat={...offset(b,-.29,0),b,height:.16,heading:b.yaw-Math.PI/2,activity:'bath'};
        weight=evening || hour>=6 && hour<9 ? .85 : .29;
      } else if (b.propType==='desk' || b.propType==='reception' || b.household?.variant==='dining') {
        seat=workstation(b,items);
        weight=office ? (b.propType==='reception'?3:1) : day ? .97 : .32;
      }
      if (!seat || Math.abs(m.supportY(seat.x,seat.z,p.floors[fi].y+.08)-p.floors[fi].y)>.045) continue;
      // Collision boxes use absolute map altitude, actor poses use the floor.
      seat.height??=seat.b.top-p.floors[fi].y+seat.cushion;
      if (seat.b.office && seat.b.office.role==='reception') room.reception=true;
      seats.push({...seat,fi,flat:room.flat,room,score:random()*weight+(fi===0 ? .12 : 0)});
    }
  }
  // With no fitted seats the original free-space routine can still run.
  if (!seats.length) return;
  seats.sort((a,b)=>b.score-a.score);
  const active=[],units=new Set();
  for (const seat of seats) {
    const key=seat.fi+':'+seat.flat;
    if (flats && units.has(key)) continue;
    if (active.some(a=>a.fi===seat.fi && dist2(a,seat)<.85**2)) continue;
    active.push(seat);
    units.add(key);
  }
  const fraction=office ? (day ? .83 : .09) : night ? .25 : evening ? .9 : .62;
  const cap=office?16:flats?14:3;
  const count=Math.floor(active.length*fraction+random());
  const roster=active.slice(0,Math.min(p.occupants,cap,Math.max(night?0:1,count)));
  // The door may be in view while the far end of the building is dressing.
  const entry=p.entrance;
  if (entry) roster.sort((a,b)=>a.fi-b.fi || dist2(a,entry)-dist2(b,entry));
  return roster;
}

// The finish batch can be packed before all the individual bodies have
// streamed in. Reserve their props when the floor is furnished.
export function prepareSeats(m,hour) {
  for (const seat of m.residentSeats??[]) {
    if (seat.b.footrest) delete seat.b.footrest;
    if (seat.monitor) delete seat.monitor.working;
    else if (seat.activity==='work') delete seat.target.laptop;
    else if (seat.target) delete seat.target.playing;
  }
  m.residentSeats=residentRoster(m,hour);
  for (const {x,z,b,activity,target,monitor} of m.residentSeats??[]) {
    if (b.propType==='sofa') b.footrest=true;
    if (monitor) monitor.working=true;
    else if (activity==='work')
      target.laptop=Math.sign((x-target.x)*Math.cos(target.yaw)-(z-target.z)*Math.sin(target.yaw));
    else if (activity==='television') target.playing=true;
  }
}

export function panelSofa(h,unit,seed) {
  const b=h.static?.find(a=>a.sofaFor===unit.door.id);
  if (!b || b.hx<.75) return;
  const {ux,uz,vx,vz}=h.p.fr;
  const heading=Math.atan2(vx*unit.side,vz*unit.side);
  // Use the cushion by the aisle so feet and knees miss the coffee table.
  const along=b.hx-.36;
  const x=b.x-along*ux-.135*unit.side*vx,z=b.z-along*uz-.135*unit.side*vz;
  return {b,x,z,heading,height:.454,activity:seed%2?'reading':'lounge'};
}
