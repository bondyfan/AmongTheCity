import { surfaceCell, bounds } from './roadlevels.js';
import { nearestSeg } from './roadsegments.js';
import { pointOn, geomOf } from './corridorgeom.js';
import { groundPath } from './footslab.js';

// A walker stays on the path. Its dog also uses the sloping strip
// between that path and the grass (slabEdge in meshes.js). walkY
// switches directly between the two levels along that strip.
const run = .55, cache = new WeakMap(), near = {};

export function pathEdge(d, groundY, world=globalThis.__atc?.world) {
  if (typeof d.id!=='number' || !world?.city?.chunkIndex || !world.walkY || !world.terrain) return;
  const {x,z} = d;
  let state = cache.get(d);
  if (!state) cache.set(d,state={});
  // Follow the same sampling interval as the ground in Dogs._ground.
  if (state.y===groundY && (x-state.x)**2+(z-state.z)**2<.04) return state.edge;
  state.x=x; state.z=z; state.y=groundY; state.edge=null;
  const cell = surfaceCell(world.city,x,z);
  if (!cell) return;
  for (const r of cell.roads) {
    if (!r.p || r.p.length<2 || !groundPath(r)) continue;
    const half = Math.max(.8,(r.w ?? 3)/2), reach = half+run+.2;
    const b = bounds(r);
    if (x<b[0]-reach || x>b[2]+reach || z<b[1]-reach || z>b[3]+reach) continue;
    const s = nearestSeg(r,x,z,reach,near);
    if (near.d<half-.2 || near.d>=reach || s<=0 || s>=geomOf(r).L) continue;
    const p = pointOn(r,s);
    const nx = (x-p.x)/near.d, nz = (z-p.z)/near.d;
    const top = world.walkY(p.x,p.z);
    if (Math.abs(top-groundY)>.75) continue;
    const tx=p.x+nx*(half+run), tz=p.z+nz*(half+run);
    const toe = world.terrain.heightAt(tx,tz)+.035;
    if (top-toe<.075 || top-toe>.75) continue;
    // At a carriageway the paving ends in a vertical face instead.
    const road = cell.roads.some(o=>{
      if (!o.d || o.br || !o.p) return false;
      nearestSeg(o,tx,tz,o.w/2+.1,near);
      return near.d<o.w/2+.1;
    });
    if (road) continue;
    const edge = state.saved ??= {};
    edge.x=p.x+half*nx; edge.z=p.z+half*nz; edge.nx=nx; edge.nz=nz;
    edge.top=top; edge.drop=top-toe;
    state.edge=edge;
    return edge;
  }
}

export function edgeHeight(edge,x,z) {
  const out = (x-edge.x)*edge.nx+(z-edge.z)*edge.nz;
  return edge.top-edge.drop*Math.min(1,Math.max(0,out/run));
}
