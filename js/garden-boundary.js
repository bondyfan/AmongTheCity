import { cuts, distance, mix, parcel } from './garden-parcel.js';
import { near } from './plot-site.js';
import { distPointToSegment } from './geo.js';

function combine(gaps,len) {
  const merged=[];
  for (const gap of gaps.sort((a,b)=>a.lo-b.lo)) {
    if (gap.lo>=len || gap.hi<=0 || gap.hi<=gap.lo) continue;
    const prev=merged.at(-1);
    if (!prev || gap.lo>prev.hi+.28) merged.push(gap);
    else {
      prev.hi=Math.max(prev.hi,gap.hi);
      if (prev.kind==='blocked' || gap.kind==='blocked') prev.kind='blocked';
      else if (gap.kind==='drive' || prev.kind==='drive') prev.kind='drive';
      else if (gap.kind==='wicket') prev.kind='wicket';
    }
  }
  return merged;
}

// Open leaves fold back inside the property. Check the entire sweep of
// the parked leaf against the access, other panels and neighbouring lots.
function leaf(post,at,normal,site,runs,ground,reach) {
  const away=mix(post,at,-.17);
  const tip=ground({x:away.x-normal.x*reach,z:away.z-normal.z*reach});
  const base=ground(post);
  if (Math.abs(tip.y-base.y)>.24) return;
  for (let i=1;i<=5;i++) {
    const p=mix(base,tip,i/5);
    if (site.obstacles.some(([o,r,layer])=>near(o,p.x,p.z,layer==='buildings' ? .28 : Math.min(r,.5)))) return;
    if (runs.some(([a,b])=>distPointToSegment(p.x,p.z,a.x,a.z,b.x,b.z)<.15)) return;
    if (site.roads.some(r=>near(r,p.x,p.z,(r.w??(r.d?6:2))*.5+.22))) return;
  }
  return [base,tip];
}

function streetGaps(gaps,lot,face,d,site,a,b,openings) {
  const {u,lo,hi}=lot;
  const {nx,nz,depth}=face;
  const start=u(a), end=u(b);
  const skew=depth*(d.nx*nz-d.nz*nx)/(d.nx*nx+d.nz*nz);
  if (face.mapped) {
    const {l,h}=face.mapped;
    if (depth!==face.mapped.depth || l<start || h>end || skew<l+.55 || skew>h-.55) return false;
    for (const [low,high,type,t,item] of site.reserved) {
      if (low>=end || high<=start) continue;
      if (type!=='barrier' || !(Math.abs(t-depth)<.08)) return false;
      if (item!==face.mapped.gated && low+.86<h-.01 && high-.86>l+.01) return false;
    }
    for (const g of gaps) {
      if (g.kind==='mapped' || g.kind==='barrier') continue;
      if (g.kind==='blocked' || g.kind==='wall' || g.lo+start<l-.3 || g.hi+start>h+.3) return false;
    }
    // Both the existing opening and its posts belong to the map.
    for (const g of gaps) g.kind='mapped';
    gaps.push({lo:l-start,hi:h-start,kind:'mapped'});
    openings.push({a:site.point(l),b:site.point(h),front:true,kind:h-l>3.5?'drive':'wicket',mapped:true});
    return true;
  }
  // Keep the direct pavement route and the outward normal through the
  // door clear, even if the two directions disagree on a bend.
  const half=Math.max(1.05,d.w/2+.31);
  const left=Math.min(0,skew)-half, right=Math.max(0,skew)+half;
  // On a house built right on the pavement, the facade closes the
  // frontage. Leave a wicket in a side passage instead of on the wall.
  if (depth>-.55) gaps.push({lo:left-start,hi:right-start,kind:'wicket'});
  else {
    const s=lo-start>end-hi ? (lo-start)*.5 : (hi+end)*.5-start;
    if (s>1.3 && s<end-start-1.3) gaps.push({lo:s-.96,hi:s+.96,kind:'wicket'});
    else return false;
  }
  for (const [l,h,type] of site.reserved) {
    if (l>=end || h<=start) continue;
    if (type!=='garage') return false;
    gaps.push({lo:l-start,hi:h-start,kind:'drive'});
  }
  // An unmarked side drive needs room for a car beside the actual house.
  // Never add a second entrance to a plot with mapped vehicle access.
  if (face.village && !face.inferred && depth>.28 && !gaps.some(g=>g.kind==='drive') && !face.roads.some(r=>
    r.t==='service' && near(r,d.x,d.z,18))) {
    const s=lo-start>end-hi ? Math.min(lo,left)-start-2.25 : Math.max(hi,right)-start+2.25;
    if (s>2.45 && s<end-start-2.45 && !gaps.some(g=>g.lo<s+2.3 && g.hi>s-2.3)) {
      let clear=true;
      for (let t=depth;t>=-4;t-=.55) {
        const p=site.point(start+s,t);
        if (site.obstacles.some(([o])=>near(o,p.x,p.z,1.9))) { clear=false; break; }
      }
      if (clear) gaps.push({lo:s-1.93,hi:s+1.93,kind:'drive'});
    }
  }
  return true;
}

export function enclose(f,d,face,site,isHome,ground) {
  const lot=parcel(f,d,face,site,isHome);
  if (!lot) return;
  const {poly,front}=lot, runs=[], openings=[];
  for (let i=0;i<poly.length;i++) {
    const a=poly.at(i-1), b=poly[i], len=distance(a,b);
    const at=s=>mix(a,b,s/len);
    const gaps=cuts(a,b,site,face);
    if (i===front && !streetGaps(gaps,lot,face,d,site,a,b,openings)) return;
    for (const gap of gaps) {
      if (gap.kind!=='drive') continue;
      gap.lo=Math.max(0,Math.min(gap.lo,gap.hi-3.6));
      gap.hi=Math.min(len,Math.max(gap.hi,gap.lo+3.6));
    }
    const run=(l,h)=>{
      if (h-l<.23) return;
      const pair=[at(l),at(h)];
      if (i!==front) pair.side=true;
      runs.push(pair);
    };
    let s=0;
    for (const gap of combine(gaps,len)) {
      const l=Math.max(0,gap.lo), h=Math.min(len,gap.hi);
      if (gap.kind==='blocked') return;
      if (gap.kind==='wicket' || gap.kind==='drive' || gap.kind==='walk') {
        if (h-l>7 || (i!==front && typeof b.edge==='number')) return;
        openings.push({a:at(l),b:at(h),kind:gap.kind,front:i===front,
          normal:{x:(a.z-b.z)/len,z:(b.x-a.x)/len}});
      }
      run(s,l);
      s=h;
    }
    run(s,len);
  }
  if (!runs.some(r=>r.side) || (!face.mapped && !runs.some(r=>!r.side)) || !openings.some(g=>g.front)) return;
  const drives=[];
  let gate;
  for (const opening of openings) {
    if (opening.mapped) continue;
    const {a,b,kind,normal}=opening, mid=mix(a,b,.5);
    for (const post of f._id&1 ? [b,a] : [a,b]) {
      if (!runs.some(pair=>pair.some(p=>distance(p,post)<.01))) continue;
      if (kind==='drive') {
        const wing=leaf(post,mid,normal,site,runs,ground,Math.min(2,distance(post,mid)));
        if (wing) drives.push(wing);
      } else if (opening.front && !gate) {
        gate=leaf(post,mid,normal,site,runs,ground,1.22);
      }
    }
  }
  return {runs,gate,drives,openings,poly};
}
