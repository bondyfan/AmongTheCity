import { relaxed, soloPoliceOff } from './playrules.js';
import { roomRules } from './premium/rooms/environment.js';
import { RadioReports } from './police-radio/reports.js';

export const radioReports = new RadioReports();
// ==========================================================================
// Wanted — heat, stars, and being seen
//
// Four thresholds depend on heat alone. Five also requires twelve different
// reported casualties during this search. Repeated damage to one person,
// late calls and a later fatality can only upgrade that person's charge.
// The short incident window still merges callbacks without an identity.
// A patrol's own sight flag takes precedence over proximity, even nearby.
// Units with no sight test use the radius fallback.

// ── THE SEARCH: A STAR THAT BLINKS, AND A MINUTE TO GET AWAY ───────────────
//
// Frank, 25 Nov 2026: "kdyz mě policajt honí, tak ať je tam ta hvězdička a vidí
// mě, ale když mě nevidí, tak ať ta hvězdička bliká a do minuty ať se ztratí,
// pokud do minuty mě ten policajt nenajde od té doby, co bliká ta hvězdička."
//
// So the stars no longer wear off one at a time (the old decay, 28 s of calm
// and then 34 s of hiding per star, is gone). They hold their level for as
// long as the police are after you, and the only thing that takes them away is
// a SEARCH that fails:
//
//   seen       some unit has eyes on you (the latch below, SEEN_HOLD after the
//              last sighting). The stars are solid.
//   searching  nobody has had you for SEEN_HOLD. The stars blink (main.js puts
//              .lost on the HUD row) and the search clock runs from that moment.
//   lost       LOST_T (60 s) of searching without a single sighting: clear().
//              Every level the same, one star or five.
//
// A sighting at any point makes them solid again and the next search starts
// from zero. So does a fresh crime: add() is a REPORT (somebody saw it and
// rang it in), which tells the police where you are just as an eye would, so it
// holds the stars solid for SEEN_HOLD (`_heardAt`) without pretending a unit is
// looking at you (seen() stays the eyes alone).
//
// THE POLICE CAN STILL GET THERE. The old decay waited 28 s before bleeding at
// all, because a patrol 520 m away needs 40 to 60 s to arrive. A search is a
// full minute after the report's hold, which is the same window, and while you
// are wanted js/police.js keeps drafting the patrols nearest to you: one that
// turns into your street and sees you ends the search.
//
// THE CLOCK RULES ARE UNCHANGED. Everything is an absolute deadline against
// _now; the search ends at max(_seenAt, _heardAt) + LOST_T, which needs no
// counter and cannot be ticked twice by three substeps.
//
// ── HYSTERESIS, AND WHAT IT IS REALLY PROTECTING ───────────────────────────
//
// A bare threshold makes the star ladder a knife edge, and heat spends most of
// its life sitting on one: the last crime is what put it there. (Since the
// search replaced the decay, heat only climbs and then clears, so the downward
// half is idle; it is kept because the ladder is the one place that knows it.) A player at two stars trading punches sits at 45.4, 45.1, 44.9 → one
// star, punches → 71 → two stars, decays → one star, over and over.
//
// The HUD flicker is the visible half of that and the cheap half. The
// expensive half is onStars: police.js listens on that edge to decide whether a
// pursuit exists, so a star that toggles twelve times is twelve pursuits spawned
// and despawned — cars appearing and vanishing at the end of the street, which
// looks less like a bug and more like the world being broken. So stars go UP at
// STAR_AT[n] and only come DOWN at STAR_AT[n] − HYST × (band width), and HYST is
// 0.18 because that is about five seconds of decay at every band's own rate:
// long enough that a star, once earned, has to be properly lost, short enough
// that it never reads as the meter being stuck.
//
// The same idea guards `seen` from the other direction. It is a LATCH, not an
// instantaneous test: any qualifying unit stamps _seenAt = now + SEEN_HOLD (2 s),
// so a patrol car weaving in and out of sight cannot make the stars flicker
// between solid and blinking at frame rate, and "they had eyes on me a second
// ago" correctly still counts as being seen.
//
// ── THE CLOCK ──────────────────────────────────────────────────────────────
//
// Every cooldown in here is an ABSOLUTE DEADLINE against this module's own
// stepped clock, for the reason js/chatter.js's header spends forty lines on: a
// countdown nobody ticks is a silent bug that every test still passes. Nothing
// in this file counts down.
//
// The clock is `_now`, advanced by update() alone, and NOT worldT(). js/vitals.js
// argues this for regeneration and the argument is stronger here: on a wall
// clock, alt-tabbing for two minutes would clear your wanted level while the
// pursuit cars sat frozen in a hidden tab, and you would come back clean with
// three police Octavias parked around you. On a stepped clock a frozen game
// freezes the sight latch and the search together: the whole state stops
// being consistent with itself, instead of half of it advancing.
//
// update() is safe called several times per rendered frame (main.js clamps dt to
// 50 ms and loops): every deadline (the latch, the report, the end of the
// search) is compared against the same monotonic _now whichever substep asks,
// so three partial steps end the search exactly when one whole one would.
//
// ── DETERMINISM: NONE, ON PURPOSE ──────────────────────────────────────────
//
// This is the player's own local state, exactly like the traffic horn
// (traffic.js:2291) and exactly like js/vitals.js's HP. It is not a function of
// the world seed and it never will be, because the input is what YOU did. Two
// clients are SUPPOSED to disagree about your wanted level — in co-op you and
// the other player have committed different crimes and are wanted for different
// things, and a shared star meter would be the bug.
//
// Local divergence is survivable because this module moves nothing in the shared
// world. It publishes a number and an edge. Whoever converts that edge into cars
// on the street owns the question of whether those cars are shared, and that
// question belongs in js/police.js's header, not in this one.
//
// Only the current play rules are read. No clock, wallet, three.js or DOM.
//
// PER-FRAME COST. No object, array or closure literal on any path update()
// touches. The sight scan runs at SIGHT_HZ (4 Hz) against an absolute deadline —
// sight is not a per-frame quantity and SEEN_HOLD is twenty-four times the
// sample interval, so nothing can be missed — and it indexes police.units
// directly when it is array-shaped, which is the case that will actually run.
// The one path that does allocate is add(), which normalises a crime name: that
// is an EVENT path taken a few times a minute, not a frame path, and the house
// rule is about the second kind.
// ==========================================================================

// ---- the crimes, and what each is worth ----------------------------------
// Czech nouns because they end up on the HUD next to the stars. Lower case: the
// caller capitalises if its typography wants that. The heat column is tuned
// against STAR_AT below.
//
//   rvacka   22  one punch is a nuisance: one star, and so is the second (44,
//                still under 45). The THIRD is two stars — a scuffle is one
//                thing and a man who will not stop hitting people is another.
//                It was 26 for an afternoon, which made two punches (52) cost
//                exactly what a killing costs, and that is not a ladder anybody
//                would believe.
//   kradez   24  taking a car is a shade worse than a punch: property crime
//                with an owner who reports it. Still one star, as the genre
//                established and as players expect.
//   srazeni  34  first knockdown. Several people struck in one pass share
//                a charge based on the worst injury and the number involved.
//   ujeti    18  never happens alone — it lands on top of a srazeni, and
//                34 + 18 = 52 is the point: stop and it is one star, drive
//                away and it is two. That is a whole mechanic for one row.
//   zabiti   52  one killing is two stars, four separate ones bring military support.
//   naraz    50  ramming a police car is very nearly a killing, and it is the
//                one crime you can commit against a stationary patrol with a
//                clean record.
const CRIMES = Object.freeze({
  vniknuti: Object.freeze({ key: 'vniknuti', heat: 20, noun: 'neoprávněné vniknutí' }),
  strelba: Object.freeze({ key: 'strelba', heat: 24, noun: 'střelba' }),
  postreleni: Object.freeze({ key: 'postreleni', heat: 38, noun: 'postřelení' }),
  rvacka:  Object.freeze({ key: 'rvacka',  heat: 22, noun: 'rvačka' }),
  zabiti:  Object.freeze({ key: 'zabiti',  heat: 52, noun: 'zabití' }),
  srazeni: Object.freeze({ key: 'srazeni', heat: 34, noun: 'sražení chodce' }),
  ohrozeni: Object.freeze({ key: 'ohrozeni', heat: 18, noun: 'opakované ohrožení chodců' }),
  ujeti:   Object.freeze({ key: 'ujeti',   heat: 18, noun: 'ujetí od nehody' }),
  kradez:  Object.freeze({ key: 'kradez',  heat: 24, noun: 'krádež auta' }),
  naraz:   Object.freeze({ key: 'naraz',   heat: 50, noun: 'náraz do policie' }),
  // pulling a driver out of his car where somebody can see it: two stars on
  // the spot (46 is one over the second line), and they come to arrest you
  prepadeni: Object.freeze({ key: 'prepadeni', heat: 46, noun: 'přepadení řidiče' }),
  // traffic offences seen by the police (js/roadlaw.js): one star and no more,
  // the caller tops the heat up to its cap rather than adding the full price
  rychlost: Object.freeze({ key: 'rychlost', heat: 26, noun: 'překročení rychlosti' }),
  cervena:  Object.freeze({ key: 'cervena',  heat: 26, noun: 'jízda na červenou' }),
  // crimes against the police themselves (js/crimelaw.js: they always count,
  // the police are the witness): two stars for laying hands on one, three for
  // killing one, as in GTA
  napadeni_policisty: Object.freeze({ key: 'napadeni_policisty', heat: 46, noun: 'napadení policisty' }),
  zabiti_policisty:   Object.freeze({ key: 'zabiti_policisty',   heat: 80, noun: 'zabití policisty' }),
  napadeni_zachranare: Object.freeze({ key: 'napadeni_zachranare', heat: 46, noun: 'napadení záchranáře' }),
  zabiti_zachranare: Object.freeze({ key: 'zabiti_zachranare', heat: 80, noun: 'zabití záchranáře' }),
});
export { CRIMES };

// Seven people are wiring this at once and they will not all spell a key the
// same way. `zabiti`, `zabití`, `ZABITI` and `kradez_auta` all have to land on
// the same row, because the alternative is a crime that charges the fallback
// price and a bug nobody notices for a week. Normalisation is fold to lower
// case, strip diacritics, drop everything that is not a letter — so the Czech
// noun itself is a valid key, which is what a caller reaching for the HUD
// string will naturally pass.
const _INDEX = new Map();
function normKey(s) {
  // NFD splits 'á' into 'a' + U+0301; the range U+0300–U+036F is the whole
  // combining-diacritics block, so this is diacritic-stripping without a table.
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z]/g, '');
}
for (const k in CRIMES) {
  const row = CRIMES[k];
  _INDEX.set(normKey(k), row);          // 'rvacka'
  _INDEX.set(normKey(row.noun), row);   // 'srazenichodce', 'ujetiodnehody', …
}
// The short forms of the two-word nouns, so 'srazeni' and 'kradez' work too.
_INDEX.set('srazeni', CRIMES.srazeni);
_INDEX.set('ujeti', CRIMES.ujeti);
_INDEX.set('kradez', CRIMES.kradez);
_INDEX.set('naraz', CRIMES.naraz);

// A name we do not know still has to cost something — dropping it silently is
// how a whole category of crime turns out to have been free since March. It
// costs a punch, and it complains ONCE per distinct name so the wiring bug is
// visible without becoming a per-frame console flood.
const UNKNOWN_HEAT = CRIMES.rvacka.heat;
const _warned = new Set();

// ---- the ladder ----------------------------------------------------------
// Four separate kills or three lethal attacks on police bring military support.
// The fifth threshold also requires a large number of distinct victims.
const STAR_AT = Object.freeze([0, 18, 45, 80, 200, 240]);
export const MAX_WANTED_VICTIMS = 12;
const INJURIES = new Set(['postreleni', 'srazeni', 'zabiti', 'napadeni_policisty', 'zabiti_policisty',
  'napadeni_zachranare', 'zabiti_zachranare']);
const HEAT_MAX = 260;

const HYST = 0.18;        // a star is lost 18 % of its band BELOW where it was won
const SEEN_HOLD = 2;      // s that one sighting (or one report) keeps the stars solid
const LOST_T = 60;        // s of searching without a sighting before the stars go
const COINCIDE = 0.4;     // s — crimes this close together are one incident

const SEE_R_FOOT = 62;    // m — see the street-grid argument in the header
const SEE_R_CAR = 88;     // m — a car is bigger, louder, and on their road
const INSIDE_K = 0.35;    // × the radius when ctx.inside says you are indoors
const LOCK_R = 150;       // m — how far a unit's own `sees` flag is believed
const SIGHT_HZ = 4;       // scans/s: SEEN_HOLD is 8 samples wide, so nothing is missed
const SIGHT_DT = 1 / SIGHT_HZ;

// A single step is never more than main.js's 50 ms clamp. Anything past 0.25 s
// is a debugger or a tab that was hidden, and neither of those is time the
// player spent evading the police — clamping is what stops an alt-tab from
// being an escape route.
const DT_MAX = 0.25;

// Derived once at load, never at runtime: where each star would be lost again,
// 18 % of its band below where it was won (see HYSTERESIS).
const DROP_AT = new Float64Array(6);
for (let s = 1; s <= 5; s++) DROP_AT[s] = STAR_AT[s] - HYST * (STAR_AT[s] - STAR_AT[s - 1]);

// ---- state ---------------------------------------------------------------
let _heat = 0;
let _stars = 0;
let _testTheft = false;
let _searchId = 0;        // distinguish clear + new report between two police steps
let _now = 0;             // this module's own stepped clock — see THE CLOCK
let _seenAt = 0;          // deadline: they had eyes on you until this
let _heardAt = 0;         // deadline: a fresh report holds the stars solid until this
let _scanAt = 0;          // deadline: next sight scan
let _incAt = 0;           // deadline: the open incident closes at this
let _incHeat = 0;         // the peak already charged inside the open incident
let _incPeople = 0;
let _victims = 0;
let _injuries = new WeakMap();
let _collisions = new WeakMap();
let _crime = '';          // Czech noun of the most serious recent charge
// Local diagnostics only. Never retain actors, coordinates, free-form
// labels or wall-clock timestamps. Excluded from snapshot() and networking.
const _starEvents = [];
const REPORT_SOURCES = new Set(['police', 'road', 'call', 'restore']);

const _starFns = [];
const _noCtx = Object.freeze({});

// ---- helpers -------------------------------------------------------------

/** Where in the ladder `h` sits, ANCHORED on the star you already had. Rising
 *  uses STAR_AT, falling uses DROP_AT — the gap between the two IS the
 *  hysteresis, and anchoring is what makes it path-dependent rather than a
 *  second threshold table nobody can keep in step with the first. */
function ladder(h, prev) {
  if (_testTheft) return 6;
  let s = prev < 0 ? 0 : prev > 5 ? 5 : prev;
  while (s < 5 && h >= STAR_AT[s + 1]) s++;
  while (s > 0 && h < DROP_AT[s]) s--;
  return _victims < MAX_WANTED_VICTIMS ? Math.min(s, 4) : s;
}

/** A listener that throws must not take the wanted system with it. vitals.js
 *  fires its own callbacks the same way and for the same reason: one TypeError
 *  raised inside stepGame froze co-op on the last drawn frame, every frame. A
 *  HUD that fails to update is a bug; a dead renderer is a dead game. */
function fire(stars, prev, reason) {
  for (let i = 0; i < _starFns.length; i++) {
    try { _starFns[i](stars, prev, reason); } catch (e) { console.warn('[wanted] listener:', e); }
  }
}

/** Recompute the star count and announce the EDGE if it moved. Called once per
 *  update() and once per charged crime — never inside a loop, so a rampage that
 *  crosses two thresholds in one lump fires one call with (3, 1) rather than
 *  two, which is exactly what a pursuit spawner wants to hear. */
function relevel(reason, source = 'direct', occurredAt = _now) {
  const s = ladder(_heat, _stars);
  if (s === _stars) return;
  const prev = _stars;
  _stars = s;
  if (s > prev) {
    if (_starEvents.length === 12) _starEvents.shift();
    _starEvents.push(Object.freeze({ from:prev, to:s, reason:reason ?? 'other',
      source:REPORT_SOURCES.has(source) ? source : 'direct',
      occurredAt:Number.isFinite(occurredAt) ? occurredAt : _now, awardedAt:_now }));
  }
  fire(s, prev, reason);
}

/** Read a unit's world position. police.units may hold cars directly or hold
 *  records that wrap one; both are cheap to support and guessing wrong would
 *  mean the sight test silently never fires. NaN when there is nothing to read,
 *  which fails the range comparison rather than passing it. */
function unitX(u) { return typeof u.x === 'number' ? u.x : (u.car ? u.car.x : NaN); }
function unitZ(u) { return typeof u.z === 'number' ? u.z : (u.car ? u.car.z : NaN); }

/** The live controller has already checked visibility and identification.
 *  Keep the lock distance guard and the fallback for bare unit lists. */
function anyEyesOn(c, src = c.police) {
  if (!src) return false;
  // Accept the module or the bare list: main.js may hand over either, and a
  // wanted level that quietly never decays because it was handed the wrong
  // shape is not a failure anybody would think to look for.
  const units = src.units !== undefined ? src.units : src;
  if (!units) return false;

  const px = c.x, pz = c.z;
  if (!Number.isFinite(px) || !Number.isFinite(pz)) return false;   // cannot judge

  // Aircraft must actually see you. Flying over a hiding place is not enough.
  if (src.air?.sees) {
    for (const u of src.air.units) {
      if (u.sees && (u.x - px) ** 2 + (u.z - pz) ** 2 <= LOCK_R ** 2) return true;
    }
  }
  // A dismounted patrol may be far from its parked car or helicopter.
  if (src.officers?.out) for (const r of src.officers.out) {
    if (r.sees && r.unit && !r.unit.release && r.state !== 'down' &&
        (r.x-px)**2 + (r.z-pz)**2 <= LOCK_R**2) return true;
  }

  let r = c.onFoot === false ? SEE_R_CAR : SEE_R_FOOT;
  // Optional and currently unset by anybody: the day interiors publishes "the
  // player is inside a building", this turns the one acknowledged cost of the
  // range model into a mechanic. Until then it reads a field nobody writes.
  if (c.inside) r *= INSIDE_K;
  const r2 = r * r, lock2 = LOCK_R * LOCK_R;

  // Indexed when it is array-shaped — which is what `police.units` is — so the
  // common path allocates nothing at all. The for..of fallback costs one
  // iterator per SCAN, i.e. four a second, and only for a Set or a generator.
  const n = typeof units.length === 'number' ? units.length : -1;
  if (n >= 0) {
    for (let i = 0; i < n; i++) {
      const u = units[i];
      if (u && eyes(u, px, pz, r2, lock2)) return true;
    }
    return false;
  }
  for (const u of units) if (u && eyes(u, px, pz, r2, lock2)) return true;
  return false;
}

/** One unit against one player position. `u.sees` is the pursuit's own state —
 *  police.js knows whether it has locked on, and that is better information
 *  than any distance — but it is believed only inside LOCK_R, because a module
 *  that set the flag at spawn would otherwise make heat undecayable from half a
 *  kilometre and turn a wanted level into a life sentence. */
function eyes(u, px, pz, r2, lock2) {
  const dx = unitX(u) - px, dz = unitZ(u) - pz;
  const d2 = dx * dx + dz * dz;
  if (!(d2 >= 0)) return false;             // NaN from an unreadable unit
  // a unit that ran its own sight test is believed (see the header, 25 Nov 2026)
  if (typeof u.sees === 'boolean') return u.sees && d2 <= lock2;
  return d2 <= r2;
}

let _rAmt = 0, _rNoun = '', _rKey;

/**
 * Work out what this call is charging and what to call it. Deliberately
 * forgiving about argument order and type, because the alternative is a wiring
 * mistake that charges the wrong price silently:
 *
 *   add(52, 'zabiti')      explicit price, name resolved to 'zabití' for the HUD
 *   add('zabiti')          both out of the table
 *   add('zabiti', 60)      table row, caller's price
 *   add(12, 'něco')        explicit price, caller's own label passed through
 *   add('kradezauta')      normalised onto krádež auta
 */
function resolve(a, b) {
  let amt = NaN, row = null, label = '';

  // A string in EITHER position is looked up; a number in either position is
  // an explicit price and the later one wins, which is the only ordering that
  // makes both (price, kind) and (kind, price) mean what they read as.
  if (typeof a === 'number') amt = a;
  else if (typeof a === 'string') { row = _INDEX.get(normKey(a)) || null; if (!row) label = a; }

  if (typeof b === 'number') amt = b;
  else if (typeof b === 'string') {
    const hit = _INDEX.get(normKey(b));
    if (hit) row = hit; else if (!row) label = b;
  }

  // Only a name we could neither price nor recognise is a wiring bug worth
  // shouting about. A caller who passed their own number AND their own label
  // knew what they were doing — 'výtržnictví' for 12 is a legitimate one-off,
  // not a typo — so it is charged as asked and passes through to the HUD silently.
  const priced = Number.isFinite(amt);
  if (!priced) amt = row ? row.heat : UNKNOWN_HEAT;
  if (!row && !priced && label && !_warned.has(label)) {
    _warned.add(label);
    console.warn('[wanted] unknown crime "' + label + '" — charged ' + UNKNOWN_HEAT);
  }

  _rAmt = amt > 0 ? amt : 0;
  _rNoun = row ? row.noun : label;
  _rKey = row?.key;
}

// ---- public --------------------------------------------------------------

/** The raw scalar. Nothing outside a debug overlay should read this — the
 *  player is told about stars, not about points. */
export function heat() { return _heat; }

/** Regular heat reaches five. Leaving the proving ground is a separate alert. */
export function stars() { return _stars; }
// Check a handover before a scene loads, without restoring into live play.
export function savedStars(record) { return Number.isFinite(record?.heat) && record.heat >= STAR_AT[1]; }
export function searchId() { return _searchId; }
export function victims() { return _victims; }

// The dealer's tracker reports the car without inventing witnesses or injuries.
// In a world with police switched off, briefly show the
// alert. Do not retain it in a checkpoint or turn on police in that world.
export function testDriveTheft() {
  _testTheft = true;
  _crime = 'krádež předváděcího vozu';
  _heat = HEAT_MAX;
  _heardAt = _now + SEEN_HOLD;
  relevel('testDriveTheft');
  return !relaxed && !soloPoliceOff && roomRules?.police !== false;
}

// A refused stop is a floor, not another collision or a charge in the
// current incident. Preserve its peak so an actual new offence still counts.
export function ignoreStopOrder() {
  if (relaxed || soloPoliceOff || _stars !== 1) return false;
  _heat = STAR_AT[2];
  _crime = 'neuposlechnutí výzvy';
  relevel('neuposlechnuti', 'police');
  return true;
}

// A reload recreates all actors. Carry the count, never live scene objects.
// Old saves have no reliable casualty history and cannot infer it from heat.
export function snapshot() {
  if (_testTheft && (relaxed || soloPoliceOff || roomRules?.police === false)) return { heat:0, crime:'', victims:0 };
  return { heat:_heat, crime:_crime, victims:_victims, ...(_testTheft ? { testTheft:true } : {}) };
}

export function restore(record) {
  clear();
  if (relaxed || soloPoliceOff || !Number.isFinite(record?.heat) || record.heat <= 0) return;
  _heat = Math.min(HEAT_MAX, record.heat);
  _testTheft = _heat === HEAT_MAX && record.testTheft === true && roomRules?.police !== false;
  _crime = typeof record.crime === 'string' ? record.crime : '';
  if (Number.isInteger(record.victims)) _victims = Math.max(0, Math.min(MAX_WANTED_VICTIMS, record.victims));
  _heardAt = _now + SEEN_HOLD;
  relevel('restore', 'restore');
}

/** How far through the CURRENT star you are, 0..1 — for a HUD that wants to
 *  show the next star filling rather than just the icons. Pinned at 1 on five,
 *  because there is nothing above it to fill towards. */
export function frac() {
  if (_stars >= 5) return 1;
  const lo = STAR_AT[_stars], hi = STAR_AT[_stars + 1];
  const raw = (_heat - lo) / (hi - lo);
  const f = _stars === 4 ? Math.min(raw, _victims / MAX_WANTED_VICTIMS) : raw;
  return f > 0 ? (f < 1 ? f : 1) : 0;
}

/** The Czech noun of the most serious thing in the most recent incident, or ''
 *  — a HUD ticker line ("hledán pro: zabití"). Survives the incident closing;
 *  cleared only by clear() and reset(). */
export function lastCrime() { return _crime; }
export function time() { return _now; }
export function lastStarEvent() { return _starEvents.at(-1) ?? null; }
export function starEvents() { return _starEvents.slice(); }

/** True while the police can currently see you — a LATCH with SEEN_HOLD of
 *  memory, so it cannot chatter at frame rate as a car crosses the radius. It
 *  is only ever refreshed while you are wanted: at zero stars nobody is looking
 *  for you, which is also why the scan is skipped in the 99 % case. */
export function seen() { return _now < _seenAt; }

// A witness need not have a pursuit slot. Apply the same distance guard
// to a verified observer as to the units in the regular list.
export function confirmSight(player, police, witness = null) {
  const close = witness === true || (witness &&
    (witness.x-player.x)**2 + (witness.z-player.z)**2 <= LOCK_R**2);
  if (_stars > 0 && (close || anyEyesOn(player,police)))
    _seenAt = _now + SEEN_HOLD;
}

/** True while you are wanted and nobody has you: the stars blink (main.js puts
 *  .lost on #wanted) and the search runs out LOST_T after it began. */
export function searching() {
  return _stars > 0 && _now >= (_seenAt > _heardAt ? _seenAt : _heardAt);
}

/** Seconds the current search has left, LOST_T when none is running. */
export function searchLeft() {
  if (!searching()) return LOST_T;
  const left = (_seenAt > _heardAt ? _seenAt : _heardAt) + LOST_T - _now;
  return left > 0 ? left : 0;
}

// Price the worst outcome once, plus 8 for each of the next three people.
// A continuing rampage adds 24 per person from the fifth onwards. Even
// twelve nonfatal knockdowns in one pass can reach the fifth star (250).
// Only successful reports enter this total, in any order.
function collisionCharge(collision, amount, newVictim) {
  let group = _collisions.get(collision);
  if (!group) {
    group = { peak: 0, count: 0 };
    _collisions.set(collision, group);
  }
  const upgrade = Math.max(0, amount - group.peak);
  group.peak += upgrade;
  if (newVictim) group.count++;
  if (!newVictim || group.count === 1) return upgrade;
  return upgrade + (group.count <= 4 ? 8 : 24);
}

/**
 * Raise the heat. `n` is the amount and `crime` the Czech noun for the HUD —
 * but see resolve(): a crime KEY in either position is looked up in CRIMES, so
 * `add('zabiti')`, `add(52, 'zabiti')` and `add(CRIMES.zabiti.heat,
 * CRIMES.zabiti.noun)` all do the same thing and none of them can be spelled
 * into a silent no-op.
 *
 * The optional victim links repeated reports of the same injury.
 * Returns the additional charge, zero for a duplicate.
 */
export function add(n, crime, victim = null, source = 'direct', occurredAt = _now, collision = null) {
  if (relaxed || soloPoliceOff || (roomRules?.police === false && !_stars)) return 0;
  resolve(n, crime);
  let amt = _rAmt;
  const noun = _rNoun;
  if (!(amt > 0)) return 0;

  if (_now >= _incAt) {
    _incAt = _now + COINCIDE;
    _incHeat = _incPeople = 0;
  }
  const who = victim?.casualty ?? victim;
  if (who && typeof who === 'object' && INJURIES.has(_rKey)) {
    const prior = _injuries.get(who);
    if (prior && prior.amount >= amt) return 0;
    radioReports.report(_rKey, _now, who, collision);
    _injuries.set(who, { amount: amt, collision });
    if (!prior) _victims = Math.min(MAX_WANTED_VICTIMS, _victims + 1);
    // Keep the full severity for duplicate detection even when this
    // person's contribution to a multi-person collision is smaller.
    const samePass = collision && (!prior || prior.collision === collision);
    _incPeople += samePass ? collisionCharge(collision, amt, !prior) : amt - (prior?.amount ?? 0);
    amt = _incPeople;
  } else if (amt > _incHeat) radioReports.report(_rKey, _now);
  if (amt <= _incHeat) {
    relevel(_rKey, source, occurredAt); // a new casualty can unlock five even at the heat cap
    return 0;
  }
  const peak = amt;
  amt -= _incHeat;
  _incHeat = peak;
  if (noun) _crime = noun;          // the label follows the heaviest charge

  _heat += amt;
  if (_heat > HEAT_MAX) _heat = HEAT_MAX;
  // Every charge is a REPORT: they know where you are, so the stars hold solid
  // for SEEN_HOLD and the next search starts from zero after it. An absolute
  // deadline: nothing in this file counts down, so nothing can rot.
  _heardAt = _now + SEEN_HOLD;
  relevel(_rKey, source, occurredAt);
  return amt;
}

/**
 * One step. ctx = { x, z, onFoot, car, police }, all optional — a missing
 * `police` simply means nobody can see you, which is the correct reading of
 * "the police module is not wired yet" and not a reason to throw.
 *
 * The live controller reports its own observations AFTER this clock step.
 * Scanning the previous step here could attach a sighting to a different
 * car. Bare unit lists still use the sampled compatibility path.
 */
export function update(dt, ctx) {
  const step = Number.isFinite(dt) && dt > 0 ? (dt > DT_MAX ? DT_MAX : dt) : 0;
  _now += step;
  const c = ctx || _noCtx;
  if (_testTheft) {
    if (relaxed || soloPoliceOff || roomRules?.police === false) {
      if (_now >= _heardAt + 4) clear();
      return;
    }
    if (c.car?.testDrive === 'stolen') _heardAt = _now + SEEN_HOLD;
  }

  // Sample legacy callers only while wanted.
  if (_stars > 0 && !c.police?.reportsSight && _now >= _scanAt) {
    _scanAt = _now + SIGHT_DT;
    confirmSight(c);
  }

  // THE SEARCH. Nobody has had you (or heard of you) since max(_seenAt,
  // _heardAt), the stars have been blinking since then, and LOST_T after it
  // they have lost you: every star at once. A residue under the first star
  // goes the same way.
  if (_heat > 0 && _now >= (_seenAt > _heardAt ? _seenAt : _heardAt) + LOST_T) { clear('escaped'); return; }
  relevel();
}

/**
 * You lost them, you were arrested, or you paid the fine: the record goes to
 * zero and the pursuit is told to stand down through the same onStars edge it
 * was started on. The clock and the listeners survive — this is an event in the
 * session, not the end of it. Only a gameplay outcome can settle a saved
 * pursuit. A reset, profile change or restore calls clear without a reason.
 */
export function clear(reason) {
  _searchId++;
  radioReports.clear();
  _heat = 0;
  _testTheft = false;
  _seenAt = 0;
  _heardAt = 0;
  _incAt = 0;
  _incHeat = _incPeople = _victims = 0;
  _injuries = new WeakMap();
  _collisions = new WeakMap();
  _crime = '';
  relevel(reason);
}

/**
 * New game, or a dev key. Everything, including the clock.
 *
 * It fires onStars(0, prev) through clear() rather than assigning _stars = 0
 * quietly, because a listener that missed the edge would be left holding a
 * pursuit for a player who no longer exists. Subscriptions are NOT dropped:
 * main.js registers once at boot, and unhooking the police on a restart would
 * leave a city with no law in it and no error to explain why.
 */
export function reset() {
  clear();                 // fires the stand-down edge while _stars is still real
  _now = 0;
  _scanAt = 0;
  _starEvents.length = 0;
  _warned.clear();         // a fresh session gets to hear about its wiring again
}

/** fn(stars, prev, reason) fires once per change, never per frame, and never twice
 *  for one lump of heat even when it crosses two thresholds at once. */
export function onStars(fn) { if (typeof fn === 'function') _starFns.push(fn); }

// A bundled default as well as the named exports, because `new Police({ wanted })`
// wants an object and `import * as wanted` and `import wanted from` should not be
// a decision anybody has to get right. Every function above is module-level and
// closes over nothing, so neither form can lose its binding.
export default { CRIMES, radioReports, heat, stars, victims, snapshot, restore, frac, lastCrime, time, lastStarEvent, starEvents,
  seen, searchId, confirmSight, searching, searchLeft, ignoreStopOrder, testDriveTheft, add, update, clear, reset, onStars };
