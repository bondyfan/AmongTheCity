import { MOBILE } from './mobile.js';
import { outside } from './varin/backdrop.js';
import { markerLegend, paintMarkerLegend } from './worldmap/legend.js';
import { PlacePins } from './worldmap/pins.js';
import { mapPlaces, placeNames } from './worldmap/places.js';
import { mapResource } from './mapcodec.js';
// World map (M). The manifest sets the bounds before any tiles arrive.
// Live features share their bounding boxes with the minimap. MapDetail
// supplies the remaining visible geometry without activating the 3D world.
// Rasterize a padded window after a view or data change. Every frame blits
// that window and draws crisp labels and interactive markers in screen space.
//
// Frame convention (ARCHITECTURE.md): x east, z SOUTH, y up. Because +z is
// south, world z maps STRAIGHT onto canvas y and north is up for free — the
// same freebie minimap.js enjoys. heading 0 = −z = north = screen up, so the
// player arrow rotates by −heading (check: heading +π/2 → dir (−sin, −cos) =
// (−1, 0) = west → canvas rotate(−π/2) swings the arrow screen-left ✓).
//
// All DOM and CSS are injected from here: index.html and css/style.css stay
// untouched, the same rule settings.js follows. The overlay carries the class
// `panel` on purpose — input.js ignores wheel/mousedown whose target sits
// inside a `.panel`, so panning and zooming the map never also spins the game
// camera underneath.

import { CHUNK } from './config.js';
import { MAP, greenFill, roadStyle, AERO_CLASS } from './mapstyle.js';
import { MapAtlas } from './worldmap/atlas.js';
import { MapDetail } from './worldmap/detail.js';
import { mountRoute } from './worldmap/itinerary.js';
import { LandPaint } from './worldmap/land.js';
import { toolbar, styles, mountControls, hallHit, reserveHall, drawHall } from './worldmap/controls.js';
import { gestures } from './worldmap/gestures.js';
import { HALL } from './anti-strike/hall-site.js';
import { drawMark, MARK_COLOR } from './mapmarks.js';
import { drawWaypointPin, WP_COLOR } from './minimapchrome.js';
import { drawNavRoute } from './maproute.js';
import { drawCircuit } from './test-drive/map.js';
import { mapUrl, region } from './regions.js';
import { friendRoom } from './social/friend-room.js';
import { FRIEND, friendPin } from './social/friend-marks.js';
import { drawWorldKuba } from './welcome/kuba/map.js';

const PLACES_URL = mapUrl('places');      // the live region's files
const OVERVIEW_URL = mapUrl('overview');
const TAU = Math.PI * 2;

// A zoom CEILING expressed as a multiplier is a promise the world keeps
// breaking: 12× meant a 2.5 km view on the 30×38 km agglomeration and a 12 km
// view once v8 stretched the world to 144 km across, and 40× still bottomed
// out around 3 km — a city block wide enough to read, but never a street you
// can follow. So the floor is stated in the only unit that means the same
// thing on every world: METRES ACROSS THE CANVAS. 140 m is a street with its
// side turnings, which is the scale the street-name layer was written for.
// The multiplier that produces it is derived per layout (_zoomMax); the hard
// cap behind it is only a backstop against a degenerate k0.
const ZOOM_MIN = 1, ZOOM_HARD = 4000;
const VIEW_MIN = 140;        // m across the canvas at the deepest zoom
// Start at street scale once. Subsequent opens keep the chosen zoom.
const HOME_RADIUS = 2000;

// ---- windowed feature access --------------------------------------------
// The city keeps its own CHUNK-metre spatial index (geo.js buckets every
// layer into it), and a render only ever draws the features inside the bitmap
// window. Scanning the flat arrays instead cost the SAME ~50 ms whether the
// view was 290 km or 140 m across — 38 k buildings and 22 k roads bbox-tested
// for a window that holds four of them — and that flat cost, hit on every pan
// and every zoom step, IS the stutter. Below CELL_MAX cells the index wins by
// two orders of magnitude; above it, the empty-cell lookups outnumber the
// features and the flat scan is the cheaper answer again.
const CELL_MAX = 40000;      // ≈ a 24 km window at CHUNK = 120 m
// Only use a cached raster for the country view. Draw regional views from
// vectors and fetch local streets and buildings for the settled map camera.
const OV_SHARP = 1.5;
const OV_PX = MOBILE ? 1536 : 4096;          // long side of the cached base-layer raster
// The base layer is immutable — a file, loaded once, never streamed — so it can
// afford its own spatial index, and the vector path is then as cheap as the
// live layers' chunk walk. Cells are coarse because its features are: a
// motorway run is kilometres long and a built-up block is 200 m.
const OV_CELL = 2000;        // m
const OV_CELL_MAX = 6400;    // cells before the flat scan is the cheaper answer
const OV_VEC_MAX = 220000;   // m of bitmap window
// Bitmap budget. 4096 px is the safe texture-ish ceiling for a 2D canvas on
// weak GPUs; the pixel cap is the memory one (9 Mpx ≈ 36 MB of backing store).
const OFF_MAX_SIDE = MOBILE ? 1536 : 4096;
const OFF_MAX_PX = 9.0e6;
const OFF_PAD = 1.5;         // bitmap covers this much more world than the view
const OFF_MARGIN = 300;      // m of blank kept past the region edge in the bitmap
const RENDER_MS = 150;       // debounce after the last pan/zoom before redrawing
const TILE_MS = 1000;        // debounce for a burst of streamed tiles (contract)
const MIN_SPAN = 3000;       // m — a world this small still gets a sane zoom-1
const MAX_LABELS = 400;      // collision boxes kept per frame (preallocated)
const FOOT_S = 0.22;         // px/m below which footpaths are noise, not map
const POLY_S = 0.05;         // …and below which live green/paved are too (20 m/px)

// Per-rank presentation, indexed by the `r` field of places.json (0 city …
// 5 isolated dwelling). The zoom gates are the contract's: 0-1 always, 2 from
// 2×, 3-4 from 4×, 5 from 8× — which is what keeps 212 villages from turning
// the region overview into a wall of text.
const RANK_ZOOM = [0, 0, 2, 4, 4, 8];
const RANK_SCALE = [0, .003, .026, .035, .055, .1]; // CSS px/m on a country map
const RANK_FONT = [16, 13.5, 12, 11, 11, 10];   // CSS px, scaled by DPR
const RANK_DOT = [4.4, 3.4, 2.6, 2.2, 2.0, 1.7]; // CSS px radius, ditto
const RANK_BOLD = [1, 1, 0, 0, 0, 0];

// ---- street labels ------------------------------------------------------
// The same idea the minimap runs at HUD scale: a road's name is written ALONG
// the road, on the longest straight run of it that is actually in view, and
// only when the name is narrower than that run is wide on screen. A name that
// does not fit its own street is pointing at the wrong street, so it is not
// drawn at all — which is also what keeps a city centre from turning into a
// wall of text as you zoom in.
//
// Rank orders the candidates (motorway first) and gates the quiet classes.
// Anything not in this table — service aisles, footways, links — never gets a
// name: at map scale they are the noise you zoom past, not the road you drive.
const ST_RANK = {
  motorway: 0, trunk: 0, primary: 1, secondary: 1, tertiary: 2,
  unclassified: 3, residential: 3, living_street: 4, pedestrian: 4,
};
const STREET_ZOOM = 3;     // contract: names on the asphalt from 3× in
const STREET_MAX = 60;     // names placed per frame…
const STREET_CAND = 320;   // …chosen from this many candidates per render
const STREET_TURN = 0.28;  // rad a run may bend and still be laid out as a chord
const STREET_PAD = 6;      // CSS px of road demanded past each end of the name
const STREET_REPEAT = 260; // CSS px — a long avenue may say its name again here
const STREET_FONT = 11.5;  // CSS px
const ST_RANK_M = 0.18;    // score bonus per rank, as a FRACTION of the view
                           // width — one number that means the same thing at
                           // every zoom, unlike a fixed number of metres

// Keep nominal widths and scale thresholds here. Colours follow the HUD map.
const ROAD_STYLE = {
  motorway: { w: 22, min: 2.4 }, trunk: { w: 18, min: 2.2 },
  primary: { w: 14, min: 2.0 }, secondary: { w: 11, min: 1.7 },
  tertiary: { w: 9, min: 1.4 }, unclassified: { w: 7, min: 1.1 },
  residential: { w: 7, min: 1.1 }, living_street: { w: 6, min: 0.9 },
  service: { w: 4.5, min: 0.7 },
  pedestrian: { w: 4, min: 0.6, foot: true },
  track: { w: 3, min: 0.5, foot: true },
  cycleway: { w: 2.5, min: 0.5, foot: true },
  footway: { w: 2, min: 0.45, foot: true },
  path: { w: 2, min: 0.45, foot: true },
  steps: { w: 2, min: 0.45, foot: true },
  // aeroways: real width, and bright — a 3 km runway is the single most
  // recognisable shape on a region map
  runway: { w: 45, min: 2.6 }, taxiway: { w: 23, min: 1.2 },
  taxilane: { w: 15, min: 0.9 }, airstrip: { w: 20, min: 1.0 },
};
// DRAW order — quiet ways first so a motorway always crosses on top, mirroring
// the 3D layering. Anything the data throws at us that is not in this list is
// bucketed as `residential` (the same fallback minimap.js uses).
const ROAD_ORDER = ['steps', 'path', 'footway', 'cycleway', 'track', 'pedestrian',
  'service', 'living_street', 'residential', 'unclassified', 'tertiary',
  'secondary', 'primary', 'trunk', 'motorway',
  'taxilane', 'taxiway', 'airstrip', 'runway'];

// A co-op player with no colour of their own. Peers are normally painted in
// their JACKET colour — the very number identity.js hands their avatar — so
// the dot here, the dot on the minimap, the name over their head and the
// figure you can see through the windscreen are one colour by construction.
const PEER_FALLBACK = '#7fd8ff';
// Keep off-screen player markers inside the map.
const PEER_INSET = 14;
// A colour off the wire goes straight into a canvas fillStyle, and an
// unparsable one does NOT throw — it silently keeps whatever fill was set
// last, which would paint a peer in the waypoint's yellow. So validate.
const SAFE_CSS_COLOR = /^#[0-9a-f]{3,8}$|^rgba?\([\d\s.,%/]+\)$|^hsla?\([\d\s.,%/]+\)$/i;

const DASH = [7, 7];         // the waypoint thread — allocated once, never per frame
const PIN_RADIUS = 7;        // CSS pixels
// Batched paths are the whole trick behind a fast region render — but the
// batch has to be SMALL, and this number was three orders of magnitude too
// big. Measured in the real browser on the real data, filling all 38 292
// footprints:
//
//     flush every    8      16      32     128     512    12000
//     fill (ms)    7.7     8.7    11.3    27.7    91.5     6513
//
// Canvas2D charges superlinearly for the SIZE of a path, and it charges it at
// construction: the 12 000-shape batch spent 6 477 of those 6 513 ms inside
// moveTo/lineTo, before a single pixel was filled. That was most of every map
// render, and it is what "the map keeps stuttering" was.
//
// Strokes are flat across the whole range (4.5–5.1 ms), so the roads pay
// nothing for the smaller batch; only fills care.
//
// One deliberate consequence: two overlapping shapes in different batches are
// two fills, not one merged region, so a translucent wash (BLD_WASH) stacks
// where footprints overlap instead of merging. Every other layer here fills
// opaque, and a denser block reading a shade darker is not a lie.
const FLUSH_N = 16;

// 0xrrggbb → '#rrggbb' with a brightness factor. Copied from minimap.js rather
// than exported from it so the two files stay independent, but the numbers are
// identical on purpose: the HUD map and the world map must read as ONE map.
function css(c, k = 1) {
  const r = Math.min(255, Math.round(((c >> 16) & 255) * k));
  const g = Math.min(255, Math.round(((c >> 8) & 255) * k));
  const b = Math.min(255, Math.round((c & 255) * k));
  return '#' + ((r << 16) | (g << 8) | b).toString(16).padStart(6, '0');
}

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

function peerCss(c) {
  if (typeof c === 'number' && Number.isFinite(c)) return css(c >>> 0);
  if (typeof c === 'string' && SAFE_CSS_COLOR.test(c.trim())) return c.trim();
  return PEER_FALLBACK;
}

// Czech head count for the status line — "2 hráči", "5 hráčů".
function czPlayers(n) {
  return n === 1 ? '1 hráč' : n < 5 ? n + ' hráči' : n + ' hráčů';
}

const MAP_BG = MAP.land, VOID_BG = MAP.void;
const BLD_FILL = MAP.buildingEdge;
const BLD_WASH = 'rgba(95,116,143,.32)';

// Major roads, rail, water, forests and 200 m built-up cells form the base
// while the more detailed data for the current view is in flight.
let _ovP = null;
function loadOverview() {
  if (!_ovP) {
    _ovP = mapResource(OVERVIEW_URL)
      .then(d => ({
        roads: d?.roads ?? [], rails: d?.rails ?? [],
        water: d?.water ?? [], green: d?.green ?? [], urban: d?.urban ?? [],
      }))
      .catch(err => {
        console.warn('[worldmap] regional overview unavailable:', err.message);
        return null;
      });
  }
  return _ovP;
}

// places.json is fetched ONCE per page load and shared by every WorldMap ever
// built. A failure is not fatal: the promise resolves to an empty list and the
// map simply has no labels (contract: degrade gracefully).
let _placesP = null;
function loadPlaces() {
  if (!_placesP) {
    _placesP = mapResource(PLACES_URL)
      .then(d => {
        const list = (d?.places ?? []).filter(p => p && Array.isArray(p.p));
        // the file ships sorted by rank; sorting again is one cheap pass that
        // makes the draw loop's "big names first" guarantee independent of it
        list.sort((a, b) => (a.r | 0) - (b.r | 0));
        return list;
      })
      .catch(err => {
        console.warn('[worldmap] places.json unavailable, map runs without labels:', err.message);
        return [];
      });
  }
  return _placesP;
}

const CSS_TEXT = `
#atc-map {
  position: fixed; inset: 0; z-index: 36; display: none;
  align-items: center; justify-content: center;
  background: rgba(7,10,16,0.78); color: #e8ecf4;
  font-family: 'Trebuchet MS','Segoe UI',sans-serif; user-select: none;
}
#atc-map.atc-open { display: flex; }
.atc-map-frame {
  display: flex; flex-direction: column; max-width: 97vw; max-height: 97vh;
  background: linear-gradient(#1b2230, #131926);
  border: 2px solid #3d4f74; border-radius: 16px; overflow: hidden;
  box-shadow: 0 20px 60px rgba(0,0,0,0.6);
}
.atc-map-head {
  display: flex; align-items: center; gap: 12px; padding: 10px 16px;
  border-bottom: 1px solid rgba(255,255,255,0.12);
}
.atc-map-head h2 { margin: 0; font-size: 17px; letter-spacing: 2px; }
.atc-map-stat { margin-left: auto; font-size: 13px; opacity: 0.72; white-space: nowrap; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
#atc-map .atc-map-body canvas {
  display: block; border-radius: 10px; touch-action: none; cursor: grab;
  border: 1px solid rgba(255,255,255,0.15); background: ${VOID_BG};
}
#atc-map canvas.atc-drag { cursor: grabbing; }
.atc-map-foot {
  display: flex; flex-wrap: wrap; align-items: center; gap: 6px 14px;
  padding: 9px 16px 12px; font-size: 12.5px;
}
.atc-map-key { display: flex; align-items: center; gap: 6px; opacity: 0.85; }
.atc-map-sw { width: 15px; height: 9px; border-radius: 2px; border: 1px solid rgba(0,0,0,0.45); }
.atc-map-hint { margin-left: auto; opacity: 0.62; }
.atc-map-hint b { color: #cfe0ff; font-weight: bold; }
${styles}
#atc-map .atc-map-trip, #atc-map .atc-map-cancel {
  position:absolute; top:9px; right:101px; height:40px; border-color:#64aaff;
  background:#0b2548f5; color:#e4f2ff; box-shadow:0 2px 6px #0006;
  font-variant-numeric:tabular-nums;
}
#atc-map .atc-map-cancel { right:9px; width:86px; padding:0; color:${WP_COLOR}; }
#atc-map .atc-map-trip[hidden], #atc-map .atc-map-cancel[hidden] { display:none; }
#atc-map .atc-map-trip::before { content:'↗'; font-size:17px; color:#8dc8ff; }
`;

export class WorldMap {
  // `city` is the live object from geo.loadCity — its arrays GROW as tiles
  // stream, and we hold the reference forever, re-reading it at every render.
  // `minimap` is optional and only used to hand the waypoint over to the HUD
  // map, so both maps show the same flag without main.js having to plumb it.
  constructor(city, minimap = null) {
    this.city = city;
    this.minimap = minimap;
    this.waypoint = null;         // {x,z} | null — main.js drives the HUD arrow
    // Gameplay marks (your car, pumps), by reference from
    // js/career.js. Same array the minimap reads, same glyphs (js/mapmarks.js).
    this.markers = null;
    this.poi = new PlacePins();
    this.nav = null;              // js/navigation.js: the route still ahead (setRoute)
    this._navRt = {};             // its scratch (js/maproute.js drawNavRoute)
    this._navT = { cx: 0, cy: 0, k: 1, c: 1, s: 0, ox: 0, oz: 0 };
    this._peers = null;           // co-op roster for THIS frame, by reference
    // Click a friend and the waypoint FOLLOWS them: uid of the peer being
    // chased, or null. A static flag on the spot where somebody stood two
    // minutes ago is not navigation in a world this size — by the time you
    // arrive they are a kilometre further on.
    this.followUid = null;
    this.followName = '';
    // Reused by _peerScreen — the peer loop runs every frame the map is open
    // and must not allocate a point object per peer per frame.
    this._ps = { sx: 0, sy: 0, off: false };
    this._peerLabels = [];
    this._labelCount = 0;
    this.places = [];             // filled asynchronously; [] = no labels, fine
    this.ov = null;               // …and the world base layer; null = streamed only
    this._ovBmp = null;           // …rasterised once (see _overviewBitmap)

    // ---- view state (world metres) ----
    this.zoom = 1;
    this.cx = 0; this.cz = 0;     // view centre
    this.k0 = 1;                  // canvas px per metre at zoom 1 (whole region)
    this.rx0 = -2400; this.rz0 = -2400; this.rx1 = 2400; this.rz1 = 2400;

    // ---- offscreen bitmap state ----
    this.off = document.createElement('canvas');
    this.offg = this.off.getContext('2d', { alpha: false });
    this.bs = 0;                  // bitmap px per metre (0 = nothing rendered yet)
    this.bx = 0; this.bz = 0;     // world position of the bitmap's top-left px

    this._open = false;
    this._justOpened = false;
    this._homed = false;
    this._playerCentered = false;
    this._rt = 0;                 // pending debounced render timer
    // 0, not 1: _layout() only rebuilds the font strings when the DPR CHANGES,
    // so seeding this with a plausible DPR meant that on any ordinary 1× display
    // the comparison matched on the very first layout and the fonts stayed empty
    // strings — `g.font = ''` is ignored by the canvas, and every settlement
    // label silently fell back to the browser default 10px. No real device ever
    // reports 0, so this always fires once.
    this._dpr = 0;
    this._fonts = RANK_FONT.map(() => '');
    this._pfont = 'bold 12.5px system-ui, sans-serif';   // peer labels, rebuilt per DPR
    // Collision boxes for the current frame, flat and preallocated: labels are
    // the one per-frame loop that could allocate, and a Float64Array of
    // [x0,y0,x1,y1]×N costs nothing after construction.
    // Settlements fill it first and street names continue in the SAME array,
    // which is the whole reason places win every contested pixel: a street can
    // only take a box no town wanted. Hence the extra room at the end rather
    // than a second array — one array, one rule, no way for the two passes to
    // disagree about what is already occupied.
    this._boxes = new Float64Array((MAX_LABELS + STREET_MAX + 160) * 4);
    // ---- street-label state (see _collectStreets / _drawStreets) ----
    this._stN = 0;                                  // live candidates
    this._stRoad = new Array(STREET_CAND).fill(null);
    this._st = new Float64Array(STREET_CAND * 4);   // mx, mz, angle, visible m
    this._stScore = new Float64Array(STREET_CAND);
    this._slName = new Array(STREET_MAX).fill('');  // names drawn THIS frame…
    this._slPos = new Float64Array(STREET_MAX * 2); // …and where, for the repeat rule
    this._sfont = '';
    this._buckets = new Map();    // reused across renders: key → feature array
    // ---- chunk-window state (see _win) ----
    this._cx0 = 0; this._cz0 = 0; this._cx1 = -1; this._cz1 = -1;
    this._useCells = false;
    this._pick = [];              // the picked features, reused every call
    this._pv = 0;                 // pick stamp — a feature spans several cells
    this._ovIdx = null;           // …and the same for the base layer (see _ovIndex)
    this._ovPick = []; this._ovv = 0; this._ovCells = false;
    this._ocx0 = 0; this._ocz0 = 0; this._ocx1 = -1; this._ocz1 = -1;
    this._bkey = null;            // memo key for _computeBounds
    this.detailTiles = new MapDetail(this, () => {
      if (!this._rt) this._schedule(100);
    });
    // last status values — the head line is rebuilt only when one of them
    // changes. _fk starts null rather than '' so the very first _status()
    // cannot compare equal to "not following anybody" and skip its paint.
    this._zr = -1; this._dr = -1; this._pr = -1; this._fk = null;

    if (region().id === 'cz') {
      this.atlas = new MapAtlas(region().map, () => this._schedule(60));
      this.land = new LandPaint();
    }
    this._buildDom();
    this.placesReady = loadPlaces();
    this.placesReady.then(list => { this.places = list; if (this._open) this._schedule(0); });
    // The national overview is shared with navigation. Fetch it on first
    // use, leaving the full road network out of a normal street-level boot.
    this._requestedOverview = false;

    // A tile landing invalidates the bitmap: while the map is open we redraw
    // debounced 1 s, so a burst of neighbouring tiles costs ONE render. While
    // it is closed there is nothing to do — every open renders from scratch.
    city.onTileLoaded?.(() => { if (this._open) this._schedule(TILE_MS); });
    // …and a tile going slim (its buildings evicted 9 km back) leaves the
    // bitmap showing footprints the arrays no longer hold. Same debounce.
    city.onTileUnloaded?.(() => { if (this._open) this._schedule(TILE_MS); });
  }

  get open() { return this._open; }

  // Open/close. `force` lets main.js close it from elsewhere without guessing
  // the current state. Returns the NEW state so a caller can drive a HUD flag.
  toggle(force) {
    const want = force === undefined ? !this._open : !!force;
    if (want === this._open) return this._open;
    this._open = want;
    if (want) {
      void mapPlaces();
      if (!this._requestedOverview) {
        this._requestedOverview = true;
        loadOverview().then(ov => {
          this.ov = ov;
          if (this._open) this._schedule(0);
        });
      }
      this.root.classList.add('atc-open');
      // The map needs a real cursor. With mouseLook on, main.js keeps the
      // pointer locked and the cursor invisible, so release it — and raise the
      // cross-module "a modal owns the mouse" flag settings.js established so
      // main does not immediately grab it back on the next click.
      document.exitPointerLock?.();
      document.body.dataset.panelOpen = '1';
      // Do not flash the old canvas or request its tiles before the next
      // update supplies the current position, including a moving vehicle.
      this._justOpened = true;
      this.cv.style.visibility = 'hidden';
      this._computeBounds();
      this._layout();
    } else {
      if (this.legend?.open) this.legend.close();
      this.search.close();
      this._endDrag();
      this._resetGestures();
      this._inspect();
      this.atlas?.close();
      this.detailTiles.close();
      this._stN = 0;
      this._stRoad.fill(null);
      this.land?.clear();
      this.hallPin = null;
      this._labelCount = 0;
      this.root.classList.remove('atc-open');
      delete document.body.dataset.panelOpen;
      clearTimeout(this._rt); this._rt = 0;
    }
    return this._open;
  }

  // Per-frame while open. Player.pos mirrors whatever the player is riding in
  // (player.js copies the car's / helicopter's x, z and heading while inCar),
  // so the arrow only ever needs the player — `car` is taken as an override
  // because main updates it after the player in the same frame, and `heli` is
  // here for the machine's own icon whether it is parked or being flown.
  //
  // `peers` is the co-op roster: an array of { uid, name, x, z, color }. It is
  // held BY REFERENCE and read inside the very same call (update → _draw is
  // synchronous), so the caller is free to hand over one array it rewrites
  // every frame — this module allocates nothing for it. Omit it and the map
  // behaves exactly as it did in single player.
  update(player, car, heli, peers = null, connected = 0, away = 0) {
    this._testDrive = car?.testDrive==='loan';
    const roster = Array.isArray(peers) && peers.length ? peers : null;
    // Chasing a friend has to keep working with the map CLOSED — that is the
    // whole point of it, since the map is shut while you actually drive there.
    // So the follow step runs BEFORE the open check.
    //
    // `peers === null` means the caller reported nothing this frame; an ARRAY
    // means it reported, and a peer missing from that array has genuinely
    // gone. Only the second cancels the chase. Collapsing the two would mean a
    // caller that passes the roster only while the map is open silently drops
    // your destination the moment you close the map to drive to it.
    if (this.followUid && Array.isArray(peers)) this._followPeer(roster);
    if (!this._open) { this._peers = null; return; }
    this._peers = roster;
    this._away = away;
    this._missing = Math.max(0, connected - away - (roster?.length ?? 0));
    if (car) { this._px = car.x; this._pz = car.z; this._ph = car.heading; }
    else if (player) {
      this._px = player.pos.x; this._pz = player.pos.z; this._ph = player.heading;
    }
    this._hx = heli ? heli.x : null;
    this._hz = heli ? heli.z : null;
    this._heliMine = !!(heli && player && player.inCar === heli);
    if (this._justOpened) {
      if (!car && !player) return;
      this._justOpened = false;
      this._centerOnPlayer();
      this.cv.style.visibility = '';
    }
    this._draw();
  }

  // ---------------------------------------------------------------- DOM ----

  _buildDom() {
    document.head.appendChild(document.createElement('style')).textContent = CSS_TEXT;
    const root = document.createElement('div');
    root.id = 'atc-map';
    // `panel` is not cosmetic: input.js skips wheel and mousedown events whose
    // target sits inside a .panel, which is what stops a map drag from also
    // steering the camera. Our own stopPropagation covers pointer events.
    root.className = 'panel';
    root.innerHTML = `
      <div class="atc-map-frame">
        ${toolbar(region().id === 'cz')}
        <div class="atc-map-body"><canvas></canvas><span class="atc-map-detail" hidden></span></div>
        <div class="atc-map-foot">
          ${this._key(MAP.water, 'Voda')}
          ${this._key(greenFill('wood'), 'Les a zeleň')}
          ${this._key(roadStyle('primary').fill, 'Silnice')}
          ${this._key(MAP.rail, 'Železnice')}
          ${this._key(BLD_FILL, 'Zástavba')}
          ${this._key(PEER_FALLBACK, 'Hráči')}
          <span class="atc-map-key" style="color:${FRIEND}">★ Přátelé</span>
          ${markerLegend(region().id)}
          <span class="atc-map-hint"><b>táhni</b> posun · <b>kolečko / gesto</b> měřítko ·
            <b>klik</b> cíl · <b>klik na hráče</b> sledovat · <b>další klik</b> zrušit ·
            <b>M</b>/<b>Esc</b> zavřít</span>
        </div>
      </div>`;
    document.body.appendChild(root);
    this.root = root;
    this.frame = root.querySelector('.atc-map-frame');
    this.stat = root.querySelector('.atc-map-stat');
    this.cv = root.querySelector('.atc-map-body canvas');
    paintMarkerLegend(root);
    this.g = this.cv.getContext('2d', { alpha: false });
    outside(root, el => el === root, () => this.toggle(false));
    this.body = root.querySelector('.atc-map-body');
    this.detail = root.querySelector('.atc-map-detail');
    this.updateRouteButton = mountRoute(this);
    mountControls(this, () => {
      this._inspect();
      this.land?.clear();
      this.poi.count = 0;
      this.hallPin = null;
      this._schedule(0);
    });
    this._resetGestures = gestures(this);
    // Escape (and M, which main.js binds to toggle) are swallowed in the
    // CAPTURE phase exactly like settings.js does it: input.js listens on
    // window in the bubble phase, so stopping propagation here means the game
    // never sees the press that dismissed the map — and M cannot double-toggle.
    window.addEventListener('keydown', e => {
      if (!this._open) return;
      if (this.legend?.open) {
        e.stopPropagation();
        if (e.code === 'Escape' || e.code === 'KeyM') {
          e.preventDefault();
          if (!e.repeat) this.legend.close();
        }
        return;
      }
      if (this.search.keydown(e)) return;
      if (e.target?.closest?.('#atc-map button, #atc-map input') && (e.code === 'Space' || e.code === 'Enter')) {
        e.stopPropagation();
        return;
      }
      if (['+','=','-'].includes(e.key) || e.code === 'NumpadAdd' || e.code === 'NumpadSubtract') {
        e.preventDefault();
        e.stopPropagation();
        this._zoomAt(this.cv.width/2,this.cv.height/2,e.key === '-' || e.code === 'NumpadSubtract' ? .5 : 2);
        return;
      }
      if (e.code !== 'Escape' && e.code !== 'KeyM') return;
      if (e.repeat) return;
      e.stopPropagation();
      this.toggle(false);
    }, true);
    window.addEventListener('resize', () => {
      if (!this._open) return;
      this._layout();
      this._schedule(RENDER_MS);
    });
  }

  _key(color, text) {
    return `<span class="atc-map-key"><i class="atc-map-sw" style="background:${color}"></i>`
      + `${text}</span>`;
  }

  // Fit the real space left by the folding layer bar and the wrapping legend.
  _layout(keepScale = false) {
    const rw = this.rx1 - this.rx0, rh = this.rz1 - this.rz0;
    const w = Math.max(1,this.body.clientWidth), h = Math.max(1,this.body.clientHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, MOBILE ? 1.25 : 2);
    const cw = Math.round(w * dpr), ch = Math.round(h * dpr);
    const cv = this.cv;
    cv.style.width = Math.round(w) + 'px';
    cv.style.height = Math.round(h) + 'px';
    if (cv.width !== cw) cv.width = cw;      // assigning clears — only when needed
    if (cv.height !== ch) cv.height = ch;
    if (dpr !== this._dpr) {
      this._dpr = dpr;
      for (let r = 0; r < RANK_FONT.length; r++)
        this._fonts[r] = (RANK_BOLD[r] ? 'bold ' : '') +
          (RANK_FONT[r] * dpr).toFixed(1) + 'px system-ui, sans-serif';
      this._pfont = 'bold ' + (12.5 * dpr).toFixed(1) + 'px system-ui, sans-serif';
      // Street names sit a weight under the settlements on purpose: a town is
      // an answer to "where am I", a street is only an answer to "which one is
      // this", and the hierarchy has to be legible before the words are.
      this._sfont = '600 ' + (STREET_FONT * dpr).toFixed(1) + 'px system-ui, sans-serif';
      for (const p of this.places) p._wmF = '';  // measured widths are dpr-bound
    }
    // zoom 1 = the whole region inside the canvas
    const previous = this.k0;
    this.k0 = Math.min(cv.width / rw, cv.height / rh);
    if (keepScale && this.zoom > ZOOM_MIN) this.zoom *= previous/this.k0;
    // k0 just moved (a resize, or the region growing as tiles land), and the
    // zoom ceiling is derived from it — so a view that was legal a moment ago
    // may now be past the floor.
    this.zoom = clamp(this.zoom, ZOOM_MIN, this._zoomMax());
    // A redraw or resize must keep an explicitly centered view, even
    // when the whole country fits on screen or the player is at its edge.
    if (!this._playerCentered) this._clampView();
    this._limits();
  }

  _limits() {
    if (!this.scales) return;
    this.scales[0].disabled = this.zoom <= ZOOM_MIN;
    this.scales[1].disabled = this.zoom >= this._zoomMax();
  }

  // The deepest zoom this canvas may reach: the one that puts VIEW_MIN metres
  // across it. Derived rather than constant, because k0 depends on both the
  // canvas size and how much region has streamed in.
  _zoomMax() {
    const w = this.cv.width;
    if (!w || !this.k0) return ZOOM_HARD;
    return clamp(w / (this.k0 * VIEW_MIN), ZOOM_MIN, ZOOM_HARD);
  }

  // ------------------------------------------------------------- bounds ----

  // Square-free version of Minimap._bounds: scan every feature loaded SO FAR
  // (roads reach furthest, water and green fill in the countryside) and keep
  // the real rectangle, because a region 45 km wide is not a circle-shaped
  // island. The per-feature bbox is the SAME `_mmbb` cache the minimap fills,
  // so this is O(features) with four array reads each after the first pass.
  // MEMOISED, and that is not an optimisation detail: _render() calls this
  // first, it was 22 ms of every render — the single most expensive thing the
  // map did — and its answer is a CONSTANT. The manifest lists every tile in
  // the region before a byte of it has streamed and never grows; places.json
  // arrives once. So the work is redone only when one of those two changes.
  _computeBounds() {
    const city = this.city;
    const mt = city.manifestTiles ?? city.tiles;
    const T = city.tile;
    const manifest = T && Array.isArray(mt) && mt.length;
    // In manifest mode the tile rectangles ARE the region and the live arrays
    // can only fill in inside them (a smoothed border road pokes out by
    // centimetres, and the ≥300 m pad below swallows that many times over), so
    // the O(features) scan buys nothing. Legacy mode has no manifest, so it
    // still scans — and re-scans whenever the arrays grew.
    const key = manifest
      ? 'm' + mt.length + ':' + (this.places?.length ?? 0)
      : 'l' + (city.roads?.length ?? 0) + ':' + (city.water?.length ?? 0)
        + ':' + (city.green?.length ?? 0) + ':' + (this.places?.length ?? 0);
    if (key === this._bkey) return;
    this._bkey = key;
    let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
    const scan = (list, k) => {
      for (const f of list ?? []) {
        const bb = this._bb(f, f[k]);
        if (!bb) continue;
        if (bb[0] < minX) minX = bb[0];
        if (bb[1] < minZ) minZ = bb[1];
        if (bb[2] > maxX) maxX = bb[2];
        if (bb[3] > maxZ) maxZ = bb[3];
      }
    };
    if (!manifest) {
      scan(city.roads, 'p');
      scan(city.water, 'o');
      scan(city.green, 'o');
    }
    // The loaded arrays only cover the tiles streamed so far, so fitting to
    // them alone showed Pardubice and hid the other 400 settlements — the map
    // is meant to answer "where is Sezemice from here", which it cannot do if
    // Sezemice is off the edge. The MANIFEST knows the whole region up front,
    // so take the bounds from there and let the geometry fill in as it loads.
    if (manifest) {
      for (const t of mt) {
        if (t.tx * T < minX) minX = t.tx * T;
        if (t.tz * T < minZ) minZ = t.tz * T;
        if ((t.tx + 1) * T > maxX) maxX = (t.tx + 1) * T;
        if ((t.tz + 1) * T > maxZ) maxZ = (t.tz + 1) * T;
      }
    }
    // …and never crop out a named place either: a label the player can see
    // must be somewhere they can pan to.
    for (const p of this.places ?? []) {
      if (p.p[0] < minX) minX = p.p[0];
      if (p.p[1] < minZ) minZ = p.p[1];
      if (p.p[0] > maxX) maxX = p.p[0];
      if (p.p[1] > maxZ) maxZ = p.p[1];
    }
    if (maxX < minX) { minX = minZ = -2400; maxX = maxZ = 2400; } // nothing loaded yet
    // pad, then enforce a floor on both spans: with one tile loaded the world
    // is a few km across and an unpadded fit would zoom in absurdly far
    const pad = Math.max(300, (maxX - minX + maxZ - minZ) * 0.02);
    minX -= pad; minZ -= pad; maxX += pad; maxZ += pad;
    if (maxX - minX < MIN_SPAN) {
      const c = (minX + maxX) / 2; minX = c - MIN_SPAN / 2; maxX = c + MIN_SPAN / 2;
    }
    if (maxZ - minZ < MIN_SPAN) {
      const c = (minZ + maxZ) / 2; minZ = c - MIN_SPAN / 2; maxZ = c + MIN_SPAN / 2;
    }
    // bounds moved → the pre-rendered base layer is registered to the old ones
    if (this._ovBmp && (this._ovBmp.x0 !== minX || this._ovBmp.z0 !== minZ
      || Math.abs((this._ovBmp.w / this._ovBmp.s) - (maxX - minX)) > 1)) this._ovBmp = null;
    this.rx0 = minX; this.rz0 = minZ; this.rx1 = maxX; this.rz1 = maxZ;
  }

  // Feature bbox as [minX, minZ, maxX, maxZ], memoised on the feature under
  // the same key minimap.js uses. Shared deliberately: the two maps ask the
  // same question about the same objects, so only one of them should pay.
  _bb(f, pts) {
    let bb = f._mmbb;
    if (!bb) {
      if (!pts || !pts.length) return null;
      let a = 1e9, b = 1e9, c = -1e9, d = -1e9;
      for (const [x, z] of pts) {
        if (x < a) a = x; if (x > c) c = x;
        if (z < b) b = z; if (z > d) d = z;
      }
      bb = f._mmbb = [a, b, c, d];
    }
    return bb;
  }

  // --------------------------------------------------------- view maths ----

  // Clamp the view centre so the map can never be dragged into empty space.
  // Per axis: if the view is WIDER than the region there is nothing to pan —
  // pin it to the region centre; otherwise keep the view rectangle inside.
  _clampView() {
    this._playerCentered = false;
    const cv = this.cv, k = this.k0 * this.zoom;
    if (!cv.width || !k) return;
    const vw = cv.width / k, vh = cv.height / k;
    const rw = this.rx1 - this.rx0, rh = this.rz1 - this.rz0;
    this.cx = vw >= rw ? (this.rx0 + this.rx1) / 2
      : clamp(this.cx, this.rx0 + vw / 2, this.rx1 - vw / 2);
    this.cz = vh >= rh ? (this.rz0 + this.rz1) / 2
      : clamp(this.cz, this.rz0 + vh / 2, this.rz1 - vh / 2);
  }

  _inView(x, z) {
    const cv = this.cv, k = this.k0 * this.zoom;
    if (!cv.width || !k) return false;
    const vw = cv.width / k / 2, vh = cv.height / k / 2;
    return Math.abs(x - this.cx) < vw && Math.abs(z - this.cz) < vh;
  }

  _centerOnPlayer() {
    if (this._px === undefined) return;
    this._inspect();
    this.cx = this._px; this.cz = this._pz;
    this._playerCentered = true;
    if (!this._homed) {
      const k = Math.min(this.cv.width, this.cv.height) / (HOME_RADIUS * 2);
      this.zoom = clamp(k / this.k0, ZOOM_MIN, this._zoomMax());
      this._limits();
      this._homed = true;
    }
    this._schedule(0);
  }

  // Canvas DEVICE pixels for a mouse event (the CSS box and the backing store
  // differ by the DPR, and by whatever the max-width rules did to the frame).
  _evX(e) {
    const r = this.cv.getBoundingClientRect();
    return (e.clientX - r.left) * (this.cv.width / Math.max(1, r.width));
  }
  _evY(e) {
    const r = this.cv.getBoundingClientRect();
    return (e.clientY - r.top) * (this.cv.height / Math.max(1, r.height));
  }

  // ------------------------------------------------------------- input ----

  // The flag is drawn over places and peers. Give it the same priority for
  // input, including its body above the ground point.
  _waypointHit(sx,sy,touch) {
    if (!this.waypoint) return false;
    const k = this.k0 * this.zoom, d = this._dpr;
    const dx = sx - this.cv.width/2 - (this.waypoint.x-this.cx)*k;
    const dy = sy - this.cv.height/2 - (this.waypoint.z-this.cz)*k;
    return Math.hypot(dx,Math.max(0,dy,-1.6*PIN_RADIUS*d-dy)) <= (touch ? 13 : 9)*d;
  }

  cancelWaypoint() {
    this.setWaypoint(null);
    this._inspect();
  }

  _inspect(e) {
    if (!this.detail) return;
    let text = '';
    if (e) {
      const sx = this._evX(e), sy = this._evY(e);
      text = this._waypointHit(sx,sy,false) ? 'Klikni pro zrušení cíle'
        : hallHit(this,sx,sy) ? HALL.label+' · '+HALL.town+', '+HALL.street+' · Klikni pro navigaci'
        : this.poi?.detail(sx,sy) || this.land?.detail(this,sx,sy) || '';
    }
    if (text !== this.detail.textContent) this.detail.textContent = text;
    this.detail.hidden = !text;
  }

  _onDown(e) {
    this._inspect();
    e.stopPropagation();
    if (e.button === 2) { this.cancelWaypoint(); return; }
    if (e.button !== 0 || this._dragging) return;
    this._dragId = e.pointerId;
    e.preventDefault();
    const r = this.cv.getBoundingClientRect();
    this._pxPerCss = this.cv.width / Math.max(1, r.width);
    this._dragX = e.clientX; this._dragY = e.clientY;
    this._dragMoved = 0;
    this._tapSlop = (e.pointerType === 'touch' ? 9 : 5) * this._pxPerCss;
    this._dragging = true;
    this.cv.setPointerCapture?.(e.pointerId);
    this.cv.classList.add('atc-drag');
  }

  _onMove(e) {
    if (!this._dragging || e.pointerId !== this._dragId) return;
    const k = this.k0 * this.zoom;
    if (!k) return;
    const dx = (e.clientX - this._dragX) * this._pxPerCss;
    const dy = (e.clientY - this._dragY) * this._pxPerCss;
    // Keep the original anchor until a real pan starts. Finger jitter must
    // neither drift the view nor accumulate into a cancelled tap.
    this._dragMoved = Math.max(this._dragMoved,Math.hypot(dx,dy));
    if (this._dragMoved <= this._tapSlop) return;
    this._dragX = e.clientX; this._dragY = e.clientY;
    // grab-and-drag: the world under the cursor must follow it, so the centre
    // moves the OPPOSITE way, converted from canvas px back to metres.
    this.cx -= dx / k;
    this.cz -= dy / k;
    this._clampView();
    this._schedule(RENDER_MS);
  }

  _onUp(e) {
    if (!this._dragging || e.pointerId !== this._dragId) return;
    const moved = this._dragMoved;
    this._endDrag();
    e.stopPropagation();
    if (moved > this._tapSlop) return;
    const k = this.k0 * this.zoom;
    if (!k) return;
    const sx = this._evX(e), sy = this._evY(e);
    if (sx < 0 || sx > this.cv.width || sy < 0 || sy > this.cv.height) return;
    if (this._waypointHit(sx,sy,e.pointerType === 'touch')) return this.cancelWaypoint();
    const hit = this._peerHit(sx, sy);
    this._inspect(e);
    if (!hit && hallHit(this,sx,sy) &&
        (this.waypoint?.x !== HALL.door.x || this.waypoint?.z !== HALL.door.z)) {
      this.setWaypoint(HALL.door.x,HALL.door.z);
      return;
    }
    // Let players switch directly to a different visible destination.
    const place = !hit && this.poi?.hit(sx,sy);
    if (place && (this.waypoint?.x !== place.x || this.waypoint?.z !== place.z)) {
      this.setWaypoint(place.x,place.z);
      return;
    }
    if (this.waypoint && (!hit || hit.uid === this.followUid)) {
      return this.cancelWaypoint();
    }
    if (hit) {
      this.followUid = hit.uid;
      this.followName = typeof hit.name === 'string' ? hit.name : '';
      this._setWaypoint(hit.x, hit.z);
    } else {
      this.setWaypoint(this.cx + (sx - this.cv.width / 2) / k, this.cz + (sy - this.cv.height / 2) / k);
    }
  }

  _endDrag() {
    this._dragging = false;
    this._dragId = null;
    this.cv.classList.remove('atc-drag');
  }

  // Wheel zoom ANCHORED ON THE CURSOR: the world point under the pointer must
  // not move. Solve it directly — wx = cx + (sx − W/2)/k holds before and
  // after, so the new centre is wx − (sx − W/2)/k'.
  _onWheel(e) {
    e.preventDefault();
    e.stopPropagation();
    // deltaMode 1 = lines (Firefox); normalise to something pixel-ish first
    const dy = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1);
    this._zoomAt(this._evX(e), this._evY(e), Math.exp(-dy * (e.ctrlKey || e.metaKey ? .01 : .0016)));
  }

  _zoomAt(sx, sy, factor) {
    const cv = this.cv;
    const kOld = this.k0 * this.zoom;
    if (!kOld) return;
    const wx = this.cx + (sx - cv.width / 2) / kOld;
    const wz = this.cz + (sy - cv.height / 2) / kOld;
    const zoom = clamp(this.zoom * factor, ZOOM_MIN, this._zoomMax());
    if (zoom === this.zoom) return;
    this.zoom = zoom;
    this._limits();
    this._inspect();
    const kNew = this.k0 * this.zoom;
    this.cx = wx - (sx - cv.width / 2) / kNew;
    this.cz = wz - (sy - cv.height / 2) / kNew;
    this._clampView();
    this._schedule(RENDER_MS);
  }

  // ---- following a friend ----------------------------------------------
  // Re-point the waypoint at the peer we are chasing. Called every frame,
  // open or closed, so the HUD compass in main.js tracks a moving target.
  _followPeer(roster) {
    let p = null;
    if (roster) for (const q of roster) if (q && q.uid === this.followUid) { p = q; break; }
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.z)) {
      this.setWaypoint(null);
      return;
    }
    if (typeof p.name === 'string') this.followName = p.name;
    if (this.waypoint?.x === p.x && this.waypoint?.z === p.z) return;
    this._setWaypoint(p.x, p.z);
  }

  // Stop chasing, keep the flag. Public because the moment main.js grows a
  // "cancel destination" key it needs to clear the chase too, or the waypoint
  // would reappear on the very next frame.
  // No repaint is scheduled here on purpose: the chase ring lives in the
  // per-frame OVERLAY (_draw), not in the cached bitmap (_render), so it comes
  // off by itself on the next frame. Scheduling would rasterize the whole
  // region window again for a 2 px circle.
  stopFollow() {
    if (!this.followUid) return;
    this.followUid = null;
    this.followName = '';
  }

  // Marker position including peers beyond the current viewport.
  _peerScreen(p, W, H, k, inset) {
    const o = this._ps;
    let sx = W / 2 + (p.x - this.cx) * k, sy = H / 2 + (p.z - this.cz) * k;
    o.off = sx < inset || sx > W - inset || sy < inset || sy > H - inset;
    if (o.off) {
      // Slide along the ray from the view centre until it meets the inset
      // rectangle: t is the smaller of the two axis-wise hits, which is the
      // edge the ray actually crosses first.
      const vx = sx - W / 2, vy = sy - H / 2;
      const tx = vx ? (W / 2 - inset) / Math.abs(vx) : Infinity;
      const ty = vy ? (H / 2 - inset) / Math.abs(vy) : Infinity;
      const t = Math.min(tx, ty);
      if (!Number.isFinite(t)) return null;   // dead centre AND off-view: impossible
      sx = W / 2 + vx * t; sy = H / 2 + vy * t;
    }
    o.sx = sx; o.sy = sy;
    return o;
  }

  // The peer whose icon is under (sx, sy), or null. The grab radius is a
  // finger, not a pixel — this canvas takes touch input too.
  _peerHit(sx, sy) {
    const peers = this._peers;
    if (!peers) return null;
    // Hit the last painted name as well as the actual map position. Resolve
    // by uid against the live roster in case the peer moved during the click.
    for (let i = this._labelCount - 1; i >= 0; i--) {
      const b = this._peerLabels[i];
      if (sx >= b.x && sx <= b.x + b.w && sy >= b.y && sy <= b.y + b.h)
        return peers.find(p => p.uid === b.uid) ?? null;
    }
    const k = this.k0 * this.zoom;
    if (!k) return null;
    const W = this.cv.width, H = this.cv.height;
    const inset = PEER_INSET * this._dpr, grab = 18 * this._dpr;
    let best = null, bestD2 = grab * grab;
    for (const p of peers) {
      if (!p || !p.uid || !Number.isFinite(p.x) || !Number.isFinite(p.z)) continue;
      const s = this._peerScreen(p, W, H, k, inset);
      if (!s) continue;
      const d2 = (s.sx - sx) * (s.sx - sx) + (s.sy - sy) * (s.sy - sy);
      if (d2 <= bestD2) { bestD2 = d2; best = p; }
    }
    return best;
  }

  // Setting a destination from outside the map also stops following a friend.
  setWaypoint(x, z) {
    if (this.followUid) this.stopFollow();
    this._setWaypoint(x, z);
  }

  /** The route source, shared with the in-car display. */
  setRoute(nav) { this.nav = nav || null; }

  _setWaypoint(x, z) {
    this.waypoint = x === null || x === undefined ? null : { x, z };
    // Hand the same flag straight to the HUD minimap so the two never disagree
    // even for the frame before main.js pushes it. minimap.setWaypoint stores
    // the object BY REFERENCE — which is why this object is replaced, never
    // mutated: a mutation would silently move the HUD's flag too.
    if (this.minimap?.setWaypoint) this.minimap.setWaypoint(this.waypoint);
    else if (this.minimap) this.minimap.waypoint = this.waypoint;
  }

  // ------------------------------------------------------------ render ----

  // Debounced bitmap render. NEVER called from _draw(): a stale-bitmap test
  // that rescheduled every frame would push its own deadline forever, so only
  // discrete events (open, tile, pan, zoom, resize) may schedule one.
  _schedule(ms) {
    if (!this._open || this._justOpened) return;
    clearTimeout(this._rt);
    this._rt = setTimeout(() => { this._rt = 0; this._render(); }, ms);
  }

  // Rasterize the region around the current view into the offscreen canvas.
  // The bitmap is a WINDOW, not the whole world: at 12× a 45 km region would
  // need a 100k px bitmap, so we render the view padded by OFF_PAD (small pans
  // and a click of zoom then need no redraw) and clipped to the region itself
  // (at zoom 1 there is nothing outside to keep, which buys back resolution).
  _render() {
    clearTimeout(this._rt); this._rt = 0;
    this._computeBounds();       // the live arrays have grown since last time
    this._layout();              // …which can change the aspect and thus k0
    const cv = this.cv, W = cv.width, H = cv.height;
    const k = this.k0 * this.zoom;
    if (!W || !H || !k) return;
    const vw = W / k, vh = H / k;

    let x0 = this.cx - vw * OFF_PAD / 2, x1 = this.cx + vw * OFF_PAD / 2;
    let z0 = this.cz - vh * OFF_PAD / 2, z1 = this.cz + vh * OFF_PAD / 2;
    // Clip the padded window to the region: rendering blank kilometres past
    // the data would spend the pixel budget on nothing. Guarded so a degenerate
    // clip (region entirely off the view — impossible after _clampView, but
    // cheap to insure) falls back to the unclipped window.
    const cx0 = Math.max(x0, this.rx0 - OFF_MARGIN), cx1 = Math.min(x1, this.rx1 + OFF_MARGIN);
    const cz0 = Math.max(z0, this.rz0 - OFF_MARGIN), cz1 = Math.min(z1, this.rz1 + OFF_MARGIN);
    if (cx1 - cx0 > vw * 0.2 && cz1 - cz0 > vh * 0.2) { x0 = cx0; x1 = cx1; z0 = cz0; z1 = cz1; }

    // 1:1 with the screen is exactly crisp; the caps then decide how much of
    // that we can afford, and anything they take back shows as soft upscaling.
    let s = k;
    let pw = (x1 - x0) * s, ph = (z1 - z0) * s;
    const shrink = Math.min(1, OFF_MAX_SIDE / Math.max(pw, ph),
      Math.sqrt(OFF_MAX_PX / Math.max(1, pw * ph)));
    if (shrink < 1) { s *= shrink; pw *= shrink; ph *= shrink; }
    const ow = Math.max(2, Math.round(pw)), oh = Math.max(2, Math.round(ph));
    const off = this.off;
    if (off.width !== ow) off.width = ow;
    if (off.height !== oh) off.height = oh;
    this.bs = s; this.bx = x0; this.bz = z0;
    // O(1) reject window for the whole render — 200 m of slop covers the
    // fattest stroke many times over at any scale this map ever uses
    this._wx0 = x0 - 200; this._wz0 = z0 - 200;
    this._wx1 = x0 + ow / s + 200; this._wz1 = z0 + oh / s + 200;
    this._cellWindow();
    this._localScale = this.detailTiles.view(this.cx,this.cz,vw,vh);
    const regional = !this._localScale && Math.max(vw,vh)<=80000
      ? {x0:this.cx-vw/2,z0:this.cz-vh/2,x1:this.cx+vw/2,z1:this.cz+vh/2} : null;
    const view = this.atlas?.view({x0,z0,x1,z1},this.layers,regional);
    this._regionalRoads = !!view?.roads?.length;

    const g = this.offg, city = this.city;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = MAP_BG;
    g.fillRect(0, 0, ow, oh);
    g.lineJoin = g.lineCap = 'round';

    // The world base layer goes down FIRST, so streamed detail paints over it
    // wherever it exists and the rest of the country is still a country.
    const vector = this._baseLayer(g, x0, z0, s, ow, oh);
    // At regional scale show the same road classes across the entire map.
    // Drawing the player's street network here made a patch of the country
    // look much denser than the rest, with a hard edge at the streaming limit.
    if (!this._localScale && city.tileAt && this.ov) {
      if (view) this.land.paint(this,view);
      if (this._regionalRoads) {
        g.save();
        g.globalAlpha = .68;
        for (const roads of view.roads) this._roads(g,roads,x0,z0,s);
        g.restore();
      }
      if (vector) this._overviewLines(g,x0,z0,s);
      this._stN = 0;
      this._zr = -1;
      return;
    }

    // Same layer order as the minimap so the two read as one map: greens and
    // paved surfaces, then water, then the built fabric, then rails, then the
    // road web on top.
    // Live green and paved cost 73 ms of a region render for features that are
    // a pixel across at that zoom — and the base layer already carries every
    // forest big enough to navigate by. Below POLY_S they are noise you pay
    // for, so they wait until you are zoomed in enough to read them.
    if (s >= POLY_S) {
      this.detailTiles.draw('green');
      this._polys(this._win('green', city.green),
        f => greenFill(f.t));
      g.fillStyle = MAP.paved;
      this.detailTiles.draw('paved');
      this._polys(this._win('paved', city.paved),
        () => MAP.paved);
    }
    g.fillStyle = MAP.water;
    this.detailTiles.draw('water');
    this._polys(this._win('water', city.water), () => MAP.water);
    // waterways are polylines (the Chrudimka arms, mill races). One batched
    // stroke at a nominal 5 m: their real `w` varies by a metre or two, which
    // is invisible here and not worth a stroke call per stream.
    g.strokeStyle = MAP.water;
    g.lineWidth = Math.max(1, 5 * s);
    this.detailTiles.draw('waterways',true);
    g.beginPath();
    let any = false;
    for (const f of city.waterways ?? []) {
      const bb = this._bb(f, f.p);
      if (!bb || !this._visBB(bb)) continue;
      this._line(g, f.p, x0, z0, s);
      any = true;
    }
    if (any) g.stroke();

    if (view) this.land.paint(this,view);
    if (vector) this._overviewLines(g,x0,z0,s);
    g.fillStyle = s >= 0.06 ? BLD_FILL : BLD_WASH;
    this.detailTiles.draw('buildings');
    this._buildings(g, this._win('buildings', city.buildings), x0, z0, s);

    // rails: one thin dark thread — the station corridors are a landmark
    g.strokeStyle = MAP.rail;
    g.lineWidth = Math.max(0.8, 2.2 * s);
    this.detailTiles.draw('rails',true);
    g.beginPath();
    any = false;
    for (const f of this._win('rails', city.rails)) {
      const bb = this._bb(f, f.p);
      if (!bb || !this._visBB(bb)) continue;
      this._line(g, f.p, x0, z0, s);
      any = true;
    }
    if (any) g.stroke();

    const roads = this._win('roads', city.roads);
    this._roads(g, roads, x0, z0, s, this.detailTiles);
    // Street-label candidates are picked HERE, with the geometry, and not per
    // frame: the region holds hundreds of thousands of ways and the frame loop
    // may only ever touch the few hundred that survive this pass. They are
    // clipped to the BITMAP window rather than the view, so the small pans and
    // the one zoom step the bitmap already absorbs keep their names too.
    this._collectStreets(roads, x0, z0, x1, z1, k);
    for (const {tile,data} of this.detailTiles.packs)
      if (tile.state !== 3 && !tile.res) this._collectStreets(data.streets,x0,z0,x1,z1,k,true);
    this._zr = -1;               // force the status line to repaint the zoom
  }

  // Cache a single country-wide raster for distant views. Closer views
  // switch to vectors in _baseLayer before roads become visibly blurred.
  _overviewBitmap() {
    if (this._ovBmp || !this.ov) return this._ovBmp;
    const w = Math.max(1, this.rx1 - this.rx0), h = Math.max(1, this.rz1 - this.rz0);
    const sc = OV_PX / Math.max(w, h);
    const cw = Math.max(2, Math.round(w * sc)), ch = Math.max(2, Math.round(h * sc));
    const cv = document.createElement('canvas');
    cv.width = cw; cv.height = ch;
    const g = cv.getContext('2d', { alpha: true });
    g.lineJoin = g.lineCap = 'round';
    // The draw helpers all read this.offg / this.bx / this.bz / this.bs and the
    // visibility window, so point that state at the new canvas for the duration
    // rather than duplicating every batching routine.
    const save = [this.offg, this.bx, this.bz, this.bs,
      this._wx0, this._wz0, this._wx1, this._wz1];
    this.offg = g; this.bx = this.rx0; this.bz = this.rz0; this.bs = sc;
    this._wx0 = this.rx0 - 500; this._wz0 = this.rz0 - 500;
    this._wx1 = this.rx1 + 500; this._wz1 = this.rz1 + 500;
    try {
      this._overview(g, this.rx0, this.rz0, sc);
    } finally {
      [this.offg, this.bx, this.bz, this.bs,
        this._wx0, this._wz0, this._wx1, this._wz1] = save;
    }
    this._ovBmp = { cv, x0: this.rx0, z0: this.rz0, s: sc, w: cw, h: ch };
    return this._ovBmp;
  }

  // Keep the overview sharp while the detailed tiles arrive.
  _baseLayer(g, x0, z0, s, ow, oh) {
    if (!this.ov) return;
    // The scale test is answered WITHOUT building the raster: opening the map
    // straight into a 2 km home view would otherwise pay half a second to
    // rasterise a base layer this render is not going to use.
    const blurry = s > this._ovScale() * OV_SHARP;
    const narrow = Math.max(ow,oh) / s <= OV_VEC_MAX;
    if (this._localScale || this._regionalRoads || (blurry && narrow)) {
      this._overview(g, x0, z0, s, true);
      return true;
    }
    this._blitOverview(g, x0, z0, s, ow, oh);
  }

  // px per metre the cached base-layer raster is (or would be) built at
  _ovScale() {
    return OV_PX / Math.max(1, this.rx1 - this.rx0, this.rz1 - this.rz0);
  }

  // Blit the window of the pre-rendered base layer that this bitmap covers.
  // Source and destination are clamped TOGETHER: a source rect running off the
  // edge of the overview canvas would otherwise be stretched to fill the whole
  // destination, sliding the base layer out of register with the live data.
  _blitOverview(g, x0, z0, s, ow, oh) {
    const b = this._overviewBitmap();
    if (!b) return;
    const wx1 = x0 + ow / s, wz1 = z0 + oh / s;
    const cx0 = Math.max(x0, b.x0), cz0 = Math.max(z0, b.z0);
    const cx1 = Math.min(wx1, b.x0 + b.w / b.s), cz1 = Math.min(wz1, b.z0 + b.h / b.s);
    if (cx1 <= cx0 || cz1 <= cz0) return;
    g.drawImage(b.cv,
      (cx0 - b.x0) * b.s, (cz0 - b.z0) * b.s, (cx1 - cx0) * b.s, (cz1 - cz0) * b.s,
      (cx0 - x0) * s, (cz0 - z0) * s, (cx1 - cx0) * s, (cz1 - cz0) * s);
  }

  // The whole-world base layer. Everything here is the same feature shape the
  // live layers use — {o} rings and {p} polylines with a `t` class — so it goes
  // through the very same batching helpers, and the two layers cannot drift
  // apart in colour or line weight. Drawn a touch flatter than the live data so
  // that where both exist, the streamed detail is the one you read.
  _overview(g, x0, z0, s, deferLines = false) {
    const ov = this.ov;
    if (!ov) return;
    this._ovCellWindow();
    this._polys(this._ovWin('green', ov.green), () => greenFill('wood'));
    this._polys(this._ovWin('water', ov.water), () => MAP.water);
    // built-up area: runs of 200 m cells that hold at least one building. At
    // region zoom this is what makes a town look like a town — the same wash
    // _buildings paints when a real footprint is under a pixel.
    if (!this._regionalRoads && (!this._localScale || this.detailTiles.pending || this.detailTiles.failed))
      this._polys(this._ovWin('urban', ov.urban), () => BLD_WASH);
    if (!deferLines) this._overviewLines(g,x0,z0,s);
  }

  _overviewLines(g,x0,z0,s) {
    const ov = this.ov;
    g.strokeStyle = MAP.rail;
    g.lineWidth = Math.max(0.7, 2 * s);
    g.beginPath();
    let any = false;
    for (const f of this._ovWin('rails', ov.rails)) {
      const bb = this._bb(f, f.p);
      if (!bb || !this._visBB(bb)) continue;
      this._line(g, f.p, x0, z0, s);
      any = true;
    }
    if (any) g.stroke();
    this._roads(g, this._ovWin('roads', ov.roads), x0, z0, s);
  }

  // ---- the base layer's own spatial index ---------------------------------
  // Built lazily on the first vector draw and never invalidated: overview.json
  // does not stream and does not grow. Keyed exactly the way geo.js keys the
  // city's chunks, one cell holding one array per layer.
  _ovIndex() {
    if (this._ovIdx || !this.ov) return this._ovIdx;
    const idx = new Map();
    const add = (list, kind, ptsKey) => {
      for (const f of list ?? []) {
        const bb = this._bb(f, f[ptsKey]);
        if (!bb) continue;
        for (let cx = Math.floor(bb[0] / OV_CELL); cx <= Math.floor(bb[2] / OV_CELL); cx++)
          for (let cz = Math.floor(bb[1] / OV_CELL); cz <= Math.floor(bb[3] / OV_CELL); cz++) {
            const k = cx + ',' + cz;
            let cell = idx.get(k);
            if (!cell) idx.set(k, cell = { roads: [], rails: [], water: [], green: [], urban: [] });
            cell[kind].push(f);
          }
      }
    };
    add(this.ov.roads, 'roads', 'p');
    add(this.ov.rails, 'rails', 'p');
    add(this.ov.water, 'water', 'o');
    add(this.ov.green, 'green', 'o');
    add(this.ov.urban, 'urban', 'o');
    this._ovIdx = idx;
    return idx;
  }

  _ovCellWindow() {
    this._ocx0 = Math.floor(this._wx0 / OV_CELL); this._ocx1 = Math.floor(this._wx1 / OV_CELL);
    this._ocz0 = Math.floor(this._wz0 / OV_CELL); this._ocz1 = Math.floor(this._wz1 / OV_CELL);
    const n = (this._ocx1 - this._ocx0 + 1) * (this._ocz1 - this._ocz0 + 1);
    this._ovCells = n > 0 && n <= OV_CELL_MAX;
  }

  _ovWin(kind, flat) {
    if (!this._ovCells) return flat ?? [];
    const idx = this._ovIndex();
    if (!idx) return flat ?? [];
    const out = this._ovPick;
    out.length = 0;
    const stamp = ++this._ovv;
    for (let cx = this._ocx0; cx <= this._ocx1; cx++) {
      for (let cz = this._ocz0; cz <= this._ocz1; cz++) {
        const cell = idx.get(cx + ',' + cz);
        if (!cell) continue;
        const list = cell[kind];
        for (let i = 0; i < list.length; i++) {
          const f = list[i];
          if (f._wmov === stamp) continue;
          f._wmov = stamp;
          if (this._localScale && kind !== 'urban' && (kind !== 'green' || this.bs >= POLY_S)
              && this.detailTiles.hasOwner((f.p ?? f.o)[0])) continue;
          out.push(f);
        }
      }
    }
    return out;
  }

  _visBB(bb) {
    return bb[2] >= this._wx0 && bb[0] <= this._wx1 && bb[3] >= this._wz0 && bb[1] <= this._wz1;
  }

  // Decide, once per render, whether this window is small enough to be worth
  // asking the city's chunk index for. Called after _wx0…_wz1 are set.
  _cellWindow() {
    this._cx0 = Math.floor(this._wx0 / CHUNK); this._cx1 = Math.floor(this._wx1 / CHUNK);
    this._cz0 = Math.floor(this._wz0 / CHUNK); this._cz1 = Math.floor(this._wz1 / CHUNK);
    const n = (this._cx1 - this._cx0 + 1) * (this._cz1 - this._cz0 + 1);
    this._useCells = !!this.city.chunkIndex && n > 0 && n <= CELL_MAX;
  }

  // The features of one layer that can touch the window. Either the flat array
  // (whole-region renders, where every feature is a candidate anyway) or the
  // chunk index walked cell by cell.
  //
  // A feature spans as many cells as its bbox covers, so it would be handed
  // back once per cell — and these lists go into BATCHED paths where drawing a
  // polygon twice is not merely wasted work but a wrong fill under the nonzero
  // rule. Hence the visit stamp: an integer compare per occurrence, no Set.
  //
  // The returned array is REUSED. That is safe because every consumer copies
  // what it wants into _buckets (or draws immediately) before the next call —
  // and it is why nothing here allocates on the render path.
  _win(kind, flat) {
    if (!this._useCells) return flat ?? [];
    const idx = this.city.chunkIndex;
    const out = this._pick;
    out.length = 0;
    const stamp = ++this._pv;
    for (let cx = this._cx0; cx <= this._cx1; cx++) {
      for (let cz = this._cz0; cz <= this._cz1; cz++) {
        const cell = idx.get(cx + ',' + cz);
        if (!cell) continue;
        const list = cell[kind];
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const f = list[i];
          if (f._wmv === stamp) continue;
          f._wmv = stamp;
          out.push(f);
        }
      }
    }
    return out;
  }

  // One path per COLOUR instead of one per polygon: 21 k green polygons as
  // separate fills is most of a region render. The nonzero rule makes that
  // safe only if winding is consistent, which OSM does not promise — so every
  // outer ring is emitted with a positive signed area and every hole with a
  // negative one. Overlapping parks then merge instead of cancelling, and
  // courtyards still punch through.
  _polys(list, colorOf) {
    if (!list || !list.length) return;
    const g = this.offg, buckets = this._buckets;
    for (const arr of buckets.values()) arr.length = 0;
    for (const f of list) {
      const bb = this._bb(f, f.o);
      if (!bb || !this._visBB(bb)) continue;
      const c = colorOf(f);
      let arr = buckets.get(c);
      if (!arr) buckets.set(c, arr = []);
      arr.push(f);
    }
    const ox = this.bx, oz = this.bz, s = this.bs;
    for (const [color, arr] of buckets) {
      if (!arr.length) continue;
      g.fillStyle = color;
      g.beginPath();
      let n = 0;
      for (const f of arr) {
        // a feature and its holes MUST share one path or the hole has nothing
        // to punch through — so the flush only ever happens between features
        this._polygon(g, f, ox, oz, s);
        if (++n >= FLUSH_N) { g.fill(); g.beginPath(); n = 0; }
      }
      if (n) g.fill();
    }
  }

  // signed area of the outer ring, memoised — it costs the same as drawing the
  // ring, so paying it once per feature per session matters at 21 k polygons
  _signOf(f) {
    let s = f._wmSign;
    if (s === undefined) s = f._wmSign = ringArea(f.o);
    return s;
  }

  _polygon(g, f, ox, oz, s) {
    this._ring(g, f.o, this._signOf(f) < 0, ox, oz, s);
    for (const h of f.i ?? []) this._ring(g, h, ringArea(h) > 0, ox, oz, s);
  }

  _ring(g, r, reverse, ox, oz, s) {
    if (!r || r.length < 3) return;
    if (reverse) {
      for (let i = r.length - 1; i >= 0; i--) {
        const p = r[i], px = (p[0] - ox) * s, py = (p[1] - oz) * s;
        i === r.length - 1 ? g.moveTo(px, py) : g.lineTo(px, py);
      }
    } else {
      for (let i = 0; i < r.length; i++) {
        const p = r[i], px = (p[0] - ox) * s, py = (p[1] - oz) * s;
        i ? g.lineTo(px, py) : g.moveTo(px, py);
      }
    }
    g.closePath();
  }

  _line(g, p, ox, oz, s) {
    for (let i = 0; i < p.length; i++) {
      const px = (p[i][0] - ox) * s, py = (p[i][1] - oz) * s;
      i ? g.lineTo(px, py) : g.moveTo(px, py);
    }
  }

  // Buildings as a light wash. Two regimes, because 163 k footprints over a
  // 45 km region are each a fraction of a pixel: zoomed out we stamp bbox
  // rectangles (dense town centres blend into a tint, a lone farm is one
  // pixel), zoomed in we fill the real outline like the minimap does. Both go
  // into ONE path with one fill — rects and outlines alike are convex-ish and
  // wound consistently by the API/data, so overlaps merge under nonzero.
  _buildings(g, list, ox, oz, s) {
    if (!list || !list.length) return;
    const outline = s >= 0.06;            // a 20 m house is ≥ 1.2 px — worth drawing
    g.fillStyle = outline ? BLD_FILL : BLD_WASH;
    g.beginPath();
    let n = 0;
    for (const f of list) {
      const bb = this._bb(f, f.o);
      if (!bb || !this._visBB(bb)) continue;
      if (outline) {
        this._ring(g, f.o, this._signOf(f) < 0, ox, oz, s);
      } else {
        const x = (bb[0] - ox) * s, y = (bb[1] - oz) * s;
        g.rect(x, y, Math.max(1, (bb[2] - bb[0]) * s), Math.max(1, (bb[3] - bb[1]) * s));
      }
      if (++n >= FLUSH_N) { g.fill(); g.beginPath(); n = 0; }
    }
    if (n) g.fill();
  }

  // Roads bucketed by class and stroked ONCE per class (15 strokes instead of
  // 70 000). Per-way widths from the data are dropped on purpose: at map scale
  // the difference between a 5.5 m and a 6.5 m residential street is far under
  // a pixel, and one stroke per class is what makes a region render fast.
  _roadClass(type) {
    return Object.hasOwn(ROAD_STYLE,type) ? type : 'residential';
  }

  _roads(g, list, ox, oz, s, detail) {
    if (!list?.length && !detail?.packs.length) return;
    const buckets = this._buckets;
    for (const arr of buckets.values()) arr.length = 0;
    for (const f of list) {
      const st = ROAD_STYLE[f.t];
      if (st && st.foot && s < FOOT_S) continue;   // pavements: only when zoomed in
      const bb = this._bb(f, f.p);
      if (!bb || !this._visBB(bb)) continue;
      const key = this._roadClass(f.t);
      let arr = buckets.get(key);
      if (!arr) buckets.set(key, arr = []);
      arr.push(f);
    }
    for (const cls of ROAD_ORDER) {
      const arr = buckets.get(cls);
      const st = ROAD_STYLE[cls];
      if (st.foot && s < FOOT_S) continue;
      g.strokeStyle = st.foot ? MAP.path : AERO_CLASS.test(cls) ? MAP.aero : roadStyle(cls).fill;
      g.lineWidth = Math.max(st.min, st.w * s);
      detail?.draw(cls,true);
      if (!arr?.length) continue;
      g.beginPath();
      let n = 0;
      for (const f of arr) {
        this._line(g, f.p, ox, oz, s);
        if (++n >= FLUSH_N) { g.stroke(); g.beginPath(); n = 0; }
      }
      if (n) g.stroke();
    }
  }

  // -------------------------------------------------------------- frame ----

  // One frame: blit a window of the bitmap, then draw everything that must
  // stay sharp (labels, markers) in screen space. No geometry, no allocation.
  _draw() {
    const cv = this.cv, g = this.g, W = cv.width, H = cv.height;
    if (!W || !H) return;
    const k = this.k0 * this.zoom;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = VOID_BG;
    g.fillRect(0, 0, W, H);

    if (this.bs > 0) {
      // source rect in bitmap px for the view rect, clamped to the bitmap so a
      // fast pan shows dead ground instead of a stretched edge; the dest rect
      // is clipped by the SAME amount, which keeps 1 source px = k/bs dest px.
      const bs = this.bs, f = k / bs;
      const sx = (this.cx - W / (2 * k) - this.bx) * bs;
      const sy = (this.cz - H / (2 * k) - this.bz) * bs;
      const x0 = Math.max(0, sx), y0 = Math.max(0, sy);
      const x1 = Math.min(this.off.width, sx + W / f), y1 = Math.min(this.off.height, sy + H / f);
      if (x1 > x0 && y1 > y0)
        g.drawImage(this.off, x0, y0, x1 - x0, y1 - y0,
          (x0 - sx) * f, (y0 - sy) * f, (x1 - x0) * f, (y1 - y0) * f);
    }

    // Reserve city names and the icons first, then fit street names around them.
    drawCircuit(g,{cx:W/2,cy:H/2,k,ox:this.cx,oz:this.cz},this._testDrive);
    if (this.waypoint) this._drawRoute(g,W,H,k);
    this._used = this._drawLabels(g, W, H, k);
    if (k < .25*this._dpr) this.poi.layout(this,W,H,k);
    this._used = this._drawStreets(g, W, H, k, this._used);
    this.land?.draw(this,g,W,H,k);
    this._drawMarkers(g, W, H, k);
    this._status();
  }

  // Settlement labels, biggest rank first with a screen-space collision
  // reject: a candidate whose box overlaps one already placed is skipped, so
  // the region overview shows the towns and the villages appear as you zoom
  // into the space that frees up. Text widths are memoised per place (the font
  // only changes with the DPR), which keeps measureText out of the steady
  // state — it is the one call in this loop that would allocate every frame.
  //
  // Returns how many boxes were reserved: the street pass continues in the
  // same array from there, which is what makes a town name beat a street name
  // for the same pixels without either pass knowing about the other.
  _drawLabels(g, W, H, k) {
    const places = this.places;
    const dpr = this._dpr, boxes = this._boxes;
    let n = reserveHall(this,W,H,k);
    if (this._px !== undefined) {
      const x = W/2+(this._px-this.cx)*k, y = H/2+(this._pz-this.cz)*k;
      boxes[4*n] = x-14*dpr; boxes[4*n+1] = y-14*dpr;
      boxes[4*n+2] = x+14*dpr; boxes[4*n+3] = y+14*dpr;
      n++;
    }
    if (this.waypoint) {
      boxes[4*n] = W-(!this.followUid && this.nav ? 297 : 100)*dpr; boxes[4*n+1] = 0;
      boxes[4*n+2] = W; boxes[4*n+3] = 54*dpr;
      n++;
    }
    // At street scale let the actual shop win over a neighbourhood's
    // centre dot. For example, Polabiny III is on a butcher's door.
    if (k >= .25*dpr) {
      this._used = n;
      this.poi.layout(this,W,H,k);
      n = this._used;
    }
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    g.lineJoin = 'round';
    let font = '';
    for (let i = 0; i < places.length && n < MAX_LABELS; i++) {
      const p = places[i];
      const r = p.r | 0;
      // Country data is sorted by rank. Avoid scanning every hamlet on
      // the motorway overview, even on a high-density screen.
      if (this.zoom < RANK_ZOOM[r] || k < dpr * RANK_SCALE[r]) break;
      const sx = W / 2 + (p.p[0] - this.cx) * k;
      const sy = H / 2 + (p.p[1] - this.cz) * k;
      if (sx < -80 || sx > W + 80 || sy < -40 || sy > H + 40) continue;
      const wantFont = this._fonts[r];
      if (wantFont !== font) { g.font = wantFont; font = wantFont; }
      if (p._wmF !== wantFont) { p._wmW = g.measureText(p.n).width; p._wmF = wantFont; }
      const fs = RANK_FONT[r] * dpr, dot = RANK_DOT[r] * dpr, pad = 3 * dpr;
      const bx0 = sx - p._wmW / 2 - pad, bx1 = sx + p._wmW / 2 + pad;
      const onPin = this.waypoint && Math.abs(p.p[0]-this.waypoint.x)*k < p._wmW/2+8*dpr &&
        Math.abs(p.p[1]-this.waypoint.z)*k < 12*dpr;
      const by1 = onPin ? Math.min(sy,H/2+(this.waypoint.z-this.cz)*k)-20*dpr : sy-dot-2*dpr;
      const by0 = by1 - fs;
      // A name sliced in half by the canvas edge is worse than no name: reject
      // it and let the collision budget go to a place that fits. (The earlier
      // cull only skipped places far outside — this catches the ones straddling
      // the rim, which is where a long Czech name lands most often.)
      if (bx0 < 2 || bx1 > W - 2 || by0 < 2 || sy + dot > H - 2) continue;
      let hit = false;
      for (let b = 0, e = n * 4; b < e; b += 4)
        if (bx0 < boxes[b + 2] && bx1 > boxes[b] && by0 < boxes[b + 3] && by1 > boxes[b + 1]) {
          hit = true; break;
        }
      if (hit) continue;
      // the reserved box swallows the dot too, so two neighbouring villages
      // cannot stack a name straight onto someone else's marker
      boxes[n * 4] = bx0; boxes[n * 4 + 1] = by0;
      boxes[n * 4 + 2] = bx1; boxes[n * 4 + 3] = sy + dot + 2 * dpr;
      n++;
      g.beginPath();
      g.arc(sx, sy, dot, 0, TAU);
      g.fillStyle = r <= 1 ? '#ffe6b0' : '#ffffff';
      g.fill();
      g.lineWidth = 1.2 * dpr;
      g.strokeStyle = 'rgba(10,14,20,0.9)';
      g.stroke();
      g.lineWidth = 3 * dpr;
      g.strokeStyle = 'rgba(8,11,16,0.85)';
      g.strokeText(p.n, sx, by1);
      g.fillStyle = r <= 1 ? '#fff3d6' : '#f2f4f8';
      g.fillText(p.n, sx, by1);
    }
    return n;
  }

  // ---- street labels ----------------------------------------------------

  // Pick the named roads worth a label for the frames until the next render.
  // For each one: the longest straight RUN of its polyline, clipped to the
  // bitmap window, kept best-first by a bounded insertion so the frame loop
  // can stop at the first STREET_MAX that fit and know it stopped on the most
  // important ones. Nothing here allocates — the candidate arrays were built
  // once and are rewritten in place.
  _collectStreets(list, x0, z0, x1, z1, k, append = false) {
    if (!append) this._stN = 0;
    if (this.zoom < STREET_ZOOM) return;         // contract: from 3× in
    if (!list || !list.length) return;
    // Cheap pre-filter before the run scan: a name is roughly half its font
    // size per character wide, so a road with no straight run near that length
    // cannot possibly be labelled and does not deserve the polyline walk.
    const emK = STREET_FONT * this._dpr * 0.45 / k;   // metres per character
    const bonus = ((x1 - x0) / OFF_PAD) * ST_RANK_M;  // one rank, in metres
    for (const f of list) {
      if (!f.n) continue;                        // 77 % of ways leave here
      const rank = ST_RANK[f.t];
      if (rank === undefined) continue;
      const bb = this._bb(f, f.p);
      if (!bb || !this._visBB(bb)) continue;
      const needM = f.n.length * emK;
      // No chord of a polyline is longer than its bounding box's diagonal, so
      // this rejects a road that could not hold its own name before we walk a
      // single segment of it. It is the whole reason a wide zoom is cheap: at
      // 6× a ten-letter name wants 700 m of straight road and this throws away
      // 13 000 of Prague's 13 200 named ways on four subtractions each.
      const bw = bb[2] - bb[0], bh = bb[3] - bb[1];
      if (bw * bw + bh * bh < needM * needM) continue;
      this._considerStreet(f, rank, x0, z0, x1, z1, needM, bonus);
    }
  }

  // The best placement for ONE road. Consecutive segments whose bearing stays
  // within STREET_TURN of the run's first are ONE run — OSM chops a street at
  // every driveway, so a single segment would fit almost no names (measured
  // over the real tiles: the longest single segment of a named way is 45–69 m
  // at the median, the longest straight run 58–114 m). At 0.28 rad the arc's
  // bulge away from its own chord is under 4 % of the chord, which is inside
  // the stroke of the road the name is written on.
  _considerStreet(f, rank, x0, z0, x1, z1, needM, bonus) {
    const p = f.p, n = p.length;
    if (n < 2) return;
    let bestL = 0, bmx = 0, bmz = 0, bang = 0;
    for (let i = 0; i < n - 1;) {
      const ax = p[i][0], az = p[i][1];
      const a0 = Math.atan2(p[i + 1][1] - az, p[i + 1][0] - ax);
      let j = i + 1;
      while (j < n - 1) {
        let d = Math.atan2(p[j + 1][1] - p[j][1], p[j + 1][0] - p[j][0]) - a0;
        if (d > Math.PI) d -= TAU; else if (d < -Math.PI) d += TAU;
        if (d > STREET_TURN || d < -STREET_TURN) break;
        j++;
      }
      const bx = p[j][0], bz = p[j][1];
      if (clipRect(ax, az, bx, bz, x0, z0, x1, z1)) {
        const dx = bx - ax, dz = bz - az;
        const L = Math.sqrt(dx * dx + dz * dz) * (_clip.t1 - _clip.t0);
        if (L > bestL) {
          bestL = L;
          const t = (_clip.t0 + _clip.t1) / 2;   // centre of the VISIBLE part
          bmx = ax + dx * t; bmz = az + dz * t;
          // Never upside down: mirroring the direction turns the same line
          // through 180°, which leaves the text lying on the road but the
          // right way up. atan2 of a non-negative x is always within ±90°.
          bang = dx < 0 ? Math.atan2(-dz, -dx) : Math.atan2(dz, dx);
        }
      }
      i = j > i + 1 ? j : i + 1;                 // runs share their joint
    }
    if (bestL < needM) return;                   // hopeless before we measure
    // Class beats length, but only by one view-width fraction of it: a
    // residential street you can see all of still outranks a motorway
    // showing 40 m in the corner.
    const score = bestL + (4 - rank) * bonus;
    const cand = this._st, sc = this._stScore;
    let at = this._stN;
    if (at >= STREET_CAND) {
      if (score <= sc[STREET_CAND - 1]) return;
      at = STREET_CAND - 1;
    } else this._stN++;
    while (at > 0 && sc[at - 1] < score) {       // shift the weaker ones down
      sc[at] = sc[at - 1];
      this._stRoad[at] = this._stRoad[at - 1];
      cand[at * 4] = cand[at * 4 - 4]; cand[at * 4 + 1] = cand[at * 4 - 3];
      cand[at * 4 + 2] = cand[at * 4 - 2]; cand[at * 4 + 3] = cand[at * 4 - 1];
      at--;
    }
    sc[at] = score;
    this._stRoad[at] = f;
    cand[at * 4] = bmx; cand[at * 4 + 1] = bmz;
    cand[at * 4 + 2] = bang; cand[at * 4 + 3] = bestL;
  }

  // Lay the surviving names along their streets, continuing the settlement
  // pass's collision boxes at index `n0`. Four rejections in cheapest-first
  // order: the name must FIT the drawn run (measureText — memoised per road
  // per font, the one call here that would otherwise allocate every frame),
  // it must not repeat a name already written nearby, its box must be wholly
  // on the canvas, and it must not touch a box already placed — including
  // every town's, which is how places win.
  _drawStreets(g, W, H, k, n0) {
    if (this.zoom < STREET_ZOOM || !this._stN) return n0;
    const st = this._st, boxes = this._boxes, dpr = this._dpr;
    const font = this._sfont, hh = STREET_FONT * dpr * 0.62;
    const pad = STREET_PAD * dpr, rep = STREET_REPEAT * dpr;
    const names = this._slName, pos = this._slPos;
    let n = n0, drawn = 0;
    g.font = font;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    for (let i = 0; i < this._stN && drawn < STREET_MAX && n < MAX_LABELS + STREET_MAX; i++) {
      const f = this._stRoad[i], b = i * 4;
      // memo keys are world-map-private: the minimap measures the SAME roads
      // at its own font, and one shared cache would make the two thrash
      if (f._wmLF !== font) { f._wmLW = g.measureText(f.n).width; f._wmLF = font; }
      const w = f._wmLW;
      if (w + pad * 2 > st[b + 3] * k) continue;      // longer than its street
      const sx = W / 2 + (st[b] - this.cx) * k, sy = H / 2 + (st[b + 1] - this.cz) * k;
      // One street is a dozen OSM ways, so the same name would otherwise land
      // five times in a row down one avenue. It may say itself again, but only
      // once you have travelled far enough along that the first is no help.
      let dup = false;
      for (let q = 0; q < drawn; q++) {
        if (names[q] !== f.n) continue;
        const ddx = pos[q * 2] - sx, ddy = pos[q * 2 + 1] - sy;
        if (ddx * ddx + ddy * ddy < rep * rep) { dup = true; break; }
      }
      if (dup) continue;
      const ang = st[b + 2], ca = Math.cos(ang), sa = Math.sin(ang);
      // AABB of the ROTATED box — conservative on both tests below, which is
      // the right way round: it never lets a name overlap or overhang.
      const ex = Math.abs(ca) * w / 2 + Math.abs(sa) * hh;
      const ey = Math.abs(sa) * w / 2 + Math.abs(ca) * hh;
      const bx0 = sx - ex, bx1 = sx + ex, by0 = sy - ey, by1 = sy + ey;
      if (bx0 < 2 || bx1 > W - 2 || by0 < 2 || by1 > H - 2) continue;
      let hit = false;
      for (let q = 0, e = n * 4; q < e; q += 4)
        if (bx0 < boxes[q + 2] && bx1 > boxes[q] && by0 < boxes[q + 3] && by1 > boxes[q + 1]) {
          hit = true; break;
        }
      if (hit) continue;
      boxes[n * 4] = bx0; boxes[n * 4 + 1] = by0;
      boxes[n * 4 + 2] = bx1; boxes[n * 4 + 3] = by1;
      n++;
      names[drawn] = f.n; pos[drawn * 2] = sx; pos[drawn * 2 + 1] = sy;
      drawn++;
      g.save();
      g.translate(sx, sy);
      g.rotate(ang);
      g.lineWidth = 3 * dpr;
      g.strokeStyle = 'rgba(8,11,16,0.82)';      // the dark case, as the towns
      g.strokeText(f.n, 0, 0);
      g.fillStyle = '#dde4ef';
      g.fillText(f.n, 0, 0);
      g.restore();
    }
    return n;
  }

  // The town, street, ATM and shop passes share this screen-space budget.
  _claim(x,y,w,h) {
    const boxes = this._boxes;
    if (x<w || y<h || x+w>this.cv.width || y+h>this.cv.height || this._used*4 >= boxes.length) return false;
    for (let i=0; i<this._used*4; i+=4)
      if (x+w>boxes[i] && x-w<boxes[i+2] && y+h>boxes[i+1] && y-h<boxes[i+3]) return false;
    const i = this._used++*4;
    boxes[i]=x-w; boxes[i+1]=y-h; boxes[i+2]=x+w; boxes[i+3]=y+h;
    return true;
  }

  _markLabel(g,m,x,y) {
    const d = this._dpr;
    g.font = this._pfont;
    const half = g.measureText(m.label).width/2;
    if (!this._claim(x+half,y,half+d,9*d)) return;
    g.textAlign = 'left'; g.textBaseline = 'middle';
    g.strokeStyle = 'rgba(14,18,26,.92)'; g.lineWidth = 3*d;
    g.strokeText(m.label,x,y);
    g.fillStyle = MARK_COLOR[m.kind] ?? '#fff';
    g.fillText(m.label,x,y);
  }

  _drawRoute(g, W, H, k) {
    const dpr = this._dpr;
    const px = this._px, pz = this._pz;
    const hasP = px !== undefined;
    const wp = this.waypoint;

    // Preview the remaining itinerary while planning on the region map.
    let routed = 0;
    if (wp && this.nav) {
      const T = this._navT;
      T.cx = W / 2; T.cy = H / 2; T.k = k; T.ox = this.cx; T.oz = this.cz;
      routed = drawNavRoute(g, this.nav, T, 4 * dpr, this._navRt, hasP ? px : NaN, hasP ? pz : NaN, 30);
    }
    // the thread to the flag where no road goes: the whole way when there is
    // no route, and from where a partial route stops to the pin
    if (wp && hasP && (!routed || this.nav.partial)) {
      const fx = routed ? this._navRt.end.x : px, fz = routed ? this._navRt.end.z : pz;
      g.setLineDash(DASH);
      g.lineWidth = 1.6 * dpr;
      g.strokeStyle = 'rgba(255,210,26,0.66)';
      g.beginPath();
      g.moveTo(W / 2 + (fx - this.cx) * k, H / 2 + (fz - this.cz) * k);
      g.lineTo(W / 2 + (wp.x - this.cx) * k, H / 2 + (wp.z - this.cz) * k);
      g.stroke();
      g.setLineDash(EMPTY_DASH);
    }
  }

  _drawMarkers(g, W, H, k) {
    const dpr = this._dpr;
    const px = this._px, pz = this._pz;
    const hasP = px !== undefined;
    const wp = this.waypoint;

    // the helicopter: a rotor cross, dimmed while you are the one flying it
    // (the player arrow is then sitting on the same spot and is the truth)
    if (this._hx !== null && this._hx !== undefined) {
      const sx = W / 2 + (this._hx - this.cx) * k, sy = H / 2 + (this._hz - this.cz) * k;
      if (sx > -20 && sx < W + 20 && sy > -20 && sy < H + 20) {
        const a = 7 * dpr;
        g.globalAlpha = this._heliMine ? 0.45 : 1;
        g.beginPath();
        g.moveTo(sx - a, sy - a); g.lineTo(sx + a, sy + a);
        g.moveTo(sx + a, sy - a); g.lineTo(sx - a, sy + a);
        g.lineWidth = 4 * dpr;
        g.strokeStyle = 'rgba(8,11,16,0.85)';   // dark outline pass…
        g.stroke();
        g.lineWidth = 1.8 * dpr;
        g.strokeStyle = '#8fd0ff';              // …then the icon over it
        g.stroke();
        g.beginPath();
        g.arc(sx, sy, 2.4 * dpr, 0, TAU);
        g.fillStyle = '#8fd0ff';
        g.fill();
        g.globalAlpha = 1;
      }
    }

    this.poi.draw(this,g,k);
    // Draw gameplay marks under the waypoint flag.
    const marks = this.markers;
    if (marks) {
      const ms = 5.2 * dpr;
      for (let i = 0; i < marks.length; i++) {
        const m = marks[i];
        if (Object.hasOwn(placeNames,m.kind) || m.kind==='showroom' || m.kind==='clothing' ||
            m.kind==='arena' || m.kind==='club') continue;
        const sx = W / 2 + (m.x - this.cx) * k, sy = H / 2 + (m.z - this.cz) * k;
        if (sx > -20 && sx < W + 20 && sy > -20 && sy < H + 20) {
          drawMark(g, m.kind, sx, sy, ms);
          if (m.label) this._markLabel(g,m,sx+11*dpr,sy);
        }
      }
    }

    drawHall(this,g);
    // Keep the flag and our own arrow above every player marker.
    this._labelCount = 0;
    if (this._peers) this._drawPeers(g, W, H, k);
    const kuba = this.kubaPosition?.();
    if (kuba) drawWorldKuba(this,g,kuba,W,H,k);

    // the waypoint flag
    if (wp) {
      const sx = W / 2 + (wp.x - this.cx) * k, sy = H / 2 + (wp.z - this.cz) * k;
      if (sx > -30 && sx < W + 30 && sy > -30 && sy < H + 30) {
        g.lineWidth = 1.6 * dpr;
        drawWaypointPin(g, sx, sy, PIN_RADIUS * dpr);
      }
    }

    // the player: a heading arrow on a soft halo. North stays up, so the arrow
    // does the turning — rotate(−heading), the minimap's own convention.
    if (!hasP) return;
    const sx = W / 2 + (px - this.cx) * k, sy = H / 2 + (pz - this.cz) * k;
    if (sx < -30 || sx > W + 30 || sy < -30 || sy > H + 30) return;
    const a = 8 * dpr;
    g.beginPath();
    g.arc(sx, sy, a * 1.7, 0, TAU);
    g.fillStyle = 'rgba(120,180,255,0.28)';
    g.fill();
    g.save();
    g.translate(sx, sy);
    g.rotate(-(this._ph ?? 0));
    g.beginPath();
    g.moveTo(0, -a);
    g.lineTo(a * 0.72, a * 0.82);
    g.lineTo(0, a * 0.42);                   // notched tail reads as direction
    g.lineTo(-a * 0.72, a * 0.82);
    g.closePath();
    g.fillStyle = '#ffffff';
    g.fill();
    g.lineWidth = 1.4 * dpr;
    g.strokeStyle = 'rgba(16,22,30,0.9)';
    g.stroke();
    g.restore();
  }

  // At region zoom a few metres can be less than one pixel. Keep the
  // real dot and offset its clickable label, even at a shared spawn.
  _drawPeers(g, W, H, k) {
    const dpr = this._dpr, inset = PEER_INSET * dpr;
    const px = this._px, pz = this._pz;
    const selfX = W / 2 + (px - this.cx) * k, selfY = H / 2 + (pz - this.cz) * k;
    g.save();
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.font = this._pfont;
    for (const p of this._peers) {
      if (!p?.uid || !Number.isFinite(p.x) || !Number.isFinite(p.z)) continue;
      const s = this._peerScreen(p, W, H, k, inset);
      if (!s) continue;
      const {sx, sy} = s;
      const col = peerCss(p.color), selected = p.uid === this.followUid;
      const friend = friendRoom.marked(p.uid);
      const name = typeof p.name === 'string' && p.name ? p.name.slice(0, 14) : 'Hráč';
      const dist = Math.hypot(p.x - px, p.z - pz);
      const label = friendRoom.mapName(p.uid, name) + (Number.isFinite(dist)
        ? dist >= 1000 ? '  ' + (dist / 1000).toFixed(1) + ' km' : '  ' + Math.round(dist) + ' m'
        : '');
      const w = Math.min(W - 4*dpr, g.measureText(label).width + (friend ? 37 : 28)*dpr);
      const h = (friend ? 27 : 22)*dpr;
      const x = clamp(sx-w/2, 2*dpr, W-w-2*dpr);
      // Stack neighbouring labels above and below their pins. The short
      // leader keeps the exact position visible when someone moves.
      const offset = Math.hypot(sx-selfX, sy-selfY) < 25*dpr ? 38*dpr : selected ? 23*dpr : 15*dpr;
      let y;
      for (let j = 0; j <= this._labelCount * 2 + 5; j++) {
        const rise = offset + Math.floor(j/2) * (h + 3*dpr);
        y = clamp(j % 2 ? sy+rise : sy-rise-h, 2*dpr, H-h-2*dpr);
        let busy = sy > y-11*dpr && sy < y+h+11*dpr;
        if (selfX > x-12*dpr && selfX < x+w+12*dpr && selfY > y-12*dpr && selfY < y+h+12*dpr) busy = true;
        if (this.waypoint) {
          const wx = W/2 + (this.waypoint.x-this.cx)*k, wy = H/2 + (this.waypoint.z-this.cz)*k;
          if (wx > x-9*dpr && wx < x+w+9*dpr && wy > y && wy < y+h+18*dpr) busy = true;
        }
        for (let i=0; i<this._labelCount; i++) {
          const b = this._peerLabels[i];
          if (x < b.x+b.w && b.x < x+w && y < b.y+b.h+2*dpr && b.y < y+h+2*dpr) { busy=true; break; }
        }
        if (!busy) break;
      }
      const box = this._peerLabels[this._labelCount++] ??= {};
      box.x=x; box.y=y; box.w=w; box.h=h; box.uid=p.uid;
      const edge = selected ? WP_COLOR : friend ? FRIEND : '#d4e5f3';
      g.strokeStyle = edge;
      g.lineWidth = 1.4*dpr;
      g.beginPath();
      g.moveTo(sx, sy);
      g.lineTo(clamp(sx, x+8*dpr, x+w-8*dpr), y+h/2);
      g.stroke();
      g.beginPath();
      g.roundRect(x, y, w, h, 7*dpr);
      g.fillStyle = friend ? '#062d2c' : '#0a121efa';
      g.fill();
      g.lineWidth = (selected || friend ? 2 : 1)*dpr;
      g.stroke();
      if (friend) {
        friendPin(g, x+13*dpr, y+h/2, 8*dpr);
        g.fillStyle = '#f6fffa';
        g.fillText(label, x+27*dpr, y+h/2, w-31*dpr);
        friendPin(g, sx, sy, 9*dpr);
        continue;
      }
      g.fillStyle = edge;
      g.fillText(label, x+19*dpr, y+h/2, w-23*dpr);
      g.beginPath();
      g.arc(x+10*dpr, y+h/2, 4*dpr, 0, TAU);
      g.fillStyle = col;
      g.fill();
      g.beginPath();
      g.arc(sx, sy, 5*dpr, 0, TAU);
      g.fill();
      g.lineWidth = 2*dpr;
      g.strokeStyle = selected ? WP_COLOR : '#09121d';
      g.stroke();
    }
    g.restore();
  }

  // Head line: zoom and the distance to the waypoint. Both are rebuilt ONLY
  // when their rounded value changes — string building is an allocation, and
  // this runs every frame the map is open.
  _status() {
    this.updateRouteButton?.();
    const zr = Math.round(this.zoom * 10);
    let dr = -1;
    if (this.waypoint && this._px !== undefined && (this.followUid || !this.nav))
      dr = Math.round(Math.hypot(this.waypoint.x - this._px, this.waypoint.z - this._pz));
    const pn = this._peers ? this._peers.length : 0;
    // The chase is part of the memo key, or picking a friend to follow would
    // leave the head line advertising the previous destination until the
    // distance happened to tick over.
    const fk = (this.followUid ? this.followUid + '|' + this.followName : '')
      + '|' + this._away + '|' + this._missing;
    if (zr === this._zr && dr === this._dr && pn === this._pr && fk === this._fk) return;
    this._zr = zr; this._dr = dr; this._pr = pn; this._fk = fk;
    // A multiplier stopped being a readable number the moment the ceiling
    // became "140 m across": "612×" says nothing, "1.2 km napříč" is the same
    // fact in the unit the player is actually driving in.
    const vw = this.k0 * this.zoom ? this.cv.width / (this.k0 * this.zoom) : 0;
    let txt = this.bs > 0
      ? (vw >= 1000 ? (vw / 1000).toFixed(1).replace('.',',') + ' km' : Math.round(vw) + ' m') + ' napříč'
      : 'vykresluji mapu…';
    if (this.zoom <= ZOOM_MIN) txt += ' · celý region';
    else if (this.zoom >= this._zoomMax()) txt += ' · největší přiblížení';
    if (dr >= 0) {
      const m = dr;
      // While chasing, the destination has a name — "cíl 2.4 km" says nothing
      // about the fact that the 2.4 km is walking away from you.
      txt += ' · ' + (this.followUid ? 'sleduješ · ' + (this.followName || 'hráč') + ' ' : 'cíl ')
        + (m >= 1000 ? (m / 1000).toFixed(1) + ' km' : m + ' m');
    }
    if (this.detailTiles?.pending) txt += ' · načítám ulice…';
    else if (this.detailTiles?.failed) txt += ' · část mapy se nepodařilo načíst';
    if (this.atlas && this.layers.landscape && Math.max(this.cv.width,this.cv.height) / (this.k0*this.zoom) * OFF_PAD > 18500) txt += ' · pro plodiny přibliž mapu';
    // the head count belongs on the map itself: this is where a player looks
    // to find out where everyone is, so it is also where "everyone" is counted
    if (pn > 0) txt += ' · ' + czPlayers(pn) + ' na mapě';
    if (this._away) txt += ' · v jiném regionu ' + this._away;
    if (this._missing) txt += ' · čekám na polohu (' + this._missing + ')';
    this.stat.textContent = txt;
  }
}

const EMPTY_DASH = [];   // setLineDash([]) every frame would allocate; this does not

// Segment A→B clipped to a world rectangle (Liang–Barsky), as the parameter
// range that survives. The answer goes into a module-level scratch because
// this runs once per straight run of every named road in the window and a
// returned {t0,t1} would be an allocation per call.
const _clip = { t0: 0, t1: 0 };
function clipRect(ax, az, bx, bz, x0, z0, x1, z1) {
  let t0 = 0, t1 = 1;
  const dx = bx - ax, dz = bz - az;
  for (let e = 0; e < 4; e++) {
    // p = the outward rate along this edge's normal, q = how far inside we start
    const p = e === 0 ? -dx : e === 1 ? dx : e === 2 ? -dz : dz;
    const q = e === 0 ? ax - x0 : e === 1 ? x1 - ax : e === 2 ? az - z0 : z1 - az;
    if (p === 0) { if (q < 0) return false; continue; }   // parallel and outside
    const r = q / p;
    if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; }
    else { if (r < t0) return false; if (r < t1) t1 = r; }
  }
  if (t1 <= t0) return false;
  _clip.t0 = t0; _clip.t1 = t1;
  return true;
}

// Signed area of a ring (shoelace). Only its SIGN is used — to force a
// consistent winding before batched nonzero fills.
function ringArea(r) {
  let a = 0;
  for (let i = 0, n = r.length; i < n; i++) {
    const p = r[i], q = r[(i + 1) % n];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a;
}
