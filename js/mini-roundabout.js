import { KERB_W } from './streets.js';
import { nearestSeg } from './roadsegments.js';

// Meet on one plane at compact, closed, at-grade roundabouts. Larger
// circles can follow a hillside. Never flatten a bridge or a slip road.
const centres = new WeakMap();
export const APPROACH_LENGTH = 28;

// Some turning circles are a single closed service way. Other service
// ways can end on its asphalt between two sampled nodes. Fit the surface
// without turning the loop into a one-way roundabout in the routing graph.
const access = r => r.t==='service' && r.d && !r.rb && !r.br && !r.l &&
  !r.tunnel && !r.tun && !r._abut?.length && !r._chain &&
  (!r.s || r.s==='asphalt') && r.w>=3 && r.w<=6;

export function noteServiceLoop(r,grid,size,nodeAt) {
  const p=r.p;
  if (!access(r) || p?.length<9 || !(r._len>=18 && r._len<=51) ||
      p[0][0]!==p.at(-1)[0] || p[0][1]!==p.at(-1)[1]) return;
  let x=0,z=0;
  for (let k=1;k<p.length;k++) {
    const [a,b]=p[k-1], [c,d]=p[k], w=Math.hypot(c-a,d-b)/(2*r._len);
    x+=(a+c)*w; z+=(b+d)*w;
  }
  const radius=r._len/(2*Math.PI), near={};
  nearestSeg(r,x,z,10,near);
  const inside=near.d-r.w/2;
  if (inside<1 || inside>3.5 || near.d<.84*radius) return;
  let outer=0, area=0;
  for (let k=1;k<p.length;k++) {
    const [a,b]=p[k], [u,v]=p[k-1];
    area+=(u-x)*(b-z)-(v-z)*(a-x);
    outer=Math.max(outer,Math.hypot(a-x,b-z));
    for (const arm of nodeAt(a,b).arms)
      if (arm.r!==r && (!access(arm.r) || !arm.end)) return;
  }
  // Reject a doubled-back line or a self-crossing drive.
  if (outer>1.16*radius || Math.abs(area)<.85*r._len*radius) return;

  // Use the existing segment buckets. Only outward-pointing approaches
  // with an actual overlap qualify, never a parallel lane passing nearby.
  const reach=outer+r.w/2+1, arms=new Map();
  for (let i=Math.floor((x-reach)/size);i<=Math.floor((x+reach)/size);i++)
    for (let j=Math.floor((z-reach)/size);j<=Math.floor((z+reach)/size);j++)
      for (const {r:a,i:k} of grid.get(i+','+j) ?? []) {
        if (a===r || !access(a) || a._len<4 || arms.has(a)) continue;
        for (const end of [0,a.p.length-1]) {
          if (end ? k!==end-1 : k!==0) continue;
          const [u,v]=a.p[end], [b,c]=a.p[end ? end-1 : 1];
          const dist=Math.hypot(u-x,v-z);
          if (dist<radius*.8 || dist>reach ||
              (u-x)*(b-u)+(v-z)*(c-v)<.6*dist*Math.hypot(b-u,c-v)) continue;
          if (nodeAt(u,v).arms.some(t=>t.r!==r && t.r!==a)) continue;
          nearestSeg(r,u,v,r.w/2+Math.min(1,a.w/4),near);
          if (Number.isFinite(near.d)) arms.set(a,end);
        }
      }
  if (arms.size<2) return;
  const centre=[x,z];
  centres.set(r,{ring:centre});
  r._isl=[x,z,Math.min(2.5,inside)];
  r._serviceLoop=outer-r.w/2+.25;
  for (const [a,end] of arms) {
    const tie=centres.get(a) ?? {};
    tie[end ? 'end' : 'start']=centre;
    centres.set(a,tie);
    a._loopMouth=(a._loopMouth ?? 0) | (end ? 2 : 1);
    (a._ringAt ??= []).push(end ? a._len : 0);
  }
}

// The low sett dome and its asphalt apron share the ring's level.
export function serviceIslandY(r,x,z) {
  const [cx,cz,radius]=r._isl, d=Math.hypot(x-cx,z-cz);
  if (d>r._serviceLoop) return;
  return d>radius ? 0 : .04+.05*Math.max(0,1-d/(radius-KERB_W));
}

export function loopDistance(r,s) {
  return r._serviceLoop ? 0 : Math.min(r._loopMouth & 1 ? s : Infinity,
    r._loopMouth & 2 ? r._len-s : Infinity);
}

export function noteMiniRing(ways,x,z,radius) {
  if (radius > 8 || ways.some(r => r.br || r.l || r._abut?.length || r._chain)) return;
  const ends = new Map(), arms = new Set();
  for (const r of ways) {
    for (const p of [r.p[0],r.p.at(-1)]) {
      const key=p.join(',');
      ends.set(key,(ends.get(key) ?? 0)+1);
    }
    for (const pin of r._pins ?? []) {
      if (!pin.node._ring || pin.node._ovl) continue;
      for (const arm of pin.node.arms) {
        const a = arm.r;
        if (!a.d || a.rb) continue;
        if (!arm.end || a.br || a.l || a._abut?.some(s => Math.abs(s-arm.s)<16) || a._chain || a.t?.endsWith('_link')) return;
        arms.add(arm);
      }
    }
  }
  if (!arms.size || [...ends.values()].some(n => n!==2)) return;
  const centre = [x,z];
  for (const r of ways) centres.set(r,{ring:centre});
  for (const arm of arms) {
    const profile = centres.get(arm.r) ?? {};
    profile[arm.i===0 ? 'start' : 'end'] = centre;
    centres.set(arm.r,profile);
  }
}

// Applied before the profile is cached and shared with mesh workers. No
// per-frame grading, no separate visual/collision height, no graph mutation.
export function miniRingGrade(way, profile, terrain, surveyOf) {
  const tie=centres.get(way);
  if (!tie || !profile) return profile;
  const {n,ds}=profile, y=new Float32Array(profile.y), survey=surveyOf(terrain);
  let ready=profile.ready;
  function level(point) {
    if (terrain.ready && !terrain.ready(...point)) ready=false;
    return survey.heightAt(...point);
  }
  if (tie.ring) y.fill(level(tie.ring));
  else for (const end of [false,true]) {
    const centre=end ? tie.end : tie.start;
    if (!centre) continue;
    const goal=level(centre), length=(n-1)*ds;
    let reach=Math.min(APPROACH_LENGTH,length*(tie.start && tie.end ? .5 : 1));
    for (const pin of way._pins ?? []) {
      const d=end ? length-pin.s : pin.s;
      if (d>.05 && !pin.node._ovl) reach=Math.min(reach,d);
    }
    if (reach<=0) continue;
    const flat=way._loopMouth & (end ? 2 : 1) ? Math.min(reach*.4,way.w+1)
      : Math.min(reach*.25,(way.w ?? 4)*.5);
    for (let k=0;k<n && k*ds<reach;k++) {
      const i=end ? n-1-k : k;
      const t=Math.max(0,(k*ds-flat)/(reach-flat));
      y[i]=goal+(y[i]-goal)*t*t*(3-2*t);
    }
  }
  return {...profile,y,ready};
}
