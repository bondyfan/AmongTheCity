// Covered footways missing from the street tile. The coordinates come from
// data/raw-region/0_-1.json, in the same decimetres as the surviving ends.
// Local s runs towards Pernštýnské náměstí, t into the lane south of the gate.
const C = 1 / Math.sqrt(5);
export const gatePoint = (s,t) => [1560.6+(2*s+t)*C, -697.9+(2*t-s)*C];
const at = (p,x,z) => p?.[0] === x && p[1] === z;

export function gateWings(data, buildings, id) {
  if (data.tx!==0 || data.tz!==-1) return;
  for (const f of buildings) {
    const o=f.o;
    if (!o?.length) continue;
    // The short bridge to the fore-gate, OSM 1372127347. It has no rooms.
    if (f.t==='yes' && o.length===6 && at(o[1],1556.3,-688.5) && at(o[4],1559.3,-689.7)) {
      f._lm='brana-podloubi';
    }
    // OSM 45819513. Separate only the covered end of this house. Keep
    // the original ID, residential floors and stairs behind the passage.
    if (f.t!=='residential' || o.length!==7 || !at(o[0],1567.4,-696.4) ||
        !at(o[2],1574.4,-699.9) || !at(o[6],1569,-692)) continue;
    const end=o[2].map((v,i)=>v+.3*(o[3][i]-v));
    f._gateRoof=o;
    f.o=[o[6],end,o[3],o[4],o[5]];
    // The generated door otherwise stands across the western mouth.
    const dx=end[0]-o[6][0], dz=end[1]-o[6][1], len=Math.hypot(dx,dz);
    f._ent={i:0,len,x:o[6][0]+dx/2,z:o[6][1]+dz/2,nx:dz/len,nz:-dx/len,t:.5,w:2};
    buildings.push({_id:id,_lm:'brana-podloubi',t:'yes',h:f.h,
      o:[o[0],o[1],o[2],end,o[6]], _gateCorner:true});
  }
}

// OSM 61834607 and 61834591 run under the two main arches. The shorter
// links close the lane through the two wings and back into the courtyard.
export const sideWalks = [
  [[1556.3,-688.5],[1559.3,-689.7]],                         // 1372127354
  [[1562.4,-694.1],[1562.7,-693.6]],                         // 1372127356
  [[1568.3,-694.1],[1573.6,-696.4],[1572.4,-698.9]],         // 1372127351
];

// Each short path used to draw an independently levelled, capped ribbon.
// The courtyard owns the setts between the walls, across both chunk edges.
export function gateWalks(data, roads) {
  if (data.tx!==0 || data.tz!==-1) return;
  const owner=roads.find(r=>r.n==='Zelenobranská' && at(r.p[0],1559.3,-697) && at(r.p[1],1562,-698.7));
  if (!owner) return;
  owner._gateWalk=1;
  for (const r of roads) {
    if (r.t!=='footway' || r.d) continue;
    const p=r.p[0];
    if (at(p,1568.3,-694.1) || at(p,1560.6,-697.9) || at(p,1570.4,-703.3) ||
        at(p,1556.3,-688.5) || at(p,1562.7,-693.6)) r._gateWalk=2;
  }
}

// Street profile in metres, relative to the earthworks at the junction.
// Each station gives distance, crown height, then the two building lines.
// The repeated stations are corners in the frontage. The side lane falls
// gently away from the crown. Draw and walk the very same planes.
const profile=[
  [-16, .74,-9.75,8.15], [-14,.77,-9.48,8.25], [-11,.855,-9.06,8.42],
  [-8,.99,-8.65,8.6], [-5,1.103,-8.68,8.96], [-5,1.103,-8.68,9.73],
  [-4,1.14,-8.72,9.82], [0,1.24,-8.86,10.15], [4.78,1.278,-9.03,10.55],
  [4.78,1.278,-9.03,9.08], [5,1.28,-9.04,9.08], [7.21,1.264,-9.1,9.08],
  [7.21,1.264,-4.58,9.08], [9,1.25,-4.58,9.08], [13.25,1.22,-4.2,9.08],
  [13.25,1.22,-4.2,4.44], [25,1.225,-4.07,4.41], [38,1.24,-3.93,4.56],
  [46,1.24,-3.83,4.9],
];
// The grass mask consumes the same perimeter on both sides of the chunk seam.
export const gatePavingPlan=[{layer:'ground',ring:[
  ...profile.map(([s,,l])=>gatePoint(s,l)),
  ...profile.map(([s,,,r])=>gatePoint(s,r)).reverse(),
]}];

// At the junction the conformed ground is 221.074 m. Heights in the
// survey are relative to 220 m, so a change of datum moves the whole ramp.
const datum=terrain=>terrain.heightAt(1560.6,-697.9)-1.074;
const level=(y,t)=>y-Math.max(0,t-2)*.019;

export function gatePavingY(city,terrain,x,z) {
  if (x<1541 || x>1605 || z< -723 || z> -682) return null;
  const s=((x-1560.6)*2-(z+697.9))*C, t=(x-1560.6+(z+697.9)*2)*C;
  for (let i=1;i<profile.length;i++) {
    const [a,y,l,r]=profile[i-1], [b,h,u,v]=profile[i];
    if (s<a || s>b || a===b) continue;
    const k=(s-a)/(b-a);
    if (t<l+k*(u-l) || t>r+k*(v-r)) continue;
    if (!terrain || !city?.chunkIndex?.get('12,-6')?.roads?.some(w=>w._gateWalk===1)) return null;
    return datum(terrain)+level(y+k*(h-y),t);
  }
  return null;
}

export function gatePaving(sink,terrain,rgb) {
  const start=sink.mark(), base=datum(terrain);
  const point=([s,y],t)=>{
    const [x,z]=gatePoint(s,t);
    return [x,base+level(y,t),z];
  };
  const lower=([x,y,z])=>[x,y-.45,z];
  for (let i=1;i<profile.length;i++) {
    const a=profile[i-1], b=profile[i];
    if (a[0]===b[0]) continue;
    for (const [u,v,w,h] of [[a[2],2,b[2],2],[2,a[3],2,b[3]]]) {
      const p=point(a,u), q=point(a,v), r=point(b,h), s=point(b,w);
      sink.quad(...p,...q,...r,...s,...rgb);
      // Close the two exposed edges where the original street continues.
      if (i===1) sink.quad(...q,...p,...lower(p),...lower(q),...rgb);
      if (i===profile.length-1) sink.quad(...s,...r,...lower(r),...lower(s),...rgb);
    }
  }
  sink.fixFrom(start);
}
