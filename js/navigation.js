import { mapResource } from './mapcodec.js';
// ---- Navigation: "how do I get there", on the real road graph (v7) ----
// The world already knows which ways a car may drive (`d === 1`) and how fast
// (`v` km/h), and traffic.js already turns that into a junction graph. This
// module finds a route over those ways to a pin on the world map.
// The initial split shares traffic.js's 10 cm node key. Navigation also
// restores junctions lost to simplification or staggered tile arrivals.
//
// Three things make this affordable on a world that reaches Prague:
//
//   · The graph GROWS. city.onTileLoaded hands us one 4.8 km tile's roads at
//     a time and we ingest only those — nothing is ever rebuilt from scratch,
//     and a way stamped `_ng` can never be ingested twice. A tile geo.js
//     deep-evicts takes its part of the graph back (releaseTile, see
//     geo.js RELEASE_GRAPHS) and hands the same ways over again on return.
//   · A* runs on an ADMISSIBLE heuristic and stops the instant optimality is
//     proven, with a hard cap on expansions so a hopeless search cannot eat a
//     frame. See _search for why straight-line ÷ fastest-edge-speed can never
//     overestimate.
//   · Start and destination snap to the nearest EDGE and the partial segments
//     are spliced onto the node path. Snapping to the nearest NODE instead is
//     the classic GPS bug where your route begins at a junction 200 m behind
//     the car and the line points backwards down the street you just left.
//
// Unreachable is not an error. A village whose lane has not streamed in yet,
// or a pin on the far side of a river with no mapped bridge, still gets the
// best reachable approach, weighted by driving time and distance to the pin.

import { distPointToSegment } from './geo.js';
import { CoarseRoutes } from './coarseroute.js';
import { waterTest, controlled, onRoad } from './navigation-access.js';
import { RoadTiles } from './navigation-tiles.js';
import { exitJointAt } from './mwhud.js';

// ---- graph keying: MUST agree with traffic.js ----------------------------
// 10 cm snapping welds shared OSM nodes without gluing near-misses, and it is
// what stitches tiles. A whole way belongs to the tile of its first point.
const keyOf = (x, z) => x.toFixed(1) + ',' + z.toFixed(1);
// A bridge meets its approaches at the ends. A vertex half way across
// the deck cannot turn a road below it into an exit.
function usageKey(r, i) {
  const k = keyOf(...r.p[i]);
  return i && i < r.p.length - 1 && (r.br || r.l) ? k + '/' + (r.l ?? 1) : k;
}

// A deliberate COPY of traffic.js's Czech speed defaults (that file exports
// neither the table nor the helper, and importing it here would drag THREE and
// the audio graph into a pure-data module). Two sources of truth is a real
// cost, accepted for one reason: the router must prefer the roads the AI cars
// actually drive fast on, and traffic's table is what defines that.
const SPEED_DFLT = {
  motorway: 110, trunk: 110, tertiary: 70,
  residential: 50, unclassified: 50, living_street: 20, service: 30,
  motorway_link: 60, trunk_link: 60, primary_link: 60, secondary_link: 60, tertiary_link: 60,
};
const BUILT_UP_R = 1800;      // m from the origin ≈ the edge of Pardubice proper
function defaultV(t, x, z) {
  if (t === 'primary' || t === 'secondary')
    return Math.sqrt(x * x + z * z) > BUILT_UP_R ? 90 : (t === 'primary' ? 50 : 70);
  return SPEED_DFLT[t] ?? 50;
}

// ---- tunables ------------------------------------------------------------
const GRID = 128;             // snap-bucket size (m). Bigger than traffic's 64 on
                              // purpose: a pin dropped in a field is kilometres from
                              // the nearest road and the ring search below walks
                              // cells, so fewer, fatter cells means fewer rings.
const MAX_RING = 12;          // avoid snapping to another village kilometres away
const MAX_EXPAND = 40000;     // double for trips with additional road tiles
const OFF_ROUTE = 35;         // m off the line before we admit the driver left it
const REROUTE_DT = 1;         // s — a route is expensive and a driver weaving in a
                              // lane is not lost
const PARTIAL_RETRY = 6;      // s — a route that ended short is retried as tiles
                              // stream in, because the missing road may have landed
const PARTIAL_MAX = 30;       // …but a genuinely unreachable pin would then pay for
                              // a capped 40 k-node search every 6 s forever, so the
                              // interval doubles up to here and only resets when the
                              // graph actually GREW (new roads are new information)
const CAND_K = 16;            // include nearby streets beyond a cluster of short driveways
const CAND_BAND = 120;        // …all within this much of the nearest one
const ACCESS_V = 2;           // m/s, prefer the nearby entrance over a long walk
const TURN_BACK = 60;         // seconds of preference for continuing at speed
// ---- the ETA ------------------------------------------------------------
// The router already costs every edge in SECONDS (len/speed), so the arrival
// time is not a second model of the world — it is the same number the search
// minimised, carried through to the polyline and read off at the driver's
// position. Two corrections turn free-flow seconds into an honest estimate:
//
//   TIME_K   nobody drives a route at the speed limit end to end. Junctions,
//            give-ways, the slow crawl out of a housing estate and the
//            accelerating back up to 90 all cost time the edge costs do not
//            model. 1.25 is the factor that made a measured Pardubice→Sezemice
//            run land within a minute; it is a fudge, and it is labelled one.
//   GAP_V    a PARTIAL route stops short and remainingM already adds the
//            straight line to the pin. That last stretch has no road to take a
//            speed from, so it is charged at a slow one — it is usually a field
//            track or an unstreamed lane, never a motorway.
const TIME_K = 1.25;
const GAP_V = 11;             // m/s ≈ 40 km/h for the unmapped tail
const MIN_V = 2.8;            // m/s floor, so a broken speed cannot divide by ~0
// Tracking by nearest point cannot tell the two passes apart when a route
// drives the same tarmac twice, and getting it wrong is not cosmetic here: the
// matched arclength is what "how far is left" and "how long until we arrive"
// are both read from, so a jump to the other pass moves the ETA by the length
// of the loop. navline.js carries the same fix and the same numbers — the two
// walk the same polyline and must not disagree about where the car is on it.
const CONT_K = 0.05;          // metres of penalty per metre of discontinuity
const CONT_MAX = 600;         // …counted no further than this

// ---- welding the roundabouts back together --------------------------------
// keyOf welds at 10 cm, which is right for shared OSM nodes. The data has a
// systematic SUB-METRE defect it cannot cope with: measured over the whole
// region, 7 858 nodes are directionally dead — 3 879 that nothing leads into,
// 3 979 that lead nowhere — and 6 840 of them (87 %) have another road within
// ONE metre. They are the exit slip roads of oneway roundabouts, laid down a
// metre or two off the ring they leave, while the entry slips land exactly on
// it. 175 of the region's 613 oneway roundabouts therefore had entries and no
// exit at all: you could drive in and never out.
//
// That is the "navigation doesn't work through roundabouts" bug, and it is
// also the twenty-minute ETA. Routing 87 m across one such roundabout produced
// a 14 993 m route — the router faithfully going the only way the graph left
// open — and it collapsed to a minute the moment the car reached the ring and
// re-snapped past it.
//
// 2 m is chosen from that measurement. The gaps are overwhelmingly sub-metre —
// 6 840 of the 7 858 sit within one metre — but the roundabout in the bug
// report had its four exits at 1.08, 1.52, 1.60 and 1.75 m, so a one-metre
// reach would have mended it by luck rather than by rule. Widening to 2 m
// costs almost nothing (6 854 nodes instead of 6 840) and still cannot touch a
// genuinely separate road, since parallel carriageways are metres apart.
// A two-way T junction has a tighter bound: processRoads simplifies at 0.5 m.
//
// This is the one place navigation's graph DIVERGES from traffic.js's, against
// the rule at the top of this file. Deliberate, and in the safe direction: the
// AI cars merely decline to use an exit the player can plainly drive.
const WELD_R = 2.0;           // m — how far a dead end may reach for a road
const WELD_MIN = 0.6;         // …and how short a split piece may be before we
                              // link to the road's own end instead of cutting it

const TURN_MIN = 0.38;        // rad (~22°) — below this a junction is "carrying on"
const TURN_PASSED = 2;        // m past a junction before it stops being "next"
const MIN_VMAX = 8;           // m/s floor for the heuristic on an empty graph

// ---- shared scratch: the update path never allocates ----------------------
const _cp = { x: 0, z: 0, t: 0 };            // distPointToSegment output
const _pa = { x: 0, z: 0, i: 0 }, _pb = { x: 0, z: 0, i: 0 };
const _chain = [];                            // reconstructed edge list
// A car in a field can have several plausible ways onto the network.
const mkCand = () => ({ seg: null, s: 0, x: 0, z: 0, d: 0 });
const _poolA = Array.from({ length: CAND_K * 4 }, mkCand);
const _poolB = Array.from({ length: CAND_K * 4 }, mkCand);

// direction of travel along a directed edge. A reversed edge walks its
// segment's geometry backwards, so its first tangent is the segment's LAST
// one, negated — storing both directions' tangents would double the memory
// for arithmetic this cheap.
const firstDX = (e) => (e.rev ? -e.seg.ldx : e.seg.fdx);
const firstDZ = (e) => (e.rev ? -e.seg.ldz : e.seg.fdz);
const lastDX = (e) => (e.rev ? -e.seg.fdx : e.seg.ldx);
const lastDZ = (e) => (e.rev ? -e.seg.fdz : e.seg.ldz);

// ---- binary heap over (f, node), on typed arrays -------------------------
// A Map/array-of-objects priority queue would allocate one wrapper per push,
// and a cross-region search pushes six figures of them. This one allocates
// only when it outgrows itself, which happens twice in a session.
class Heap {
  constructor(cap = 4096) {
    this.k = new Float64Array(cap);
    this.v = new Int32Array(cap);
    this.n = 0;
  }
  clear() { this.n = 0; }
  push(key, val) {
    if (this.n === this.k.length) {
      const k = new Float64Array(this.n * 2), v = new Int32Array(this.n * 2);
      k.set(this.k); v.set(this.v); this.k = k; this.v = v;
    }
    const k = this.k, v = this.v;
    let i = this.n++;
    while (i > 0) {                              // sift up through the hole
      const p = (i - 1) >> 1;
      if (k[p] <= key) break;
      k[i] = k[p]; v[i] = v[p]; i = p;
    }
    k[i] = key; v[i] = val;
  }
  pop() {
    const k = this.k, v = this.v, out = v[0], n = --this.n;
    if (n > 0) {
      const key = k[n], val = v[n];
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= n) break;
        if (c + 1 < n && k[c + 1] < k[c]) c++;
        if (k[c] >= key) break;
        k[i] = k[c]; v[i] = v[c]; i = c;
      }
      k[i] = key; v[i] = val;
    }
    return out;
  }
}

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

export class Navigation {
  constructor(city, opts = {}) {
    this.city = city;

    // ---- public contract ----
    this.route = null;          // [[x,z]…] world polyline, or null
    this.remainingM = null;     // metres left ALONG THE ROAD, or null
    this.etaS = null;           // seconds left at the modelled speeds, or null
    this.nextTurn = null;       // { dist, dir, street } | null — one reused object
    this.destination = null;    // {x,z} | null
    this.partial = false;       // true when the route stops short of the pin
    this.offRoute = 0;          // m from the player to the line (0 with no route)
    this.routeOff = null;       // per route point: m from the centreline to the
                                // driven half (laneHalf), for js/navline.js
    // diagnostics, not contract. `edges` counts SEGMENTS — split way pieces —
    // of which a two-way street is one, walked in either direction.
    this.stats = { nodes: 0, edges: 0, expanded: 0, ms: 0, partial: false, capped: false };

    // ---- the graph ----
    this.nodes = [];            // { x, z, out: [] } — the ARRAY INDEX is the node id,
                                // which is what lets the A* state live in typed arrays
    this._nodeIx = new Map();   // keyOf(x,z) → index
    this._indeg = [];           // in-degree per node, kept live by _addSeg — the
                                // weld pass needs "nothing leads here" in O(1)
    this._touched = new Set();  // nodes this ingest batch created or joined
    this._ukeys = new WeakMap(); // way → the usage keys it counted (releaseTile)
    this._usage = new Map();    // keyOf → { n, last }: PERSISTENT, so a side street
                                // arriving three tiles later still turns an existing
                                // way's interior point into a junction
    this._segs = [];            // undirected geometry, one per split way piece
    this._grid = new Map();     // GRID cell key → seg[] (snapping only)
    this._vmax = MIN_VMAX;      // fastest edge speed seen — the heuristic's divisor
    this._sv = 0;               // snap visit stamp (a seg spans several grid cells)

    // ---- A* scratch, sized with the graph rather than per search ----
    this._gen = 0;              // search generation: makes "unvisited" free to test
    this._cap = 0;
    this._g = null; this._stamp = null; this._closed = null;
    this._cameE = null; this._cameN = null;
    this._heap = new Heap();

    // ---- route tracking ----
    this._cum = null;           // arclength at every route point
    this._cumT = null;          // …and the free-flow seconds to reach it
    this._gapT = 0;             // seconds charged for a partial route's tail
    this._i = 0; this._s = 0;   // current segment index + arclength along the route
    this._joints = [];          // turn markers { s, dir, street }
    this._ji = 0;               // cursor into them
    this._gap = 0;              // straight-line from a partial route's end to the pin
    this._since = 1e9;          // s since the last search (gates the re-route rate)
    this._retryIn = PARTIAL_RETRY;  // …and the current partial-route backoff
    this._bd = 0; this._bi = 0; this._bs = 0;  // _scan results, kept off the stack
    this._bscore = 0;
    this._turn = { dist: 0, dir: 'straight', street: null, exit: null };

    // ---- beyond the streamed roads (js/coarseroute.js) ----
    // On tiled maps the overview is only a hint for choosing road files.
    this._tiles = city.tileAt && city.tile ? new RoadTiles(this) : null;
    this._overview = opts.overview ?? null;
    this.coarse = null;
    this.coarseFrom = -1;
    this._coarseP = null;

    // The opening needs the street labels, but has no destination. Keep
    // original batch intact while it is indexed in slices after the film.
    // Finish it before any search, tile change or subsequent weld.
    if (opts.deferGraph) this._initialGraph = this._growSteps(city.roads?.slice() ?? [], true, 31);
    else this._growGraph(city.roads ?? []);
    city.onTileLoaded?.((t) => {
      this._ensureGraph();
      if (!this._tiles) return this._growGraph(t.roads ?? []);
      const steps = this._tiles.replace(city.tileAt(t.tx, t.tz), t.roads ?? []);
      if (city.indexSliceMs < Infinity) return steps;
      for (const _ of steps);
    });
    city.onTileReleased?.((t) => this.releaseSteps(t));   // (geo.js runs the steps, a slice a frame)
  }

  // ======================= graph construction ==============================

  warmGraph(budgetMs = 1) {
    if (!this._initialGraph) return;
    const until = now() + budgetMs;
    do {
      if (this._initialGraph.next().done) {
        this._initialGraph = null;
        return;
      }
    } while (now() < until);
  }

  _ensureGraph() {
    if (!this._initialGraph) return;
    for (const _ of this._initialGraph);
    this._initialGraph = null;
  }

  // One tile's roads. Mirrors traffic.js: count how many DISTINCT drivable ways
  // touch each snapped point, then split every way at its ends and at any
  // interior point ≥2 ways share. Revisit existing segments in the same
  // cells when the other arm arrives later, in either tile order.
  _growGraph(roads) { for (const _ of this._growSteps(roads)); }

  *_growSteps(roads, notify = true, sliceMask = 255) {
    const fresh = [];
    const first = this._segs.length;
    let step = 0;
    for (const r of roads ?? []) {
      if ((++step & sliceMask) === 0) yield;
      if (r.d !== 1 || !r.p || r.p.length < 2 || r._ng) continue;
      r._ng = 1;                                 // traffic.js owns `_tg`; this is ours
      fresh.push(r);
      const mine = [];                           // the counts this way adds (releaseTile)
      for (let i = 0; i < r.p.length; i++) {
        const k = usageKey(r, i);
        const u = this._usage.get(k);
        // a point may repeat inside one way (loops) — comparing the last way
        // keeps that from inflating the count into a phantom junction
        if (!u) { this._usage.set(k, { n: 1, last: r }); mine.push(k); }
        else if (u.last !== r) { u.n++; u.last = r; mine.push(k); }
      }
      this._ukeys.set(r, mine);
    }
    for (const r of fresh) {
      if ((++step & sliceMask) === 0) yield;
      const p = r.p;
      let start = 0;
      for (let i = 1; i < p.length; i++) {
        if (i === p.length - 1 || this._usage.get(usageKey(r, i)).n >= 2) {
          this._addSeg(r, p.slice(start, i + 1));
          start = i;
        }
      }
    }
    if (first) {
      const cells = new Set();
      for (let i = first; i < this._segs.length; i++) {
        for (const k of this._segs[i]._gks) cells.add(k);
      }
      for (const k of cells) for (const seg of this._grid.get(k)) {
        if (seg.dead) continue;
        this._touched.add(seg.f.a);
        this._touched.add(seg.f.b);
      }
    }
    // …then mend the dead ends this batch left (see WELD_R). After the split
    // loop, never during it: a junction both of whose ways are in THIS batch is
    // only complete once both have been laid down.
    yield* (this._weldBatch() ?? []);
    this.stats.nodes = this.nodes.length;
    this.stats.edges = this._segs.length;
    // a tile that carried drivable ways is the only reason a partial route
    // might complete this time, so it — and nothing else — resets the backoff
    if (fresh.length) {
      this._retryIn = PARTIAL_RETRY;
      if (notify && this.destination) this._changed = true;
    }
  }

  _nodeAt(x, z) {
    const k = keyOf(x, z);
    let i = this._nodeIx.get(k);
    if (i === undefined) {
      // a slot a released tile gave back first (releaseTile), so the A*
      // arrays stay the size of what is resident rather than of the tour
      if (this._free?.length) {
        i = this._free.pop();
        this.nodes[i] = { x, z, out: [] };
        this._indeg[i] = 0;
      } else {
        i = this.nodes.length;
        this.nodes.push({ x, z, out: [] });
        this._indeg.push(0);
      }
      this._nodeIx.set(k, i);
    }
    this._touched.add(i);
    return i;
  }

  // One split way piece → one geometry record + one or two DIRECTED edges.
  // The reverse direction shares the geometry (no mirrored point array): rev
  // edges read `pts` backwards, which is what firstDX/lastDX above encode.
  _addSeg(road, pts) {
    const n = pts.length;
    const cum = new Float32Array(n);
    for (let i = 1; i < n; i++) {
      const dx = pts[i][0] - pts[i - 1][0], dz = pts[i][1] - pts[i - 1][1];
      cum[i] = cum[i - 1] + Math.sqrt(dx * dx + dz * dz);
    }
    const len = cum[n - 1];
    if (len < 0.5) return;                       // degenerate / duplicate points
    // km/h → m/s, with traffic.js's own corrections for the two class defaults
    // build-city.mjs stamps wrong (Czech law is 50 in a built-up area).
    const mid = pts[n >> 1];
    let kmh = road.v || defaultV(road.t, mid[0], mid[1]);
    if (road.t === 'residential' && kmh === 30) kmh = 50;
    else if (road.t === 'unclassified' && kmh === 40) kmh = 50;
    const speed = kmh / 3.6;
    const Lf = cum[1] || 1, Ll = (cum[n - 1] - cum[n - 2]) || 1;
    const seg = {
      pts, cum, len, speed, road, name: road.n ?? null,
      fdx: (pts[1][0] - pts[0][0]) / Lf, fdz: (pts[1][1] - pts[0][1]) / Lf,
      ldx: (pts[n - 1][0] - pts[n - 2][0]) / Ll, ldz: (pts[n - 1][1] - pts[n - 2][1]) / Ll,
      f: null, r: null, _v: 0,
    };
    const a = this._nodeAt(pts[0][0], pts[0][1]);
    const b = this._nodeAt(pts[n - 1][0], pts[n - 1][1]);
    const cost = len / speed;
    seg.f = { seg, rev: 0, a, b, cost };
    this.nodes[a].out.push(seg.f);
    this._indeg[b]++;
    // a oneway never grows a reverse twin — exactly as traffic.js decides it,
    // so the router can never send the player up a street the AI refuses
    if (!road.ow) {
      seg.r = { seg, rev: 1, a: b, b: a, cost };
      this.nodes[b].out.push(seg.r);
      this._indeg[a]++;
    } else this.nodes[b].incoming = seg.f;
    this._segs.push(seg);
    this._gridAdd(seg);
    if (speed > this._vmax) this._vmax = speed;
    return seg;
  }

  // ---- topology repair: see WELD_R ----------------------------------------

  // Include two-way termini and newly shared vertices on an older way.
  // Run after the batch is built, so a junction completed by two ways in the
  // SAME batch is never mistaken for a dead end.
  *_weldBatch() {
    const todo = [];
    for (const i of this._touched) {
      const out = this.nodes[i].out.length, inn = this._indeg[i];
      if (out === 0 || inn === 0 || (out === 1 && inn === 1 && this.nodes[i].out[0].seg.r)
        || this._usage.get(keyOf(this.nodes[i].x, this.nodes[i].z))?.n > 1) todo.push(i);
    }
    this._touched.clear();
    let step = 0;
    for (const i of todo) {
      if ((++step & 63) === 0) yield;
      this._weldNode(i);
    }
    this._touched.clear();
  }

  // Attach one dead end to the road it is a hair away from. The road is CUT at
  // the dead end's own position and the two halves rejoin there, so the dead
  // end becomes a real junction of that road and inherits its direction rules —
  // which is what lets an exit slip be reached from the ring it leaves.
  _weldNode(i) {
    const n = this.nodes[i], x = n.x, z = n.z;
    const arm = n.out[0] ?? n.incoming;
    if (!arm || arm.seg.dead) return false;
    const slip = !n.out.length || !this._indeg[i];
    const tee = n.out.length === 1 && this._indeg[i] === 1 && arm.seg.r;
    const road = arm.seg.road;
    let best = null, bd = slip ? WELD_R : tee ? .501 : .001, bm = 0, bt = 0;
    const pad = GRID / 4 + bd; // nearest sample placed by _gridAdd
    for (let gx = Math.floor((x - pad) / GRID); gx <= Math.floor((x + pad) / GRID); gx++) {
      for (let gz = Math.floor((z - pad) / GRID); gz <= Math.floor((z + pad) / GRID); gz++) {
        for (const seg of this._grid.get(gx + ',' + gz) ?? []) {
          if (seg.dead) continue;
          // a segment already ending here needs no welding, and a segment of
          // the dead end's OWN road is the road itself doubling back
          if (seg.f.a === i || seg.f.b === i || seg.road === road) continue;
          if (!!road.br !== !!seg.road.br || (road.l ?? 0) !== (seg.road.l ?? 0)) continue;
          const pts = seg.pts;
          for (let m = 0; m < pts.length - 1; m++) {
            if (x + bd < Math.min(pts[m][0], pts[m + 1][0]) || x - bd > Math.max(pts[m][0], pts[m + 1][0])
              || z + bd < Math.min(pts[m][1], pts[m + 1][1]) || z - bd > Math.max(pts[m][1], pts[m + 1][1])) continue;
            const d = distPointToSegment(x, z, pts[m][0], pts[m][1], pts[m + 1][0], pts[m + 1][1], _cp);
            if (d >= bd) continue;
            if (!slip) {
              const s = seg.cum[m] + _cp.t * (seg.cum[m + 1] - seg.cum[m]);
              if (s < WELD_MIN || seg.len - s < WELD_MIN) continue;
              // Only an actual shared vertex or a transverse end on a
              // surface road. Never merge parallel lanes or separate decks.
              if (d > .001 || (_cp.t > 0 && _cp.t < 1)) {
                if (!tee || road.br || road.l || road.t === 'motorway' || seg.road.t === 'motorway') continue;
                const dx = pts[m + 1][0] - pts[m][0], dz = pts[m + 1][1] - pts[m][1];
                if (Math.abs(dx * firstDZ(arm) - dz * firstDX(arm)) < .35 * Math.hypot(dx, dz)) continue;
              }
            }
            bd = d; best = seg; bm = m; bt = _cp.t;
          }
        }
      }
    }
    if (!best) return false;
    const sAt = best.cum[bm] + bt * (best.cum[bm + 1] - best.cum[bm]);
    // Cutting a hair off the end of a road makes a piece _addSeg would discard
    // as degenerate, and discarding it would break the very ring we are here to
    // mend. Link to that end instead.
    if (sAt < WELD_MIN || best.len - sAt < WELD_MIN) {
      const end = sAt < WELD_MIN ? best.pts[0] : best.pts[best.pts.length - 1];
      const gap = Math.hypot(end[0] - x, end[1] - z);
      if (gap < 0.5) return false;                 // same place already
      // Keep the slip's direction and release this join with its owner.
      this._addSeg(road, this._indeg[i] ? [[x, z], end] : [end, [x, z]]);
      return true;
    }
    this._splitSeg(best, bm, x, z);
    return true;
  }

  // Replace `seg` with two pieces meeting at (x,z). The old directed edges are
  // unhooked from their nodes and the geometry is marked dead so the snap grid
  // — which holds it by reference in every cell it crosses — walks past it.
  _splitSeg(seg, m, x, z) {
    const a = seg.f.a, b = seg.f.b;
    const drop = (nodeIx, edge) => {
      if (!edge) return;
      const out = this.nodes[nodeIx].out;
      const k = out.indexOf(edge);
      if (k >= 0) out.splice(k, 1);
    };
    drop(a, seg.f); this._indeg[b]--;
    if (seg.r) { drop(b, seg.r); this._indeg[a]--; }
    seg.dead = 1;
    const head = seg.pts.slice(0, m + 1), tail = seg.pts.slice(m + 1);
    if (head.at(-1)[0] !== x || head.at(-1)[1] !== z) head.push([x, z]);
    if (tail[0][0] !== x || tail[0][1] !== z) tail.unshift([x, z]);
    this._addSeg(seg.road, head);
    this._addSeg(seg.road, tail);
  }

  // A segment occupies every grid cell its polyline passes through, not just
  // its endpoints' — half-cell steps along each piece cannot skip a cell.
  _gridAdd(seg) {
    const pts = seg.pts, g = this._grid;
    let lastK = null;
    for (let i = 0; i < pts.length - 1; i++) {
      const ax = pts[i][0], az = pts[i][1], bx = pts[i + 1][0], bz = pts[i + 1][1];
      const L = Math.sqrt((bx - ax) * (bx - ax) + (bz - az) * (bz - az));
      const steps = Math.max(1, Math.ceil(L / (GRID / 2)));
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const k = Math.floor((ax + (bx - ax) * t) / GRID) + ','
          + Math.floor((az + (bz - az) * t) / GRID);
        if (k === lastK) continue;               // consecutive samples repeat a lot
        lastK = k;
        let a = g.get(k);
        if (!a) g.set(k, a = []);
        if (a[a.length - 1] !== seg && !a.includes(seg)) { a.push(seg); (seg._gks ??= []).push(k); }
      }
    }
  }

  // ======================= snapping ========================================

  // The k nearest SEGMENTS to (x,z), as an expanding ring walk over the grid.
  // A cell at Chebyshev ring r is at least (r−1)·GRID away, so once everything
  // that could still qualify is closer than that, the remaining rings cannot
  // beat it — which is what makes "the pin is 3 km from any road" cost rings
  // rather than a scan of every road in the region.
  //
  // Why k > 1 for the destination, measured on the real data: the nearest road
  // to a pin dropped near a block of flats is very often the COURTYARD service
  // lane, which reaches the street network through a gate the data does not
  // call drivable. Snapping to it alone turns a one-kilometre trip into a
  // "destination unreachable" partial. Handing the search half a dozen nearby
  // candidates lets it pick the one you can actually drive to — which is what
  // a real satnav does when it says "nearest road access".
  _snapMany(x, z, k, pool, band = CAND_BAND) {
    const g = this._grid;
    const cx = Math.floor(x / GRID), cz = Math.floor(z / GRID);
    const stamp = ++this._sv;
    let n = 0, worst = GRID * MAX_RING;
    let blocked;
    const accessible = (seg, d, px, pz) => {
      if (onRoad(seg.road, d)) return true;
      if (seg.road.br || controlled(seg.road)) return false;
      blocked ??= waterTest(this.city, this._tiles?.extra, x, z, worst);
      return !blocked(px - x, pz - z);
    };
    const consider = (seg, d, px, pz, s, m) => {
      // Insertion sort into the pooled top-k.
      if (n === k && d >= pool[k - 1].d) return;
      let i = n < k ? n++ : k - 1;
      while (i > 0 && pool[i - 1].d > d) {
        const p = pool[i], q = pool[i - 1];       // swap the RECORDS, not fields
        pool[i] = q; pool[i - 1] = p; i--;
      }
      const c = pool[i];
      c.seg = seg; c.d = d; c.x = px; c.z = pz; c.s = s; c.m = m;
    };
    for (let ring = 0; ring <= MAX_RING; ring++) {
      // stop only once the whole candidate BAND is proven covered, not merely
      // the nearest hit — otherwise a candidate one ring out could be missed
      if (n && worst <= (ring - 1) * GRID) break;
      for (let i = -ring; i <= ring; i++) {
        // only the PERIMETER of the ring is new — the interior was walked
        // already — so the two edge columns are the only j's worth visiting
        // unless this row is itself an edge row
        const edgeRow = (i === -ring || i === ring);
        for (let j = -ring; j <= ring; j += (edgeRow ? 1 : 2 * ring || 1)) {
          const cell = g.get((cx + i) + ',' + (cz + j));
          if (!cell) continue;
          for (const seg of cell) {
            if (seg._v === stamp || seg.dead) continue;  // a seg spans several cells
            seg._v = stamp;
            const pts = seg.pts;
            let bd = worst, bx = 0, bz = 0, bs = 0, bm = -1;
            for (let m = 0; m < pts.length - 1; m++) {
              const d = distPointToSegment(x, z, pts[m][0], pts[m][1],
                pts[m + 1][0], pts[m + 1][1], _cp);
              if (d >= bd) continue;
              if (!accessible(seg, d, _cp.x, _cp.z)) {
                // A river can obscure the foot of the perpendicular while
                // an end of this same length of road is on our bank.
                for (let j = m; j <= m + 1; j++) {
                  const [u, v] = pts[j], gap = Math.hypot(u - x, v - z);
                  if (gap < bd && accessible(seg, gap, u, v)) {
                    bd = gap; bx = u; bz = v; bm = m; bs = seg.cum[j];
                  }
                }
                continue;
              }
              bd = d; bx = _cp.x; bz = _cp.z; bm = m;
              bs = seg.cum[m] + _cp.t * (seg.cum[m + 1] - seg.cum[m]);
            }
            if (bm >= 0) consider(seg, bd, bx, bz, bs, bm);
          }
        }
      }
      if (n) worst = Math.min(worst, pool[0].d + band, n === k ? pool[k - 1].d : Infinity);
    }
    // On the road, keep the actual carriageway, including at a pin on a
    // one-way street. Equal projections at a junction can use either arm.
    if (n && onRoad(pool[0].seg.road, pool[0].d)) {
      while (n > 1 && pool[n - 1].d > pool[0].d + .1) n--;
    }
    while (n > 1 && pool[n - 1].d > pool[0].d + band) n--;
    return n;
  }

  // ======================= A* ==============================================

  _ensureCap(n) {
    if (n <= this._cap) return;
    let cap = Math.max(1024, this._cap || 1024);
    while (cap < n) cap *= 2;
    this._cap = cap;
    this._g = new Float64Array(cap);
    this._stamp = new Int32Array(cap);
    this._closed = new Uint8Array(cap);
    this._cameN = new Int32Array(cap);
    this._cameE = new Array(cap);
    this._gen = 0;                               // fresh arrays start unstamped
  }

  // The heuristic. h(n) = straight-line(n → the PIN) ÷ the FASTEST edge speed
  // anywhere in the graph. It cannot overestimate: any real route from n is at
  // least as long as the straight line, and every metre of it is driven at some
  // speed ≤ vmax, so its time is at least dist/vmax. It is also CONSISTENT
  // (edge cost len/speed ≥ len/vmax ≥ |h(a)−h(b)|), which is why a node may be
  // closed the moment it is popped and never reopened.
  // vmax only ever GROWS as tiles stream in, and a growing divisor only makes
  // h smaller — an admissible heuristic cannot become inadmissible here.
  //
  // The one thing that WOULD break admissibility is measuring h to the pin
  // while the goal is really "arrive on a road c.d metres away from it": h
  // could then exceed the true remaining cost by c.d/vmax. So arriving on a
  // candidate is charged its own snap distance at ACCESS_V <= vmax.
  //
  // `nC === 0` is legal: a pin dropped where no road has streamed in yet has no
  // segment to arrive on. The search then has no target at all and runs purely
  // for its best-so-far — which is the whole point of aiming at (bx,bz) rather
  // than at a node id.
  _search(starts, nA, cands, nC, bx, bz, heading) {
    const nodes = this.nodes;
    this._ensureCap(nodes.length);
    const gen = ++this._gen;
    const g = this._g, stamp = this._stamp, closed = this._closed;
    const cameE = this._cameE, cameN = this._cameN;
    const heap = this._heap;
    heap.clear();
    const invV = 1 / Math.max(MIN_VMAX, this._vmax);

    // Each candidate segment, entered from either of its ends: arriving at that
    // end still owes `extra` seconds — the drive up the segment to the snap
    // point, plus the walk-off charge above. Two candidates can share an end
    // node, in which case the cheaper arrival owns it.
    const tgt = new Map();
    const addTarget = (c, e) => {
      if (!e) return;
      const sIn = e.rev ? c.seg.len - c.s : c.s;
      const extra = sIn / c.seg.speed + c.d / ACCESS_V;
      const old = tgt.get(e.a);
      if (!old || extra < old.extra) tgt.set(e.a, { edge: e, extra, cand: c });
    };
    for (let i = 0; i < nC; i++) {
      addTarget(cands[i], cands[i].seg.f);
      addTarget(cands[i], cands[i].seg.r);
    }

    let bestTotal = Infinity, goalNode = -1, goalEdge = null, goalCand = null;
    let direct = null, directCand = null;
    let bestApproach = Infinity, bestNode = -1;

    // Seed: leaving the start segment towards either of its ends, paying only
    // for the part of it still ahead of us. This is the splice that keeps the
    // route from beginning at a junction behind the car.
    const seeds = new Map();
    const seed = (A, e) => {
      if (!e) return;
      seeds.set(e, A);
      const sIn = e.rev ? A.seg.len - A.s : A.s;
      let access = A.d / ACCESS_V;
      if (Number.isFinite(heading) && onRoad(A.seg.road, A.d)) {
        const p = A.seg.pts[A.m], q = A.seg.pts[A.m + 1];
        const dx = q[0] - p[0], dz = q[1] - p[1];
        const along = (e.rev ? 1 : -1) * (dx * Math.sin(heading) + dz * Math.cos(heading));
        // Prefer continuing to the next junction after a missed turn, but
        // allow a turnaround on a two-way road if driving on is much worse.
        if (along < -.5 * Math.hypot(dx, dz)) access += TURN_BACK;
      }
      const g0 = access + (A.seg.len - sIn) / A.seg.speed;
      // DIRECT case: a candidate lies on the very segment we stand on, ahead of
      // us in this direction — no graph walk at all, and no detour out to a
      // junction and back, which is what a pure node search would produce.
      for (let i = 0; i < nC; i++) {
        const c = cands[i];
        if (c.seg !== A.seg) continue;
        const tIn = e.rev ? c.seg.len - c.s : c.s;
        if (tIn < sIn) continue;
        const cost = (tIn - sIn) / A.seg.speed + access + c.d / ACCESS_V;
        if (cost < bestTotal) { bestTotal = cost; direct = e; directCand = c; goalNode = -1; }
      }
      const n = nodes[e.b], ddx = n.x - bx, ddz = n.z - bz;
      const h = Math.sqrt(ddx * ddx + ddz * ddz) * invV;
      if (stamp[e.b] !== gen) { stamp[e.b] = gen; closed[e.b] = 0; g[e.b] = Infinity; }
      if (g0 >= g[e.b]) return;
      g[e.b] = g0; cameE[e.b] = e; cameN[e.b] = -1;
      heap.push(g0 + h, e.b);
    };
    for (let i = 0; i < nA; i++) {
      const a = starts[i];
      seed(a, a.seg.f); seed(a, a.seg.r);
    }

    const limit = this._tiles?.extra.size ? MAX_EXPAND * 2 : MAX_EXPAND;
    let pops = 0, capped = false;
    while (heap.n) {
      // OPTIMALITY STOP: nothing left in the queue can beat the best complete
      // candidate, so the answer is proven and the search ends here rather than
      // draining the whole frontier.
      if (heap.k[0] >= bestTotal || (!nC && heap.k[0] >= bestApproach)) break;
      const i = heap.pop();
      if (closed[i]) continue;                   // stale duplicate from a relax
      closed[i] = 1;
      pops++;
      const n = nodes[i], ddx = n.x - bx, ddz = n.z - bz;
      // While waiting for missing streets, do not drive many kilometres
      // around a river to get a few metres closer to the pin. Price progress
      // at half the assumed speed of the unknown remainder.
      const approach = g[i] + Math.sqrt(ddx * ddx + ddz * ddz) / (GAP_V * .5);
      if (approach < bestApproach) { bestApproach = approach; bestNode = i; }
      const t = tgt.get(i);
      if (t && g[i] + t.extra < bestTotal) {
        bestTotal = g[i] + t.extra;
        goalNode = i; goalEdge = t.edge; goalCand = t.cand; direct = null;
      }
      if (pops >= limit) { capped = true; break; }
      const gi = g[i], out = n.out;
      for (let e = 0; e < out.length; e++) {
        const ed = out[e], j = ed.b;
        if (ed.seg.dead) continue;           // (a released tile's, still being unhooked: releaseSteps)
        if (stamp[j] !== gen) { stamp[j] = gen; closed[j] = 0; g[j] = Infinity; }
        if (closed[j]) continue;
        // Do not dodge the initial turnaround cost by driving up to a
        // shape point and immediately traversing the same edge backwards.
        const reverse = cameN[i] < 0 && cameE[i].seg === ed.seg;
        const ng = gi + ed.cost + (reverse && Number.isFinite(heading) ? TURN_BACK : 0);
        if (ng >= g[j]) continue;
        g[j] = ng; cameE[j] = ed; cameN[j] = i;
        const nj = nodes[j], jx = nj.x - bx, jz = nj.z - bz;
        heap.push(ng + Math.sqrt(jx * jx + jz * jz) * invV, j);
      }
    }
    this.stats.expanded = pops;
    this.stats.capped = capped;
    return { seeds, direct, directCand, goalNode, goalEdge, goalCand, bestNode };
  }

  // ======================= route assembly ==================================

  // Append the stretch of directed edge `e` between travel-arclengths s0..s1.
  // Everything is expressed in the segment's FORWARD arclength so one walk
  // serves both directions; the endpoints are interpolated so a route can start
  // and end in the middle of a segment.
  //
  // `spd` grows in lockstep with `out`: spd[i] is the speed of the piece of
  // road the driver is on while travelling INTO point i, which is what makes
  // the arclength→time integral in reroute() a straight parallel walk. At a
  // splice the arriving edge's last point and the leaving edge's first point
  // are the same place, pushPt drops the second, and the junction point keeps
  // the ARRIVING speed — correct, because the interval that ends there was
  // driven on the old road and the next interval already carries the new one.
  _emit(out, spd, e, s0, s1) {
    const seg = e.seg, pts = seg.pts, v = seg.speed;
    const f0 = e.rev ? seg.len - s0 : s0, f1 = e.rev ? seg.len - s1 : s1;
    // the lane this piece is driven in, for the line painted on the road
    // (js/navline.js): one value per point actually pushed, so the array
    // stays aligned with `out` through pushPt's de-duplication
    const lane = laneHalf(seg.road), off = this._offB;
    fwdPoint(seg, f0, _pa); fwdPoint(seg, f1, _pb);
    if (pushPt(out, spd, _pa.x, _pa.z, v)) off?.push(lane);
    if (f1 >= f0) { for (let i = _pa.i + 1; i <= _pb.i; i++) if (pushPt(out, spd, pts[i][0], pts[i][1], v)) off?.push(lane); }
    else for (let i = _pa.i; i > _pb.i; i--) if (pushPt(out, spd, pts[i][0], pts[i][1], v)) off?.push(lane);
    if (pushPt(out, spd, _pb.x, _pb.z, v)) off?.push(lane);
  }

  // Turn instruction at a junction: the angle from the arriving tangent to the
  // departing one. Right of travel is (−dz, dx) in this frame (x east, z SOUTH),
  // so the 2D cross product dx·nz − dz·nx is positive for a right turn.
  _joint(prev, next, nodeIx) {
    const dx = lastDX(prev), dz = lastDZ(prev), nx = firstDX(next), nz = firstDZ(next);
    const crs = dx * nz - dz * nx, dot = dx * nx + dz * nz;
    const ang = Math.atan2(crs, dot);
    if (Math.abs(ang) > TURN_MIN) return crs > 0 ? 'right' : 'left';
    // Straight on is only worth SAYING at a genuine crossroads where the street
    // you continue onto has a different name — otherwise every polyline kink in
    // the data would become an instruction.
    const changed = next.seg.name && next.seg.name !== prev.seg.name;
    return (changed && this.nodes[nodeIx].out.length >= 3) ? 'straight' : null;
  }

  // Walk the came-from chain back to the seed, then lay the polyline down in
  // travel order: partial start segment, whole edges, partial end segment.
  _build(res) {
    const out = [], spd = [], joints = [];
    const off = this._offB = [];
    if (res.direct) {                            // same segment, pin straight ahead
      const e = res.direct, c = res.directCand, A = res.seeds.get(e);
      const sIn = e.rev ? A.seg.len - A.s : A.s, tIn = e.rev ? c.seg.len - c.s : c.s;
      this._emit(out, spd, e, sIn, tIn);
      return { pts: out, spd, off, joints, complete: true };
    }
    const end = res.goalNode >= 0 ? res.goalNode : res.bestNode;
    if (end < 0) return null;
    _chain.length = 0;
    for (let n = end; n >= 0;) {
      const e = this._cameE[n];
      if (!e) break;
      _chain.push(e);
      n = this._cameN[n];
    }
    _chain.reverse();
    if (!_chain.length) return null;
    const head = _chain[0], A = res.seeds.get(head);
    const sIn = head.rev ? A.seg.len - A.s : A.s;
    this._emit(out, spd, head, sIn, head.seg.len);
    for (let i = 1; i < _chain.length; i++) {
      const e = _chain[i], prev = _chain[i - 1];
      // Leaving the D11 / D35 for a slip road: say the exit, whatever the
      // angle (38 of 39 D11 diverges are under TURN_MIN, and motorways carry
      // no name, so _joint was silent at every one of them).
      // (or for another motorway carriageway: the D35 leaving the D11 at Sedlice;
      // only then is the far end asked whether the route carries straight on, as
      // a slip's first piece can end within 6 m of the carriageway: 90 E is 54 m)
      const mwLink = e.seg.road.t === 'motorway_link';
      const mw = prev.seg.road.t === 'motorway' && (mwLink
        || (e.seg.road.t === 'motorway' && this.nodes[prev.b].out.length >= 2))
        ? exitJointAt(out[out.length - 1][0], out[out.length - 1][1],
          mwLink ? null : e.rev ? e.seg.pts[0] : e.seg.pts[e.seg.pts.length - 1]) : null;
      if (mw) { joints.push({ idx: out.length - 1, dir: 'exit', street: mw.street, exit: mw.exit }); this._emit(out, spd, e, 0, e.seg.len); continue; }
      const dir = this._joint(prev, e, prev.b);
      if (dir) joints.push({ idx: out.length - 1, dir, street: e.seg.name });
      this._emit(out, spd, e, 0, e.seg.len);
    }
    const complete = res.goalNode >= 0 && res.goalEdge != null;
    if (complete) {                              // splice the tail onto the pin
      const f = res.goalEdge, c = res.goalCand, tIn = f.rev ? c.seg.len - c.s : c.s;
      const dir = this._joint(_chain[_chain.length - 1], f, f.a);
      if (dir && tIn > .5) joints.push({ idx: out.length - 1, dir, street: f.seg.name });
      this._emit(out, spd, f, 0, tIn);
    }
    return { pts: out, spd, off, joints, complete };
  }

  // ======================= public API ======================================

  // Read-only views for the painters (js/minimap.js, js/navline.js, the
  // world map): the arclength table of `route`, and where the player is on it.
  get routeCum() { return this._cum; }
  get routeS() { return this._s; }
  get routeI() { return this._i; }
  get planning() {
    return !!this.destination && (!!this._tiles?.pending ||
      (!!this._coarseP && !this.coarse && !this._coarseFailed));
  }

  setDestination(x, z) {
    this._ensureGraph();
    this.coarseFrom = -1;
    this.partial = this.stats.partial = false;
    this.destination = { x, z };
    this.route = null; this.routeOff = null; this.remainingM = null; this.etaS = null; this.nextTurn = null;
    this._since = 1e9;                           // route on the very next update
    this._retryIn = PARTIAL_RETRY;
  }

  clear() {
    this._tiles?.clear();
    this.coarseFrom = -1;
    this.destination = null;
    this.route = null; this.routeOff = null; this.remainingM = null; this.etaS = null; this.nextTurn = null;
    this.partial = false; this.offRoute = 0; this.stats.partial = false;
    this._joints.length = 0; this._cum = null; this._cumT = null;
    this._i = 0; this._s = 0; this._ji = 0;
    this._gap = 0; this._gapT = 0; this._retryIn = PARTIAL_RETRY;
  }

  // Compute a fresh route from (x,z) to the standing destination. Public so a
  // caller can force one (e.g. the moment the map's waypoint moves) without
  // waiting for the rate limiter; update() is the normal path.
  reroute(x, z, heading, keepComplete = false) {
    const retry = this._since >= PARTIAL_RETRY;
    this._since = 0;
    this._changed = false;
    this._fromX = x; this._fromZ = z;
    const dest = this.destination;
    if (!dest) return false;
    const t0 = now();
    // A missing START snap is the one thing we cannot route around — there is
    // no position in the graph to leave from (a helicopter over unstreamed
    // country). A missing DESTINATION snap is fine: aim at the raw pin.
    const tiles = this._tiles;
    const far = tiles && Math.hypot(x - dest.x, z - dest.z) > this.city.tile * 3;
    const nA = !tiles || tiles.known(x, z) ? this._snapMany(x, z, CAND_K, _poolA) : 0;
    const nB = !tiles || tiles.known(dest.x, dest.z) ? this._snapMany(dest.x, dest.z, CAND_K, _poolB) : 0;
    const solve = (a, b) => this._build(this._search(_poolA, a, _poolB, b, dest.x, dest.z, heading));
    let built = nA && solve(nA, nB);
    // A group of disconnected farm lanes or driveways can occupy the
    // whole nearest band. Never move an on-road position to another lane.
    if (nA && nB && !built?.complete) {
      const a = onRoad(_poolA[0].seg.road, _poolA[0].d) ? nA :
        this._snapMany(x, z, _poolA.length, _poolA, 1000);
      const b = onRoad(_poolB[0].seg.road, _poolB[0].d) ? nB :
        this._snapMany(dest.x, dest.z, _poolB.length, _poolB, 250);
      if (a > nA || b > nB) {
        const alternative = solve(a, b);
        if (alternative?.complete) built = alternative;
      }
    }
    if (tiles) {
      if (far && !this.coarse && this._overview && !this._coarseFailed) this._loadOverview();
      else tiles.request(x, z, dest, retry);
    }
    this.stats.ms = now() - t0;
    // A tile swap or an isolated driveway can temporarily leave no usable
    // start. Keep guiding along the known roads until a replacement connects.
    if (keepComplete && (!built?.complete || built.pts.length < 2)) return false;
    this.coarseFrom = -1;
    if (!built || built.pts.length < 2) {
      this.route = this.routeOff = this.remainingM = this.etaS = this.nextTurn = null;
      this.partial = this.stats.partial = true;
      return false;
    }
    if (!tiles && !built.complete) this._coarseTail(built, dest);
    this.route = built.pts;
    this.routeOff = built.off ?? null;
    this.partial = !built.complete;
    this.stats.partial = this.partial;
    this._retryIn = this.partial ? Math.min(PARTIAL_MAX, this._retryIn * 2) : PARTIAL_RETRY;
    // arclengths once, here — every per-frame question (how far is left, how
    // far to the turn, am I still on the line) is then a subtraction
    const n = built.pts.length;
    const cum = this._cum = new Float64Array(n);
    // …and the SAME pass in seconds, at each piece's own speed. One array more
    // makes the ETA the same kind of question as "how far is left": a
    // subtraction, not a model that has to be re-run every frame.
    const cumT = this._cumT = new Float64Array(n);
    const spd = built.spd;
    for (let i = 1; i < n; i++) {
      const dx = built.pts[i][0] - built.pts[i - 1][0], dz = built.pts[i][1] - built.pts[i - 1][1];
      const d = Math.sqrt(dx * dx + dz * dz);
      cum[i] = cum[i - 1] + d;
      cumT[i] = cumT[i - 1] + d / Math.max(MIN_V, spd[i] || 0);
    }
    this._joints.length = 0;
    for (const j of built.joints)
      this._joints.push({ s: cum[j.idx], dir: j.dir, street: j.street, exit: j.exit ?? null });
    this._ji = 0; this._i = 0; this._s = 0;
    // a partial route stops short; the straight-line remainder is added to
    // remainingM so the HUD's distance never lies about how far away the pin is
    const last = built.pts[n - 1];
    this._gap = this.partial
      ? Math.sqrt((dest.x - last[0]) ** 2 + (dest.z - last[1]) ** 2) : 0;
    this._gapT = this._gap / GAP_V;
    this._track(x, z, true);
    return true;
  }

  _loadOverview() {
    if (!this._overview || this._coarseP || typeof fetch !== 'function') return;
    this._coarseP = mapResource(this._overview)
      .then(d => CoarseRoutes.create(d?.roads ?? []))
      .then(c => { this.coarse = c; })
      .catch(() => { this._coarseFailed = true; })
      .finally(() => { this._changed = true; });
  }

  // Legacy maps with no manifest can only preview a continuation at a
  // matching road endpoint. Never jump to a nearby but unconnected road.
  _coarseTail(built, dest) {
    if (!this.coarse) return this._loadOverview();
    const last = built.pts[built.pts.length - 1];
    const far = this.coarse.route(last[0], last[1], dest.x, dest.z);
    if (!far || far.pts.length < 2) return;
    if (Math.hypot(far.pts[0][0] - last[0], far.pts[0][1] - last[1]) > .5 || far.approximate) return;
    this.coarseFrom = built.pts.length - 1;
    for (let i = 0; i < far.pts.length; i++) {
      const p = far.pts[i], q = built.pts[built.pts.length - 1];
      if (Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) < 0.5) continue;
      built.pts.push(p);
      built.spd.push(far.speeds[i] || far.speeds[1] || MIN_V);
      built.off?.push(0);                        // no lanes known out there
    }
  }

  // Called every frame. Cheap unless something actually changed: tracking is a
  // windowed scan of a handful of segments, and a search only happens when the
  // driver has genuinely left the line (or a partial route deserves a retry).
  update(dt, x, z, car, fixedRoute = false) {
    this._since += dt;
    if (!this.destination) return;
    if (this.route) this._track(x, z, false);
    // Once a fixed course is complete, streaming nearby streets need not
    // change it. Still replan after a missed turn, at most once a second.
    const keepComplete = fixedRoute && !!this.route && !this.partial;
    // Passing beside the gate can exhaust the line within the normal
    // deviation threshold. Only the race decides when the driver is done.
    const offCourse = this.offRoute > OFF_ROUTE || (keepComplete && this.remainingM === 0);
    if (keepComplete && !offCourse) return;
    if ((fixedRoute || !this._changed) && this._since < REROUTE_DT) return;
    const moved = Math.hypot(x - this._fromX, z - this._fromZ) > 5;
    const need = this._changed || (!this.route && (moved || this._since >= PARTIAL_RETRY)) ||
      (offCourse && (moved || (keepComplete && this._since >= PARTIAL_RETRY))) ||
      (this.partial && this._since >= this._retryIn);
    if (need) this.reroute(x, z, car?.speed > 3 ? car.heading : undefined, keepComplete);
  }

  // nearest point on route segments [from, to) — results land in fields, not in
  // a returned object, because this runs every frame
  _scan(x, z, from, to) {
    const r = this.route, cum = this._cum, prev = this._s;
    for (let i = from; i < to; i++) {
      const a = r[i], b = r[i + 1];
      const d = distPointToSegment(x, z, a[0], a[1], b[0], b[1], _cp);
      const s = cum[i] + _cp.t * (cum[i + 1] - cum[i]);
      const score = d + CONT_K * Math.min(Math.abs(s - prev), CONT_MAX);
      if (score >= this._bscore) continue;
      this._bscore = score; this._bd = d; this._bi = i; this._bs = s;
    }
  }

  // Where along the route are we? A window around the last answer is enough
  // for a car following the line; a full sweep is the fallback for the frame
  // after a re-route, and for a driver who teleported or short-cut across a
  // block (the windowed answer then reads as "far off route", which is exactly
  // the condition that earns a full sweep).
  _track(x, z, full) {
    const n = this.route.length;
    this._bd = Infinity; this._bscore = Infinity; this._bi = 0; this._bs = 0;
    if (full) this._approaching = Math.hypot(this.route[0][0] - x, this.route[0][1] - z) > OFF_ROUTE;
    if (this._approaching) {
      this._bd = Math.hypot(this.route[0][0] - x, this.route[0][1] - z);
      if (this._bd <= OFF_ROUTE) this._approaching = false;
    } else if (full) this._scan(x, z, 0, n - 1);
    else {
      this._scan(x, z, Math.max(0, this._i - 6), Math.min(n - 1, this._i + 80));
      if (this._bd > OFF_ROUTE) {
        this._bd = Infinity; this._bscore = Infinity;
        this._scan(x, z, 0, n - 1);
      }
    }
    this._i = this._bi; this._s = this._bs; this.offRoute = this._bd;
    this.remainingM = (this._cum[n - 1] - this._bs) + this._gap;
    // Time left: the same subtraction on the time axis. _bs landed part-way
    // along piece _bi, so the seconds already spent on that piece come from the
    // same fraction of it — the two arrays are indexed identically by
    // construction, which is the whole reason for carrying spd through _emit.
    const cum = this._cum, cumT = this._cumT;
    const i = this._bi, L = cum[i + 1] - cum[i];
    const f = L > 1e-6 ? (this._bs - cum[i]) / L : 0;
    const tAt = cumT[i] + f * (cumT[i + 1] - cumT[i]);
    this.etaS = Math.max(0, cumT[n - 1] - tAt) * TIME_K + this._gapT;
    // next instruction: the cursor walks with the driver, forwards normally and
    // backwards if they reversed, so this is O(1) amortised on a 40 km route
    const J = this._joints;
    let j = this._ji;
    while (j > 0 && J[j - 1].s > this._s + TURN_PASSED) j--;
    while (j < J.length && J[j].s <= this._s + TURN_PASSED) j++;
    this._ji = j;
    if (j < J.length) {
      this._turn.dist = J[j].s - this._s;
      this._turn.dir = J[j].dir;
      this._turn.street = J[j].street;
      this._turn.exit = J[j].exit;                // the exit number for dir 'exit' (js/mwhud.js)
      this.nextTurn = this._turn;
    } else this.nextTurn = null;
  }

  // ======================= a far tile goes ==================================
  // geo.js deep-evicted a tile and its ways leave the graph (see the header):
  // their segments out of the node lists and the snap grid, nodes nothing
  // reaches any more onto the free list, their share of the usage census.
  // The way objects stay with geo.js; clearing `_ng` lets the tile's next
  // arrival build them again. Local only (GPS), no co-op contract: a route
  // planned over the far tile simply becomes the best-so-far route until the
  // tile is back, as for any part of the region not streamed yet.
  releaseTile(t) { for (const _ of this.releaseSteps(t)); }
  // As steps (geo.js queueJob). The segments are found by a read-only scan
  // that may yield anywhere, then marked dead a few thousand a step: a search
  // running between two later steps (a reroute) walks past a dead segment
  // (_search, as the snap grid always has), so the nodes, the snap grid and
  // the census are unhooked in slices.
  *releaseSteps(t) {
    this._ensureGraph();
    const gone = new Set();
    const roads = t?.roads ?? [];
    for (let i = 0; i < roads.length; i++) {
      if (roads[i]._ng) gone.add(roads[i]);
      if ((i & 4095) === 4095) yield;
    }
    if (!gone.size) return;
    // Searches use generation stamps, so stale predecessors can keep an
    // entire trip's worth of discarded road geometry alive otherwise.
    this._cameE?.fill(null);
    _chain.length = 0;
    const drop = (arr, f) => { let k = 0; for (let i = 0; i < arr.length; i++) if (!f(arr[i])) arr[k++] = arr[i]; arr.length = k; };
    const ends = new Set();
    const dead = new Set(), keep = [];   // (the survivors, written back in one step below)
    for (let i = 0; i < this._segs.length; i++) {
      if (gone.has(this._segs[i].road)) dead.add(this._segs[i]); else keep.push(this._segs[i]);
      if ((i & 2047) === 2047) yield;
    }
    let step = 0;
    for (const seg of dead) {
      if ((++step & 2047) === 0) yield;
      if (!seg.dead) {            // a welded-away piece is unhooked already
        ends.add(seg.f.a); ends.add(seg.f.b);
        this._indeg[seg.f.b]--;
        if (seg.r) this._indeg[seg.f.a]--;
      }
      seg.dead = 1;
    }
    yield;
    if (dead.size) {
      for (let i = 0; i < keep.length; i++) this._segs[i] = keep[i];
      this._segs.length = keep.length;
    }
    keep.length = 0;
    yield;
    for (const i of ends) {
      if ((++step & 511) === 0) yield;
      const n = this.nodes[i];
      drop(n.out, (e) => dead.has(e.seg));
      if (n.incoming?.seg.dead) n.incoming = null;
      if (!n.out.length && this._indeg[i] <= 0) {
        this._nodeIx.delete(keyOf(n.x, n.z));
        this.nodes[i] = { x: n.x, z: n.z, out: [] };
        this._indeg[i] = 0;
        (this._free ??= []).push(i);
      }
    }
    // the snap cells _gridAdd filed those segments in, and no others
    yield;
    const keys = new Set();
    for (const seg of dead) for (const k of seg._gks ?? []) keys.add(k);
    for (const k of keys) {
      if ((++step & 1023) === 0) yield;
      const a = this._grid.get(k);
      if (!a) continue;
      drop(a, (seg) => dead.has(seg));
      if (!a.length) this._grid.delete(k);
    }
    for (const r of gone) {
      if ((++step & 1023) === 0) yield;
      for (const k of this._ukeys.get(r) ?? []) {
        const u = this._usage.get(k);
        if (!u) continue;
        if (--u.n <= 0) this._usage.delete(k);
        else if (u.last === r) u.last = null;
      }
      this._ukeys.delete(r);
      r._ng = 0;
    }
    this.stats.nodes = this.nodes.length - (this._free?.length ?? 0);
    this.stats.edges = this._segs.length;
  }
}

// ---- module-private geometry helpers -------------------------------------

// point at forward arclength `s` on a segment, plus the index of the piece it
// landed in (the caller needs that to know which vertices to copy verbatim)
function fwdPoint(seg, s, out) {
  const cum = seg.cum, pts = seg.pts, last = pts.length - 2;
  let i = 0;
  while (i < last && cum[i + 1] < s) i++;
  const L = (cum[i + 1] - cum[i]) || 1e-6;
  const t = Math.max(0, Math.min(1, (s - cum[i]) / L));
  out.x = pts[i][0] + (pts[i + 1][0] - pts[i][0]) * t;
  out.z = pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t;
  out.i = i;
}

// consecutive duplicates are guaranteed at every splice (the interpolated end
// of one edge IS the start of the next) and would make zero-length ribbon
// quads downstream, so they are dropped here rather than in navline
function pushPt(out, spd, x, z, v) {
  const n = out.length;
  if (n) {
    const p = out[n - 1];
    if (Math.abs(p[0] - x) < 1e-3 && Math.abs(p[1] - z) < 1e-3) return false;
  }
  out.push([x, z]);
  spd.push(v);
  return true;
}

// Distance from a way's centreline to the middle of the half you drive on:
// a quarter of its width on a two-way road, nothing on a oneway (one
// carriageway of a dual road, a slip, a roundabout) where the centreline IS
// the carriageway. Unsigned: which side is the region's (js/regions.js
// laneSide), applied by whoever paints it.
export function laneHalf(road) {
  if (!road || road.ow) return 0;
  const w = road.w > 0 ? road.w : 6;
  return Math.min(4, Math.max(1, w / 4));
}
