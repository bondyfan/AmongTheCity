// The same stations feed the road worker and the fixed-body collision solver.
// Offsets in each section run INWARD from the outside edge of the deck.
import { BRIDGE_RAMP, CHUNK } from './config.js';
import { geomOf, pointOn, nearestOnWay } from './corridorgeom.js';
import { JUNCTIONS } from './geo.js';
import { landmarkBridge } from './landmarks.js';
import { deckY, K_RAIL, STRIDE, slipDeck } from './mwplan.js';
import { region } from './regions.js';

const roads = new Set(['primary','secondary','tertiary','unclassified','residential',
  'primary_link','secondary_link','tertiary_link','trunk','trunk_link','service']);
export function roadRail(r) {
  return r.br && r.d && r.w >= 5 && !r.rb && (roads.has(r.t) || slipDeck(r)) &&
    region().czech && !landmarkBridge(r);
}

// [inset, height], bottom to top. Two folds, return lips and a separate
// rectangular top rail. The spaces between the three sections are open.
export const sections = [
  {back:.012, face:[[.24,0],[.24,.13],[.21,.16]]},
  {back:.135, face:[[.15,.42],[.242,.48],[.242,.52],[.16,.60],[.242,.68],[.242,.72],[.15,.78]]},
  {back:.02, face:[[.13,1.005],[.13,1.08]]},
];
const width = Math.max(...sections.flatMap(s=>s.face.map(p=>p[0])));
const top = sections.at(-1).face.at(-1)[1];

// Only cut openings for arms belonging to the very same junction. A lower
// street crossing in plan must never punch a hole in both sides of a deck.
function openings(r, stations) {
  const keys=new Set(), mouths=[];
  // Junctions are indexed by their centre, which can be across a seam
  // from the exposed edge. Look up each bucket once per plan.
  for (const {x,z} of stations) {
    for (let i=Math.floor((x-16)/CHUNK); i<=Math.floor((x+16)/CHUNK); i++)
      for (let j=Math.floor((z-16)/CHUNK); j<=Math.floor((z+16)/CHUNK); j++)
        keys.add(i+','+j);
  }
  for (const key of keys) {
    for (const node of JUNCTIONS.get(key) ?? []) {
      const through=node.arms.find(a=>a.r===r && !a.end);
      if (!through) continue;
      for (const a of node.arms) if (a.r!==r && a.r.d)
        mouths.push({road:a.r,s:through.s,reach:node.padR+2});
    }
  }
  return (x,z,s)=>mouths.some(m=>Math.abs(m.s-s)<m.reach &&
    nearestOnWay(m.road,x,z).d < m.road.w*.5+1);
}

const memo = new WeakMap();
export function railPlan(r, terrain) {
  const {cum,L} = geomOf(r), start = r._j0 || 0, end = L-(r._j1 || 0);
  const last = memo.get(r);
  if (last && last.terrain===terrain && last.cum===cum && last.start===start && last.end===end &&
      last.width===r.w && last.loads===terrain._loads && last.profile===r._prof &&
      last.bridge===r._bridgeProfile && last.chain===r._chain?.profile) return last.runs;

  // Match bridgeResample's chords, including trimmed ends. At a bend
  // intersect adjacent offset lines so both folds meet without a crack.
  const stations = [];
  for (let i=1; i<cum.length; i++) {
    const a = Math.max(start,cum[i-1]), b = Math.min(end,cum[i]);
    if (b-a <= .01) continue;
    const n = Math.ceil((b-a)/Math.max(1,BRIDGE_RAMP/2));
    for (let j=stations.length ? 1 : 0; j<=n; j++) {
      const s = a+(b-a)*j/n;
      const {x,z} = pointOn(r,s);
      stations.push({x,z,s,y:deckY(r,s,x,z,terrain)});
    }
  }
  const runs = [], opening = openings(r,stations);
  for (const side of [-1,1]) {
    let v, previous;
    for (let i=0; i<stations.length; i++) {
      const p=stations[i], a=stations[i-1] ?? p, b=stations[i+1] ?? p;
      const la=Math.hypot(p.x-a.x,p.z-a.z) || 1, lb=Math.hypot(b.x-p.x,b.z-p.z) || 1;
      const dx=(p.x-a.x)/la+(b.x-p.x)/lb, dz=(p.z-a.z)/la+(b.z-p.z)/lb;
      const norm=Math.hypot(dx,dz);
      const cosine=a===p || b===p ? 1 : Math.max(.35,norm/2);
      const k=side/(Math.max(1e-6,norm)*cosine);
      const nx=dz*k, nz=-dx*k;
      const row=[p.x-nx*r.w/2,p.z-nz*r.w/2,p.y,nx,nz,0,p.s];
      if (previous && !opening((row[0]+previous[0])/2,(row[1]+previous[1])/2,(p.s+previous[6])/2)) {
        if (!v) {
          v = previous.slice();
          runs.push({k:K_RAIL,sections,v,width,top});
        }
        v.push(...row);
      } else v=null;
      previous=row;
    }
  }
  memo.set(r,{terrain,cum,start,end,width:r.w,loads:terrain._loads,profile:r._prof,
    bridge:r._bridgeProfile,chain:r._chain?.profile,runs});
  return runs;
}

export { STRIDE };
