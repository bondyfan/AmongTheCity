import { Navigation } from '../navigation.js';
import { START, FINISH, distance } from '../../server-city/races/course.js';

// Use the very same road graph rules as the GPS. Copy just the corridor,
// since Navigation marks the roads it owns and the player's route can
// already be in use (or change while the opponent is on another street).
function route(city) {
  const roads=[];
  const widths=new Map();
  for (const r of city.roads) {
    if (r.d!==1 || !r.p?.some(([x,z])=>x>-200 && x<3750 && z>-1650 && z<100)) continue;
    roads.push({...r,_ng:0});
    for (let i=1;i<r.p.length;i++) {
      widths.set(r.p[i-1]+'|'+r.p[i],r.w);
      widths.set(r.p[i]+'|'+r.p[i-1],r.w);
    }
  }
  const nav=new Navigation({roads});
  nav.setDestination(FINISH.x,FINISH.z);
  if (!nav.reroute(START.x,START.z,START.heading) || nav.partial ||
      distance(...nav.route.at(-1))>1 || Math.hypot(nav.route[0][0]-START.x,nav.route[0][1]-START.z)>1)
    throw new Error('Chybí úsek silnice mezi nádražím a Lidlem.');
  const raw=[], cum=nav.routeCum;
  for (let s=0,i=1;s<=Math.ceil(cum.at(-1));s++) {
    while (i<cum.length-1 && cum[i]<s) i++;
    const a=nav.route[i-1], b=nav.route[i];
    const u=(s-cum[i-1])/(cum[i]-cum[i-1]);
    const lane=nav.routeOff[i];
    const width=widths.get(a+'|'+b) ?? (lane ? 4*lane : 5.5);
    raw.push({x:a[0]+u*(b[0]-a[0]),z:a[1]+u*(b[1]-a[1]),lane,width});
  }
  return raw;
}

// Round junctions on a metre grid, blending changes of lane width.
// The grid is a steering and braking reference only. Progress is always
// projected from the physical car, including after a spin or reversing.
export function organizerRoad(city) {
  const raw=route(city), points=[];
  const end=raw.length-1;
  for (let i=0;i<=end;i++) {
    const radius=Math.min(i,end-i,10);
    let x=0,z=0,lane=0,width=0,total=0;
    for (let j=-radius;j<=radius;j++) {
      const p=raw[i+j], w=radius+1-Math.abs(j);
      x+=w*p.x; z+=w*p.z;
      lane+=w*p.lane; width+=w*p.width;
      total+=w;
    }
    points.push({x:x/total,z:z/total,lane:lane/total,room:Math.max(.7,width/(2*total)-1.04)});
  }
  const at=i=>points[Math.max(0,Math.min(end,Math.round(i)))];
  for (let i=0;i<=end;i++) {
    const a=at(i-2), b=at(i+2), p=points[i];
    const length=Math.hypot(b.x-a.x,b.z-a.z);
    p.dx=(b.x-a.x)/length;
    p.dz=(b.z-a.z)/length;
  }
  for (let i=0;i<=end;i++) {
    const a=at(i-4), b=at(i+4);
    points[i].bend=(a.dx*b.dz-a.dz*b.dx)/Math.hypot(b.x-a.x,b.z-a.z);
  }
  function project(body,lo,hi) {
    let best=Infinity, index=0;
    lo=Math.max(0,Math.floor(lo));
    hi=Math.min(end,Math.ceil(hi));
    for (let i=lo;i<=hi;i++) {
      const p=points[i];
      const d=(p.x-body.x)**2+(p.z-body.z)**2;
      if (d<best) { best=d; index=i; }
    }
    const p=points[index], x=body.x-p.x, z=body.z-p.z;
    return {s:index+x*p.dx+z*p.dz,side:z*p.dx-x*p.dz,p};
  }
  return {at,project,end};
}
