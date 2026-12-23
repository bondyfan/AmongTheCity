// Import from the running game. Prepare a route before the first frame and
// release it in finally. Use advance for a manually stepped game and signal
// to cancel. No delay or queue-length heuristic declares the scene ready.
import { CHUNK } from '../js/config.js';
import { roadReady } from '../js/road-demand.js';
import { region } from '../js/regions.js';
import { planCarRings } from '../js/streamplan.js';

const ranks = { ground: 1, shell: 2, full: 3 };
const nextFrame = () => new Promise(resolve => requestAnimationFrame(resolve));
const gridKey = (x, z, size) => Math.floor(x / size) + ',' + Math.floor(z / size);

// Include all directions so a camera cut doesn't change coverage. Supply the
// stream centres along the drive (including the lead at speed) in world metres.
export function routeCells(points, view, shell, far) {
  const cells = new Map(), centres = new Set(), outer = view + shell + far;
  if (![view,shell,far].every(r => Number.isInteger(r) && r >= 0)) throw new RangeError('Invalid rings');
  function add(x,z) {
    const centre = gridKey(x,z,CHUNK);
    if (centres.has(centre)) return;
    centres.add(centre);
    const i = Math.floor(x / CHUNK), j = Math.floor(z / CHUNK);
    for (let cx = i-outer; cx <= i+outer; cx++) for (let cz = j-outer; cz <= j+outer; cz++) {
      const key = cx + ',' + cz, ring = Math.max(Math.abs(cx-i), Math.abs(cz-j));
      if ((cells.get(key)?.ring ?? Infinity) <= ring) continue;
      const lod = ring <= view ? 'full' : ring <= view + shell ? 'shell' : 'ground';
      cells.set(key,{cx,cz,ring,lod});
    }
  }
  let prev = points[0];
  for (const p of points) {
    if (!Number.isFinite(p.x) || !Number.isFinite(p.z)) throw new TypeError('Expected {x,z} in metres');
    // Visit every crossed cell, including a short diagonal clip of a corner.
    const cuts = [0,1];
    for (const axis of ['x','z']) {
      const a = prev[axis], b = p[axis];
      for (let t = Math.floor(Math.min(a,b) / CHUNK)+1; t * CHUNK < Math.max(a,b); t++)
        cuts.push((t * CHUNK-a)/(b-a));
    }
    cuts.sort((a,b) => a-b);
    for (let i=1;i<cuts.length;i++) {
      const f = (cuts[i-1]+cuts[i])*.5;
      add(prev.x + (p.x-prev.x)*f, prev.z + (p.z-prev.z)*f);
    }
    add(p.x,p.z);
    prev = p;
  }
  return cells;
}

function checkFar(far, wanted, terrain, pending, failed) {
  const visible = new Set(wanted);
  for (const [key, p] of far.patches) if (p && p.mesh.visible) visible.add(key);
  for (const key of visible) {
    const p = far.patches.get(key), grid = terrain.grids.get(key);
    if (!grid) {
      (terrain.grids.has(key) ? failed : pending).push('farGrid/'+key);
    } else if (!p || p.grid !== grid || p.ver !== (terrain._gridVer?.get(key) ?? 0)) {
      pending.push('farMesh/'+key);
    } else if (far.photos && (!p.tex || p.mat.map !== p.tex)) {
      // A failed TextureLoader leaves an unpopulated Texture. A successful
      // request can still be decoding or waiting for the paced GPU upload.
      if (p.tex ? !p.tex.image && !far._flying : !far._want.includes(p)) failed.push('farPhoto/'+key);
      else pending.push('farPhoto/'+key);
    }
  }
}

export function holdStream(a, options = {}) {
  const w = a.world, { city, terrain } = w, T = terrain.tile;
  if (w._streamHold) throw new Error('Release the previous stream hold first');
  const eye = a.game.car ?? a.player.pos;
  const points = [{x:eye.x,z:eye.z}, ...(options.path ?? [])];
  const view = options.view ?? w.viewChunks;
  // Openness and speed are eased. A stationary first frame can still be
  // one or two terrain rings short of the view half way through a drive.
  const shell = options.shell ?? Math.max(w.shellChunks,
    a.game.car ? planCarRings(0,view,1).shell : 0);
  const far = options.far ?? w.farChunks, landscape = a.farTerrain;
  const distant = options.distant ?? landscape?.group.visible;
  if (distant && !landscape) throw new Error('Far terrain unavailable');
  const cells = routeCells(points,view,shell,far);
  const hold = { cells }, tiles = new Set(), farTiles = new Set();
  for (const {cx,cz} of cells.values()) tiles.add(gridKey(cx * CHUNK,cz * CHUNK,T));
  // Match FarTerrain's patch window and disposal distance. A route spanning
  // more than this must be split or the far layer would drop one of its ends.
  const radius = region().id === 'mahe' ? 8600 : 6200;
  if (distant) for (const p of points) {
    for (let i = Math.floor((p.x-radius)/T); i <= Math.floor((p.x+radius)/T); i++)
      for (let j = Math.floor((p.z-radius)/T); j <= Math.floor((p.z+radius)/T); j++) {
        const key = i+','+j;
        if (terrain.hasGrid && !terrain.hasGrid(key)) continue;
        if (points.some(q => Math.max(i*T-q.x,q.x-(i+1)*T,j*T-q.z,q.z-(j+1)*T)>9000))
          throw new RangeError('Route exceeds far terrain retention');
        farTiles.add(key);
      }
  }
  const photos = w.mats.ortho?.holdTiles(cells,points);
  const retain = out => { for (const p of points) out.push(p.x,p.z); };
  const errors = [];
  let active = true, loading = 0, scanned = null;
  function release() {
    if (!active) return;
    active = false;
    if (w._streamHold === hold) delete w._streamHold;
    const i = city.evictHolds?.indexOf(retain);
    if (i >= 0) city.evictHolds.splice(i,1);
    photos?.release();
    options.signal?.removeEventListener('abort',release);
  }
  try {
    w._streamHold = hold;
    city.evictHolds?.push(retain);
    options.signal?.throwIfAborted();
    options.signal?.addEventListener('abort',release,{once:true});
    const raster = (view+shell+far+1)*CHUNK;
    for (const p of points) {
      terrain.ensure(p.x,p.z,Math.max(distant ? radius : 6000,raster));
      w.canopy.ensure(p.x,p.z,Math.max(2000,raster));
      w.ground.ensure(p.x,p.z,Math.max(2000,raster));
      loading++;
      city.ensureTiles(p.x,p.z).catch(e => errors.push(e.message)).finally(() => loading--);
    }
    // At altitude a visible corner may lie beyond geo's normal fetch
    // radius. Request any remaining owner tile by an actual point in it.
    for (const key of tiles) {
      const [tx,tz] = key.split(',').map(Number);
      const tile = city.tileAt?.(tx,tz);
      if (!tile || tile.state === 1 || tile.state === 2) continue;
      loading++;
      city.ensureTiles((tx+.5)*T,(tz+.5)*T).catch(e => errors.push(e.message)).finally(() => loading--);
    }
  } catch (e) { release(); throw e; }

  function status() {
    if (!active) throw new Error('Stream hold released');
    const pending = [], failed = [...errors], missing = [];
    if (loading) pending.push('index');
    if (w._guessDropWanted || terrain._pending?.size) pending.push('terrainRebuild');
    for (const key of tiles) {
      const [tx,tz] = key.split(',').map(Number), tile = city.tileAt?.(tx,tz);
      if (city.tileAt && !tile) { failed.push('outside/'+key); continue; }
      if (tile && tile.state !== 2) pending.push('tile/'+key);
      for (const [name,source] of [['height',terrain],['canopy',w.canopy],['ground',w.ground]]) {
        if (source.available && !source.available.has(key)) continue;
        if (!source.grids.has(key)) pending.push(name+'/'+key);
        else if (!source.grids.get(key)) failed.push(name+'/'+key);
      }
      if (w._bake?.key === key || (!terrain._conformed?.has(key)
          && terrain._conformTried?.get(key) !== (terrain._loads ?? 0))) pending.push('grade/'+key);
    }
    for (const [key,cell] of cells) {
      if (!w.built.has(key) || w._inflight.has(key) || w._stale.has(key)
          || !(ranks[w._detail.get(key)] >= ranks[cell.lod])
          || w.mats.ortho?.tierOf(cell.cx,cell.cz) > w._px.get(key)) missing.push(key);
      else if (photos?.matches && !photos.matches(cell.cx,cell.cz,w.built.get(key))) {
        w._requeueCells([key]);
        missing.push(key);
      }
    }
    if (missing.length) pending.push('chunks/'+missing.length);
    const plan = w._roadPlan, roads = [];
    if (plan?.hold !== hold) pending.push('roadScan');
    else for (const key of plan.needed.keys()) if (!roadReady(w,key)) roads.push(key);
    if (roads.length) pending.push('roads/'+roads.length);
    if (w.gardens) {
      // A scan can precede both the plots and the chunks their plans need.
      if (pending.length) scanned = null;
      else if (!scanned) scanned = w.gardens.ranks;
      if (!scanned || w.gardens.ranks === scanned || w.gardens.queue.length) pending.push('plots');
    }
    const ortho = photos?.status();
    if (ortho?.pending.length) pending.push('ortho/'+ortho.pending.length);
    for (const key of ortho?.failed ?? []) failed.push('ortho/'+key);
    if (distant) checkFar(landscape,farTiles,terrain,pending,failed);
    else if (landscape?.group.visible) failed.push('distant layer opened outside the prepared view');
    if (plan?.hold === hold) {
      if (cells.get(gridKey(w.edgeX,w.edgeZ,CHUNK))?.ring !== 0) failed.push('stream centre outside route');
      if (w.viewChunks > view || w.viewChunks+w.shellChunks > view+shell ||
          w.viewChunks+w.shellChunks+w.farChunks > view+shell+far) failed.push('view exceeds prepared rings');
    }
    const blocking = options.allowMissingPhotos ? failed.filter(k=>!/^ortho\/|^farPhoto\//.test(k)) : failed;
    return {ready:!pending.length && !blocking.length, pending, failed, blocking, missing, roads,
      tiles:tiles.size, cells:cells.size, owners:plan?.needed.size, plots:w.gardens?.live.size,
      photos:ortho?.total ?? 0, farTiles:farTiles.size};
  }

  async function wait() {
    const advance = options.advance ?? nextFrame;
    for (;;) {
      options.signal?.throwIfAborted();
      const state = status();
      options.progress?.(state);
      if (state.blocking.length) throw Object.assign(new Error(state.blocking.join(', ')),{state});
      if (state.ready) return state;
      if (distant && state.pending.some(k => k.startsWith('far'))) {
        // The game only visits the current eye. Give the same paced loader
        // a turn at the other end of the route, without moving the camera.
        const key = state.pending.find(k=>k.startsWith('farMesh/'))?.split('/')[1];
        const [i,j] = key?.split(',').map(Number) ?? [];
        const p = points.find(q=>Math.max(i*T-q.x,q.x-(i+1)*T,j*T-q.z,q.z-(j+1)*T)<=radius) ?? points[0];
        const visible = landscape.group.visible;
        try {
          if (key) landscape._scan = 1;
          landscape.update(p.x,p.z,true,a.renderer);
        } finally { landscape.group.visible = visible; }
      }
      await advance();
    }
  }
  return { status, wait, release };
}

export async function prepareStream(a, options) {
  const hold = holdStream(a,options);
  try { await hold.wait(); return hold; }
  catch (error) { hold.release(); throw error; }
}
