import { CHUNK } from './config.js';

export function smooth(lo, hi, x) {
  const t = Math.min(1, Math.max(0, (x - lo) / (hi - lo)));
  return t * t * (3 - 2 * t);
}

export function gutterAt(across, v) {
  return (1 - smooth(.009, .058, Math.min(across, 1 - across))) * smooth(.004, .25, v);
}

// Project the actual tyre centres onto the contact plane, independent
// of suspension shake. Proxies may have only the vehicle dimensions.
export function wheelPoint(out, car, i, rx, rz) {
  const wheel = car.wheels?.[i]?.position;
  const ox = wheel?.x ?? (i & 1 ? 1 : -1) * car.wid * .42;
  const oz = wheel?.z ?? (i < 2 ? -1 : 1) * car.len * .3;
  const pitch = car._gp || 0, roll = car._gr || 0;
  const right = ox * Math.cos(roll);
  const back = oz * Math.cos(pitch) + ox * Math.sin(roll) * Math.sin(pitch);
  out.x = car.x + rx * right - rz * back;
  out.z = car.z + rz * right + rx * back;
}

// One small moving patch shared by the four wheels. Keep numbers only, no
// references to streamed chunks. Skip whole runs of triangles on later visits.
const blocks = new WeakMap(), BLOCK = 96, RANGE = 11;
function bounds(g, n) {
  const p = g.attributes.position, ix = g.index?.array;
  const cached = blocks.get(g);
  if (cached?.version === p.version && cached.n === n) return cached.boxes;
  const boxes = new Float32Array(Math.ceil(n / BLOCK) * 4);
  for (let i = 0, k = 0; i < n; i += BLOCK, k += 4) {
    let l = Infinity, r = -Infinity, t = Infinity, b = -Infinity;
    for (let j = i; j < Math.min(n, i + BLOCK); j++) {
      const a = ix ? ix[j] : j, x = p.getX(a), z = p.getZ(a);
      l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, z); b = Math.max(b, z);
    }
    boxes[k] = l; boxes[k+1] = r; boxes[k+2] = t; boxes[k+3] = b;
  }
  blocks.set(g, { version: p.version, n, boxes });
  return boxes;
}

const side = u => u >= .28125 ? 1 : 0;
const bins = 6;
const bin = d => Math.max(0, Math.min(bins-1, Math.floor((d+RANGE)*bins/(2*RANGE))));
export class GroundContact {
  constructor(dense = false) {
    this.triangles = [];
    // A rain survey probes hundreds of points in one patch. Tyres and
    // shoes only need a handful and can keep the cheaper flat list.
    if (dense) this.grid = Array.from({length:bins*bins},()=>[]);
    this.time = 0;
  }

  prepare(world, x, z, dt) {
    if ((this.time -= dt) > 0 && Math.max(Math.abs(x - this.x), Math.abs(z - this.z)) < 6) return;
    this.x = x; this.z = z; this.time = .55;
    this.triangles.length = 0;
    if (this.grid) for (const cell of this.grid) cell.length=0;
    if (!world?.built) return;
    const groups = new Set();
    for (let i = Math.floor((x-RANGE)/CHUNK); i <= Math.floor((x+RANGE)/CHUNK); i++) {
      for (let j = Math.floor((z-RANGE)/CHUNK); j <= Math.floor((z+RANGE)/CHUNK); j++) {
        const key = i + ',' + j;
        groups.add(world.built.get(key));
        // Long roads can be entirely in a remote home chunk.
        const cell = world.city?.chunkIndex?.get(key);
        for (const road of cell?.roads ?? []) if (road._home) {
          groups.add(world.built.get(road._home));
          groups.add(world._farRibbons?.get(road._home));
        }
      }
    }
    for (const group of groups) if (group) for (const m of group.children) {
      if (!m.isMesh || m.isInstancedMesh || !m.visible) continue;
      const water = m.material === world.mats?.water;
      if (water || m.geometry.attributes.surf || m.material.userData.orthoDetail) this.gather(group, m, water);
    }
  }

  gather(group, m, water) {
    const g = m.geometry, { position: p, surf, uv } = g.attributes, ix = g.index?.array;
    // The chunk origin and the uniform scale in geomcodec apply to positions only.
    const ox = group.position.x + m.position.x, oz = group.position.z + m.position.z;
    const oy = group.position.y + m.position.y, scale = m.scale.x;
    const x = (this.x - ox) / scale, z = (this.z - oz) / scale, r = RANGE / scale;
    const n = m.userData.streetEnd ?? ix?.length ?? p.count;
    const boxes = bounds(g, n);
    for (let i = 0, k = 0; i < n; i += BLOCK, k += 4) {
      if (x+r < boxes[k] || x-r > boxes[k+1] || z+r < boxes[k+2] || z-r > boxes[k+3]) continue;
      for (let j = i; j < Math.min(n, i + BLOCK); j += 3) {
        const a = ix ? ix[j] : j, b = ix ? ix[j+1] : j+1, c = ix ? ix[j+2] : j+2;
        const ax = p.getX(a), bx = p.getX(b), cx = p.getX(c);
        if (x+r < Math.min(ax,bx,cx) || x-r > Math.max(ax,bx,cx)) continue;
        const az = p.getZ(a), bz = p.getZ(b), cz = p.getZ(c);
        if (z+r < Math.min(az,bz,cz) || z-r > Math.max(az,bz,cz)) continue;
        const dx = (bx-ax)*scale, dz = (bz-az)*scale, ex = (cx-ax)*scale, ez = (cz-az)*scale;
        const det = dx*ez - dz*ex;
        if (Math.abs(det) < 1e-7) continue;
        const ay = p.getY(a), dy = (p.getY(b)-ay)*scale, ey = (p.getY(c)-ay)*scale;
        const sx = (dy*ez-ey*dz)/det, sz = (ey*dx-dy*ex)/det;
        const up = 1 / Math.hypot(sx, 1, sz);
        if (up < .48) continue;
        const triangle = {
          x: ox+ax*scale, y: oy+ay*scale, z: oz+az*scale, sx, sz, up,
          ux: ez/det, uz: -ex/det, vx: -dz/det, vz: dx/det,
          id: water ? null : surf?.getX(a) ?? -1,
          a: uv?.getX(a) ?? 0, b: uv?.getX(b) ?? 0, c: uv?.getX(c) ?? 0,
          d: uv?.getY(a) ?? 0, e: uv?.getY(b) ?? 0, f: uv?.getY(c) ?? 0,
        };
        this.triangles.push(triangle);
        if (this.grid) {
          const x0=bin((Math.min(ax,bx,cx)-x)*scale), x1=bin((Math.max(ax,bx,cx)-x)*scale);
          const z0=bin((Math.min(az,bz,cz)-z)*scale), z1=bin((Math.max(az,bz,cz)-z)*scale);
          for (let v=z0;v<=z1;v++) for (let u=x0;u<=x1;u++) this.grid[v*bins+u].push(triangle);
        }
      }
    }
  }

  read(out, world, car, x, z, contact = world?.surfaceY?.(x, z, car.y), tangent = true) {
    const y = contact?.y ?? world?.heightAt?.(x, z) ?? car.y;
    const road = contact?.road ?? (car.offroad ?? 0) <= .45;
    out.x = x; out.z = z; out.y = y;
    out.sx = out.sz = out.u = out.v = out.across = 0; out.up = 1;
    out.id = road ? null : -1;
    out.onWater = false;
    if (Math.abs(car.y - y) > 1.35 || world?.stores?.covered?.(x,z) || world?.airport?.covered?.(x,z) ||
        world?.interiors?.palac?.driveY(x,z,car.y) != null) return;
    let top = -Infinity;
    const triangles=this.grid ? this.grid[bin(z-this.z)*bins+bin(x-this.x)] : this.triangles;
    for (const t of triangles) {
      const dx = x-t.x, dz = z-t.z, b = dx*t.ux + dz*t.uz;
      if (b < -1e-6 || b > 1.000001) continue;
      const c = dx*t.vx + dz*t.vz, a = 1 - b - c;
      if (a < -1e-6 || c < -1e-6) continue;
      const h = t.y + t.sx*dx + t.sz*dz;
      if (h < top || h > y + .33 || h < y - .42) continue;
      top = out.y = h;
      out.onWater = t.id == null;
      out.sx = t.sx; out.sz = t.sz; out.up = t.up; out.id = t.id;
      out.v = a*t.d + b*t.e + c*t.f;
      if (t.id===6 && out.v>=0 && Math.max(t.a,t.b,t.c)>=1) {
        // Match WebGPU's quarter-width stations on sloping approaches.
        const i=Math.floor(t.a), j=Math.floor(t.b), k=Math.floor(t.c);
        out.u = a*(t.a-i) + b*(t.b-j) + c*(t.c-k);
        out.across = a*(i ? i*.25 : side(t.a)) + b*(j ? j*.25 : side(t.b)) + c*(k ? k*.25 : side(t.c));
      } else {
        out.u = a*t.a + b*t.b + c*t.c;
        out.across = a*side(t.a) + b*side(t.b) + c*side(t.c);
      }
    }
    out.surveyed = top !== -Infinity;
    // Streaming can momentarily leave just the height field. Estimate its
    // tangent, but never invent snow on a road with no material information.
    if (tangent && !road && top === -Infinity && world) {
      const height = (x,z) => world.surfaceY?.(x,z,car.y).y ?? world.heightAt?.(x,z) ?? y;
      out.sx = (height(x+.18,z) - y) / .18;
      out.sz = (height(x,z+.18) - y) / .18;
      out.up = 1 / Math.hypot(out.sx, 1, out.sz);
    }
    return true;
  }
}
