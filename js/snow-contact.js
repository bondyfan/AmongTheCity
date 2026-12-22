// Read the drivable, visible layer. surfaceY alone cannot tell a ploughed
// wheel path from powder on the same road, or return the rendered crossfall.
import { CHUNK } from './config.js';
import { weatherGround } from './weather-material.js';
import { miruLight, scans } from './miru-material.js';
import { SURF } from './surfaces.js';

const clamp = x => Math.min(1, Math.max(0, x));
function smooth(lo, hi, x) {
  const t = clamp((x - lo) / (hi - lo));
  return t * t * (3 - 2 * t);
}

// Borrow the exact CPU image of the material's shared, repeating RG texture.
let banks;
function field(x, z, channel) {
  if (!banks) {
    const shader = { uniforms: {}, fragmentShader: '' };
    weatherGround(shader);
    banks = shader.uniforms.uBanks.value.image;
  }
  const { data, width: n } = banks, stride = data.length / (n*n);
  const u = x * n - .5, v = z * n - .5, i = Math.floor(u), j = Math.floor(v);
  const a = i & (n - 1), b = (i + 1) & (n - 1);
  const c = (j & (n - 1)) * n, d = ((j + 1) & (n - 1)) * n;
  const s = u - i, t = v - j;
  return ((data[(a+c)*stride+channel]*(1-s) + data[(b+c)*stride+channel]*s)*(1-t)
    + (data[(a+d)*stride+channel]*(1-s) + data[(b+d)*stride+channel]*s)*t) / 255;
}

// Match surfaces.js at the tyre, including wear, the paint and runway
// exclusions, the loaded Míru paving and the build-up at the gutter.
export function snowCover(depth, x, z, { id, u, v, across, up, y }) {
  if (depth <= .05 || id == null || id === SURF.paint || id === SURF.asphalt && v < -.25) return 0;
  const bank = field(x / 24, z / 24, 0);
  if (id === -1) return .97 * smooth(.48, .93, up) * smooth(0, 1.04 - .48 * bank, depth);
  const r = .72 * bank + .28 * field(z / 8, x / 8, 0);
  const g = .72 * field(x / 24, z / 24, 1) + .28 * field(z / 8, x / 8, 1);
  const grit = .82 * r + .18 * g;
  let drift = id <= SURF.dirt ? .94 + .055 * r : .25 + .735 * smooth(.24, .51, grit);
  if (id === SURF.asphalt) {
    drift = .016 + .55 * smooth(.42, .69, grit);
    if (v >= .004) {
      const lane = (u - .25) * 16;
      const track = Math.abs(lane - Math.floor(lane) - .5);
      drift *= smooth(.078, .185, Math.abs(track - .255) + .08 * (r - .5));
      const gutter = (1 - smooth(.009, .058, Math.min(across, 1 - across))) * smooth(.004, .25, v);
      drift += gutter * (.8 + .19 * g - drift);
    }
  }
  if (miruLight.value && y > 215 && y < 224 && scans.paving.value && scans.normal.value && scans.rough.value) {
    const s = (x - 1204) * .9259 - (z + 547.45) * .3778;
    const t = Math.abs((x - 1204) * .3778 + (z + 547.45) * .9259);
    const zone = smooth(21, 27, s) * (1 - smooth(247, 253, s)) * (1 - smooth(9, 11.5, t));
    if (id !== SURF.concrete || t <= 3.36 && up >= .83) {
      const road = .08 + .9 * smooth(1.9, 2.85, t + .72 * (r - .5));
      const path = .44 + .56 * smooth(.5, 1.32, Math.abs(t - 5.8));
      drift += zone * miruLight.value * (road * path + .38 * (grit - .26) - drift);
    }
  }
  if (id === SURF.ballast) drift *= .56;
  return clamp(drift) * smooth(.48, .93, up) * smooth(0, 1.04 - .48 * grit, depth);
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
export class SnowContact {
  constructor() {
    this.triangles = [];
    this.time = 0;
  }

  prepare(world, x, z, dt) {
    if ((this.time -= dt) > 0 && Math.max(Math.abs(x - this.x), Math.abs(z - this.z)) < 6) return;
    this.x = x; this.z = z; this.time = .55;
    this.triangles.length = 0;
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
        this.triangles.push({
          x: ox+ax*scale, y: oy+ay*scale, z: oz+az*scale, sx, sz, up,
          ux: ez/det, uz: -ex/det, vx: -dz/det, vz: dx/det,
          id: water ? null : surf?.getX(a) ?? -1,
          a: uv?.getX(a) ?? 0, b: uv?.getX(b) ?? 0, c: uv?.getX(c) ?? 0,
          d: uv?.getY(a) ?? 0, e: uv?.getY(b) ?? 0, f: uv?.getY(c) ?? 0,
        });
      }
    }
  }

  sample(out, world, car, x, z, depth) {
    const contact = world?.surfaceY?.(x, z, car.y);
    const y = contact?.y ?? world?.heightAt?.(x, z) ?? car.y;
    const road = contact?.road ?? (car.offroad ?? 0) <= .45;
    out.x = x; out.z = z; out.y = y;
    out.sx = out.sz = out.u = out.v = out.across = 0; out.up = 1;
    out.id = road ? null : -1;
    out.depth = 0;
    if (Math.abs(car.y - y) > 1.35 || world?.stores?.covered?.(x,z) || world?.airport?.covered?.(x,z) ||
        world?.interiors?.palac?.driveY(x,z,car.y) != null) return;
    let top = -Infinity;
    for (const t of this.triangles) {
      const dx = x-t.x, dz = z-t.z, b = dx*t.ux + dz*t.uz;
      if (b < -1e-6 || b > 1.000001) continue;
      const c = dx*t.vx + dz*t.vz, a = 1 - b - c;
      if (a < -1e-6 || c < -1e-6) continue;
      const h = t.y + t.sx*dx + t.sz*dz;
      if (h < top || h > y + .33 || h < y - .42) continue;
      top = out.y = h;
      out.sx = t.sx; out.sz = t.sz; out.up = t.up; out.id = t.id;
      out.u = a*t.a + b*t.b + c*t.c;
      out.v = a*t.d + b*t.e + c*t.f;
      out.across = a*side(t.a) + b*side(t.b) + c*side(t.c);
    }
    // Streaming can momentarily leave just the height field. Estimate its
    // tangent, but never invent snow on a road with no material information.
    if (!road && top === -Infinity && world) {
      const height = (x,z) => world.surfaceY?.(x,z,car.y).y ?? world.heightAt?.(x,z) ?? y;
      out.sx = (height(x+.18,z) - y) / .18;
      out.sz = (height(x,z+.18) - y) / .18;
      out.up = 1 / Math.hypot(out.sx, 1, out.sz);
    }
    out.depth = snowCover(depth, x, z, out);
  }
}
