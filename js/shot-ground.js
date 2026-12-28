import { Ray, Vector3, Box3, DoubleSide } from '../libs/three.module.js';
import { CHUNK } from './config.js';
import { climate } from './climate.js';

// Static ground triangles are relative to the chunk. Cache contiguous bounds
// only for chunks actually fired into, released with the streamed geometry.
const pages = new WeakMap();
const ray = new Ray(), a = new Vector3(), b = new Vector3(), c = new Vector3(), at = new Vector3();
function bounds(g) {
  const p = g.attributes.position, ix = g.index, cached = pages.get(g);
  if (cached && cached.position === p && cached.version === p.version &&
      cached.index === ix && cached.indexVersion === ix?.version) return cached.out;
  const out = [];
  const n = ix?.count ?? p.count;
  for (let lo=0;lo<n;lo+=192) {
    const hi = Math.min(n,lo+192), box = new Box3();
    for (let i=lo;i<hi;i++) box.expandByPoint(a.fromBufferAttribute(p,ix ? ix.getX(i) : i));
    out.push({lo,hi,box,footprints:null});
  }
  pages.set(g,{position:p,version:p.version,index:ix,indexVersion:ix?.version,out});
  return out;
}

// Foot placement repeatedly tests a short vertical ray. Only cache the
// horizontal extents of triangles in pages actually reached by those rays.
// Retain the original triangle order, including ties on coplanar surfaces.
function footprints(page, p, ix) {
  const data = new Float64Array(4 * Math.ceil((page.hi-page.lo)/3));
  for (let i=page.lo, k=0; i<page.hi; i+=3, k+=4) {
    const u=ix ? ix.getX(i) : i, v=ix ? ix.getX(i+1) : i+1, w=ix ? ix.getX(i+2) : i+2;
    const ax=p.getX(u), bx=p.getX(v), cx=p.getX(w);
    const az=p.getZ(u), bz=p.getZ(v), cz=p.getZ(w);
    data[k]=Math.min(ax,bx,cx); data[k+1]=Math.max(ax,bx,cx);
    data[k+2]=Math.min(az,bz,cz); data[k+3]=Math.max(az,bz,cz);
  }
  return data;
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
  const down = d.x === 0 && d.z === 0 && d.y === -1;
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
      const {x,y,z}=ray.origin;
      for (const page of bounds(g)) {
        const {lo,hi,box}=page;
        let limits;
        if (down && scale>0) {
          if (x<box.min.x || x>box.max.x || z<box.min.z || z>box.max.z ||
              y<box.min.y || (y-box.max.y)*scale>max+1e-8) continue;
          limits=page.footprints ??= footprints(page,p,ix);
        } else if (!ray.intersectsBox(box)) continue;
        for (let i=lo,k=0;i<hi;i+=3,k+=4) {
          if (limits && (x<limits[k] || x>limits[k+1] || z<limits[k+2] || z>limits[k+3])) continue;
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
