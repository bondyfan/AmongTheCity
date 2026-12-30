// A route knows which storey it travels on, even where an embankment path
// passes under a high cycle bridge. Keep that information until foot contact.
import { LAYER_Y } from './config.js';
import { bridgeDeckHeight, chunkKey } from './geo.js';
import { capOffset, surfaceCell } from './roadlevels.js';
import { wwBuckets } from './meshes.js';
import { nearestSeg } from './roadsegments.js';
import { pointOn } from './corridorgeom.js';
import { brookField, nearest } from './water/brook.js';
import { naturalChannel } from './water/brook-survey.js';

const near = {};
const halfWidth = r => Math.max(.8, (r.w ?? 3) / 2);

function deckHeight(r, x, z, terrain, margin) {
  const s = nearestSeg(r, x, z, halfWidth(r) + margin, near);
  if (!Number.isFinite(near.d)) return null;
  return bridgeDeckHeight(r, s, terrain) + capOffset(r, s, x, z, terrain)
    + (r.d ? LAYER_Y.road : LAYER_Y.footway);
}

export class CrowdGround {
  constructor(world, waters) {
    this.world = world;
    this.waters = waters;
    this.paths = new WeakMap();
    // Long rivers may be owned by a different tile than either bank.
    const invalidate = () => { this.paths = new WeakMap(); };
    world.city.onTileLoaded?.(invalidate);
    world.city.onTileReleased?.(invalidate);
  }

  // A dismounted rider or a driver leaving a car can lack a mapped path.
  bridgeAt(x, z) {
    for (const r of surfaceCell(this.world.city, x, z)?.roads ?? []) {
      if (!r.br) continue;
      nearestSeg(r, x, z, halfWidth(r), near);
      if (Number.isFinite(near.d)) return r;
    }
  }

  heightAt(x, z, way) {
    const { world } = this;
    if (way?.br) {
      // Include a wheel just beyond the end of its current leg.
      const y = deckHeight(way, x, z, world.terrain, 1);
      if (y != null) return y;
    }
    if (this.wet(x, z)) {
      const pier = world.piers?.floor(x, z);
      if (Number.isFinite(pier)) return pier;
      const bridge = this.bridgeAt(x, z);
      if (bridge) return deckHeight(bridge, x, z, world.terrain, 0);
    }
    return world.walkY(x, z);
  }

  wet(x, z) {
    const key = chunkKey(x, z);
    const cell = this.world.city.chunkIndex.get(key);
    if ((cell?.water?.length || cell?.pools?.length || this.waters.sea) && this.waters.at(x, z)) return true;
    if (cell?.brooks?.length && nearest(brookField(cell, x, z), x, z)?.shore < 0) return true;
    // Share the trench mesher's index, which already omits covered channels.
    const lines = wwBuckets(this.world.city).get(key);
    if (lines) for (const w of lines) {
      if (naturalChannel(w)) continue;
      nearestSeg(w, x, z, Math.max(.5, (w.w ?? 2) / 2), near);
      if (Number.isFinite(near.d)) return true;
    }
    return this.world.mappedWetlands?.at(x, z)?.depth > 0;
  }

  blocked(x, z) {
    return this.wet(x, z) && !Number.isFinite(this.world.piers?.floor(x, z));
  }

  refreshMarshes() {
    const marsh = this.world.mappedWetlands;
    if (marsh?.revision === this.marshRevision) return;
    this.marshRevision = marsh?.revision;
    this.paths = new WeakMap();
    this.marshChunks = new Set();
    if (marsh) for (const row of marsh.cells.values()) {
      if (row.block) this.marshChunks.add(row.chunk);
    }
  }

  // Check the interior too. Two dry endpoints can be on opposite banks.
  clearLink(x, z, bx, bz) {
    this.refreshMarshes();
    const key = chunkKey(x, z);
    if (!this.waters.sea && !this.marshChunks?.has(key) && key === chunkKey(bx, bz)) {
      const cell = this.world.city.chunkIndex.get(key);
      if (!cell?.pools?.length && !cell?.brooks?.length &&
          !wwBuckets(this.world.city).has(key) &&
          (!cell?.water?.length || !this.waters.local(x,z)?.parts.length)) return true;
    }
    const n = Math.max(1, Math.ceil(Math.hypot(bx-x, bz-z) / .5));
    for (let k = 0; k <= n; k++) {
      if (this.blocked(x + (bx-x)*k/n, z + (bz-z)*k/n)) return false;
    }
    return true;
  }

  clearWay(r) {
    if (r.br) return true;
    this.refreshMarshes();
    const known = this.paths.get(r);
    if (known != null) return known;
    let clear = true;
    for (let i = 1; i < r.p.length; i++) {
      const a = r.p[i-1], b = r.p[i];
      if (!this.clearLink(a[0], a[1], b[0], b[1])) { clear = false; break; }
    }
    this.paths.set(r, clear);
    return clear;
  }

  // Apply after rounding corners, passing, sidestepping or a network update.
  // Keep the longitudinal position and give up only the unsafe lateral step.
  fit(p, way) {
    const { x, z } = p;
    if (!way?.br) {
      if (!this.blocked(x, z)) return true;
      if (!way?.t) way = this.bridgeAt(x, z) ?? way;
    }
    if (!way?.p?.length) return false;
    const limit = way.br ? halfWidth(way) - .2 : 0;
    const s = nearestSeg(way, x, z, limit + 5, near);
    if (!Number.isFinite(near.d)) return false;
    if (near.d <= limit && way.br) return true;
    const q = pointOn(way, s);
    if (!way.br && this.blocked(q.x, q.z)) return false;
    const k = limit ? limit / near.d : 0;
    p.x = q.x + (x - q.x) * k;
    p.z = q.z + (z - q.z) * k;
    return true;
  }
}
