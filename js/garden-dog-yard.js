import { distPointToSegment } from './geo.js';
import { hash32 } from './seeded.js';
import { near } from './plot-site.js';
import { distance,mix } from './garden-parcel.js';

// A sampled wall cut reserves extra space beyond both corners. On a
// shallow diagonal that allowance can leave a dog-sized slot. Fill just
// the uncovered intervals, stopping at masonry and surveyed fences.
function closeReturns(plan,site,ground) {
  const spans=[...plan.sections,...plan.openings.map(g=>[g.a,g.b])];
  const solids=site.obstacles.filter(([o,,layer])=>
    layer==='buildings' && o.o || layer==='barriers' && o.p);
  for (const [i,b] of plan.poly.entries()) {
    const a=plan.poly.at(i-1),len=distance(a,b);
    const dx=(b.x-a.x)/len,dz=(b.z-a.z)/len;
    const along=p=>(p.x-a.x)*dx+(p.z-a.z)*dz;
    const onEdge=p=>Math.abs((p.x-a.x)*dz-(p.z-a.z)*dx)<.001;
    const runs=spans.filter(([l,r])=>onEdge(l)&&onEdge(r)).map(([l,r])=>[along(l),along(r)]);
    runs.sort((l,r)=>l[0]-r[0]);
    runs.push([len,len]);
    let end=0;
    for (const [lo,hi] of runs) {
      if (lo>end+.16) {
        const n=Math.ceil((lo-end)/.075);
        const at=k=>mix(a,b,(end+(lo-end)*k/n)/len);
        let start;
        for (let k=0;k<=n;k++) {
          const p=at(k);
          const clear=!solids.some(([o])=>near(o,p.x,p.z,.102));
          if (clear) start??=k;
          if (start==null || clear && k<n) continue;
          const stop=clear ? k : k-1;
          if ((stop-start)*(lo-end)/n>.16) {
            const count=Math.ceil((stop-start)*(lo-end)/n/2.5);
            let last=ground(at(start));
            for (let j=1;j<=count;j++) {
              const next=ground(at(start+(stop-start)*j/count));
              const pair=[last,next];
              pair.side=true;
              plan.sections.push(pair);
              last=next;
            }
          }
          start=undefined;
        }
      }
      end=Math.max(end,hi);
    }
  }
}

// A through route may serve other houses. Keep it public if this would
// leave too little room for a pedestrian or put hinges through a wall.
function fitGates(plan,site,ground) {
  for (const g of plan.openings) {
    const span=distance(g.a,g.b);
    if (span<(g.kind==='drive' ? 3.55 : 1.5)) return false;
    const a=ground(g.a),b=ground(g.b);
    const nx=(a.z-b.z)/span,nz=(b.x-a.x)/span;
    if (Math.abs(b.y-a.y)>.19*span) return false;
    const steps=Math.ceil(span/.3);
    for (let i=0;i<=steps;i++) {
      const p=mix(a,b,i/steps);
      const y=a.y+(b.y-a.y)*i/steps;
      if (Math.abs(ground(p).y-y)>.062) return false;
      const q={x:p.x-nx*.45,z:p.z-nz*.45};
      if (ground(q).y-y>.07 || site.obstacles.some(([o,,layer])=>
          layer==='buildings' && near(o,q.x,q.z,.24))) return false;
    }
    g.a=a; g.b=b;
  }
  return true;
}

// Keep the same parcel draw when an area streams back in.
export function selectedDogYard(seed) {
  return seed<0x100000000*.30;
}

// The entire body must fit even when pivoting on the spot. Inset the
// convex ring (including the open gates) and sample a swept disk with
// half a step of extra margin between samples.
export function dogYard(region,f,site,plan,ground) {
  const id=region+'/garden/'+f._id, seed=hash32('watchdog/'+id);
  if (!selectedDogYard(seed)) return;
  const {poly,gate,drives,beds}=plan;
  const sides=poly.map((b,i)=>{
    const a=poly.at(i-1), len=distance(a,b);
    return {a,b,len,x:(b.z-a.z)/len,z:(a.x-b.x)/len};
  });
  const leaves=gate?[gate,...drives]:drives;
  function safe(p) {
    if (sides.some(s=>(p.x-s.a.x)*s.x+(p.z-s.a.z)*s.z<1.78)) return false;
    if (leaves.some(([a,b])=>distPointToSegment(p.x,p.z,a.x,a.z,b.x,b.z)<1.78)) return false;
    if (beds.some(b=>distance(b,p)<2.21)) return false;
    if (site.obstacles.some(([o,r,layer])=>near(o,p.x,p.z,
        layer==='buildings'?1.85:1.75+r))) return false;
    return !site.roads.some(r=>near(r,p.x,p.z,(r.w??(r.d?6:2))*.5+2));
  }
  // Prefer a patrol near the street, then try the sides and rear. A
  // single straight run also makes reversing safe for all breeds.
  sides.sort((a,b)=>Number(b.b.edge==='street')-Number(a.b.edge==='street') || b.len-a.len);
  let points, best=3.1;
  for (const {a,b,len,x,z} of sides) {
    if (len<best+3.4) continue;
    let first, previous;
    const count=Math.ceil(len/.4);
    for (let i=0;i<=count;i++) {
      const p=mix(a,b,i/count);
      p.x+=x*2.15; p.z+=z*2.15;
      if (!safe(p)) { first=previous=null; continue; }
      const y=ground(p).y;
      if (previous==null || Math.abs(y-previous)>.12) first=p;
      previous=y;
      const span=distance(first,p);
      if (span>best) { points=[first,p]; best=span; }
      if (best>=10) break;
    }
    if (best>=5) break;
  }
  if (!points) return;
  if (plan.openings && !fitGates(plan,site,ground)) return;
  if (plan.openings) closeReturns(plan,site,ground);
  // Keep the property line intact even when somebody opens or breaks a
  // gate. Reserve the entire moving strip so folds cannot strike the dog.
  const ring=poly.map(p=>[p.x,p.z]);
  const blocks=(plan.openings??[]).map(({a,b})=>({p:[[a.x,a.z],[b.x,b.z]],fold:true}));
  // Only keep geometry for the detour around the house or pool. Vehicles
  // and standing panels are checked against the live world while moving.
  const centre={x:0,z:0};
  for (const p of poly) { centre.x+=p.x/poly.length; centre.z+=p.z/poly.length; }
  const radius=Math.max(...poly.map(p=>distance(centre,p)))+1;
  for (const [o,,layer] of site.obstacles) {
    if ((layer==='buildings' || layer==='water') && o.o && near(o,centre.x,centre.z,radius))
      blocks.push({o:o.o});
  }
  return {id,seed,points,ring,blocks};
}
