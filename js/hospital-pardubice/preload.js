import { CHUNK } from '../config.js';
import { FirstFrame } from '../loading/mobile-start.js';
import { MOBILE } from '../mobile.js';
import { roadProgress } from '../road-demand.js';
import { tilesReady } from '../startplace.js';

// During SEJMUT the old scene still owns the camera and eviction centre.
// Fetch the destination data without moving either, or reserving any meshes.
export function prefetchHospital(world, {x, z}) {
  world.terrain.ensure(x, z, 1200, {prefetch:true});
  if (MOBILE || !world.city.holdTiles || tilesReady(world.city, x, z, 1200)) return;
  const tiles = world.city.holdTiles(x, z, 1200);
  // The normal streamer retries failed requests when the transfer begins.
  tiles.ready.catch(() => {});
  return tiles;
}

// The city keeps streaming in the normal game loop. A signalled frame from
// the death scene (or from before a late ground rebuild) cannot open the map.
export class HospitalLoad {
  constructor(host = globalThis) {
    this.picture = new FirstFrame(host);
    this.percent = 0;
    this.ready = false;
    this.revealed = false;
  }

  update(world, point, visible) {
    const { built, total } = world.bootProgress(point);
    const radius = Math.min(world.city.tileReach ?? Infinity,
      (world.viewChunks + world.shellChunks + 1) * CHUNK * Math.SQRT2);
    // A tile becomes indexed just before its listeners invalidate meshes.
    const indexed = tilesReady(world.city, point.x, point.z, radius) &&
      !world.city.tilesNear?.(point.x, point.z, radius).some(tile => tile.loading);
    const terrain = world.terrain.ready(point.x, point.z) &&
      ![world.terrain, world.canopy, world.ground].some(r => r?._pending?.size);
    const roads = roadProgress(world);
    // As at startup, allow a survey edge only after the current bake.
    // readyFull still requires all visible cells and their road owners.
    this.ready = visible && indexed && terrain && built === total && world.readyFull(point, true)
      && !world.mats?.ortho?.pendingInView(point, world.viewChunks + world.shellChunks);
    if (!this.ready) this.picture.frame = null;
    const done = (indexed ? 10 : 0) + (terrain ? 10 : 0) + 60 * built / total
      + (roads ? 15 * roads.ready / roads.total : 0);
    this.progress(this.ready ? 99 : Math.floor(done));
    return this.ready;
  }

  progress(percent) {
    if (percent <= this.percent) return;
    this.percent = percent;
    this.onProgress?.(percent);
  }

  // Called after rendering the stationary first pose behind the opaque map.
  present(graphics, drawn) {
    if (!this.ready || this.revealed) return;
    if (drawn ? !this.picture.ready(graphics) : graphics.backend) return;
    this.revealed = true;
    this.progress(100);
  }
}

export function showHospitalLoad(cover, splash, name, load) {
  if (!splash) return;
  const label = splash.querySelector('.menu-status');
  const retry = splash.querySelector('.menu-retry');
  retry.textContent = 'Obnovit stránku';
  retry.href = location.href;
  const place = document.createElement('div');
  place.className = 'load-place';
  place.textContent = name;
  label.after(place);
  const percent = document.createElement('span');
  percent.setAttribute('aria-hidden', 'true');
  label.replaceChildren('Načítám okolí ', percent);
  load.onProgress = value => { percent.textContent = value + ' %'; };
  load.onProgress(load.percent);
  cover.replaceChildren(splash);
}
