// Graded shoulders are made in the ribbon's own frame. Keep the concrete
// and steel in the street batch, with no second mesh or per-frame updates.
import { bar, box } from '../propkit.js';
import { nearestSeg } from '../roadsegments.js';
import { bayAt, inZone, vergeAt } from '../streets.js';

const concrete = [.36,.335,.288], shade = [.17,.148,.116], silt = [.084,.069,.046];
const steel = [.38,.395,.40], dark = [.185,.19,.19], stone = [.285,.224,.165];
const gap = {};
export function roadClear(roads, x, z, pad, except) {
  for (const entry of roads) {
    const r = entry.r || entry;
    if (r === except || !r.p) continue;
    const reach = (r.w || 3) * .5 + pad;
    const b = entry.bb || r._sbb;
    if (b && (x < b[0]-reach || x > b[2]+reach || z < b[1]-reach || z > b[3]+reach)) continue;
    nearestSeg(r,x,z,reach,gap);
    if (gap.d < reach) return false;
  }
  return true;
}

export function vergeWorks(sink, r, fr, ys, s0, terrain, surroundings) {
  if (!r.d || r.rb || r.br || r.w < 4.5 || fr.len < 12) return;
  const { q, per, along } = fr, half = r.w/2;
  for (const side of [-1,1]) {
    let previous = false;
    for (let i=1; i<q.length; i++) {
      const start = along[i-1]+s0, end = along[i]+s0, mid = (start+end)/2;
      if (inZone(r,mid) || bayAt(r,mid,side) || vergeAt(r,mid,side>0?1:0).u ||
          start < 2 || end > r._len-2 || Math.hypot(...per[i]) > 1.18) {
        previous = false;
        continue;
      }
      const point = (k,d,h) => [q[k][0]+per[k][0]*(half+d)*side,ys[k]+h,q[k][1]+per[k][1]*(half+d)*side];
      const a = point(i-1,.46,0), b = point(i,.46,0);
      const x = (a[0]+b[0])/2, z = (a[2]+b[2])/2;
      const cell = surroundings(x,z);
      if (!cell || !roadClear(cell.roads,x,z,1.35,r) ||
          !roadClear(cell.roads,a[0],a[2],.6,r) || !roadClear(cell.roads,b[0],b[2],.6,r)) {
        previous = false;
        continue;
      }
      const outer = point(i,3,0);
      const bank = terrain.heightAt(outer[0],outer[2]) - ys[i];
      const strip = (d0,y0,d1,y1,col) => {
        const p = point(i-1,d0,y0), t = point(i,d0,y0);
        const u = point(i,d1,y1), v = point(i-1,d1,y1);
        if (side > 0) sink.quad(...p,...t,...u,...v,...col);
        else sink.quad(...v,...u,...t,...p,...col);
      };
      // Concrete spoon drain and its raised outer lip on the uphill side.
      if (bank > -.16) {
        strip(0,.009,.12,.018,concrete);
        strip(.12,.018,.23,-.032,shade);
        strip(.23,-.032,.41,-.04,silt);
        strip(.41,-.04,.52,.123,shade);
        strip(.52,.123,.64,.123,concrete);
        if (bank > 1.08) {
          const wall = Math.min(1.38,bank*.54);
          strip(.64,.12,.78,wall,stone);
          strip(.78,wall,1.05,wall+.02,concrete);
        }
      } else {
        strip(0,.004,.26,-.04,stone);
        strip(.26,-.04,.61,-.19,shade);
      }
      // Short runs at exposed drops, not a continuous barrier on both sides.
      if (bank < -.97 && r.w >= 5.4) {
        const post = (t) => {
          const at = k => a[k]+(b[k]-a[k])*t;
          box(sink,at(0),at(1)-1.15,at(2),.106,1.86,.13,0,...dark);
        };
        if (!previous) post(0);
        const count = Math.ceil((end-start)/3.4);
        for (let j=1; j<=count; j++) post(j/count);
        for (const dy of [.49,.635]) bar(sink,...point(i-1,.37,dy),...point(i,.37,dy),.133,...steel);
        if (!(i%3)) box(sink,b[0],b[1]+.692,b[2],.12,.068,.12,0,.92,.79,.53);
        previous = true;
      } else previous = false;
    }
  }
}
