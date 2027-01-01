// The same five centre lines occur in both Pardubice tiles. The steps
// and the ramp end in the middle of other ways, without shared end nodes.
// Match both ends before smoothing. Keep the paths BELOW the structure.
const ways=[
  [878.3,-502.7,887.2,-455.2], // Palác to the gallery
  [879.2,-498,872.8,-500.4],   // stairs against the red wall
  [885.4,-465.4,888.4,-463.5], // long return ramp
  [943.6,-466.6,845.4,-446.7], // gallery
  [845.4,-446.7,843.9,-444.7], // west stairs
];
const near=([x,z],a,b)=>Math.abs(x-a)<.2&&Math.abs(z-b)<.2;

export function bridgeWay(r) {
  if(!r.br||!r.p?.length||!(r.t==='footway'||r.t==='steps'))return false;
  const p=r.p[0],q=r.p.at(-1);
  return ways.some(([x,z,a,b])=>near(p,x,z)&&near(q,a,b)||near(q,x,z)&&near(p,a,b));
}

// The open gallery was extruded as a solid gabled building. The small
// glass pavilion next to the ramp shares the new exterior as well.
export function bridgeOutline(b) {
  const p=b.o;
  if(b.t!=='yes'||!p?.length||p[0][0]<840||p[0][0]>945)return false;
  const has=(x,z)=>p.some(q=>near(q,x,z));
  return has(844,-448)&&has(943.6,-466.6)||has(872.3,-469.1)&&has(881.3,-463.4);
}

// Only the street-facing edges of the two residential blocks behind
// the gallery. Projecting balconies here cut across it at head height.
export function galleryEdge(a,b) {
  if(a[0]<847||a[0]>941)return false;
  const front=p=>near(p,847.3,-445.7)||near(p,878.6,-452)||near(p,888.4,-454)||near(p,940.3,-464.5);
  return front(a)&&front(b);
}
