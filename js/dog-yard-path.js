import { distPointToSegment, pointInPolygon } from './geo.js';
import { near } from './plot-site.js';

// Positive only on the property. Use finite segments so a corner has a
// circular warning radius and a shared edge belongs to neither interior.
export function yardDepth(ring,x,z) {
  let gap = Infinity;
  for (let i=0,j=ring.length-1;i<ring.length;j=i++) {
    const a=ring[j], b=ring[i];
    gap=Math.min(gap,distPointToSegment(x,z,a[0],a[1],b[0],b[1]));
  }
  return pointInPolygon(x,z,ring) ? gap : -gap;
}

export function yardClear(d,x,z,pad=0) {
  // Keep the whole animal behind the fence. Along a building a narrow
  // passage only needs to accommodate the shoulders plus a small margin.
  if (!(yardDepth(d.yard.ring,x,z)>=.11+.42*d.breed.size+pad)) return false;
  const width=.13+.18*d.breed.size+pad;
  return !d.yard.blocks?.some(o=>near(o,x,z,o.fold ? .61+.42*d.breed.size+pad : width));
}

const gap=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const directions=[[1,0],[0,1],[-1,0],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]];

// Only search when a run is blocked. Use the cheap plot geometry for
// planning, never thousands of City.collide calls. Recheck every actual
// stride with the normal live collision sweep, even on the way home.
function detour(d,goal,avoid) {
  const clear=(x,z)=>yardClear(d,x,z,.015) && !avoid.some(p=>(x-p.x)**2+(z-p.z)**2<.55**2);
  // Small breeds can use tighter passages along a slanted wall. Keep a
  // diagonal step shorter than the dog's diameter, even at a gate leaf.
  const step=.12+.27*d.breed.size;
  const start={x:d.x,z:d.z,i:0,j:0,cost:0};
  const seen=new Set([0]), queue=[start];
  let end=start, best=gap(start,goal);
  // Expand towards the player first. Cap the work even for a target
  // inside a building with no accessible path.
  for (let k=0;queue.length && k<2400 && best>step*.75;k++) {
    const prev=queue.pop();
    for (const [di,dj] of directions) {
      const i=prev.i+di,j=prev.j+dj,key=i*1024+j;
      if (seen.has(key)) continue;
      const x=d.x+i*step,z=d.z+j*step;
      if (!clear(x,z)) { seen.add(key); continue; }
      // The first step often starts right against the tip of a gate.
      // Its endpoint can be clear even when the approach clips the tip.
      if (!clear((x+prev.x)*.5,(z+prev.z)*.5)) continue;
      if (prev===start && !clear(prev.x+di*step*.25,prev.z+dj*step*.25)) continue;
      seen.add(key);
      const cost=prev.cost+step*(di && dj ? Math.SQRT2 : 1);
      const left=Math.hypot(x-goal.x,z-goal.z), score=cost+1.5*left;
      const p={x,z,i,j,prev,cost,score};
      let n=queue.length;
      while (n && queue[n-1].score<score) n--;
      queue.splice(n,0,p);
      if (left<best) { best=left; end=p; }
    }
  }
  // The target may be on the very edge or behind an impassable wall.
  // Stop at the closest reachable point and keep barking there.
  const path=[];
  while (end.prev) {
    path.push(end);
    end=end.prev;
  }
  const route=[];
  let from=start;
  while (path.length) {
    let i=path.length-1;
    for (;i>0;i--) {
      const p=path[i-1], n=Math.ceil(gap(from,p)/.1);
      let j=1;
      for (;j<n;j++) if (!clear(from.x+(p.x-from.x)*j/n,from.z+(p.z-from.z)*j/n)) break;
      if (j<n) break;
    }
    const p=path[i];
    route.push({x:p.x,z:p.z});
    from=p;
    path.length=i;
  }
  return route;
}

export function yardStep(d,goal,stop,speed,dt,now,env,trot) {
  const nav=d.nav ??= {avoid:[],route:[],retry:0};
  if (nav.to && gap(nav.to,goal)>1.5) {
    nav.route.length=0;
    nav.to=null;
  }
  if (nav.route.length && gap(d,nav.route[0])<.001) nav.route.shift();
  const next=nav.route[0] ?? goal;
  const travel=trot(d,dt,next.x-d.x,next.z-d.z,speed,next===goal ? stop : 0,env);
  const facing=-Math.sin(d.h)*(next.x-d.x)-Math.cos(d.h)*(next.z-d.z);
  if (travel || dt<=0 || facing<=0 || gap(d,goal)<=stop+.001 || now<nav.retry) return travel;
  nav.to={x:goal.x,z:goal.z};
  nav.route=detour(d,goal,nav.avoid);
  if (!nav.route.length) nav.avoid.length=0;
  nav.retry=now+(nav.route.length ? .35 : 1.15);
  return 0;
}
