// Meet on one plane at compact, closed, at-grade roundabouts. Larger
// circles can follow a hillside. Never flatten a bridge or a slip road.
const centres = new WeakMap();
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
    let reach=Math.min(28,length*(tie.start && tie.end ? .5 : 1));
    for (const pin of way._pins ?? []) {
      const d=end ? length-pin.s : pin.s;
      if (d>.05 && !pin.node._ovl) reach=Math.min(reach,d);
    }
    if (reach<=0) continue;
    const flat=Math.min(reach*.25,(way.w ?? 4)*.5);
    for (let k=0;k<n && k*ds<reach;k++) {
      const i=end ? n-1-k : k;
      const t=Math.max(0,(k*ds-flat)/(reach-flat));
      y[i]=goal+(y[i]-goal)*t*t*(3-2*t);
    }
  }
  return {...profile,y,ready};
}
