// Plan on directed Traffic edges. A route owns only its samples, never a car,
// slot, signal, or junction in the simulation.
import { Vector3 } from 'three';
import { LAYER_Y, TRAFFIC } from '../config.js';
import { laneSide } from '../regions.js';
import { bridgeDeckHeight, roadGradeY } from '../geo.js';
import { bodyGap } from '../traffic-clearance.js';
import { projectEdge } from '../roadlaw.js';

export const distance = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);
const clamp = (x,min,max) => Math.min(max,Math.max(min,x));
const sight = new Vector3(), direction = new Vector3();

export function inView(camera,p) {
  if (!camera?.position) return false;
  if (!camera.isPerspectiveCamera) return distance(camera.position,p)<125;
  sight.set(p.x,p.y+1.6,p.z).sub(camera.position);
  const ahead = sight.dot(camera.getWorldDirection(direction));
  const slope = Math.tan(camera.fov*Math.PI/360)*Math.hypot(1,camera.aspect)/camera.zoom;
  return ahead > -5 && sight.lengthSq()-ahead*ahead < (Math.max(0,ahead)*slope+6)**2;
}

export function passable(e) {
  const r=e?.road;
  return e?.len>0 && e.pts?.length>=2 && e.cum && !e.closed && !e.blocked &&
    (e.eid==null || !e.a?.out || e.a.out.includes(e)) &&
    !r?.closed && !r?.blocked && (r?.w ?? 6)>=3.1 && (e.speed ?? 12)>0 &&
    !/^(footway|cycleway|path|steps|pedestrian|rail|tram|construction)$/.test(r?.t);
}

// Same lane side and longitudinal grade convention as Traffic, including
// reverse twins and the approaches to bridge decks.
function onRoad(ctx,e,s) {
  let i=1;
  while (i<e.pts.length-1 && s>e.cum[i]) i++;
  const [x0,z0]=e.pts[i-1],dx=e.pts[i][0]-x0,dz=e.pts[i][1]-z0;
  const len=e.cum[i]-e.cum[i-1] || 1, t=clamp((s-e.cum[i-1])/len,0,1);
  const r=e.road, w=r?.w ?? 6,side=laneSide();
  // Match Traffic's kerb clearance. On a narrow one-way street there is
  // no opposing lane to preserve and the pump doors need space to open.
  const parked=r && ctx.traffic.kerbOf?.(r)===-(e.offSign ?? 1)*side;
  const inset=parked ? (ctx.traffic.kerbIntrudes ?? 0)+.35 : .24;
  const off=r?.ow && w<6 ? 0 :
    side*Math.max(0,Math.min(w/2-1.26-inset,w*TRAFFIC.laneOffsetK,TRAFFIC.laneOffsetMax));
  const x=x0+t*dx-dz*off/len,z=z0+t*dz+dx*off/len;
  const world=ctx.world ?? ctx.traffic?.world, terrain=world?.terrain;
  const u=(e.off0 ?? 0)+(e.offSign ?? 1)*s;
  const grade=r?.br ? bridgeDeckHeight(r,u,terrain) : r && roadGradeY(r,u,terrain);
  const y=grade!=null ? grade+LAYER_Y.road : world?.heightAt?.(x,z,terrain?.heightAt?.(x,z)) ?? 0;
  return {x,y,z,heading:Math.atan2(-dx,-dz),e,roadS:s,off};
}

export function occupied(ctx,p,others,ignore) {
  const hits=(c,truck=false)=>c && Math.abs((c.y ?? p.y)-p.y)<3 &&
    Math.abs(c.x-p.x)<16 && Math.abs(c.z-p.z)<16 &&
    bodyGap(p.x,p.z,p.heading,8.2,2.52,c.x,c.z,c.heading ?? 0,truck ? 8.2 : c.len ?? 4.7,truck ? 2.52 : c.wid ?? 1.9)<.25;
  for (const u of others) if (u!==ignore && hits(u.pose,true)) return true;
  for (const car of ctx.vehicles?.cars ?? []) if (hits(car)) return true;
  for (const car of ctx.traffic?.cars ?? []) if (!ctx.vehicles?.cars?.has?.(car) && hits(car)) return true;
  for (const b of ctx.traffic?.blockers ?? []) if (hits(b.hull ?? b)) return true;
  const a=ctx.player?.pos;
  return !!a && Math.abs((a.y ?? p.y)-p.y)<3 &&
    bodyGap(p.x,p.z,p.heading,8.2,2.52,a.x,a.z,0,.8,.8)<.5;
}

export function unsafe(ctx,p,fires) {
  if (!Number.isFinite(p.y) || !passable(p.e)) return true;
  for (const f of fires) {
    if (distance(p,f)>=f.radius+5.25 || Math.abs(f.groundY-p.y)>=4) continue;
    const dx=f.x-p.x,dz=f.z-p.z,s=Math.sin(p.heading),c=Math.cos(p.heading);
    // Measure to the nearest point of the body. The bumper needs more
    // clearance than the flank of a truck passing parallel to the rubble.
    const along=Math.max(0,Math.abs(s*dx+c*dz)-4.1);
    const across=Math.max(0,Math.abs(c*dx-s*dz)-1.26);
    if (Math.hypot(along,across)<f.radius+.9) return true;
  }
  const world=ctx.world ?? ctx.traffic?.world;
  if (!world?.buildingHitAt) return false;
  for (const k of [-3.6,0,3.6]) {
    const x=p.x+Math.sin(p.heading)*k,z=p.z+Math.cos(p.heading)*k;
    if (world.buildingHitAt(x,p.y+1.4,z)) return true;
  }
  return false;
}

function stops(ctx,f,avoid) {
  const seen=new Set(), list=[];
  const offer=e=>{
    if (seen.has(e) || avoid.has(e) || !passable(e) || e.len<11 || e.road?.br || e.road?.tun) return;
    seen.add(e);
    const q=projectEdge(e,f.x,f.z,{});
    if (q.d>51) return;
    const used=new Set();
    for (let k=-9;k<=9;k++) {
      const s=clamp(q.s+k*4,5.25,e.len-5.25);
      if (used.has(s)) continue;
      used.add(s);
      const p=onRoad(ctx,e,s),d=distance(p,f);
      if (d<Math.max(12,f.radius+6) || d>50 || Math.abs(p.y-f.groundY)>5) continue;
      const side=Math.abs((p.x-f.x)*Math.cos(p.heading)-(p.z-f.z)*Math.sin(p.heading));
      const cost=Math.abs(d-Math.max(17,f.radius+8))+Math.max(0,7-side)*1.6+
        Math.abs(p.y-f.groundY)*2+(e.road?.w<5 ? 7 : 0);
      list.push({e,s,p,cost});
    }
  };
  if (ctx.traffic.edgesNear) ctx.traffic.edgesNear(f.x,f.z,offer);
  else ctx.traffic.edges?.forEach(offer);
  return list.sort((a,b)=>a.cost-b.cost);
}

// Search backwards for a connected approach, forwards for a departure.
// Never jump to the nearest unconnected road at a dead end.
function trace(ctx,q,back,avoid) {
  const queue=[{e:q.e,start:q.s,prev:null,base:0}],seen=new Set();
  let best=null,score=Infinity;
  for (let i=0;i<queue.length && i<100;i++) {
    const n=queue[i],e=n.e;
    if (seen.has(e) || avoid.has(e) || !passable(e)) continue;
    seen.add(e);
    const total=n.base+(back ? n.start : e.len-n.start);
    // On a retry do not invent a new station just beyond the obstruction.
    if (total>=(back && avoid.size ? 180 : 55)) {
      const length=Math.min(total,205), end=n.start+(back ? -1 : 1)*(length-n.base);
      const p=onRoad(ctx,e,end), away=distance(p,q.p);
      const visible=inView(ctx.camera,p);
      const eye=ctx.camera?.position ?? ctx.player?.pos;
      if (away>40 && (!back || !eye || distance(eye,p)>(visible ? 135 : 30))) {
        const cost=205-length+Math.max(0,135-away)*1.5+(visible ? 90 : 0);
        if (cost<score) {
          score=cost;
          best={...n,end};
          if (!score) break;
        }
      }
    }
    if (total>=205) continue;
    for (const next of (back ? e.a?.inn : e.b?.out) ?? []) {
      if (next===e.twin || seen.has(next) || !next || queue.length>=160) continue;
      queue.push({e:next,start:back ? next.len : 0,prev:n,base:total});
    }
  }
  if (!best) return null;
  const parts=[];
  for (let n=best;n;n=n.prev) {
    const end=n.end ?? (back ? 0 : n.e.len);
    parts.push({e:n.e,a:back ? end : n.start,b:back ? n.start : end});
  }
  return back ? parts : parts.reverse();
}

function samples(ctx,parts) {
  const raw=[];
  for (const {e,a,b} of parts) {
    const n=Math.max(1,Math.ceil((b-a)/1.6));
    for (let i=0;i<=n;i++) {
      const p=onRoad(ctx,e,a+(b-a)*i/n);
      const prev=raw.at(-1);
      if (prev && distance(p,prev)>5) return null;
      if (!prev || distance(p,prev)>.04) raw.push(p);
    }
  }
  // Soften the corner between offset lanes before computing arclength.
  const path=[];
  for (let i=0;i<raw.length;i++) {
    const p={...raw[i]};
    if (i && i<raw.length-1) {
      for (const k of ['x','y','z']) p[k]=(raw[i-1][k]+p[k]*2+raw[i+1][k])/4;
    }
    const prev=path.at(-1),d=prev ? distance(prev,p) : 0;
    if (prev && Math.abs(p.y-prev.y)>.48+d*.33) return null;
    p.s=(prev?.s ?? 0)+d;
    path.push(p);
  }
  for (let i=0;i<path.length;i++) {
    const a=path[Math.max(0,i-2)],b=path[Math.min(path.length-1,i+2)];
    path[i].heading=Math.atan2(a.x-b.x,a.z-b.z);
    const turn=Math.abs(Math.sin((path[i].heading-a.heading)*.5));
    path[i].limit=Math.min(clamp((path[i].e.speed ?? 12)*1.17,6,17),17/(1+turn*9));
  }
  for (let i=path.length-2;i>=0;i--)
    path[i].limit=Math.min(path[i].limit,Math.sqrt(path[i+1].limit**2+7*(path[i+1].s-path[i].s)));
  return path;
}

export function poseAt(path,s) {
  let lo=0,hi=path.length-1;
  while (hi-lo>1) {
    const mid=(hi+lo)>>1;
    if (path[mid].s<s) lo=mid;
    else hi=mid;
  }
  const a=path[lo],b=path[hi],k=clamp((s-a.s)/(b.s-a.s || 1),0,1);
  const h=b.heading-a.heading;
  const q=k<.5?a:b;
  return {x:a.x+(b.x-a.x)*k,y:a.y+(b.y-a.y)*k,z:a.z+(b.z-a.z)*k,
    heading:a.heading+Math.atan2(Math.sin(h),Math.cos(h))*k,
    pitch:Math.atan2(b.y-a.y,b.s-a.s),limit:a.limit,e:q.e,roadS:q.roadS,off:q.off};
}

export function responseRoute(ctx,f,fires,units,avoid,canDeploy) {
  if (!ctx.traffic) return null;
  let fallback=null;
  let probes=0;
  for (const q of stops(ctx,f,avoid)) {
    if (occupied(ctx,q.p,units) || unsafe(ctx,q.p,fires)) continue;
    if (++probes>(fallback ? 6 : 24)) break;
    if (!canDeploy(q.p)) continue;
    const parts=trace(ctx,q,true,avoid);
    if (!parts) continue;
    const path=samples(ctx,parts);
    if (!path || occupied(ctx,path[0],units) || path.some(p=>unsafe(ctx,p,fires))) continue;
    const exit=trace(ctx,q,false,avoid);
    const leave=exit && samples(ctx,exit);
    if (leave && !leave.some(p=>unsafe(ctx,p,fires))) return {path,leave};
    fallback ??= {path,leave:null};
  }
  return fallback;
}
