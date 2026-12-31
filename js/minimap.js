import { MOBILE } from './mobile.js';
// ---- Minimap: the HUD disc, crisp, turning with the camera ----------------------
// What it shows: the streets around you painted like a modern satnav (dark
// ground, the network graded by class, water, parks, buildings up close), the
// direction to a chosen destination, traffic,
// gameplay marks, friends, the flag, and you.
//
// Why it is crisp now (it was a blur): the map is painted per 120 m chunk cell
// at the disc's own device resolution (js/maptiles.js) and laid 1:1 into one
// picture (js/mapwindow.js), instead of the old 0.42 px/m bitmap stretched
// five times; the canvas over it follows its CSS size times the pixel ratio.
//
// Two layers. The map picture sits in a div (#minimap-map) under the canvas
// and is moved, turned and zoomed by a CSS transform, so the compositor does
// that per frame, not the main thread. The canvas (#minimap) is transparent
// and carries only what changes every frame: traffic, marks,
// friends, names, the arrow and the rim.
//
// How it turns: the disc is heading-up. The camera's yaw is up, the map rotates
// under a fixed arrow, the way every car satnav and open-world radar works, so
// "left on the disc" is "left out of the windscreen". The arrow itself shows
// where the BODY points relative to the camera (a car skidding, a walker
// looking around).
//
// How it zooms: the view radius follows speed (mapstyle.viewRadiusFor), eased,
// so at a crawl you see the doors and at 130 km/h the next junction.
//
// Cost per frame: one style write, a
// handful of dots and up to four names. Painting tiles happens inside a time
// budget (a fraction of a millisecond driving, more only when the disc would
// otherwise show a hole).

import { tilePpm, viewRadiusFor, VIEW_NEAR } from './mapstyle.js';
import { MapTiles, TILE_M } from './maptiles.js';
import { MapWindow, WINDOW_N } from './mapwindow.js';
import { StreetLabels } from './minimaplabels.js';
import { sliceAhead, blendStart, visibleCount } from './routeahead.js';
import { strokeRoute, drawTurnArrow } from './maproute.js';
import { drawRadar } from './race/radar.js';
import { drawPolice } from './minimap-police.js';
import { drawDiscFriends } from './social/friend-marks.js';
import { kubaPin } from './welcome/kuba/map.js';
import { drawCircuit } from './test-drive/map.js';
import {
  drawCars, drawMarks, drawPeers, drawWaypoint, drawPlayerArrow, drawRim, toDisc, WP_COLOR,
} from './minimapchrome.js';

const TAU = Math.PI * 2;
const ZOOM_RATE = 1.4;     // 1/s: how fast the view radius chases its target
const PAINT_IDLE = 0.9;    // ms of tile painting per frame when nothing is missing
const PAINT_HOLE = 6;      // …and when the disc would show a hole
const SL_MAX = 512;        // route points per frame, at most
const TA_MAX = 64;
const BLEND_M = 28;        // m over which the line bends from the arrow onto the route
const DPR_MAX = MOBILE ? 1.5 : 2;

const dprNow = () => Math.min(DPR_MAX, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);
const nowMs = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

export class Minimap {
  constructor(canvas, city) {
    this.canvas = canvas;
    this.g = canvas.getContext('2d');
    this.city = city;
    this.waypoint = null;            // {x,z} mirrored from the world map, or null
    // Gameplay marks (your car, pumps): owned and rewritten in
    // place by js/career.js, read here by reference every frame.
    this.markers = null;
    this.nav = null;                 // js/navigation.js, for the route (setRoute)
    // the CSS size: from a ResizeObserver, else the size the page gave the
    // canvas at boot (a hidden page measures 0 and keeps this)
    this._css = canvas.clientWidth || canvas.width || 220;
    this._ro = null;
    if (typeof ResizeObserver !== 'undefined') {
      this._ro = new ResizeObserver((es) => {
        const w = es[0]?.contentRect?.width;
        if (w > 0) this._css = w;
      });
      this._ro.observe(canvas);
    }
    this._W = -1; this._dpr = 0; this._R = 0;
    this._viewR = VIEW_NEAR;
    this._t = 0;
    this.tiles = new MapTiles(city);
    this.labels = new StreetLabels(city);
    // the map layer: one picture under the canvas, moved by CSS (mapwindow.js)
    const doc = typeof document !== 'undefined' ? document : null;
    const winCv = doc ? doc.createElement('canvas') : { width: 0, height: 0, getContext: () => null };
    this.win = new MapWindow(this.tiles, winCv);
    this._layer = null;
    this._tr = '';
    this._winW = -1;
    if (doc && canvas.parentNode) {
      const layer = doc.createElement('div');
      layer.id = 'minimap-map';
      layer.appendChild(winCv);
      canvas.parentNode.insertBefore(layer, canvas);
      this._layer = layer;
    }
    this._last = { px: 0, pz: 0, rot: 0, k: 1 };    // for snapshot()
    this._dashboard = {};
    this._pin = {};
    // one transform record, rewritten each frame (see minimapchrome.js)
    this._T = { cx: 0, cy: 0, k: 1, c: 1, s: 0, ox: 0, oz: 0, rot: 0 };
    this._sl = { x: new Float64Array(SL_MAX), z: new Float64Array(SL_MAX), s: new Float64Array(SL_MAX) };
    this._ta = { x: new Float64Array(TA_MAX), z: new Float64Array(TA_MAX), s: new Float64Array(TA_MAX) };
    // new data in some chunk cells: only the tiles over them go stale, and the
    // street names are picked again from what is there now
    city.onTileLoaded?.((ev) => { this.tiles.invalidateCells(ev?.cells ?? null); this.labels.reset(); });
    city.onTileUnloaded?.((ev) => { this.tiles.invalidateCells(ev?.cells ?? null); });
    city.onTileReleased?.((ev) => { this.tiles.invalidateCells(ev?.cells ?? null); this.labels.reset(); });
  }

  // ---- waypoint: the world map's flag, mirrored onto the HUD ----
  // Stored BY REFERENCE: the world map owns the object and replaces it when it
  // moves. Anything that isn't a finite point means "no flag".
  setWaypoint(wp) {
    this.waypoint = wp && Number.isFinite(wp.x) && Number.isFinite(wp.z) ? wp : null;
  }

  /** Metres from (px, pz) to the flag, or null. */
  distanceTo(px, pz) {
    return this.waypoint ? Math.hypot(this.waypoint.x - px, this.waypoint.z - pz) : null;
  }

  /** The route source: js/navigation.js (route, routeCum, routeS, nextTurn). */
  setRoute(nav) { this.nav = nav || null; }

  // Backing store = CSS size × device pixel ratio, and everything derived
  // from the radius (fonts, glyph sizes, the cached gradients) with it.
  _size() {
    const dpr = dprNow();
    const W = Math.max(16, Math.round(this._css * dpr));
    if (W === this._W && dpr === this._dpr) return;
    this._W = W; this._dpr = dpr;
    const cv = this.canvas;
    if (cv.width !== W) cv.width = W;
    if (cv.height !== W) cv.height = W;
    const R = this._R = W / 2 - Math.max(2, 1.5 * dpr);
    this.tiles.setPpm(tilePpm(R));
    this._sfs = Math.max(8 * dpr, Math.round(R * 0.085));
    this._sfont = '600 ' + this._sfs + 'px system-ui, -apple-system, "Segoe UI", sans-serif';
    this._pfont = '600 ' + Math.max(8 * dpr, Math.round(R * 0.095)) + 'px system-ui, sans-serif';
    this._badge = Math.max(6 * dpr, R * 0.085);
    this._nfont = '800 ' + Math.round(this._badge * 1.15) + 'px system-ui, sans-serif';
    this._arrow = Math.max(6 * dpr, R * 0.105);
    const g = this.g, c = W / 2;
    this._tr = '';                                  // the layer transform depends on the size
    const cg = g.createRadialGradient(c, c, 0, c, c, this._arrow * 5.5);
    cg.addColorStop(0, 'rgba(160, 205, 255, 0.20)');
    cg.addColorStop(1, 'rgba(160, 205, 255, 0)');
    this._cone = cg;
  }

  /**
   * Draw the disc centred on (px, pz). `heading` is the CAMERA yaw (it is what
   * main.js has always passed): the map turns so it points up. cars: any
   * iterable of {x, z}; peers: the co-op roster or null. opts (optional, may
   * be one reused object): { body: the player's or car's heading, speed: m/s }.
   */
  update(px, pz, heading, cars, peers = null, opts = null) {
    this._size();
    const W = this._W, R = this._R, dpr = this._dpr, g = this.g;
    if (R < 8) return;
    const t = nowMs();
    const dt = this._t ? Math.min(0.25, Math.max(0, (t - this._t) / 1000)) : 0;
    this._t = t;
    // ---- zoom with speed, eased ----
    const target = viewRadiusFor(opts?.speed ?? 0);
    this._viewR += (target - this._viewR) * (1 - Math.exp(-dt * ZOOM_RATE));
    const viewR = this._viewR, k = R / viewR;
    // ---- the transform every layer shares ----
    const rot = Number.isFinite(heading) ? heading : 0;
    const T = this._T;
    T.cx = W / 2; T.cy = W / 2; T.k = k; T.c = Math.cos(rot); T.s = Math.sin(rot);
    T.ox = px; T.oz = pz; T.rot = rot;
    // ---- tiles: the window's block nearest first, then the ring around it ----
    const tiles = this.tiles, win = this.win;
    const half = (WINDOW_N + 1) >> 1;               // the window's half, plus one ring
    const ptx = Math.floor(px / TILE_M), ptz = Math.floor(pz / TILE_M);
    const rVis = viewR * 1.02;
    let hole = false;
    for (let tx = ptx - half; tx <= ptx + half; tx++) for (let tz = ptz - half; tz <= ptz + half; tz++) {
      const d = rectDist(px, pz, tx * TILE_M, tz * TILE_M);
      const ring = Math.max(Math.abs(tx - ptx), Math.abs(tz - ptz)) === half;
      if (d <= rVis && !tiles.get(tx, tz)) hole = true;
      tiles.want(tx, tz, (ring ? 1e5 : 0) + d);
    }
    tiles.pump(hole ? PAINT_HOLE : PAINT_IDLE);
    // ---- the map layer: re-laid only on a new cell or a new tile, moved by CSS ----
    win.update(px, pz);
    if (this._layer) {
      const wcv = win.cv;
      if (wcv.width !== this._winW) {
        this._winW = wcv.width;
        wcv.style.width = wcv.style.height = (wcv.width / dpr) + 'px';
      }
      const tr = win.cssTransform(px, pz, rot, k, dpr, this._css / 2);
      if (tr !== this._tr) { wcv.style.transform = tr; this._tr = tr; }
    }
    const L = this._last;
    L.px = px; L.pz = pz; L.rot = rot; L.k = k;
    // ---- the canvas: transparent, only what moves ----
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, W, W);
    g.save();
    g.beginPath();
    g.arc(T.cx, T.cy, R, 0, TAU);
    g.clip();
    // ---- street names, traffic; then marks, friends, the flag, you ----
    this.labels.scan(px, pz, viewR);
    this.trial = opts?.playerCar?.testDrive==='loan';
    drawCircuit(g,T,this.trial);
    this.labels.draw(g, T, R, this._sfont, this._sfs, this._arrow * 1.3, true);
    drawCars(g, T, R, cars, px, pz, Math.max(3, 2.3 * dpr), opts?.patrols);
    drawPolice(g, T, R, opts, dpr);
    // Pointed hulls show which way the nearby boats face. Only the
    // turquoise ones are available, passing traffic stays white.
    if (opts?.boats) for (const b of opts.boats) {
      const dx=b.x-px, dz=b.z-pz;
      if (dx*dx+dz*dz>viewR*viewR || dx*dx+dz*dz<1) continue;
      const m=Math.max(2.4,1.9*dpr);
      g.save();
      g.translate(T.cx+k*(T.c*dx-T.s*dz),T.cy+k*(T.s*dx+T.c*dz));
      g.rotate(rot-b.heading);
      g.beginPath();
      g.moveTo(0,-1.9*m); g.lineTo(m,-.48*m); g.lineTo(.8*m,1.45*m);
      g.lineTo(-.8*m,1.45*m); g.lineTo(-m,-.48*m); g.closePath();
      g.lineWidth=m*.7; g.strokeStyle='#07273f'; g.stroke();
      g.fillStyle=b.ai?'#e4edf6':'#52f0dd'; g.fill();
      g.restore();
    }
    g.restore();
    const ms = Math.max(5.5 * dpr, R * 0.058);
    drawMarks(g, T, R, this.markers, px, pz, ms, this._arrow);
    drawMarks(g, T, R, this.traders?.marks, px, pz, ms * 1.12, this._arrow);
    if (peers) drawPeers(g, T, R, peers, px, pz, this._arrow, this._pfont, this.waypoint, dpr);
    const kuba = this.kubaPosition?.();
    if (kuba) {
      const point = toDisc(T,kuba.x-px,kuba.z-pz,{name:'Kuba'});
      drawDiscFriends(g,[point],T,R,this._arrow,this.waypoint,dpr,kubaPin);
    }
    if (this.waypoint) drawWaypoint(g, T, R, this.waypoint, px, pz, this._arrow);
    const body = opts && Number.isFinite(opts.body) ? opts.body : rot;
    drawPlayerArrow(g, T, this._arrow, rot - body, this._cone);
    if (opts?.ghosts?.length) drawRadar(g,opts.ghosts,T,R,this._arrow,this._badge,this.waypoint,dpr);
    drawRim(g, T, R, this._nfont, this._badge);
  }

  /**
   * The disc as the player sees it, map layer and canvas composed into one
   * canvas (`out`, or a new one). For screenshots and tests: a hidden page has
   * no compositor to look at, and the canvas alone is transparent.
   */
  snapshot(out = null) {
    const W = this._W, L = this._last;
    const doc = typeof document !== 'undefined' ? document : null;
    const c = out ?? doc?.createElement('canvas');
    if (!c || W <= 0) return null;
    c.width = c.height = W;
    const g = c.getContext('2d');
    g.fillStyle = '#151a22';
    g.beginPath();
    g.arc(W / 2, W / 2, W / 2, 0, TAU);
    g.fill();
    g.save();
    g.clip();
    this.win.drawInto(g, L.px, L.pz, L.rot, L.k, W / 2, W / 2);
    g.restore();
    g.drawImage(this.canvas, 0, 0);
    return c;
  }

  // Share the raster tiles with the HUD. The dashboard follows the vehicle
  // even when the driver looks sideways, with most of the view ahead.
  drawDashboard(chart, car) {
    if (!this._W || !this.win.cv.width) return false;
    const g = chart.getContext('2d'), w = chart.width, h = chart.height;
    const T = this._dashboard, rot = car.heading || 0;
    T.ox = car.x; T.oz = car.z;
    const portrait = h > w;
    T.cx = w / 2; T.cy = Math.round(h * (portrait ? .68 : .77));
    // On a narrow phone keep side streets in view. Even the far corner
    // must stay inside the cached tile window as the car turns.
    const reach = Math.min(2 * this._viewR, (WINDOW_N - 1) * TILE_M / 2);
    T.k = portrait ? Math.hypot(T.cx, T.cy) / reach : h * .88 / this._viewR;
    T.c = Math.cos(rot); T.s = Math.sin(rot);
    g.fillStyle = '#171d25';
    g.fillRect(0, 0, w, h);
    this.win.drawInto(g, T.ox, T.oz, rot, T.k, T.cx, T.cy);
    drawCircuit(g,T,this.trial);
    if (this.waypoint) {
      this._drawRoute(g, T, Math.hypot(T.cx, T.cy) / T.k);
      const pin = toDisc(T, this.waypoint.x - T.ox, this.waypoint.z - T.oz, this._pin);
      g.beginPath();
      g.arc(T.cx + pin.x, T.cy + pin.y, 10, 0, TAU);
      g.lineWidth = 4;
      g.strokeStyle = '#141a21';
      g.stroke();
      g.fillStyle = WP_COLOR;
      g.fill();
    }
    drawPlayerArrow(g, T, 23, 0, null);
    return true;
  }

  _drawRoute(g, T, viewR) {
    const px = T.ox, pz = T.oz;
    const nav = this.nav;
    const route = nav?.route, cum = nav?.routeCum;
    if (!route || !cum || cum.length !== route.length) return;
    const s0 = nav.routeS ?? 0;
    const sl = this._sl;
    let n = sliceAhead(route, cum, s0, viewR * 6, sl, SL_MAX, 0, nav.routeI ?? 0);
    if (n < 2) return;
    blendStart(sl, n, px - sl.x[0], pz - sl.z[0], BLEND_M);
    n = visibleCount(sl, n, px, pz, viewR * 1.15, viewR);
    const w = 11;
    strokeRoute(g, sl, n, T, w);
    const turn = nav.nextTurn;
    if (turn && turn.dist > 3 && turn.dist < viewR * 1.2 && (turn.dir === 'left' || turn.dir === 'right')) {
      const back = 30 / T.k, fwd = 26 / T.k;
      const sT = s0 + turn.dist;
      const m = sliceAhead(route, cum, Math.max(s0, sT - back), back + fwd, this._ta, TA_MAX, 0, nav.routeI ?? 0);
      if (m >= 2) drawTurnArrow(g, this._ta, m, T, w * .62);
    }
  }
}

// distance from (x, z) to the tile square at (x0, z0)
function rectDist(x, z, x0, z0) {
  const dx = x < x0 ? x0 - x : x > x0 + TILE_M ? x - x0 - TILE_M : 0;
  const dz = z < z0 ? z0 - z : z > z0 + TILE_M ? z - z0 - TILE_M : 0;
  return Math.sqrt(dx * dx + dz * dz);
}
