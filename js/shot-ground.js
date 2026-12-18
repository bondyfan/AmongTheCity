import { Ray, Vector3, Box3, DoubleSide } from '../libs/three.module.js';
import { CHUNK } from './config.js';
import { climate } from './climate.js';

// Static ground triangles are relative to the chunk. Cache contiguous bounds
// only for chunks actually fired into, released with the streamed geometry.
const pages = new WeakMap();
const ray = new Ray(), a = new Vector3(), b = new Vector3(), c = new Vector3(), at = new Vector3();
function bounds(g) {
  const p = g.attributes.position, ix = g.index, cached = pages.get(g);
  if (cached?.version === p.version) return cached.out;
  const out = [];
  const n = ix?.count ?? p.count;
  for (let lo=0;lo<n;lo+=192) {
    const hi = Math.min(n,lo+192), box = new Box3();
    for (let i=lo;i<hi;i++) box.expandByPoint(a.fromBufferAttribute(p,ix ? ix.getX(i) : i));
    out.push({lo,hi,box});
  }
  pages.set(g,{version:p.version,out});
  return out;
}

// SURF ids from surfaces.js. Markings use the underlying road response.
function finish(id, up) {
  if (Math.abs(up) < .6) return 'concrete';
  if (climate.snow > .45 && id !== 6 && id !== 11) return 'snow';
  if (id === 6 || id === 11) return 'asphalt';
  return id <= 5 ? 'earth' : 'concrete';
}

// A long road is drawn whole in its home chunk, sometimes in the
// streamer's roads-only overlay. Visit its triangles at most once.
const candidates = new Set();
function gather(world,x,z) {
  const key = x+','+z;
  candidates.add(world.built.get(key));
  const cell = world.city?.chunkIndex?.get(key);
  if (!cell) return;
  for (const list of [cell.roads,cell.rails,cell.barriers]) {
    if (!list) continue;
    for (const f of list) if (f._home) {
      candidates.add(world.built.get(f._home));
      candidates.add(world._farRibbons?.get(f._home));
    }
  }
}

export function groundRay(world,o,d,max) {
  if (!world.built || !world.mats) return;
  ray.direction.copy(d);
  let best;
  const ex = o.x+d.x*max, ez = o.z+d.z*max;
  for (let x=Math.floor(Math.min(ex,o.x)/CHUNK);x<=Math.floor(Math.max(ex,o.x)/CHUNK);x++)
    for (let z=Math.floor(Math.min(ez,o.z)/CHUNK);z<=Math.floor(Math.max(ez,o.z)/CHUNK);z++)
      gather(world,x,z);
  for (const group of candidates) {
    if (!group?.visible) continue;
    for (const m of group.children) {
      if (!m.visible || !m.isMesh || m.isInstancedMesh) continue;
      const g = m.geometry, {position:p,surf} = g.attributes, ix = g.index;
      const water = m.material === world.mats.water;
      const photo = m.userData.localGeom || (m.material.isMeshLambertMaterial && g.attributes.uv && !g.attributes.color);
      if (!water && !surf && !photo) continue;
      // meshes.rebase translates the chunk. geomcodec.placeNode can also
      // store the surface in [-1,1] with a uniform scale back to metres.
      const scale = m.scale.x;
      ray.origin.copy(o).sub(group.position).sub(m.position).divideScalar(scale);
      if (g.boundingSphere && !ray.intersectsSphere(g.boundingSphere)) continue;
      for (const {lo,hi,box} of bounds(g)) {
        if (!ray.intersectsBox(box)) continue;
        for (let i=lo;i<hi;i+=3) {
          const j = ix ? ix.getX(i) : i;
          a.fromBufferAttribute(p,j);
          b.fromBufferAttribute(p,ix ? ix.getX(i+1) : i+1);
          c.fromBufferAttribute(p,ix ? ix.getX(i+2) : i+2);
          if (!ray.intersectTriangle(a,b,c,m.material.side !== DoubleSide,at)) continue;
          const distance = at.distanceTo(ray.origin)*scale;
          if (distance > max) continue;
          max = distance;
          const normal = b.sub(a).cross(c.sub(a)).normalize();
          if (normal.dot(d)>0) normal.negate();
          best = {distance,kind:'ground',normal:normal.clone(),
            material:water ? 'water' : finish(surf ? Math.round(surf.getX(j)) : 0,normal.y)};
        }
      }
    }
  }
  candidates.clear();
  return best;
}

export function surfaceType(hit) {
  if (hit.material) return hit.material;
  const {kind,object} = hit, box = object?.box;
  if (kind === 'tree' || box?.style === 'oak' || box?.kind === 'prop') return 'wood';
  if (kind === 'pole' || kind === 'car' || box?.style === 'steel' || box?.kind === 'rail') return 'metal';
  if (kind === 'light' || box?.style === 'glass' || box?.kind === 'glass') return 'glass';
  if (kind === 'door') return 'wood';
  if (kind === 'ground') return climate.snow > .45 ? 'snow' : 'earth';
  if (kind === 'wall' || box?.kind === 'ext') {
    const f = object?.model?.f ?? object;
    const plan = object?.model?.plan ?? f?._plan;
    const tagged = {2:'brick',3:'concrete',4:'glass',5:'wood',7:'metal'}[f?.bm];
    if (tagged) return tagged;
    if (plan?.rows?.family === 'brick' || plan?.typ === 'brick') return 'brick';
  }
  return 'concrete';
}
