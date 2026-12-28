import { named, centre } from './sources.mjs';
import { polygonArea, distPointToSegment as distance, pointInPolygon } from '../../js/geo.js';

export const dist=([a,b],[x,z])=>Math.hypot(x-a,z-b);
export const contains=(f,p)=>pointInPolygon(...p,f.o) && !f.i?.some(h=>pointInPolygon(...p,h));
export const same=(a,b)=>a && b && a.trim().toLowerCase()===b.trim().toLowerCase();
export const area=f=>Math.abs(polygonArea(f.o));
export function wall(f,p) {
  return Math.min(...f.o.map((q,i)=>distance(...p,...q,...f.o[(i+1)%f.o.length])));
}
export const isBuilding=f=>f.u==='butcher'||named(f);
export const isPoint=v=>v.t==='butcher'||named({n:v.n,u:v.t});

export function neighbourhood(data) {
  const grid=new Map();
  for(const k of ['buildings','venues','roads','barriers','trees','water','rails','furniture']) {
    for(const f of data[k]||[]) {
      let x0=Infinity,z0=Infinity,x1=-Infinity,z1=-Infinity;
      const p=f.o||f.p||f;
      for(const [x,z] of Array.isArray(p[0])?p:[p]) {
        x0=Math.min(x,x0);x1=Math.max(x,x1);z0=Math.min(z,z0);z1=Math.max(z,z1);
      }
      for(let i=Math.floor((x0-35)/64);i<=Math.floor((x1+35)/64);i++)
        for(let j=Math.floor((z0-35)/64);j<=Math.floor((z1+35)/64);j++) {
          const key=i+','+j;
          if(!grid.has(key))grid.set(key,{buildings:[],venues:[],roads:[],barriers:[],trees:[],water:[],rails:[],furniture:[]});
          grid.get(key)[k].push(f);
        }
    }
  }
  return ([x,z])=>grid.get(Math.floor(x/64)+','+Math.floor(z/64));
}

export function resolve(data) {
  const near=neighbourhood(data),rows=[],houses=data.buildings.filter(isBuilding);
  const venues=data.venues.filter(isPoint);
  function host(r) {
    const {p,n}=r;
    const buildings=(near(p)?.buildings||[]).filter(f=>!f.sealed && !(f.y>.5) && f.t!=='roof' &&
      f.o.length>=3 && !f.i?.some(h=>pointInPolygon(...p,h)));
    const inside=buildings.filter(f=>contains(f,p)).sort((a,b)=>area(a)-area(b));
    if(inside.length)return inside[0];
    const edge=buildings.filter(f=>wall(f,p)<(isBuilding(f)&&same(n,f.n)?5:.85));
    if(edge.length===1)return edge[0];
  }
  for(const v of venues) {
    const {p,n}=v;
    const f=host(v);
    // Two Makovec points in Senimo, only one has a known floor. Prefer
    // the ground-floor record. Never pool arbitrary chain names.
    const prev=rows.find(r=>(same(n,r.n) || (!n && !r.n)) && (dist(r.p,p)<.35 ||
      (n==='Makovec' && f?.n==='Senimo' && f===r.f)));
    if(prev)prev.points.push(v);
    else rows.push({p,n,f,points:[v],raw:[],level:v.level,indoor:v.indoor});
  }
  for(const b of houses) {
    // A named house can have an unrelated name and the tenant's trade.
    const r=rows.find(r=>r.f===b && same(r.n,b.n)) || rows.find(r=>r.f===b);
    if(r)r.b=b;
    else if(rows.some(r=>r.b && same(r.n,b.n) && b.o.some(q=>wall(r.b,q)<.15)))continue;
    else rows.push({p:centre(b.o),n:b.n,b,f:b,points:[],raw:[]});
  }
  for(const a of data.raw||[]) {
    const {p,n}=a;
    const f=host(a);
    const r=rows.find(r=>r.points.some(v=>dist(v.p,p)<1)) ||
      rows.find(r=>r.b && r.b===f && (!n || !r.n || same(n,r.n) || (!r.points.length && !r.raw.length))) ||
      rows.find(r=>a.building && r.b && !n && !r.n && dist(r.p,p)<1) ||
      rows.find(r=>same(n,r.n) && (!f || r.f===f) && (dist(r.p,p)<12 || (r.b && wall(r.b,p)<6)));
    if(r) {
      r.raw.push(a.id);
      if(a.level==='0' && r.points.length>1)r.p=p;
      if(!r.points.length && (!a.building || !r.position)) { r.p=p;r.position=true; }
      r.level??=a.level;
      r.indoor??=a.indoor;
      r.conflict||=a.conflict;
    } else rows.push({p,n,f,points:[],raw:[a.id],level:a.level,indoor:a.indoor,conflict:a.conflict,position:true});
  }
  return {rows,near,houses,venues};
}
