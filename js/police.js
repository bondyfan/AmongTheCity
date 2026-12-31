// ==========================================================================
// Police — what the patrol does once it wants you
//
// One patrol tries to arrest. Two can box and ram. Three adds tactical
// units, four brings military vehicles, five adds tanks, a gunship and a transport.
// One star is arrest only. At two and three, give the driver room to
// stop through the warning and response period. Four and five may fire
// immediately on contact.
//
// The numbers per star are js/policetune.js. The last thirty metres (follow,
// ram, PIT, pull up, block) are js/policeram.js: there a unit leaves its rail
// and drives at you as a free body, and every contact is vehicles.js's own
// car-to-car solver. The officers on foot are js/policecops.js and their
// rounds js/copfire.js: real traces that can miss, hit the car or hit you,
// through vitals.damage(), so dying to them is the ordinary death card, the
// hospital, the fee and the fine. Units are real patrol cars (traffic.js's
// livery and light bar): an ambient patrol is commandeered when one is near,
// otherwise one is called in on a road out of your sight.
//
// The sections below are the pursuit as first written (the rail chase, the
// rubber band, losing them); they still describe how a unit drives until it
// is close.
//
// ---- THE ONE MEASURED PROBLEM: THEY CANNOT CATCH YOU ----------------------
//
// A traffic car's desired speed is `edge.speed × vK` with vK drawn once per
// car from [0.72, 1.18] (traffic.js:283). On a 50 km/h street — 13.9 m/s —
// that is 10.0 to 16.4 m/s, and the car chasing you is whichever one happened
// to be nearest, so half the time it is the pensioner. The player's Octavia
// tops out at 64 m/s (vehicles.js KIND) and holds 25 m/s through town without
// trying. A patrol drawn from the schedule loses 9 m/s per second, i.e. it is
// not slow, it is not in the race.
//
// So a unit gets a RUBBER BAND: its desire is multiplied by a factor that
// grows with how far behind you it is and is capped hard.
//
//     band(d) = 1 + (BAND_MAX − 1) · clamp01((d − BAND_NEAR)/(BAND_FAR − BAND_NEAR))
//
// and the numbers are chosen so that it catches a CAR and not a Gripen:
//
//   BAND_NEAR = 40 m   Inside this the band is exactly 1 and the unit drives
//                      the street's own limit × 1.15. This is the important
//                      end: the moment a police car within shouting distance
//                      is allowed to cheat, the chase stops reading as driving
//                      and starts reading as a magnet, and the player can feel
//                      that inside one junction.
//   BAND_FAR  = 200 m  Where the band saturates. About the length of street you
//                      can see down in this city, and — see below — the number
//                      that decides where the chase settles.
//   BAND_MAX  = 2.2    On a 50 street that is 13.9 × 1.15 × 2.2 = 35 m/s
//                      (127 km/h) at full stretch. THE NUMBER THAT MATTERS IS
//                      NOT THE TOP OF THE BAND BUT WHERE IT CROSSES YOU: solve
//                      band(d)·15.99 = 25 m/s, the speed a player really can
//                      hold through a grid, and the chase settles at d ≈ 115 m
//                      — close enough to fill your mirror, far enough that they
//                      are not touching you. Above that gap they gain ~10 m/s,
//                      so 200 m of lead is clawed back in twenty seconds; below
//                      it you pull away. It was tuned here from 2.0/260 m,
//                      which put the crossing at 165 m and, measured against
//                      the grid fixture, meant a unit drafted 210 m back was
//                      still 164 m back a minute later: technically a pursuit,
//                      visibly a car that was not gaining. Every mistake — a
//                      corner taken too fast, a queue, a wrong turn — is now
//                      paid straight back.
//   COP_VMAX  = 42 m/s (151 km/h) absolute ceiling, whatever the road says.
//                      This is the "not a Gripen" clause and it is a NUMBER
//                      rather than a hope, checked against vehicles.js's own
//                      KIND table: every CAR there tops 56–72 m/s (fabia 56,
//                      octavia 64, mercedes 67, bmw 69, tesla 72), so a player
//                      who can drive can always out-run a unit in a straight
//                      line on open road. What they cannot do is out-run one in
//                      traffic, because in traffic nobody gets to use their top
//                      speed. Escaping is therefore a driving problem, which is
//                      the point. The three commercial kinds sit BELOW the
//                      ceiling (van 36, bus 29, truck 26) and that is not an
//                      oversight either: steal a bus and you get caught, which
//                      is the correct answer to stealing a bus.
//   COP_VK    = 1.15   The driver, not the car. Deliberately inside traffic's
//                      own [0.72, 1.18] spread: these ARE those cars and those
//                      drivers, they are simply the ones allowed to hurry.
//
// The band is the ONLY cheat. A unit corners on the same envelope traffic uses
// (v² = vc² + 2·b·d, cornerSpeed transcribed below), brakes for the same cars
// and gets shoved by the same collision solver. It is not on rails in the sense
// of being unstoppable — it is on rails in the sense of driving on roads.
//
// ---- BORROWING A CAR, WHICH IS THE DANGEROUS PART -------------------------
//
// A unit is not spawned. It is a car that was already driving past, which is
// why a pursuit starts with a car peeling out of the flow instead of a car
// appearing out of nothing — traffic.js spent its whole v9 rewrite making sure
// nothing appears out of nothing and this file is not going to undo that.
//
// The obvious way to take it — traffic's own `_toGhost(p)` — is WRONG and the
// review caught it before it shipped. _toGhost deletes the slot key from
// `_pool` so that the next generation can be minted on time. But a commandeer
// happens mid-generation, and `update()` runs `_sweepPool` and then
// `_scanCells` in the same tick (traffic.js:1923-1924): _scanCells finds the
// key missing from _pool, re-mints the SAME slot, same generation, same seed,
// and two lines later there are two identical Octavias, one of them with a
// siren. The slot has to stay occupied by something.
//
// The honest door is the one that already exists for exactly this event:
//
//     traffic.steal(car)
//
// It is what main.js calls when the player yanks a door open, and a
// commandeer is the same event performed by the state instead of by you. It
// leaves a TOMBSTONE in _pool with `stolen = 1`, which _sweepPool skips
// (traffic.js:1710) for the rest of the generation, so the slot is neither
// refilled nor duplicated; when the generation rolls over the tombstone is
// reaped and the next car is minted normally. It also hands us a car that
// keeps its mesh, its paint and its position — no attach, no pop, no gate to
// satisfy.
//
// What it does NOT do is give it back, because traffic.js has no such call
// (see WHAT ANOTHER MODULE MUST DO). So the hand-back is ours, and it is the
// ghost pattern traffic.js already argued out: when the pursuit ends the unit
// does not blink out and does not stop dead in the road. It goes back to
// ordinary speed and continues driving. Distance and timeout permit cleanup
// only after the car has left view for long enough to look back.
//
// ---- WHAT DRIVES IT ------------------------------------------------------
//
// On takeover patrol-drive.js keeps the physical car and the committed turn.
// The greedy planner compares exits over similar distances. An opposite lane
// at the same vertex is not an exit. At a dead end the unit brakes and the
// existing STUCK_T rule can dispatch a replacement. Close pursuit steers the
// same wheelbase and uses the same lateral acceleration limit.
//
// Signals are IGNORED. A unit does not stop at a red — that is what the siren
// is for, and a police car queueing politely at a junction while you drive
// away is funny exactly once.
//
// ---- LOSING THEM ---------------------------------------------------------
//
// js/wanted.js owns the heat. This module owns one fact and publishes it:
// whether a unit CURRENTLY HAS YOU. A unit has you when
//
//   · a crew sees a known target within SEE_R. Nearby patrols also scan
//     passing vehicles independently of the dispatch clock and last fix.
//     patrol-recognition.js owns vehicle identity and face recognition.
//
// The city indexes building outlines by chunk. Check the segment against
// their edges. Worlds with only a point query use LOS_STEP samples.
//
// PatrolSearch projects a finite sweep along connected roads from the
// last report. Once cold, only a new observation can restart dispatch.
// Ordinary passing patrols still watch for the vehicle until wanted clears.
//
// ---- DETERMINISM: THERE IS NONE HERE, AND THAT IS CORRECT ----------------
//
// Everything else in this game that lives in the street is a pure function of
// (world seed, cell, slot, generation). A pursuit cannot be, because its cause
// is not shared: YOUR crimes raise YOUR heat on YOUR machine, and the peer
// standing beside you is not wanted. So which car is commandeered, where it
// goes and whether it can see you are all local, in the same way and for the
// same reason js/chatter.js's reactions are local (chatter.js:44) and
// traffic.js's ghosts are local (traffic.js:174).
//
// What that costs, said plainly: the peer keeps drawing your police car as an
// ordinary Octavia driving its schedule, because on his machine that slot was
// never stolen. It is survivable because nothing here moves shared state — no
// position in _pool changes, snapshot() is bit-identical either way — and it
// is CURABLE with one line at the net layer, which traffic.js has already
// asked for on its own behalf: broadcast `traffic.slotKey(car)` on a steal so
// the peer can `claimSlot(key)`. That is the same wire message the player's own
// car theft needs; a commandeer is not a new case.
//
// Ground vehicles, officer bodies and traffic blockers reuse pooled records.
// Sight tests run at a lower frequency than steering. The warning clock
// advances only on simulation steps, independent of the wall-clock siren.
//
// ---- WHAT ANOTHER MODULE MUST DO FOR THIS TO WORK -------------------------
//
//   main.js — a commandeered car leaves traffic.cars, and four lists in
//     main.js are keyed on that set, so until this module's cars are added to
//     them a police car is a ghost: `_crashList()` (the player drives THROUGH
//     it), traffic.blockers (the AI drives through it), the minimap, and
//     engineVoices(). The crash list is the one that matters — a pursuit you
//     cannot collide with is not a pursuit. Push `police.cars` (bare car
//     objects, every car we hold) into the physics lists and read
//     `police.units` for the minimap.
//   wanted.js — nothing, as it turns out: it already reads `police.units` and
//     each unit's own `.sees`, which is exactly what this file publishes, and
//     `police.sees` is here as the one-call version of the same fact. Note the
//     two radii are NOT the same number and should not be: SEE_R is 170 m and
//     wanted.js only believes a unit's flag within its own LOCK_R of 150 m. The
//     20 m in between is its guard against a police.js that latches `sees` at
//     spawn, it costs nothing here — the band settles the chase at ~115 m,
//     inside both — and where they disagree, the tighter one wins, which is the
//     right direction for a rule that decides how long you stay wanted.
//   traffic.js — a `release(car)` that re-adopts a car onto a fresh schedule
//     would let a finished unit rejoin the flow instead of being deleted. Not
//     required: without it the cost is one slot per unit per pursuit, bounded
//     by TRIP_T, and the car drives away first.
// ==========================================================================

import { TRAFFIC, LAYER_Y } from './config.js';
import { blockedResponse, departure, edgeRoom, endResponse } from './emergency-lane.js';
import { laneSide } from './regions.js';
import { roadGradeY, bridgeDeckHeight } from './geo.js';
import { policeWarning, followingPatrol, responding } from './police-siren.js';
import { worldT } from './worldclock.js';
import { tierFor, MAX_UNITS, MAX_OFFICERS, FLEET, dispatchOrder, pursuitPace, motorwayVmax, vehicleLimit } from './policetune.js';
import { PoliceOrders } from './police-orders.js';
import { SpikeStrips } from './police-spikes/dispatch.js';
import { PoliceAir } from './police-air.js';
import { equipVehicle, releaseVehicle, responseSize } from './police-gear.js';
import { stepVehicleWeapons } from './police-weapons.js';
import { advance, driveLane, lanePlan, takePatrol, through } from './patrol-drive.js';
import { blockedMove } from './police-clearance.js';
import { approach, ARRIVE_V, DEPLOY_R, exitDoors, warningSpeed } from './police-arrival.js';
import { mwCornerV } from './mwtraffic.js';
import { wantsFree, enterFree, freeStep, rejoin } from './policeram.js';
import { Officers } from './policecops.js';
import { Gunfire } from './copfire.js';
import * as VITALS from './vitals.js';
import { sameLevel } from './levelsep.js';
import { surfaceLift } from './roadpose.js';
import { setDriver } from './cardoor.js';
import { PatrolRecognition, PASS_RANGE, VEHICLE_RANGE, PURSUIT_RANGE, roadView, clearFootprints } from './patrol-recognition.js';
import { PatrolSearch } from './patrol-search.js';
import { roomRules } from './premium/rooms/environment.js';
import { crewPresent, crewWatching, onFoot as officerOnFoot } from './police-presence.js';

// ---- how many, and when --------------------------------------------------
// …and two more RECORDS than that, because a unit that has given up does not
// vanish, it drives away (see _letGo). Without the spare slots a chase that
// lost one car would have to wait out the whole RELEASE_T before it could draft
// its replacement, and the second star would go quiet for twenty-five seconds.
const POOL_N = MAX_UNITS + 2;

// ---- who gets drafted ----------------------------------------------------
// Only cars a Czech police force would actually be in. A commandeered bus is a
// joke that lasts one pursuit, and a truck cannot make the corners.
const PATROL_KINDS = new Set(['octavia', 'fabia', 'bmw', 'mercedes', 'tesla']);
const PICK_MIN = 70;            // m — nearer than this and the player watches an
                                // ordinary car become a police car in his mirror.
                                // A soft preference, not a rule: see _recruit.
const PICK_MAX = 340;           // m — further out it would arrive too late to be
                                // the reason you are worried.
const KIND_PEN = 25;            // m of "distance" a non-Octavia costs, so the
                                // Czech default wins a close-run thing.
// A real patrol car first: an ambient one (traffic.js, livery and light bar)
// nearer than this is commandeered; otherwise one is called in on a road
// SPAWN_MIN to SPAWN_MAX from you, out of your sight when there is a choice.
const PATROL_R = 420;
const SPAWN_MIN = 170, SPAWN_MAX = 330, SPAWN_IDEAL = 230;
const SPAWN_SEEN_PEN = 90;      // m of score a road you can see costs
const DEPLOY_SLOW_T = 0.8;      // s the player must have been stopped first
const FOOT_DEPLOY_R = 120;      // m: the crew can walk to an off-road target from here
const FOOT_STALL_T = 2.5;       // s of not closing before a unit gives up on the lane
const LEAVE_T = 1.5;            // s a parked unit waits after its crew is back in

// ---- the rubber band, argued in the header -------------------------------
const COP_VK = 1.15;
const BAND_NEAR = 40, BAND_FAR = 200, BAND_MAX = 2.2;
const COP_VMAX = 42;            // m/s hard ceiling — the "not a Gripen" clause
const IDLE_VK = 1.0;            // …and what a released car drives at

// ---- the driving model, transcribed from traffic.js so the two agree ------
// Not imported: they are module-private there, and a shared import somebody
// later "optimises" is how two files stop agreeing about what a corner is.
const ACCEL = 5.2;              // m/s² — a shade over traffic's 4.0. A pursuit
                                // car is driven, not commuted.
const BRAKE = 5.0;              // planning decel: the anticipation envelope
const BRAKE_SOFT = 7.5;
const BRAKE_HARD = 15.0;
const CORNER_LOOK = 16;         // m of polyline scanned ahead for curves
const LAT_GATE = 2.0;           // half-width of the follow corridor
const RAM_FRICTION = 4.0;       // m/s² a shunted car scrubs while sliding out
const STUCK_V = 0.6;            // m/s under which a unit is not making progress
const STUCK_T = 20;             // s of that before we give the car back

// v = sqrt(a_lat · R), a polyline corner of angle `ang` taken over ~7 m so
// R ≈ 7/ang; with a_lat 4.5 that is sqrt(31.5/ang). A 90° city corner comes out
// at 4.5 m/s. Byte-identical to traffic.js:659 on purpose — a unit that
// cornered on different physics from the traffic it is weaving through would
// either understeer into every kerb or float round bends nothing else can take.
const cornerSpeed = (ang) => Math.max(2.2, Math.sqrt(31.5 / Math.max(ang, 0.06)));

// ---- sight ---------------------------------------------------------------
// HOW FAR A UNIT CAN SEE, and this number is not free to choose: it has to be
// bigger than the gap the rubber band settles at, or a unit doing its job
// perfectly — sitting 115 m back with its siren on — cannot see you, `sees`
// reads false through the whole chase, and wanted.js decays your stars while
// you are being pursued. It was 95 m and did exactly that: measured on the grid
// fixture, a player circling in the open was "seen" 24 % of the time and the
// pursuit went cold and re-drafted its cars every few seconds. 170 m is past
// the band's crossing point with room to spare, and it is honest — a car on a
// straight street plainly sees another car 170 m up it. What ends contact is
// the BUILDING TEST below, which is the mechanic we want doing the work: you
// break sight by turning a corner, not by inching out to 96 m.
const SEE_R = PURSUIT_RANGE;
const SEE_DT = 0.22;            // s between line-of-sight tests (≈4.5 Hz). The
                                // test is the only expensive thing in the file.
const LOS_STEP = 1;             // m between building samples on short sight lines
const LOS_MAX = 90;             // cap distant scans, check actual shots in 3D
const SWEEP_T = 34;             // s from the observation, independent of reinforcements

// ---- letting go ----------------------------------------------------------
const RELEASE_R = 250;          // m, and only outside the camera
const RELEASE_T = 25;           // s before off-camera cleanup closer than RELEASE_R
const FOOT_GAP = 7;             // m a unit holds off a player ON FOOT. There is
                                // no arrest in this slice, so driving over him
                                // is the only other option and it is worse.
// ARRIVING. A unit does not brake for a car you are DRIVING — that is the
// difference between a patrol and a pursuit, and being shunted at speed is the
// good half of being chased. But when the thing it has caught is not moving,
// carrying on is not aggression, it is comedy: measured on the grid fixture,
// units reached a parked player at 7 m, drove straight past, and the greedy
// router took them round the block and back, over and over, at 5 m and 100 m
// alternately. So a unit that is ON you and has nothing left to chase simply
// stops where it is, siren running — which is what the top of this header
// claims happens and, until this rule existed, did not.
const LEAD_T = 1.6;             // s of the player's own velocity the aim point
const LEAD_MAX = 40;            // …leads by, capped. Aiming where you are GOING
                                // is what makes the greedy junction choice pick
                                // the street you just turned into.

// ---- siren ---------------------------------------------------------------
const SIREN_R = 210;            // m — where it stops being worth a voice
const DT_MAX = 0.1;             // a step longer than this is a debugger, not a
                                // frame — main.js already clamps to 0.05

// ---- scratch, reused forever ---------------------------------------------
const _pose = { x: 0, z: 0, dx: 0, dz: 0, seg: 0 };
const _lim = { v: 0, hard: false };

const dist = (dx, dz) => Math.sqrt(dx * dx + dz * dz);
const angWrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

// Point and tangent at arc length `s` along an edge's polyline. traffic.js has
// the same eight lines (poseAt) and does not export them; duplicated rather
// than reached for, for the reason above cornerSpeed.
function poseOn(e, s, seg) {
  const pts = e.pts, cum = e.cum;
  const last = pts.length - 2;
  if (seg > last) seg = last;
  if (seg < 0) seg = 0;
  while (seg > 0 && s < cum[seg]) seg--;
  while (seg < last && s > cum[seg + 1]) seg++;
  const a = pts[seg], b = pts[seg + 1];
  const L = (cum[seg + 1] - cum[seg]) || 1e-6;
  const t = s <= cum[seg] ? 0 : s >= cum[seg + 1] ? 1 : (s - cum[seg]) / L;
  _pose.x = a[0] + (b[0] - a[0]) * t;
  _pose.z = a[1] + (b[1] - a[1]) * t;
  _pose.dx = (b[0] - a[0]) / L;
  _pose.dz = (b[1] - a[1]) / L;
  _pose.seg = seg;
  return _pose;
}

export class Police {
  /**
   * { traffic, vehicles, wanted, city, scene }
   *
   * All five are optional and every one of them is null-checked on use: this
   * module must be constructible before the world has streamed, and a caller
   * that hands in nothing gets an object whose update() is a no-op rather than
   * a throw inside stepGame — js/vitals.js's header has the cautionary tale
   * about one TypeError inside the step loop freezing the renderer.
   *
   * Pass the streamed CityWorld as `city` for line of sight, ground contact
   * and air support clearance. The scene hosts officers, aircraft and shots.
   */
  constructor(opts = {}) {
    this.traffic = opts.traffic ?? null;
    this.vehicles = opts.vehicles ?? null;
    this.wanted = opts.wanted ?? null;
    this.reportsSight = typeof this.wanted?.confirmSight === 'function';
    this.recognition = new PatrolRecognition();
    this.search = new PatrolSearch();
    this.city = opts.city ?? null;
    this.scene = opts.scene ?? null;

    // Reuse pursuit records independently of their dispatch slots.
    this._pool = [];
    for (let i = 0; i < POOL_N; i++) this._pool.push(this._blank());

    /** Live pursuit cars, for the minimap and for wanted.js. Read-only.
     *  Each entry is a UNIT, not a bare car: `.x`, `.z`, `.heading`, `.speed`
     *  mirror the car it is driving (so a minimap that reads those three off a
     *  traffic car works unchanged), `.car` is the vehicles.js object itself,
     *  and `.sees` is whether this unit currently has the player. */
    this.units = [];

    /** Every car this module is holding, chasing or driving away — bare
     *  vehicles.js car objects, the same shape traffic.cars holds. Read-only.
     *  This, not `units`, is the list main.js's _crashList() and
     *  traffic.blockers want: a unit that has given up is still four metres of
     *  solid metal for the twenty seconds it takes to leave, and a car you can
     *  drive through is worse than a car that should not have been there. */
    this.cars = [];

    /** True while ANY unit has the player. js/wanted.js's seen() wants this. */
    this.sees = false;

    // Test seam, exactly the one traffic.js carries (traffic.js:741) and for
    // exactly the reason: every deadline in this file is an absolute time
    // against worldT(), and worldT() runs on the wall clock, so a headless test
    // that steps 600 frames in a millisecond would see none of them expire and
    // would silently measure nothing. null = worldT().
    this.clock = null;
    this._t = this._now();       // cached clock, one read per update()
    this._losOff = false;        // set once if buildingAt ever throws
    this._recruitAt = 0;         // absolute deadline, never a countdown
    this.warning = policeWarning(SIREN_R);
    this._coldAt = 0;            // when the pursuit goes cold if nobody re-sees
    this._lastX = 0;             // where somebody last had you
    this._lastZ = 0;

    // ---- round 7: escalation, rams, officers, gunfire ----
    this.rnd = typeof opts.rnd === 'function' ? opts.rnd : Math.random;
    this.vitals = opts.vitals ?? VITALS;
    /** The star tier in force (js/policetune.js), null at zero stars. */
    this.tier = null;
    /** Counters for tests and the dev overlay. Never reset by the chase. */
    this.stats = { recruits: 0, commandeered: 0, spawned: 0, civilian: 0, deploys: 0,
      passengerShots: 0, cannonShots: 0, contacts: 0, rams: 0, ramTries: 0, pits: 0, pitTries: 0 };
    /** Where the player is, how fast and which way: one record, rewritten. */
    this.P = { x: 0, z: 0, y: 0, car: null, onFoot: true, heading: 0, speed: 0,
      fx: 0, fz: -1, rx: 1, rz: 0, slow: true, slowSince: 0, giveSpace: false, valid: false };
    const city = this.city;
    this._groundAt = city && typeof city.walkY === 'function' ? (x, z) => city.walkY(x, z)
      : (city?.footing?.heightAt ? (x, z) => city.footing.heightAt(x, z) : null);
    this.gunfire = new Gunfire({ scene: this.scene, city, cars: opts.cars, vitals: this.vitals, rnd: this.rnd });
    this.orders = new PoliceOrders(opts.say);
    this.spikes = new SpikeStrips(this);
    this.officers = new Officers({
      scene: this.scene, gunfire: this.gunfire, groundAt: this._groundAt,
      los: (ax, az, bx, bz, d) => this._los(ax, az, bx, bz, d),
      blocked: (x, z) => this._blocked(x, z),
      makeBody: opts.makeBody, wanted: this.wanted, rnd: this.rnd,
      onArrest: opts.onArrest ?? null, onTackle: opts.onTackle ?? null,
    });
    this.air = new PoliceAir({
      scene: this.scene, city, gunfire: this.gunfire, groundAt: this._groundAt, rnd: this.rnd,
      search: this.search, traffic: this.traffic,
      los: this.officers.los, officers: this.officers,
    });
    this._ramGateAt = 0;          // the force-wide gap between two shunts
    /** Standing hulls for traffic.blockers (main.js): a stopped unit and the
     *  officers on foot, so the traffic waits behind them instead of driving
     *  through. Records are pooled and rewritten in _sync. */
    this.blockers = [];
    this._blk = [];
    for (let i = 0; i < POOL_N + MAX_OFFICERS; i++) this._blk.push({ x: 0, z: 0, half: 0 });
    // Let a driver finish a pass or back out of a jam under the controller
    // that knows the obstacle and has already checked the return lane.
    this._available = c => !!c?.ai?.edge?.pts && !c.ai.wreck && !c.driver?.dead &&
      !(c.damage >= 1) && !c.ai.pass?.moving && !c.ai.reverse;
    this._dispatchable = c => this._available(c) && crewPresent(c,c.ai) &&
      (!this.search.fix?.driving || !this.tier || !this.traffic.patrols?.has(c) ||
        (!this.recognition.unknown && dist(c.x-this._lastX,c.z-this._lastZ) > PASS_RANGE));
    this._copCtx = { t: 0, px: 0, pz: 0, py: 0, pcar: null, onFoot: true, pspeed: 0, tier: null, down: false, lying: false,
      roadView: (observer,d) => roadView(this,observer,d) };
  }

  _now() { return this.clock ? this.clock() : worldT(); }

  _blank() {
    return {
      free: true, car: null, edge: null, s: 0, seg: 0,
      x: 0, z: 0, y: 0, heading: 0, speed: 0, laneOff: 0, path: [],
      sees: false, seenAt: -1e9, sightAt: 0, stuckT: 0,
      release: false, releaseAt: 0,
      // round 7
      mode: 'rail', sub: '', subAt: 0, role: 0, freeAt: 0, blindAt: 0, wallT: 0,
      contactAt: -1e9, ramCdAt: 0, pitSide: 1,
      parkedAt: 0, spawned: false, dead: false,
      slot: -1, kind: 'patrol', aimTime: 0, nextShot: 0,
      bestD: Infinity, bestAt: 0, stall: false,
    };
  }

  // ------------------------------------------------------------- frame ----

  /**
   * ctx = { x, z, car, dt } — where the player is, and the car they are
   * driving (null on foot). `dt` in the context is accepted and ignored; the
   * argument is the authority, because that is the one main.js clamps.
   */
  update(dt, ctx) {
    const step = Number.isFinite(dt) && dt > 0 ? (dt > DT_MAX ? DT_MAX : dt) : 0;
    this._t = this._now();
    if (!ctx || !this.traffic || !this.vehicles) { this.sees = false; this._sync(); return; }

    const px = Number.isFinite(ctx.x) ? ctx.x : 0;
    const pz = Number.isFinite(ctx.z) ? ctx.z : 0;
    const pcar = ctx.car ?? null;
    // On foot unless in a car; a caller that knows (main.js passes it) can say
    // "neither" for the helicopter and the jet, which nobody shoots at.
    const onFoot = pcar ? false : (ctx.onFoot !== undefined ? !!ctx.onFoot : true);

    // How many cars this heat level is worth, and how they behave: the tier.
    const down = !!this.vitals?.down?.();
    const stars = down || roomRules?.police === false ? 0 : this._stars();
    const tier = tierFor(stars);
    this.tier = tier;
    const want = tier ? tier.units : 0;
    const P = this._player(px, pz, pcar, onFoot, ctx, step);

    // Sight first: it decides where everybody drives this step, and it decides
    // whether the pursuit is still warm.
    const recognition = this.recognition;
    if (recognition.begin(this)) {
      // Old sightings belong to the previous target, even between scans.
      for (const u of this._pool) {
        u.sees = false; u.sightAt = 0;
        if (recognition.newSearch) u.search = null;
      }
      for (const r of this.officers.out) { r.sees = false; r.sightAt = 0; r.cuffT = 0; }
      for (const u of this.air.units) { u.sees = false; u.scan = 0; }
      this.air.sees = false;
    }
    recognition.scan(this);
    this._sight(px, pz);
    const groundSight = this.sees;
    // The dealer reports coordinates, never a line of sight for aiming.
    const tracked = stars === 6 && pcar?.testDrive === 'stolen';
    if (want && recognition.newSearch) this.search.reset();
    if (want && (recognition.newSearch || groundSight || tracked)) this._observe(P);
    const lead = groundSight && pcar ? Math.min(LEAD_MAX, P.speed * LEAD_T) : 0;
    const tx = lead ? px + P.fx*lead : this._lastX;
    const tz = lead ? pz + P.fz*lead : this._lastZ;
    if (!want || this._t >= this._coldAt) {
      for (const u of this._pool) if (!u.cordon) this._letGo(u);
      this.search.reset();
      this._coldAt = this._lastX = this._lastZ = 0;
    } else {
      this.search.update(this.traffic,this._t,want);
      let filled = 0;
      for (const u of this._pool) {
        if (u.free || u.release || u.cordon) continue;
        if (u.slot >= want) this._letGo(u);
        else filled |= 1 << u.slot;
      }
      // Nearby first responders take ordinary patrol slots before dispatch.
      // Keep the car, crew, injuries and weapons under the same controller.
      for (const u of this._pool) {
        if (!u.cordon || recognition.unknown || dist(u.x-this._lastX,u.z-this._lastZ) > FOOT_DEPLOY_R) continue;
        let slot = filled & 1 ? 1 : 0;
        if (slot >= want || (filled & (1 << slot))) {
          // A pursuit started elsewhere. Hand over a distant patrol's
          // assignment without increasing the tier's vehicle count.
          const far = this._pool.find(p => !p.free && !p.release && !p.cordon &&
            p.kind === 'patrol' && !p.sees && dist(p.x-this._lastX,p.z-this._lastZ) > SEE_R);
          if (!far) break;
          slot = far.slot;
          this._letGo(far);
        }
        u.cordon = null;
        u.slot = slot;
        filled |= 1 << slot;
      }
      if (this._t >= this._recruitAt) this._dispatch(filled,tier);
    }
    this._roles();

    // Resolve the shared warning once, before any unit chooses a manoeuvre.
    const cc = this._copCtx;
    cc.t = this._t; cc.px = px; cc.pz = pz; cc.py = P.y; cc.pcar = pcar;
    cc.onFoot = onFoot; cc.pspeed = P.speed; cc.heading = P.heading; cc.tier = tier;
    cc.down = down;
    cc.unidentified = recognition.unknown;
    cc.lying = !!ctx.lying;        // thrown to the ground: he is not going anywhere
    cc.detained = !!ctx.detained;
    cc.seen = groundSight;
    cc.tracked = tracked;
    cc.fix = this.search.fix;
    if (tier && recognition.newSearch) {
      if (this.orders.order || this.orders.driver) this.orders.reset();
      this.warning.stop();
    }
    const contact = !!tier && !cc.unidentified && this._inContact(P);
    const following = stars === 1 && pcar && contact && followingPatrol(this._pool,P);
    cc.canFire = this.orders.update(step, cc, contact, following);
    if (this.orders.escalate) this.wanted?.ignoreStopOrder?.();
    P.giveSpace = !!pcar && (stars === 2 || stars === 3) && !cc.canFire;

    for (let i = 0; i < this._pool.length; i++) {
      const u = this._pool[i];
      if (u.free) continue;
      if (u.cordon) {
        this._drive(u, step, u.cordon.x, u.cordon.z, px, pz, onFoot, false, null);
        continue;
      }
      // Each unit its own aim (the box): the first follows your lead, the
      // second leads you twice as far, the third and later aim well AHEAD and
      // to one side, so the greedy router brings them in from in front.
      let ax = tx, az = tz;
      u.search = this.search.route(u,groundSight || tracked);
      if (u.release && u.edge) {
        ax = u.edge.b.x+100*u.edge.ldx; az = u.edge.b.z+100*u.edge.ldz;
      } else if (u.search) {
        ax = u.search.x; az = u.search.z;
      } else if (groundSight && pcar && !P.slow && !P.giveSpace && !u.release) {
        // (with only two cars out, at two stars, the second is the one that
        // goes ahead to block: there is no third to do it)
        const boxer = tier && tier.box && u.role >= Math.min(2, tier.units - 1);
        if (u.role === 1 && !boxer) { ax = px + P.fx * lead * 2; az = pz + P.fz * lead * 2; }
        else if (boxer) {
          const ahead = Math.min(160, 30 + P.speed * 5);
          const side = (u.role & 1) ? 22 : -22;
          ax = px + P.fx * ahead + P.rx * side;
          az = pz + P.fz * ahead + P.rz * side;
        }
      }
      this._drive(u, step, ax, az, px, pz, onFoot, groundSight && P.slow, tier);
      if (u.release) {
        const d = dist(u.x - px, u.z - pz);
        if (d < 40 || this.traffic._visible?.(u.x,u.z)) u.keepUntil = this._t + 6;
        if ((d > RELEASE_R || this._t >= u.releaseAt) && this._t >= u.keepUntil) this._drop(u);
      }
    }

    // The officers on foot, and their rounds.
    this.air.update(step, cc);
    if (this.air.sees && this.air.observedAt === this._t && !groundSight) this._observe(P);
    this.sees = groundSight || this.air.sees;
    stepVehicleWeapons(this, step, cc);
    this.officers.update(step, cc);
    this.gunfire.update(step);
    // An officer on foot who has you is the unit having you: wanted.js reads
    // the units' flags, and a man being shot at is not "unseen".
    const out = this.officers.out;
    for (let i = 0; i < out.length; i++) {
      const r = out[i];
      if (tier && !cc.unidentified && r.sees && officerOnFoot(r) && r.unit && !r.unit.release) {
        // Aiming can retain a cached sight. Confirm a fresh line before
        // that officer alone gives dispatch a position after moving.
        if (!groundSight && !recognition.view(this,r,dist(r.x-px,r.z-pz))) {
          r.sees = false;
          continue;
        }
        if (r.unit.car) { r.unit.sees = true; r.unit.seenAt = this._t; }
        this.sees = true;
        if (!groundSight && r.observedAt === this._t) {
          this._observe(P);
          if (r.unit.kind === 'transport') this.air._fix(cc);
        }
      }
    }

    this.spikes.update(step,cc);
    this._sync();
    if (tier && this.sees) this.wanted?.confirmSight?.(P,this,recognition.pendingSight);
    this._siren(px, pz);
  }

  _observe(P) {
    this._lastX = P.x; this._lastZ = P.z;
    this.search.observe(P,this._t);
    this._coldAt = this._t + (this.tier?.stars>=4 ? 60 : SWEEP_T);
  }

  // The player record every unit and officer reads: where, which way, how
  // fast (a car's own speed, or the distance the feet covered), and whether he
  // has STOPPED, which is what turns a chase into officers on foot.
  _player(px, pz, pcar, onFoot, ctx, step) {
    const P = this.P;
    let h = P.heading, v = 0;
    if (pcar) { h = Number.isFinite(pcar.heading) ? pcar.heading : h; v = Math.abs(pcar.speed ?? 0); }
    else if (P.valid && step > 0) {
      const dx = px - P.x, dz = pz - P.z, d = dist(dx, dz);
      if (d < 20) {                               // a teleport is not a sprint
        v = d / step;
        if (d > 0.02) h = Math.atan2(-dx, -dz);
      }
    }
    if (!P.valid) P.slowSince = this._t;
    P.x = px; P.z = pz; P.car = pcar; P.onFoot = onFoot; P.valid = true;
    P.heading = h; P.speed = v;
    P.fx = -Math.sin(h); P.fz = -Math.cos(h); P.rx = -P.fz; P.rz = P.fx;
    if (Number.isFinite(ctx.y)) P.y = ctx.y;
    else if (pcar && Number.isFinite(pcar.y)) P.y = pcar.y;
    else if (this._groundAt) { const g = this._groundAt(px, pz); if (Number.isFinite(g)) P.y = g; }
    const slow = onFoot || (!!pcar && v < ARRIVE_V);
    if (slow && !P.slow) P.slowSince = this._t;
    P.slow = slow;
    return P;
  }

  // Box roles, by pool order among the live units: 0 tails, 1 leads, 2+ head
  // you off. Stable, because the pool order is.
  _roles() {
    let r = 0;
    for (let i = 0; i < this._pool.length; i++) {
      const u = this._pool[i];
      if (u.free || u.release || u.cordon) continue;
      u.role = r++;
    }
  }

  // Rebuild the two public lists in place — length = 0 and push, so a caller
  // iterating them every frame never sees a fresh array and we never allocate.
  _sync() {
    this.units.length = 0;
    this.cars.length = 0;
    this.blockers.length = 0;
    let nb = 0;
    const blk = this._blk;
    for (let i = 0; i < this._pool.length; i++) {
      const u = this._pool[i];
      if (u.free) continue;
      if (u.car) {
        this.cars.push(u.car);
        if (Math.abs(u.speed) < 1 && nb < blk.length) {
          const b = blk[nb++];
          b.hull = u.car;
          b.x = u.car.x; b.z = u.car.z; b.half = (u.car.len ?? 4.4) / 2 + 0.35; b.y = u.car.y;
          this.blockers.push(b);
        }
      }
      if (!u.release && !u.cordon) this.units.push(u);
    }
    const out = this.officers?.out;
    if (out) for (let i = 0; i < out.length && nb < blk.length; i++) {
      if (out[i].state === 'rappel' || (out[i].landingY != null && out[i].fall)) continue;
      const b = blk[nb++];
      b.hull = null;
      b.x = out[i].x; b.z = out[i].z; b.half = 0.9; b.y = out[i].y;
      this.blockers.push(b);
    }
    this.spikes.publish(this.cars,this.blockers);
  }

  // The radio is shared, but the order only starts when a unit has visual
  // contact within loudspeaker range. Foot patrols can outrun their cars.
  _inContact(P) {
    if (this.tier?.stars === 5 && this.air.sees) return true;
    const range = this.tier.stars >= 4 ? SEE_R : P.car ? 88 : 62;
    for (const u of this._pool) {
      if (u.free || u.release || !u.sees) continue;
      if (dist(u.x - P.x, u.z - P.z) <= range) return true;
    }
    for (const r of this.officers.out) {
      if (r.sees && r.unit && !r.unit.release && r.state !== 'down' &&
          dist(r.x - P.x, r.z - P.z) <= range) return true;
    }
    return false;
  }

  _stars() {
    const w = this.wanted;
    if (!w) return 0;
    const s = typeof w.stars === 'function' ? w.stars() : w.stars;
    return Number.isFinite(s) ? s : 0;
  }

  // --------------------------------------------------------- recruiting ----

  _dispatch(filled,tier) {
    const urgent=tier.stars>=4;
    this._recruitAt = this._t + .6;
    for (const slot of dispatchOrder(tier.units)) {
      if (slot >= tier.units || (filled & (1 << slot))) continue;
      if (this._recruit(this._lastX,this._lastZ,slot)) {
        this._recruitAt = this._t + tier.dispatch;
        return;
      }
      if (!this.search.plan) return;
    }
    // A missing entry for one slot must not strand the rest of the fleet.
    const tail = this.search.relief(this._pool,this._t);
    if (tail) {
      this.search.rotateAt = this._t + 4;
      if (this._recruit(this._lastX,this._lastZ,tail.slot,null,null,!urgent)) {
        this._letGo(tail);
        this.search.rotateAt = this._t + (urgent ? 3 : 12);
        this._recruitAt = this._t + tier.dispatch;
        return;
      }
    }
  }

  // Give the actual witness an ordinary slot, even during dispatch cooldown.
  // Prefer a gap, then a unit without sight, then the most distant patrol.
  _takeWitness(car, u, visible = true) {
    const { x, z } = visible ? this.P : this.search.fix;
    let filled = 0, replace = null, score = -1;
    for (const p of this._pool) {
      if (p.free || p.release || p.cordon || p.kind !== 'patrol') continue;
      filled |= 1 << p.slot;
      const rank = dist(p.x-x,p.z-z) + (p.sees ? 0 : SEE_R);
      if (rank > score) { score = rank; replace = p; }
    }
    let slot = (filled & 1) ? 1 : 0;
    if (slot >= this.tier.units || (filled & (1 << slot))) {
      slot = replace.slot;
      this.recognition.yieldSlot(replace.car);
      this._letGo(replace);
    }
    if (u) {
      u.release = false;
      u.slot = slot;
      u.stuckT = u.releaseAt = 0;
      this.traffic.setSiren?.(car,true);
    } else {
      u = this._recruit(x,z,slot,null,car);
    }
    u.sees = visible;
    if (visible) u.seenAt = this._t;
    u.sightAt = visible ? this._t + SEE_DT : 0;
    this._recruitAt = Math.max(this._recruitAt,this._t + this.tier.dispatch);
  }

  dispatchScene(cordon) {
    if (!this.traffic?.spawnPatrol || !this.vehicles) return;
    return this._recruit(cordon.x, cordon.z, 0, cordon);
  }

  // The E interaction takes the actual hull, including its damage, attitude
  // and turret. Detach it before retiring the slot, even for a released unit.
  takeArmour(car) {
    const u = car?.pursuit;
    if (!u || u.free || u.car !== car || !this._pool.includes(u) || !car.armourKind ||
        car.rocketWreck || car.damage >= 1 || car.ai || Math.abs(car.speed) >= 3) return false;
    const crew = this.officers;
    if (!u.dead && !car.driver?.dead && !crew.count(u) && !crew.allDown(u)) {
      const doors = exitDoors(this,u,4);
      // Leave the left flank to the person climbing aboard.
      doors.sort((a,b) => b.across-a.across);
      crew.deploy(u, u.kind === 'tank' ? 1 : 2, doors);
    }
    crew.leaveVehicle(u);
    endResponse(this.traffic,car);
    this.traffic.setSiren?.(car,false);
    if (u.kind === 'tank') car.cannonReload = Math.max(0, (u.nextShot ?? 0)-this._t);
    car.pursuit = u.car = null;
    car.stolen = car.unlocked = true;
    car.driver = car.crewIds = null;
    car._driverIn = false;
    car.armourTheft = true;
    car.ignition = 'running';
    setDriver(car,null);
    this._drop(u);
    this._sync();
    return true;
  }

  releaseScene(cordon, immediate = false) {
    const u = cordon.unit;
    if (u?.cordon !== cordon) return;
    if (immediate) {
      this._drop(u);
      this._sync();
    } else this._letGo(u);
  }

  // Only ordinary patrols come from ambient police. Heavier reinforcements
  // enter on a road outside the player's immediate view.
  _recruit(px, pz, slot = 0, cordon = null, witness = null, aheadOnly = false) {
    const kind = FLEET[slot];
    let u = null;
    for (let i = 0; i < this._pool.length && !u; i++)
      if (this._pool[i].free) u = this._pool[i];
    // Departing vehicles can still be on camera. Retain their physical
    // bodies until normal cleanup while keeping the active tier cap.
    if (!u && witness) {
      this._pool.push(u = this._blank());
      this._blk.push({ x:0, z:0, half:0 });
    }
    if (!u) return;
    const tr = this.traffic;
    u.prevEdge = u.nextEdge = u.committed = u.trip = u.gen = u.seed = null;
    u.handoff = false;
    u.keepUntil = u.retryAt = 0;
    let car = null, spawned = false;
    const job = cordon || witness ? null : this.search.assignment(slot);

    // 1. A real patrol already on the road near you: it keeps its livery and
    //    its bar, and the transformation is just its blues coming on.
    if (!cordon && kind === 'patrol' && (witness || typeof tr.nearestPatrol === 'function')) {
      const forward = aheadOnly || job && job.kind !== 'local' && slot !== 0;
      const accept = job ? c => {
        if (!this._dispatchable(c)) return false;
        const along = job.offsets.get(c.ai.edge)+c.ai.s;
        if (forward) return along > this.search.plan.estimate+45;
        return along < 45 || (this.tier.units===1 && Number.isFinite(along));
      } : this._dispatchable;
      const c = witness ?? tr.nearestPatrol(forward ? job.x : px,forward ? job.z : pz,PATROL_R,accept);
      if (witness || this._dispatchable(c)) {
        takePatrol(tr,u,c);
        car = c;
        this.stats.commandeered++;
      }
    }
    // 2. Called in: a patrol built on a road out of your sight, driving your way.
    if (!car && typeof tr.spawnPatrol === 'function') {
      // Check the final hull before creating a vehicle. Reused pool
      // records may have carried a different class on the previous call.
      const size=responseSize(kind);
      u.len=size.len; u.wid=size.wid;
      const clear=(e,s)=>{
        const off=Math.min(TRAFFIC.laneOffsetK*(e.road?.w ?? 6),TRAFFIC.laneOffsetMax);
        u.laneOff=e.mw ? off : Math.min(off,edgeRoom(tr,e,u.wid));
        if (!departure(this,u,e,s,e.mw ? off : laneSide()*u.laneOff,poseOn)) return false;
        return cordon || (!tr._visible?.(u.x,u.z) && (!this.P.valid || dist(u.x-this.P.x,u.z-this.P.z)>80)
          && (!e.mw || !blockedResponse(tr,u,u,true)));
      };
      let entry = cordon?.route;
      if (job) {
        const behind = !aheadOnly && ((slot===0 && this.search.fix.speed<18) ||
          (slot===2 && this.tier.stars>=4));
        entry = this.search.entry(tr,slot,this._pool,behind,clear);
        if (!entry && !aheadOnly && job.kind!=='local') entry = this.search.entry(tr,slot,this._pool,!behind,clear);
      }
      const e = entry?.e ?? (!job && this._spawnRail(px,pz,slot));
      if (e) {
        const s = entry?.s ?? Math.min(e.len - 2, Math.max(2, e.len * 0.5));
        if (!job && !clear(e,s)) return;
        const heading=u.heading;
        u.speed = cordon ? 0 : Math.min(e.speed, 12);
        car = tr.spawnPatrol(u.x, u.z, heading);
        if (car) {
          car.y = u.y;
          if (car.mesh) { car.mesh.position.set(u.x, u.y, u.z); car.mesh.rotation.y = heading; }
          spawned = true;
          this.stats.spawned++;
        }
      }
    }
    // 3. The first slice's fallback, for a traffic without patrols (a bare
    //    fixture): the nearest car a patrol would be in, out of the flow.
    if (!car) {
      if (cordon || aheadOnly) return;
      if (typeof tr.spawnPatrol === 'function') return;
      const cars = tr.cars;
      if (!cars || !cars.size) return;
      let best = null, bestScore = Infinity;
      for (const c of cars) {
        if (!this._dispatchable(c)) continue;
        if (!PATROL_KINDS.has(c.kind)) continue;
        const d = dist(c.x - px, c.z - pz);
        if (d > PICK_MAX) continue;
        let score = d;
        if (d < PICK_MIN) score += (PICK_MIN - d) * 2.5;
        if (c.kind !== 'octavia') score += KIND_PEN;
        if (score < bestScore) { bestScore = score; best = c; }
      }
      if (!best) return;                              // no patrol, no pursuit
      takePatrol(tr,u,best);
      car = best;
      this.stats.civilian++;
    }
    u.sees = false; u.seenAt = -1e9; u.sightAt = 0; u.stuckT = 0;
    u.release = false; u.releaseAt = 0;
    u.startedAt = this._t;
    u.mode = 'rail'; u.sub = '';
    u.contactAt = -1e9; u.ramCdAt = 0; u.dead = false;
    u.bestD = Infinity; u.bestAt = this._t; u.stall = false;
    u.contact = null;
    u.slot = slot; u.kind = kind; u.aimTime = 0; u.nextShot = 0;
    equipVehicle(car, kind);
    u.spawned = spawned;
    u.free = false;
    // vehicles.update() reads a car with no `ai` and no `_grounded` as an
    // abandoned one and would re-seat it on the terrain once, dropping it off
    // its embankment for a frame. We put this car on the road every step.
    car._grounded = true;
    car.police = true;
    u.len = car.len ?? 4.6; u.wid = car.wid ?? 1.81;
    u.steer = car.steer ?? 0;
    u.kappa = Math.tan(u.steer) / (u.len * .6);
    u.yaw = car.yaw ?? 0;
    u._lat = car._lat ?? 0;
    if (spawned) car.speed = u.speed;
    u.car = car;
    u.cordon = cordon;
    // tr.steal releases the schedule, not the person at the wheel.
    car.pursuit = u;
    u.driverSource = tr.patrolDrivers;
    u.seed ??= car.driver?.pid ?? car.mesh?.id ?? this.stats.recruits;
    u.loseDriver = () => {
      u.dead = true;
      u.mode = 'parked';
      this._letGo(u);
      u.releaseAt = Infinity;
      this._sync();
    };
    try { tr.setSiren?.(car, true); } catch (err) { /* a fixture without bars */ }
    this.stats.recruits++;
    return u;
  }

  // A road to call a unit in on: SPAWN_MIN to SPAWN_MAX away, a real street
  // (long and fast enough to be one), running TOWARDS you, and preferably one
  // you cannot see from where you stand. A linear walk of traffic.edges, run at
  // most once per dispatch interval; the sight test runs only for a candidate that
  // already beats the best, so it is a handful of samples, not thousands.
  _spawnRail(px, pz, slot = 0) {
    const edges = this.traffic?.edges;
    if (!edges || !edges.length) return null;
    let best = null, bestScore = Infinity;
    const r0 = SPAWN_MIN * SPAWN_MIN, r1 = SPAWN_MAX * SPAWN_MAX;
    // Round 8: a player on a motorway carriageway is chased on THAT
    // carriageway. A unit born on the other one, running at the player, can
    // only reach them across the central barrier (or kilometres round an
    // interchange): it is born behind them on their own side instead.
    const pc = this._carriageway(px, pz);
    for (let i = 0; i < edges.length; i++) {
      const e = edges[i];
      if (!e.pts || e.pts.length < 2 || !(e.len >= 20) || !(e.speed >= 7)) continue;
      if (pc && (e.mw !== 1 || e.fdx * pc.dx + e.fdz * pc.dz < 0.5)) continue;
      if (e.road?.br) continue;                       // never born on a bridge deck
      const mx = e.mx ?? e.pts[0][0], mz = e.mz ?? e.pts[0][1];
      const dx = px - mx, dz = pz - mz, d2 = dx * dx + dz * dz;
      if (d2 < r0 || d2 > r1) continue;
      const d = Math.sqrt(d2);
      const toward = (e.fdx * dx + e.fdz * dz) / d;   // running at you?
      if (toward < 0.2) continue;
      let score = Math.abs(d - SPAWN_IDEAL) + (1 - toward) * 60;
      // A tail car approaching head-on has to turn across the suspect's
      // lane to start a PIT. Bring it in behind, leave the front to blockers.
      const fix = this.search.fix;
      if (fix?.driving && this.tier?.pit && (slot === 0 || slot === 2)) {
        const behind = (dx * fix.fx + dz * fix.fz) / d;
        score += (1 - behind) * 65;
      }
      if (score >= bestScore) continue;
      if (this.traffic._visible?.(mx,mz)) continue;
      // Spread reinforcements over different approaches. Never spawn the
      // next vehicle inside one that has barely moved from its entry point.
      for (const u of this._pool) {
        if (u.free) continue;
        const gap = dist(u.x - mx, u.z - mz);
        if (gap < 10) { score = Infinity; break; }
        if (gap < 70) score += (70 - gap) * 0.8;
      }
      if (score >= bestScore) continue;
      if (this._los(mx, mz, px, pz, d) && d < SEE_R + 40) score += SPAWN_SEEN_PEN;
      if (score < bestScore) { bestScore = score; best = e; }
    }
    return best;
  }

  // The direction of the motorway carriageway the player is on, or null
  // (within 8 m of a carriageway centreline: the lanes and the shoulder).
  _carriageway(px, pz) {
    const g = this.traffic?._egrid;
    if (!g?.near) return null;
    let best = 64, out = null;
    g.near(px, pz, (e) => {
      if (e.mw !== 1) return;
      const P = e.pts;
      for (let k = 0; k < P.length - 1; k++) {
        const ax = P[k][0], az = P[k][1], ex = P[k + 1][0] - ax, ez = P[k + 1][1] - az;
        const L2 = ex * ex + ez * ez;
        if (!(L2 > 1e-6)) continue;
        let t = ((px - ax) * ex + (pz - az) * ez) / L2;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const qx = px - ax - ex * t, qz = pz - az - ez * t, d2 = qx * qx + qz * qz;
        if (d2 < best) { best = d2; const L = Math.sqrt(L2); out = { dx: ex / L, dz: ez / L }; }
      }
    });
    return out;
  }

  // ---------------------------------------------------------- releasing ----

  // Continue under ordinary power until the car can retire out of view.
  _letGo(u) {
    if (u.free || u.release) return;
    u.cordon = null;
    u.search = null;
    u.release = true;
    endResponse(this.traffic,u.car);
    u.releaseAt = u.dead ? Infinity : this._t + RELEASE_T;
    u.sees = false;
    this.officers.recall(u);
    try { this.traffic?.setSiren?.(u.car, false); } catch (err) { /* fixture */ }
  }

  // The mesh goes. There is no way to hand a car back to traffic.js (see the
  // header), so this is a deletion — deferred as long as we can afford, which
  // is the same trade traffic.js makes for its own ghosts.
  _drop(u) {
    this.officers.dropUnit(u);
    if (u.car) {
      u.car.pursuit = null;
      endResponse(this.traffic,u.car);
      try { this.traffic?.setSiren?.(u.car, false); } catch (err) { /* fixture */ }
      releaseVehicle(u.car);
      this.vehicles?.remove(u.car);
    }
    u.car = null; u.edge = null; u.cordon = null; u.search = null;
    u.prevEdge = u.nextEdge = u.committed = null;
    u.path.length = 0;
    u.free = true; u.release = false; u.sees = false;
  }

  // -------------------------------------------------------------- sight ----

  // Sample new contacts at ~4.5 Hz and close passes every step. Verify
  // at least one current sight line before publishing a new position.
  _sight(px, pz) {
    let any = !!this.recognition.pendingSight;
    for (let i = 0; i < this._pool.length; i++) {
      const u = this._pool[i];
      if (!this.tier || this.recognition.unknown || u.free || u.release || u.dead) {
        u.sees = false;
        continue;
      }
      const d = dist(u.x-px,u.z-pz);
      if (u.cordon && d > FOOT_DEPLOY_R) { u.sees = false; continue; }
      const crew = crewWatching(this,u);
      if (u.mode !== 'parked' && (d > SEE_R || !crew || !sameLevel(u.y,this.P.y,d))) {
        u.sees = false;
        continue;
      }
      if (this._t >= u.sightAt || d <= VEHICLE_RANGE || u.mode === 'parked' || (u.sees && (!any || this.P.onFoot))) {
        u.sightAt = this._t + SEE_DT;
        u.sees = crew && d <= SEE_R && this.recognition.view(this,u.car,d);
        if (u.mode === 'parked' && !crew) {
          for (const r of this.officers.out) {
            if (r.unit !== u || !officerOnFoot(r)) continue;
            const d = dist(r.x-px,r.z-pz);
            if (d <= SEE_R && this.recognition.view(this,r,d)) {
              u.sees = true;
              if (!this.P.onFoot) break;
            }
          }
        }
        if (u.sees && u.cordon) this.recognition.pendingSight = u;
        if (u.sees) u.seenAt = this._t;
      }
      if (u.sees) any = true;
    }
    this.sees = any;
  }

  // Check nearby corners too. The full 3D shot trace runs separately
  // at the muzzle, including the interiors and cars in the firing lane.
  _los(ax, az, bx, bz, d) {
    const city = this.city ?? this.traffic?.world;
    if (!city?.buildingAt) return true;
    const n = Math.min(LOS_MAX, Math.max(2, Math.ceil(d / LOS_STEP)));
    try {
      if (city.city?.chunkIndex) return clearFootprints(city,ax,az,bx,bz);
      for (let i = 1; i <= n; i++) {
        const t = i / n;
        if (city.buildingAt(ax + (bx - ax) * t, az + (bz - az) * t)) return false;
      }
    } catch { return false; }
    return true;
  }

  // -------------------------------------------------------------- siren ----

  // Track the closest responding unit, including while it waits for a gap.
  _siren(px, pz) {
    if (this._copCtx.down || this._copCtx.lying) return this.warning.stop();
    if (this.orders.bark && responding(this.orders.bark)) return this.warning.update(this.orders.bark,true);
    let near = this.recognition.pendingSiren, nd = near ? dist(near.x-px,near.z-pz) : SIREN_R;
    for (let i = 0; i < this._pool.length; i++) {
      const u = this._pool[i];
      if (!responding(u)) continue;
      const d = dist(u.x - px, u.z - pz);
      if (d < nd) { nd = d; near = u; }
    }
    this.warning.update(near);
  }

  // ------------------------------------------------------------- driving ----

  _drive(u, dt, tx, tz, px, pz, onFoot, slow, tier) {
    const car = u.car;
    if (!car) { u.stuckT += dt; return; }
    if (u.handoff) { u.handoff = false; return; }
    if (dt <= 0) return;
    if (car.rocketWreck && !car.driver?.dead) {
      if (!u.dead) u.loseDriver();
      car.speed = u.speed = 0;
      return;
    }
    if (car.driver?.dead) {
      this.traffic.rollDriverless(car,dt);
      u.x = car.x; u.y = car.y; u.z = car.z;
      u.speed = car.speed; u.heading = car.heading;
      car.mesh.position.set(car.x,car.y,car.z);
      car.mesh.rotation.y = car.heading;
      return;
    }

    // ---- round 7: parked with its crew out, or off the rail near you ------
    if (u.mode === 'parked') { this._parked(u, dt); return; }
    if (u.mode === 'free') {
      endResponse(this.traffic,car);
      if ((u.release || !this.sees) && car._rammedT > 0) { this._ram(u,dt); return; }
      if (this.sees && !this.recognition.unknown && (!u.release || this.P.giveSpace) && freeStep(this, u, dt, this.P, tier)) {
        this._maybeDeploy(u, tier);
        return;
      }
      if (this._t < u.retryAt || !rejoin(this, u)) {
        // A missing or opposite lane is no reason to delete the body.
        // Brake in our own direction and retry the graph at low frequency.
        if (this._t >= u.retryAt) u.retryAt = this._t + .5;
        u.speed = Math.sign(car.speed) * Math.max(0, Math.abs(car.speed) - BRAKE_SOFT * dt);
        advance(this,u,0,dt);
        u.y = this._freeY(u);
        this._write(u);
        u.stuckT += dt;
        if (u.stuckT > STUCK_T) this._letGo(u);
        return;
      }
    }
    if (!u.edge) { u.stuckT += dt; return; }

    // The player rammed us. vehicles.js has already rewritten car.speed,
    // car.heading and car.x/z through its collision solver, so for the next
    // 2.5 s the physics owns the car and we only scrub it and keep it upright
    // — the same surrender traffic.js makes in _rammedStep, and for the same
    // reason: a car that snapped back onto its rail mid-shunt would read as an
    // immovable object rather than as a car you just hit.
    if ((car._rammedT ?? 0) > 0) { endResponse(this.traffic,car); this._ram(u, dt); return; }

    const e = u.edge;
    const chase = !u.release;
    const dPlayer = this.sees && (!u.search || u.sees) ? dist(u.x-px,u.z-pz) : dist(u.x-tx,u.z-tz);

    // ---- the rubber band, and nothing else, is the cheat -----------------
    // The tier widens the band and lifts the ceiling from four stars up.
    const bandMax = tier ? tier.band : BAND_MAX;
    const near = tier ? tier.near : BAND_NEAR;
    const band = chase
      ? 1 + (bandMax - 1) * clamp01((dPlayer - near) / (BAND_FAR - near))
      : 1;
    const vk = chase ? COP_VK : IDLE_VK;
    let ceil = tier ? tier.vmax : COP_VMAX;
    // (round 8: on a motorway carriageway the ceiling follows the player up,
    // js/policetune.js motorwayVmax, or no D11 chase could ever be won)
    if (chase && e.mw === 1) ceil = motorwayVmax(ceil, this.search.fix?.speed ?? 0);
    const fix = this.search.fix;
    let pace = e.speed * vk * band;
    if (chase && !u.cordon && fix?.driving && this._t-fix.t<2 &&
        -Math.sin(u.heading)*fix.fx-Math.cos(u.heading)*fix.fz>.8) {
      const gap=(fix.x-u.x)*fix.fx+(fix.z-u.z)*fix.fz;
      pace=Math.max(pace,pursuitPace(tier,fix.speed,gap));
    }
    let tgt = Math.min(pace, vehicleLimit(u.kind, ceil));
    if (u.search) tgt = Math.min(tgt,this.search.speed(u));

    // A close tail unit in front lets the suspect pass or takes the next
    // junction. Do not chase the lead point backwards across the median.
    const behind = (px-u.x)*Math.sin(u.heading) + (pz-u.z)*Math.cos(u.heading);
    if (this.sees && chase && !u.cordon && !this.P.giveSpace && !u.role && behind > 0 && dPlayer < 60 && this.P.car &&
        Math.cos(this.P.heading-u.heading) > .6)
      tgt = Math.min(tgt,Math.max(4,this.P.speed*.72));
    if (car.flats) tgt = Math.min(tgt,9/car.flats.count);
    tgt = Math.min(tgt,lanePlan(this,u,tx,tz,BRAKE,dt));

    // ---- corners, on traffic.js's own braking envelope -------------------
    // v² = vc² + 2·b·d, so speed bleeds off on the approach instead of at the
    // apex. The look-ahead has to scale with speed or a 150 km/h unit meets
    // every bend as an emergency.
    const look = Math.max(CORNER_LOOK, u.speed * u.speed / (2 * BRAKE) + 6);
    for (let k = u.seg + 1; k <= u.seg + 8 && k < e.pts.length - 1; k++) {
      const d = e.cum[k] - u.s;
      if (d > look) break;
      if (d < 0) continue;
      const a = e.vertAng[k];
      if (a > 0.06) {
        // (a motorway vertex is a long gentle turn, js/mwtraffic.js mwCornerV)
        const vc = e.mw ? mwCornerV(a, Math.min(e.cum[k] - e.cum[k - 1], e.cum[k + 1] - e.cum[k])) : cornerSpeed(a);
        const v = Math.sqrt(vc * vc + 2 * BRAKE * d);
        if (v < tgt) tgt = v;
      }
    }
    // ---- what is in the way ---------------------------------------------
    this._leader(u, tgt, px, pz, onFoot);
    tgt = _lim.v;
    let hard = _lim.hard;
    // Include a withdrawing reinforcement after a drop in stars. It no
    // longer tracks the driver, but still shares the road on its way out.
    if (this.sees && this.P.giveSpace && !u.cordon && (!slow || !u.sees)) {
      const limit = warningSpeed(u,this.P,dPlayer);
      tgt = Math.min(tgt,limit);
      hard ||= u.speed > limit + 1;
    }

    // ---- arrived: there is nothing left to chase --------------------------
    const stop = chase && slow && !u.cordon ? approach(u,this.P,dPlayer) : null;
    let arrived = false;
    if (stop) {
      tgt = Math.min(tgt,stop.limit);
      hard ||= stop.hard;
      arrived = stop.limit < .3;
    }
    if (u.cordon) {
      tgt = Math.min(tgt, u.cordon.speedLimit(u));
      // Following a stationary queue approaches zero asymptotically.
      arrived = (tgt < .8 || u.stuckT > FOOT_STALL_T) && u.cordon.near(u);
    }
    // The nearest lane may end well short of a pedestrian or parked car.
    // If the crew can see the target but has stopped getting closer, park
    // on the road and cover the remaining distance on foot.
    if (stop && u.kind !== 'tank' && dPlayer < FOOT_DEPLOY_R) {
      if (dPlayer < u.bestD - 2) { u.bestD = dPlayer; u.bestAt = this._t; }
      else if (this._t - u.bestAt > FOOT_STALL_T) { arrived = true; u.stall = true; }
    } else { u.bestD = Infinity; u.bestAt = this._t; u.stall = false; }
    if (arrived) { tgt = 0; hard = true; }

    // ---- integrate -------------------------------------------------------
    if (u.speed < tgt) u.speed = Math.min(tgt, u.speed + ACCEL * dt);
    else u.speed = Math.max(tgt, u.speed - (hard ? BRAKE_HARD : BRAKE_SOFT) * dt);

    // Standing still on purpose is not being stuck. Without the `arrived` term
    // a unit that has correctly pulled up beside a parked player is released
    // twenty seconds later for making no progress, and the pursuit throws away
    // the one car that had actually done its job.
    driveLane(this,u,dt);
    // Measure after collision rejection. A throttle command into a wall
    // does not count as progress, even on a long frame.
    u.stuckT = (Math.abs(u.speed) < STUCK_V && !arrived) ? u.stuckT + dt : 0;
    u.y = this._roadY(u);
    this._write(u);
    if (chase && u.stuckT > STUCK_T) { this._letGo(u); return; }

    // Close, in sight, something on the ground to drive at: off the rail.
    if (this.sees && chase && tier && (slow ? stop?.pullUp : wantsFree(u, this.P, dist(u.x - px, u.z - pz), tier))) {
      enterFree(u, this.P, this._t, tier);
      return;
    }
    if (arrived && u.cordon && u.speed < .3) this._deploy(u, 2);
    else if (arrived) this._maybeDeploy(u, tier);
  }

  // A unit that has pulled up near a stopped player parks and puts its crew
  // out. Once: a unit with officers out is 'parked' until they are back in.
  _maybeDeploy(u, tier) {
    const P = this.P;
    if (u.release || u.dead || u.car?.driver?.dead || u.kind === 'tank' || !tier || !P.slow || !u.sees) return;
    if (this._t - P.slowSince < DEPLOY_SLOW_T) return;
    if (u.speed !== 0 || u.sub === 'reverse') return;
    if (!P.car && !P.onFoot) return;
    const d = dist(u.x - P.x, u.z - P.z);
    if (d > (u.stall ? FOOT_DEPLOY_R : DEPLOY_R) || !sameLevel(u.y,P.y,d) ||
        !this._los(u.x,u.z,P.x,P.z,d)) return;
    this._deploy(u, tier.cops);
  }

  _deploy(u, count) {
    // parked only when somebody actually got out: a unit with nobody left to
    // put on the street (or a full pool) keeps driving instead of standing
    const doors = u.cordon ? null : exitDoors(this,u,count);
    if (!this.officers.deploy(u, count, doors)) return;
    if (!u.car.patrolCrew) setDriver(u.car,null);
    u.mode = 'parked'; u.sub = ''; u.parkedAt = this._t;
    endResponse(this.traffic,u.car);
    u.speed = 0;
    if (u.car) { u.car.speed = 0; u.car._lat = 0; }
    this.stats.deploys++;
  }

  // Parked: the car is a solid, still thing (the solver may shove it, and we
  // keep what it did). When the crew is back in it leaves: back to the lane.
  _parked(u, dt) {
    const car = u.car;
    u.x = car.x; u.z = car.z; u.heading = car.heading;
    const s = car.speed ?? 0;
    car.speed = s > 0 ? Math.max(0, s - 8 * dt) : Math.min(0, s + 8 * dt);
    const x = car.x - Math.sin(car.heading) * car.speed * dt;
    const z = car.z - Math.cos(car.heading) * car.speed * dt;
    if (blockedMove(this,car,x,z,car.heading)) car.speed = 0;
    else { car.x = x; car.z = z; }
    u.x = car.x; u.z = car.z; u.speed = car.speed;
    if (s !== 0 || car._rammedT > 0) u.y = car.y = this._freeY(u);
    if ((car._rammedT ?? 0) > 0) car._rammedT = Math.max(0, car._rammedT - dt);
    if (car.mesh) { car.mesh.position.set(car.x, car.y, car.z); car.mesh.rotation.y = car.heading; }
    const O = this.officers;
    if (O.allDown(u)) {
      // nobody left to drive it: it stands where it is until you are far away
      if (!u.dead) { u.dead = true; this._letGo(u); u.releaseAt = Infinity; }
      return;
    }
    car.patrolCrew?.coverDriver();
    if (!O.allIn(u)) { u.parkedAt = this._t; return; }
    if (!car.patrolCrew && car.mesh?.userData?.carState?.driver === null) setDriver(car,undefined);
    if (this._t - u.parkedAt < LEAVE_T) return;
    if (!rejoin(this, u)) { u.mode = 'free'; enterFree(u, this.P, this._t, this.tier); }
  }

  // Follow the surface under this vehicle. Its own previous contact
  // distinguishes a bridge deck from the street below. P.y can be mid-jump.
  _freeY(u) {
    const world = this.traffic?.world ?? this.city;
    const near = Number.isFinite(u.y) ? u.y : u.car?.y;
    if (world?.surfaceY) {
      const y = world.surfaceY(u.x, u.z, near, u.contact ??= {})?.y;
      if (Number.isFinite(y)) return y;
    }
    const ground = this._groundAt?.(u.x, u.z);
    if (Number.isFinite(ground)) return ground;
    return near ?? 0;
  }

  _blocked(x, z) {
    const city = this.city;
    if (this._losOff || !city || typeof city.buildingAt !== 'function') return false;
    try { return !!city.buildingAt(x, z); } catch (err) { this._losOff = true; return false; }
  }

  // Traffic, other units and the player on foot cap the speed here. The
  // driver's stopping distance during a warning and the final approach to
  // a stopped vehicle are handled separately in police-arrival.js.
  _leader(u, tgt, px, pz, onFoot) {
    const fx = -Math.sin(u.heading), fz = -Math.cos(u.heading);
    let v = tgt, hard = false;
    const reach = TRAFFIC.lookAhead, reach2 = reach * reach;
    const cars = this.traffic?.cars;
    if (cars && !this.traffic.responses?.has(u.car)) {
      for (const o of cars) {
        const rx = o.x - u.x, rz = o.z - u.z;
        if (rx * rx + rz * rz > reach2) continue;
        const fwd = rx * fx + rz * fz;
        if (fwd <= 0 || fwd > reach) continue;
        if (Math.abs(fx * rz - fz * rx) > LAT_GATE) continue;
        if (!sameLevel(u.y, o.y, fwd)) continue;     // on another level (js/levelsep.js)
        const gap = fwd - ((u.car.len ?? 4.6) + (o.len ?? 4.6)) / 2;
        if (gap < TRAFFIC.stopGap) { v = 0; hard = true; }
        else { const fv = (gap - TRAFFIC.stopGap) / 2; if (fv < v) v = fv; }
      }
    }
    for (let i = 0; i < this._pool.length; i++) {
      const o = this._pool[i];
      if (o === u || o.free) continue;
      const rx = o.x - u.x, rz = o.z - u.z;
      if (rx * rx + rz * rz > reach2) continue;
      const fwd = rx * fx + rz * fz;
      if (fwd <= 0 || fwd > reach) continue;
      if (Math.abs(fx * rz - fz * rx) > LAT_GATE) continue;
      if (!sameLevel(u.y, o.y, fwd)) continue;
      const gap = fwd - ((u.car.len ?? 4.6) + (o.car?.len ?? 4.6)) / 2;
      if (gap < TRAFFIC.stopGap) { v = 0; hard = true; }
      else {
        // Braking behind a moving convoy depends on relative speed.
        const ahead = Math.max(0,o.speed*Math.cos(o.heading-u.heading));
        const room = gap-TRAFFIC.stopGap;
        v = Math.min(v,ahead+room/2,Math.sqrt(ahead*ahead+2*BRAKE*room));
      }
    }
    if (onFoot) {
      const rx = px - u.x, rz = pz - u.z;
      const fwd = rx * fx + rz * fz;
      if (fwd > 0 && fwd < reach && Math.abs(fx * rz - fz * rx) < LAT_GATE + 1) {
        const gap = fwd - 2.4;
        if (gap < FOOT_GAP) { v = 0; hard = true; }
        else { const fv = (gap - FOOT_GAP) / 2; if (fv < v) v = fv; }
      }
    }
    _lim.v = v; _lim.hard = hard;
  }

  // Compare the arms at a similar distance. A short link back into the
  // junction must not beat a longer street leading towards the suspect.
  _pickNext(e, tx, tz) {
    let best = null, score = Infinity;
    for (const c of e.b?.out ?? []) {
      if (!through(e,c)) continue;
      const d = Math.min(35,c.len);
      const q = poseOn(c,d,0);
      const cost = dist(q.x-tx,q.z-tz) + (c.cul ? 45 : 0);
      if (cost < score) { best = c; score = cost; }
    }
    return best;
  }

  _roadY(u) {
    const e = u.edge, rd = e.road;
    const world = this.traffic?.world ?? this.city;
    const terrain = world?.terrain ?? null;
    const along = e.off0 + e.offSign * u.s;
    const y = rd.br
      ? bridgeDeckHeight(rd, along, terrain)
      : (roadGradeY(rd, along, terrain) ?? (terrain?.heightAt(u.x, u.z) ?? 0));
    const own = (Number.isFinite(y) ? y : 0) + LAYER_Y.road;
    const surface = world?.surfaceY?.(u.x, u.z, own + 0.3);
    return surface ? own + surfaceLift(own, surface.y, surface.road) : own;
  }

  // Publish the pose onto the car AND onto its mesh. vehicles.update() would do
  // the mesh for us — it syncs every car it owns from x/z/y/heading — but only
  // if main.js happens to call it after us, and a police car one frame behind
  // its own position is exactly the kind of stutter nobody can source. Writing
  // both makes the order not matter, which is what traffic.js does too.
  _write(u) {
    const car = u.car;
    car.x = u.x; car.z = u.z; car.y = u.y;
    car.steer = u.steer;
    car.heading = u.heading;
    car.speed = u.speed;
    car.yaw = u.yaw; car._lat = u._lat;
    const m = car.mesh;
    if (m) {
      m.position.set(u.x, u.y, u.z);
      m.rotation.y = u.heading;
    }
  }

  // Slide on the heading left by the impact. Recovery can change the
  // route, never the pose, and needs a lane facing the new direction.
  _ram(u, dt) {
    const car = u.car;
    car._rammedT -= dt;
    const s = car.speed;
    car.speed = s > 0 ? Math.max(0, s - RAM_FRICTION * dt)
      : Math.min(0, s + RAM_FRICTION * dt);
    const x = car.x - Math.sin(car.heading) * car.speed * dt;
    const z = car.z - Math.cos(car.heading) * car.speed * dt;
    if (blockedMove(this,car,x,z,car.heading)) car.speed = 0;
    else { car.x = x; car.z = z; }
    u.x = car.x; u.z = car.z; u.heading = car.heading; u.speed = car.speed;
    // y is left exactly where it was: for the 2.5 s of a shunt the car has no
    // arc length worth trusting, and re-reading the road grade off a bogus one
    // would drop it through a bridge deck into the Labe.
    const m = car.mesh;
    if (m) { m.position.set(car.x, car.y, car.z); m.rotation.y = car.heading; }
    if (car._rammedT > 0) return;

    u.steer = car.steer ?? 0;
    u.kappa = Math.tan(u.steer) / (u.len * .6);
    if (!rejoin(this,u)) enterFree(u,this.P,this._t,this.tier);
  }

  // --------------------------------------------------------------- admin ----

  /**
   * Every unit gone, now. A restart, a teleport or a dev key is not a moment
   * for the polite drive-away: the cars are deleted where they stand, because
   * whatever is about to happen to the world would strand them anyway.
   */
  reset() {
    this.recognition.reset(this.traffic);
    for (let i = 0; i < this._pool.length; i++) this._drop(this._pool[i]);
    this.units.length = 0;
    this.cars.length = 0;
    this.blockers.length = 0;
    this.sees = false;
    this._t = this._now();
    this._recruitAt = 0;
    this.warning.stop();
    this._coldAt = 0;
    this.search.reset();
    this._lastX = this._lastZ = 0;
    this.tier = null;
    this.orders.reset();
    this.spikes.reset();
    this.air.reset();
    this.officers.reset();
    this.P.valid = false;
    this.P.giveSpace = false;
  }

  dispose() {
    this.reset();
    this.air.dispose();
    this.spikes.dispose();
    this.officers.dispose();
    this.gunfire.dispose();
    this.traffic = null;
    this.vehicles = null;
    this.wanted = null;
    this.city = null;
    this.scene = null;
  }
}

export default Police;
