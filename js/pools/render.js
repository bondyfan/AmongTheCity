import { BufferAttribute } from 'three';
import { polygonArea } from '../geo.js';
import { makeKit } from '../sports/kit.js';
import { SURF } from '../surfaces.js';
import { poolLevel } from './level.js';

// Local +z points into the basin. Round over both rails above the coping,
// with a second flight outside the wall of an above-ground pool.
function ladder(sink, edge, y, raised, rgb) {
  const { beam, box } = makeKit(sink, edge, null, rgb);
  const metal = 0xc3d1d6, start = raised ? -.34 : -.16;
  for (const x of [-.24, .24]) {
    const path = [[x,y-.35,.25], [x,y+.56,.2], [x,y+.68,.13],
      [x,y+.72,0], [x,y+.69,start+.08], [x,y+.59,start],
      [x,y+(raised ? -1 : .09),start]];
    for (let j=1; j<path.length; j++) beam(path[j-1],path[j],.047,metal);
  }
  if (raised) for (const t of [-.62,-.37,-.12,.13]) box(0,y+t,start,.54,.04,.16,0xe3e9e9);
}

function coping(sink, points, island, y, raised, terrain, rgb, shell, roof) {
  // Always keep water on the same side, including around an island.
  const ring = (polygonArea(points) < 0) === island ? points : points.slice().reverse();
  const count = ring.length, lip = raised ? .115 : .235;
  const edges = ring.map(([x,z],i) => {
    const [a,b] = ring[(i+1)%count], len = Math.hypot(a-x,b-z) || 1;
    return { x:(x+a)/2, z:(z+b)/2, dx:(a-x)/len, dz:(b-z)/len, len };
  });
  const outer = ring.map(([x,z],i) => {
    const p = edges[(i+count-1)%count], q = edges[i];
    const m = lip / Math.max(.52, 1 + p.dx*q.dx + p.dz*q.dz);
    return [x + (p.dz+q.dz)*m, z - (p.dx+q.dx)*m];
  });
  const top = y + .105;
  const cap = rgb(raised ? 0xe9f3f5 : 0xe5dfcf);
  const liner = rgb(0x64b6cd), wall = rgb(raised ? 0x327ca9 : 0xb9b5aa);
  const trim = rgb(raised ? 0xb4ccd6 : 0xd5cdbd);
  let longest = edges[0], run = 0;
  for (let i=0; i<count; i++) {
    const j = (i+1)%count, [x,z] = ring[i], [a,b] = ring[j];
    const [u,v] = outer[i], [r,s] = outer[j];
    const edge = edges[i];
    if (edge.len > longest.len) longest = edge;
    // Keep an unbroken rim, even when the terrain drops along one side.
    const bottom = roof ? y-.25 : Math.min(y-.22,
      terrain?.heightAt(u,v) ?? 0, terrain?.heightAt(r,s) ?? 0,
      terrain?.heightAt(edge.x,edge.z) ?? 0) - .38;
    sink.quad(x,top,z, a,top,b, r,top,s, u,top,v, ...cap);
    sink.quad(a,top,b, x,top,z, x,y-.08,z, a,y-.08,b, ...liner);
    const seam = shell ? top : top-.065;
    sink.quad(u,seam,v, r,seam,s, r,bottom,s, u,bottom,v, ...wall);
    if (!shell) {
      sink.quad(u,top,v, r,top,s, r,seam,s, u,seam,v, ...trim);
      if (raised && run<=0) {
        const { beam } = makeKit(sink, { x:u, z:v, dx:edge.dx, dz:edge.dz }, null, rgb);
        beam([0,bottom,0],[0,seam,-.01],.063,0xd1dde0);
        run = 1.15;
      }
      run -= edge.len;
    }
  }
  if (!shell && !island && Math.abs(polygonArea(ring))>6) ladder(sink,longest,y,raised,rgb);
}

export function* poolsInto(sink, water, pools, key, terrain, rgb, shapePoly, shell) {
  const mark = sink.mark(), layer = sink.layer;
  sink.at(SURF.paint);
  for (const p of pools) {
    if (p._home !== key || (!p.outdoor && !p.roof)) continue;
    const y = poolLevel(p,terrain);
    // Yellow is outside the disk of possible flow vectors. inland.js reads
    // this marker even after worker quantisation. Keep the river vertex layout.
    const g = shapePoly(p.o, p.i, y, 0xffff00, 0);
    if (!g) continue;
    g.setAttribute('uv1', new BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    water.push(g);
    coping(sink,p.o,false,y,p.kind==='raised',terrain,rgb,shell,p.roof);
    for (const h of p.i ?? []) coping(sink,h,true,y,false,terrain,rgb,shell,p.roof);
    yield;
  }
  sink.fixFrom(mark);
  sink.at(layer);
}
