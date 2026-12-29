// The approach owns the earthwork. Use the span's end section so a bend
// between ways cannot leave an open wedge under the outside shoulder.
import { chunkKey } from './geo.js';
import { BATTER, FACE_MAX, faceRun, groundUnder, kerbedAt, WALL_COL } from './batter.js';
import { nearestSeg } from './roadsegments.js';
import { deckY } from './mwplan.js';
import { landmarkBridge } from './landmarks.js';
import { SURF } from './surfaces.js';

const TOE = .12 * BATTER;  // terminal part of the slope in vergeFacesInto

// Keep the entire return on the land side of the joint. A skew crossing
// can reach a shoulder even when the centre of the bank is clear.
function clearSection(entries, road, x, z, nx, nz, left, right) {
  const hit = {};
  const steps = Math.ceil(left + right);
  for (const {r, half, bb} of entries) {
    if (r === road || r.br) continue;
    const reach = Math.max(left,right) + half + 1;
    if (x < bb[0]-reach || x > bb[2]+reach || z < bb[1]-reach || z > bb[3]+reach) continue;
    for (let k = 0; k <= steps; k++) {
      const d = (left + right) * k / steps - left;
      nearestSeg(r, x + nx*d, z + nz*d, half + 1, hit);
      if (Number.isFinite(hit.d)) return false;
    }
  }
  return true;
}

export function fitBridgeBanks(sink, city, road, fr, ys, hw, terrain, entries, shaped) {
  const {q, per} = fr;
  for (const i of [0, q.length-1]) {
    const at = i ? road._len : 0;
    if (!road._abut.some(s => Math.abs(s-at) < .01) ||
        (i ? road._j1 || road._pad1 : road._j0 || road._pad0) ||
        kerbedAt(road,at,0) || kerbedAt(road,at,1)) continue;
    const [x,z] = q[i], [u,v] = q[i ? i-1 : 1];
    const cell = city?.chunkIndex?.get(chunkKey(x,z));
    for (const bridge of cell?.roads ?? []) {
      if (!bridge.br || !bridge.d || bridge.rb || landmarkBridge(bridge)) continue;
      const end = bridge._ap1?.road === road && Math.abs(bridge._ap1.at-at)<.01;
      const link = end ? bridge._ap1 : bridge._ap0;
      if (link?.road !== road || Math.abs(link.at-at) > .01 ||
          (end ? bridge._j1 : bridge._j0)) continue;
      const p = bridge.p, [a,b] = end ? p.at(-1) : p[0];
      const [c,d] = end ? p.at(-2) : p[1];
      const L = Math.hypot(c-a,d-b), half = bridge.w/2;
      if (Math.hypot(a-x,b-z) > .01 || L < .01 || !(half > 0) || Math.abs(half-hw) >= 1) continue;
      const tx = (c-a)/L, tz = (d-b)/L;
      const nx = i ? tz : -tz, nz = i ? -tx : tx;
      const scale = half/hw, chord = Math.hypot(x-u,z-v);
      // Short first chords and sharp junctions cannot take the skew without
      // folding one of their two triangles back across the road.
      const skew = Math.abs((x-u)*nx+(z-v)*nz)/chord;
      if ((x-u)*tx+(z-v)*tz < .94*chord || skew*scale*(hw+FACE_MAX+TOE) > .8*chord) continue;
      const y = Math.fround(deckY(bridge,end ? bridge._len : 0,a,b,terrain));
      if (!(Math.abs(y-ys[i]) < .05)) continue;
      const edge = sign => {
        const px = x+nx*half*sign, pz = z+nz*half*sign;
        // faceRun returns a shared scratch record. Keep the two toes apart.
        const {e, y:foot, toe, wall} = faceRun(px,pz,nx*scale*sign,nz*scale*sign,
          y,entries,terrain,shaped,road);
        const run = half+scale*e;
        return {run,foot,toe,wall,outer:run+scale*Math.min(e,TOE)};
      };
      const l = edge(-1), r = edge(1);
      if (l.wall || r.wall || !clearSection(entries,road,x,z,nx,nz,l.outer,r.outer)) continue;
      per[i] = [nx*scale,nz*scale];
      ys[i] = y;

      // Cap the exposed end of the fill, including the two sloping toes.
      // No new surface extends along the span or above the driving deck.
      const point = (s,h) => [x+nx*s,h,z+nz*s];
      const top = [[-l.outer,l.toe],[-l.run,l.foot],[-half,y],[half,y],[r.run,r.foot],[r.outer,r.toe]];
      const layer = sink.layer;
      sink.at(SURF.concrete);
      let prev, base;
      for (const [s,h] of top) {
        const p = point(s,h);
        const g = groundUnder(p[0],p[2],terrain.heightAt(p[0],p[2]),entries,terrain,shaped);
        const bottom = point(s,Math.min(h,g)-.7);
        if (prev && Math.hypot(prev[0]-p[0],prev[2]-p[2]) > .001) {
          sink.triFacing(...prev,...p,...bottom,tx,0,tz,...WALL_COL);
          sink.triFacing(...prev,...bottom,...base,tx,0,tz,...WALL_COL);
        }
        prev = p;
        base = bottom;
      }
      sink.at(layer);
      break;
    }
  }
}
