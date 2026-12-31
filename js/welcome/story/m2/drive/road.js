import { STATION, distance } from '../../../kuba/route.js';
import { lane } from './lane.js';
import { merge, offset } from './site.js';

const clamp = v=>Math.max(0,Math.min(1,v));
export function course(from) {
  const nose=offset(from,0,6);
  const raw=[
    [from.x,from.z,21],[nose.x,nose.z],[merge.x,merge.z,30],...lane,
    [110,-82,13],[110.7,-78.3],[112.7,-76.6],[116.1,-76],
    [STATION.x,STATION.z],[STATION.x+7,STATION.z+.16,0],
  ];
  const segments=[];
  let length=0, limit, last;
  function push(x,z) {
    if (last) {
      const len=distance(last,{x,z});
      if (len<.01) return;
      const dx=(x-last.x)/len, dz=(z-last.z)/len;
      segments.push({...last,len,dx,dz,at:length,limit});
      length+=len;
    }
    last={x,z};
  }
  // Give shallow bends longer tangents at speed. Keep the tight junctions
  // and the station approach inside their original eight metre cutbacks.
  for (let i=0;i<raw.length;i++) {
    const [x,z,v]=raw[i];
    if (!i || i===raw.length-1) push(x,z);
    else {
      const [u,w]=raw[i-1], [r,t]=raw[i+1];
      const bend=Math.abs((u-x)*(t-z)-(w-z)*(r-x))/(Math.hypot(u-x,w-z)*Math.hypot(r-x,t-z));
      const reach=bend<.07 ? 24 : bend<.16 ? 12 : 8;
      const arm=([a,b])=>{
        const k=Math.min(.46,reach/Math.hypot(a-x,b-z));
        return [(a-x)*k,(b-z)*k];
      };
      const [ax,az]=arm(raw[i-1]), [bx,bz]=arm(raw[i+1]);
      if (bend<.004) push(x,z);
      else for (let n=0;n<=8;n++) {
        const t=n/8, a=(1-t)**2, b=t*t;
        if (v!=null && n===4) limit=v/3.6;
        push(x+a*ax+b*bx,z+a*az+b*bz);
      }
    }
    if (v!=null) limit=v/3.6;
  }
  function point(s) {
    let lo=0, hi=segments.length;
    while (lo+1<hi) {
      const mid=(lo+hi)>>1;
      if (segments[mid].at<=s) lo=mid;
      else hi=mid;
    }
    const p=segments[lo], u=Math.min(p.len,Math.max(0,s-p.at));
    return {x:p.x+p.dx*u,z:p.z+p.dz*u,p,u};
  }
  // Read curvature from the actual rounded lane, including bends with
  // no turn marker. v²/R <= 4.5 m/s². Propagate both profiles backwards
  // with 3.5 m/s² braking, so catching up never multiplies a bend speed.
  let normal=0, fast=0;
  for (let i=segments.length-1;i>=0;i--) {
    const p=segments[i], a=point(p.at-3), b=point(p.at+3);
    const x=p.x-a.x,z=p.z-a.z,u=b.x-p.x,w=b.z-p.z;
    const angle=Math.abs(Math.atan2(x*w-z*u,x*u+z*w));
    p.curve2=angle>0 ? 4.5*3/angle : Infinity;
    p.exit2=normal;
    p.fastExit2=fast;
    // Values below 50 are manoeuvre speeds at junctions, not open road.
    p.max2=(p.limit*(p.limit>=50/3.6 ? 2 : 1))**2;
    normal=Math.min(p.curve2,p.limit**2,normal+7*p.len);
    fast=Math.min(p.curve2,p.max2,fast+7*p.len);
  }
  function at(s) {
    const a=point(s-1.6), b=point(s+1.6), {x,z,p,u}=point(s);
    const curve=p.curve2+7*u, brake=7*(p.len-u);
    const speed=Math.sqrt(Math.min(curve,p.limit**2,p.exit2+brake));
    const fast=Math.sqrt(Math.min(curve,p.max2,p.fastExit2+brake));
    return {x,z,h:Math.atan2(a.x-b.x,a.z-b.z),limit:p.limit,speed,fast};
  }
  function project(p) {
    let best=Infinity, s=0, side=0;
    for (const q of segments) {
      const x=p.x-q.x, z=p.z-q.z;
      const u=clamp((x*q.dx+z*q.dz)/q.len)*q.len;
      const d=(x-q.dx*u)**2+(z-q.dz*u)**2;
      if (d>=best) continue;
      best=d;
      s=q.at+u;
      side=q.dx*z-q.dz*x;
    }
    return {s,side,away:Math.sqrt(best)};
  }
  const mark=x=>project({x,z:lane.find(p=>p[0]===x)[1]}).s;
  // Clear sight lines on the two long 90 km/h stretches. The windows
  // end well before the bends and before the next village.
  const straights=[[mark(-12306.9),mark(-11749.2)], [mark(-11487.7),mark(-10914.8)],
    [mark(-9229.5),mark(-8662.8)],[mark(-8282.7),mark(-6383.6)]];
  const turns=[[-12332.6,1],[-12390.2,-1],[-304.9,-1],[107.3,1]]
    .map(([x,side])=>({s:mark(x),side}));
  turns.push({s:length-29,side:-1});
  return {length,at,project,turns,straights};
}
