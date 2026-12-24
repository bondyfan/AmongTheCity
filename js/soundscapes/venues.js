import { BASE, H, dining, gates, island, local } from '../palac/plan.js';
import { level, onSteps, outdoor } from '../clubs/duplex/plan.js';

const near = (d,r) => Math.max(0,1-d/r);
export function arcadeOpening(x,y,z) {
  if (Math.abs(y-BASE)>1.3) return 0;
  const {u,v} = local(x,z);
  let edge = Infinity;
  for (const g of gates) {
    let a = Math.abs(u-g.u), b = Math.abs(v-g.v);
    if (g.side==='N' || g.side==='S') a = Math.max(0,a-g.width/2);
    else b = Math.max(0,b-g.width/2);
    edge = Math.min(edge,Math.hypot(a,b));
  }
  return near(edge,8)**1.5;
}

// Use the actual bodies, not the capacity of a building or a timetable.
// Quiet voices need at least two people within earshot on this floor.
function shoppers(x,y,z) {
  const people = [];
  let weight = 0;
  function add(c,walking) {
    if (!c || c.casualty?.dead || c.group.visible===false) return;
    const p = c.group.position;
    if (Math.abs(y-p.y)>H*.55) return;
    const d = Math.hypot(p.x-x,p.z-z);
    if (d>=26) return;
    weight += near(d,26);
    people.push({x:p.x,z:p.z,walking,id:c.group.id});
  }
  return {add, mix(kind, spill=1) {
    const food = kind==='food', shop = kind==='shop';
    const gain = Math.min(1,weight/5) * (food ? 1.18 : shop ? .39 : .87) * spill;
    if (people.length<2 || !gain) return;
    return { kind, gain, people, hz:spill<1?950:shop?1550:4200, crowd:'gallery',
      detail:food?'glasses':'steps' };
  }};
}

function arcade(palac,x,y,z) {
  const spot = palac.spot({pos:{x,z},y});
  const opening = arcadeOpening(x,y,z);
  if (!spot && !opening || spot && (spot.lift || spot.n<0)) return;
  const group = shoppers(x,y,z);
  for (const [id,c] of palac.visitors.people) {
    const s = palac.visitors.slots.get(id);
    if (!s?.alarm) group.add(c,s?.speed>.25);
  }
  const t = spot?.t;
  const kind = t && dining(t) ? 'food' : t && !island(t) ? 'shop' : 'arcade';
  return group.mix(kind,spot ? 1-.47*opening : .53*opening);
}

function store(rec,x,y,z) {
  if (!rec?.full || Math.abs(y-rec.base-rec.site.floor)>1.5) return;
  const group = shoppers(x,y,z);
  for (const crowd of rec.full.crowds) {
    for (const a of crowd.staff ?? []) group.add(a?.c,false);
    for (const a of crowd.slots ?? []) group.add(a?.c,!crowd.fast);
  }
  return group.mix(rec.full.layout.kind==='fast'?'food':'shop');
}

function club(s,x,y,z) {
  if (s.ride) return;
  const q = s.p.local(x,z), dy = y-s.base;
  const floor = s.floors?.[level(dy)];
  const plan = floor?.plan ?? s.plan;
  const terrace = floor && outdoor(plan.i,q);
  const passage = floor ? !plan.i || onSteps(q,dy) : q.v<s.p.gate;
  const people = [];
  let weight = 0;
  for (const a of (floor ? floor.crowd : s.guests)?.people ?? []) {
    if (a.c.group.visible===false || a.role==='dj' || a.c.casualty?.dead) continue;
    const d = Math.hypot(a.u-q.u,a.v-q.v);
    if (d>15) continue;
    const social = a.role==='talk' || a.role==='sit' || a.drink;
    const acrossGlass = floor && outdoor(plan.i,a)!==terrace;
    weight += near(d,15) * (acrossGlass ? .12 : social ? 1 : .13);
    if (social && !acrossGlass) people.push({...s.p.at(a.u,a.v),id:a.c.group.id,drink:a.drink});
  }
  if (people.length<2) return;
  let bar = 0;
  for (const b of plan.bars) {
    const d = Math.hypot(b.u-q.u,Math.max(0,Math.abs(b.v-q.v)-b.d/2));
    bar = Math.max(bar,near(d,7));
  }
  const kind = terrace?'terrace':bar>.25?'bar':passage?'passage':'floor';
  const gain = Math.min(1,weight/4) * (terrace ? .49 : kind==='passage' ? .19 : .27+.65*bar);
  return { kind,gain,people,hz:passage?1050:terrace?3500:2300,crowd:'bar',
    detail:kind==='bar'?'glasses':null };
}

export function venue(world,x,y,z) {
  const s = world.clubs?.near;
  if (s?.inside(x,z,y)) return club(s,x,y,z);
  const palac = world.interiors?.palac;
  if (palac?.ready && x>=palac.bb.minX-9 && x<=palac.bb.maxX+9 &&
      z>=palac.bb.minZ-9 && z<=palac.bb.maxZ+9) {
    const mix = arcade(palac,x,y,z);
    if (mix) return mix;
  }
  return store(world.stores?.at(x,z),x,y,z);
}
