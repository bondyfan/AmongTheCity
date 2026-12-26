// Only the rendered gardens register bodies. Store each shape in the cells
// touched by its bounds, plus one metre for a walker's or bumper's probe.
const cell = x => Math.floor(x / 8);
const key = (i, j) => i * 65536 + j;

function insert(grid, item, pad) {
  const cells = [];
  for (let i = cell(item.left - pad); i <= cell(item.right + pad); ++i) {
    for (let j = cell(item.back - pad); j <= cell(item.front + pad); ++j) {
      const k = key(i, j);
      let bin = grid.get(k);
      if (!bin) grid.set(k, bin = new Set());
      bin.add(item);
      cells.push(k);
    }
  }
  return () => {
    for (const k of cells) {
      const bin = grid.get(k);
      if (bin?.delete(item) && !bin.size) grid.delete(k);
    }
  };
}

export class GardenContacts {
  walls = new Map();
  paths = new Map();
  posts = new Map();
  maxRadius = 0;

  disc(x, z, radius, bottom, top) {
    return this.segment(x, z, x, z, radius, bottom, top);
  }

  segment(x, z, bx, bz, radius, bottom, top, uniquePosts) {
    const dx = bx - x, dz = bz - z;
    const lengthSq = dx * dx + dz * dz;
    const wall = { x, z, dx, dz, lengthSq, radius, bottom, top,
      left: Math.min(x, bx) - radius, right: Math.max(x, bx) + radius,
      back: Math.min(z, bz) - radius, front: Math.max(z, bz) + radius };
    const remove = insert(this.walls, wall, 1);
    // The full car hull tests slim posts and ends. A pair of corner
    // probes alone could straddle a trunk or the end of a run of fence.
    this.maxRadius = Math.max(this.maxRadius, radius);
    const post = (x,z) => {
      if (uniquePosts === false) return; // independent breakable piers own the probes
      // Adjacent panels of one removable plot share their end posts.
      if (uniquePosts) {
        const key = Math.round(x*100) + ',' + Math.round(z*100);
        // Independently removable spans can meet at the same end. Keep
        // the hull probe until the last solid span lets go of it.
        if (uniquePosts instanceof Map) {
          let joint=uniquePosts.get(key);
          if (!joint) {
            const clear=insert(this.posts,{x,z,radius,bottom,top,left:x,right:x,back:z,front:z},0);
            uniquePosts.set(key,joint={refs:0,clear});
          }
          joint.refs++;
          return () => {
            if (--joint.refs===0) { joint.clear(); uniquePosts.delete(key); }
          };
        }
        if (uniquePosts.has(key)) return;
        uniquePosts.add(key);
      }
      return insert(this.posts, { x, z, radius, bottom, top,
        left: x, right: x, back: z, front: z }, 0);
    };
    const start = post(x,z);
    const end = lengthSq ? post(bx,bz) : null;
    return () => {
      remove();
      start?.();
      end?.();
    };
  }

  appendPosts(x, z, reach, y, out, n) {
    // Each centre lives in one cell. Grow the search by the widest
    // post so that even a grazing hit across a cell edge is included.
    const r = reach + this.maxRadius;
    for (let i = cell(x - r); i <= cell(x + r); ++i) {
      for (let j = cell(z - r); j <= cell(z + r); ++j) {
        const bin = this.posts.get(key(i, j));
        if (!bin) continue;
        for (const p of bin) {
          if (y > p.top || y < p.bottom - 1.8) continue;
          if ((p.x - x) ** 2 + (p.z - z) ** 2 > (p.radius + reach) ** 2) continue;
          out[n * 3] = p.x;
          out[n * 3 + 1] = p.z;
          out[n * 3 + 2] = p.radius;
          n++;
        }
      }
    }
    return n;
  }

  collide(pos, radius, opts = {}) {
    const bin = this.walls.get(key(cell(pos.x), cell(pos.z)));
    if (!bin && radius <= 1) return false;
    // Placement probes have no height band and must clear the full fence.
    const lo = opts?.yLo ?? opts?.y ?? opts?.aboveY ?? -Infinity;
    const hi = opts?.yHi ?? (lo === -Infinity ? Infinity : lo + 1.5);
    let hit = false;
    const resolve = w => {
      if (lo > w.top || hi < w.bottom) return;
      const t = w.lengthSq ? Math.max(0, Math.min(1,
        ((pos.x - w.x) * w.dx + (pos.z - w.z) * w.dz) / w.lengthSq)) : 0;
      const dx = pos.x - (w.x + t * w.dx), dz = pos.z - (w.z + t * w.dz);
      const d2 = dx * dx + dz * dz, r = radius + w.radius;
      if (d2 >= r * r - 1e-10) return;
      if (d2 > 1e-12) {
        const push = r / Math.sqrt(d2) - 1;
        pos.x += dx * push;
        pos.z += dz * push;
      } else {
        const length = Math.sqrt(w.lengthSq);
        pos.x += length ? -w.dz * r / length : r;
        pos.z += length ? w.dx * r / length : 0;
      }
      hit = true;
    };
    if (radius <= 1) bin.forEach(resolve);
    else {
      const seen = new Set();
      const { x, z } = pos;
      for (let i = cell(x - radius); i <= cell(x + radius); ++i)
        for (let j = cell(z - radius); j <= cell(z + radius); ++j)
          this.walls.get(key(i, j))?.forEach(w => seen.add(w));
      seen.forEach(resolve);
    }
    return hit;
  }

  // Barycentric height on the actual sloping triangles from the footway
  // to the threshold. Neither winding nor the order of the steps matters.
  triangle([x, y, z], [bx, by, bz], [cx, cy, cz]) {
    const ux = bx - x, uz = bz - z, vx = cx - x, vz = cz - z;
    const det = ux * vz - uz * vx;
    if (Math.abs(det) < 1e-9) return () => {};
    return insert(this.paths, {
      x, y, z, ux, uz, vx, vz, uy: by - y, vy: cy - y, det,
      left: Math.min(x, bx, cx), right: Math.max(x, bx, cx),
      back: Math.min(z, bz, cz), front: Math.max(z, bz, cz),
    }, .0001);
  }

  floor(x, z, maxY) {
    const bin = this.paths.get(key(cell(x), cell(z)));
    let best = -Infinity;
    if (bin) for (const p of bin) {
      const u = ((x - p.x) * p.vz - (z - p.z) * p.vx) / p.det;
      const v = ((z - p.z) * p.ux - (x - p.x) * p.uz) / p.det;
      if (u < -1e-6 || v < -1e-6 || u + v > 1.000001) continue;
      const y = p.y + u * p.uy + v * p.vy;
      if (y <= maxY && y > best) best = y;
    }
    return best;
  }
}

// Attach only after setup succeeds. An import that finished after a warp
// never reaches this function. An update failure uses the same teardown.
export function withContacts(ctx, create) {
  const { world } = ctx;
  const contacts = ctx.contacts = new GardenContacts();
  const layer = create(ctx);
  if (!layer) return null;
  world.gardenContacts = contacts;
  return {
    update: frame => layer.update?.(frame),
    dispose() {
      if (world.gardenContacts === contacts) delete world.gardenContacts;
      layer.dispose?.();
    },
  };
}
