// ==========================================================================
// World clock — the one time base every client in the room agrees on.
//
// WHY THIS EXISTS. The day used to be a local accumulator: `game.tod` started
// at START_TOD on boot and grew by dt/DAY_LENGTH every frame. Two players
// therefore ran two different days. A minute of extra loading = a permanent
// in-game hour apart, and it is not just cosmetic: main.js scales traffic
// density by the hour (TRAFFIC_HOURS runs 0.06 at 03:00 against 1.45 at
// 16:00 — a 24× spread), so a co-op session could not have matching traffic
// even in principle while the two clocks disagreed. Sky, street lights,
// headlights and car counts all hang off this one number.
//
// THE FIX, in one sentence: world time is a pure function of the real wall
// clock, so nobody has to seed anything or send a tick over the wire.
//
//   worldT()  = (sharedNow() − WORLD_EPOCH_MS) / 1000        seconds, monotonic
//   tod()     = frac(START_TOD + worldT() / DAY_LENGTH)      0..1, 0 = midnight
//
// Both machines have NTP, so `sharedNow()` is just their own wall clock, plus
// a small offset learned from the server's WELCOME. That is the whole design:
// no per-frame sync, no authority tick, no protocol change.
//
// WHAT IF SOMEBODY'S CLOCK IS WRONG? Three cases, and none of them is fatal:
//
//  1. Wrong clock, playing SOLO. setEpoch() was never called with a server
//     time, so world time follows their own wall clock. They get a different
//     hour than anyone else — and it does not matter, because there is nobody
//     to disagree with. The sky is still coherent, the day still runs.
//  2. Wrong clock, joining a room. WELCOME carries the server's `Date.now()`;
//     setEpoch() anchors us to THAT value, not to ours, so the whole error is
//     cancelled the moment we connect no matter how large it is (minutes,
//     hours, a laptop that booted with a dead RTC in 1970). Sync accuracy
//     then depends only on the network, not on either machine's clock.
//  3. Clock stepped MID-SESSION (NTP correction, user edits it, laptop wakes
//     from sleep). We never read Date.now() per frame — the clock advances on
//     performance.now(), which no OS clock step can move. A step is noticed
//     only by the lazy re-anchor below, and while we are server-synced it is
//     absorbed so shared time does not jump.
//
// ACCURACY. Without a round-trip measurement the anchor is late by one
// network leg (~10–60 ms EU-internal) — already inside the ~50 ms budget and
// the same order as NTP's own error. Pass `rttMs` and we subtract half of it,
// which drops the bias to the path asymmetry (single-digit ms). Repeated
// calls keep the LOWEST-rtt sample, the classic NTP heuristic, because a
// sample that took longer to arrive is a worse measurement, not a newer one.
//
// MONOTONICITY. worldT() never goes backwards under normal operation:
// corrections up to CLOCK.stepMs are SLEWED (the offset moves at 0.2 ms per
// ms while real time moves 1 ms per ms, so shared time still advances at
// 0.8× worst case, never negative). The one exception is deliberate: a
// correction larger than CLOCK.stepMs — i.e. a genuinely broken clock — is
// stepped, because slewing an hour would take five days. Consumers must
// tolerate that single jump at join time. Traffic lights and deterministic
// spawns do, since they read worldT() fresh every frame instead of
// integrating it; anything that keeps its own accumulator must not.
//
// UNITS. Seconds, double precision, and NOT wrapped — worldT() is a few tens
// of millions and climbing. That is exact in a float64 (a double still
// resolves ~10 ns there) but it is NOT safe in a float32 shader uniform,
// where 2e7 quantises to ~2 s steps. Shaders want worldPhase(period).
// ==========================================================================

import { DAY_LENGTH, START_TOD, WORLD_EPOCH_MS, CLOCK } from './config.js';
import { todShift } from './regions.js';
import { roomRules } from './premium/rooms/environment.js';

// A clock that cannot be moved by the OS. performance.now() is monotonic and
// immune to wall-clock steps; Date.now() is neither. Node exposes it as a
// global too, so the headless tests take the same path the browser does.
const mono = (typeof performance !== 'undefined' && typeof performance.now === 'function')
  ? () => performance.now()
  : () => Date.now();

// Our local wall clock, rebuilt from a fixed anchor plus monotonic elapsed
// time: localNow() = _wallAnchor + (mono() − _monoAnchor).
let _monoAnchor = mono();
let _wallAnchor = Date.now();

let _offsetMs = 0;        // shared = local + this. Slews toward _targetMs.
let _targetMs = 0;        // where the last accepted sample wants the offset.
let _slewAt = _monoAnchor; // when the slew was last advanced.
let _bestRtt = Infinity;  // round trip of the best sample we have accepted.
let _synced = false;      // has a server time ever been accepted?

// A machine that suspended (or an OS clock step) shows up as our monotonic
// wall clock drifting away from Date.now(). Re-anchor when that gets big.
// Server-synced, the delta is ABSORBED into the offset so shared time stays
// continuous — the base moved, the answer must not. Unsynced (solo) we let
// it through on purpose: after an 8-hour sleep, following the real clock is
// more correct than a sky frozen at bedtime.
function _reanchor(t) {
  const wall = Date.now();
  const d = wall - (_wallAnchor + (t - _monoAnchor));
  if (!(Math.abs(d) > CLOCK.reanchorMs)) return;  // !(>) also swallows NaN
  _wallAnchor = wall; _monoAnchor = t;
  if (_synced) { _offsetMs -= d; _targetMs -= d; }
}

// Advance the slew. Lazy — driven by whoever reads the clock, so there is no
// timer to leak and a paused tab costs nothing.
function _slew(t) {
  if (_offsetMs === _targetMs) { _slewAt = t; return; }
  const step = CLOCK.slewRate * Math.max(0, t - _slewAt);
  _slewAt = t;
  const d = _targetMs - _offsetMs;
  _offsetMs = Math.abs(d) <= step ? _targetMs : _offsetMs + Math.sign(d) * step;
}

// ---- public API ----

// Adopt the server's clock. `serverNowMs` is the server's Date.now() as it
// appeared in WELCOME (or any later message); `rttMs`, when known, is the
// full round trip of the exchange that carried it, half of which is how old
// the timestamp already is. Pass null to fall back to this machine's own
// wall clock — the single-player path, and the correct reset on disconnect.
// Safe to call repeatedly (e.g. from PONG): a sample is accepted only if it
// is our first or measurably better than the one we are using.
// Returns the offset now in force, in ms, for logging.
export function setEpoch(serverNowMs, rttMs = null) {
  if (missionOwner) overrideTod(null);
  resetDevTime();
  const t = mono();
  _reanchor(t); _slew(t);

  if (serverNowMs == null || !Number.isFinite(serverNowMs)) {
    roomClock = null;
    _offsetMs = _targetMs = 0; _bestRtt = Infinity; _synced = false;
    return 0;
  }
  const rtt = (Number.isFinite(rttMs) && rttMs >= 0) ? rttMs : null;
  // Keep the best measurement, not the newest one. An unmeasured sample can
  // never displace a measured one; without any measurement, first wins and
  // later calls are no-ops (re-anchoring on every heartbeat would inject the
  // jitter we are trying to keep out).
  if (_synced && (rtt === null || rtt > _bestRtt)) return _offsetMs;

  const local = _wallAnchor + (t - _monoAnchor);
  const want = serverNowMs + (rtt === null ? 0 : rtt / 2) - local;
  // First sync, or a clock so wrong that slewing it would take days: step.
  // Everything else slews, which is what keeps worldT() monotonic.
  if (!_synced || Math.abs(want - _offsetMs) > CLOCK.stepMs) _offsetMs = _targetMs = want;
  else _targetMs = want;

  _synced = true;
  if (rtt !== null) _bestRtt = rtt;
  return _offsetMs;
}

// Start a private world at a chosen hour without pretending that its clock is
// server-synchronised. The offset shifts worldT() itself, not only the sky, so
// traffic lights, traffic density, pedestrians and lighting all begin in the
// same 06:00 world. A later multiplayer WELCOME is still accepted as the first
// server sample and replaces this private phase immediately.
export function setSoloTime(tod01) {
  const wanted = Number(tod01);
  if (!Number.isFinite(wanted)) return;

  const t = mono();
  _reanchor(t); _slew(t);
  const local = _wallAnchor + (t - _monoAnchor);
  const worldSeconds = (local - WORLD_EPOCH_MS) / 1000;
  // (`wanted` is the LOCAL hour of the live region, like tod() below)
  const current = START_TOD + todShift() + worldSeconds / DAY_LENGTH;
  const current01 = current - Math.floor(current);
  const wanted01 = wanted - Math.floor(wanted);
  // Choose the nearest equivalent day so worldT stays numerically close to
  // real wall time; only the phase within the 24-minute cycle matters.
  let cycles = wanted01 - current01;
  cycles -= Math.round(cycles);

  _offsetMs = _targetMs = cycles * DAY_LENGTH * 1000;
  _slewAt = t;
  _bestRtt = Infinity;
  _synced = false;
}

// Shared wall clock in ms — the same value on every client in the room.
// Use it for timestamps that cross the wire (snapshot ages, lag readouts);
// use worldT() for anything the simulation integrates.
export function nowMs() {
  const t = mono();
  _reanchor(t); _slew(t);
  return _wallAnchor + (t - _monoAnchor) + _offsetMs;
}

// Seconds of shared world time. Monotonic (see the header for the one
// exception), identical on two synced clients to a few ms, and the input
// every deterministic system should key off: traffic-light phase, scheduled
// spawns, anything that must line up between machines without a message.
// Single-player time trial. Keep wall time (network, account and storage)
// separate from the reproducible simulation clock.
let raceTime = null;
export function setRaceTime(seconds) { raceTime = seconds; }

export function worldT() {
  if (raceTime !== null) return raceTime;
  return (nowMs() - WORLD_EPOCH_MS) / 1000;
}

// THE STORY'S OWN HOUR. While the campaign runs it decides what time the sky,
// the light and the HUD clock show (js/prologue-clock.js); worldT() is not
// touched, so signals and timetables keep their shared phase underneath.
// A number 0..1 holds that hour; null gives the day back to the world clock.
let _todOverride = null;
let missionOwner = null;
let roomClock = null;
// Rebase the sun and HUD at the instant of approval. Leave network timestamps,
// physics and traffic schedules on their original monotonic clock.
export function setRoomClock(clock) { roomClock = clock ?? null; }
export function overrideTod(tod01) {
  missionOwner = null;
  _todOverride = Number.isFinite(tod01) ? tod01 - Math.floor(tod01) : null;
  if (_todOverride !== null) resetDevTime();
}

// A scripted jump belongs to this scene until it hands the displayed minute
// back to solo play. A later scene can take over, even at the very same hour.
export function missionClock(start, duration = 0) {
  if (!Number.isFinite(start) || roomRules || raceTime !== null || devTimeMode() !== 'auto') return null;
  overrideTod(start);
  const owner = {};
  missionOwner = owner;
  let elapsed = 0;
  return {
    tick(dt) {
      if (missionOwner !== owner || !(dt > 0)) return;
      elapsed = Math.min(duration, elapsed + dt);
      const day = start + elapsed / 86400;
      _todOverride = day - Math.floor(day);
    },
    dispose() {
      if (missionOwner !== owner) return;
      const end = _todOverride;
      overrideTod(null);
      if (!_synced && !roomRules && raceTime === null && _skyOverride === null) setSoloTime(end);
    },
  };
}

// THE STORY'S OWN LIGHT. The campaign's clock says eight in the evening, and
// under Pardubice's long summer day that is flat daylight; its opening wants
// the low sun and the dusk after it (js/prologue-clock.js). So the sky alone
// may be told another hour than the clock shows: main.js hands skyTod() to
// updateSky, and everything lit follows the sky (its nightK), not the clock.
let _skyOverride = null;
export function overrideSky(tod01) {
  _skyOverride = Number.isFinite(tod01) ? tod01 - Math.floor(tod01) : null;
  if (_skyOverride !== null) resetDevTime();
}
export function skyTod() {
  return _skyOverride !== null ? _skyOverride : tod();
}

// Time of day, 0..1 with 0 = midnight — what sky.js, the HUD clock and the
// traffic-density curve consume. START_TOD is the phase at WORLD_EPOCH_MS,
// so the world reads 10:30 at every real UTC midnight rather than at the
// moment you happened to press Play. Two players who boot an hour apart now
// share an hour; the cost is that a solo player no longer always spawns
// mid-morning, which is the trade the shared world requires.
export function automaticTod() {
  if (_todOverride !== null) return _todOverride;
  // todShift: the live region's time zone against the Czech one the shared
  // clock reads (js/regions.js). Victoria is three hours ahead; zero at home.
  const d = todShift() + (_synced && roomClock
    ? roomClock.minute / 1440 + (nowMs() - roomClock.at) / (DAY_LENGTH * 1000)
    : START_TOD + worldT() / DAY_LENGTH);
  return d - Math.floor(d);   // frac(), correct for negative d (pre-epoch)
}

// Private preview in Dev. No change to worldT, server offsets or saved time.
// Keep the full fractional minute when pausing. The climate sample also
// determines solar declination and light intensity, even on a clear day.
let preview = null;
export function resetDevTime() { preview = null; }
export function devTimeMode() {
  if (_synced) return 'shared';
  if (_todOverride !== null || _skyOverride !== null) return 'script';
  return preview ? (preview.paused ? 'paused' : 'running') : 'auto';
}
function elapsedMs() { return preview.paused ? 0 : mono() - preview.start; }
export function climateTimeMs() {
  if (roomRules && !_synced && _todOverride === null && raceTime === null) return roomRules.weatherEpoch + mono();
  return preview ? preview.climate + elapsedMs() : nowMs();
}
export function tod() {
  if (roomRules && !_synced && _todOverride === null && raceTime === null) return roomRules.hour / 24;
  if (!preview) return automaticTod();
  const day = preview.day + elapsedMs() / (1000 * DAY_LENGTH);
  return day - Math.floor(day);
}
function previewDay(day, paused) {
  if (_synced || _todOverride !== null || _skyOverride !== null) return;
  preview = { day, paused, climate: climateTimeMs(), start: mono() };
}
export function setDevTime(hour, minute) {
  if (!Number.isInteger(hour) || hour < 0 || hour > 23 ||
      !Number.isInteger(minute) || minute < 0 || minute > 59) return;
  previewDay((hour * 60 + minute) / 1440, preview?.paused ?? false);
}
export function pauseDevTime(paused) {
  if (paused !== (preview?.paused ?? false)) previewDay(tod(), paused);
}

// worldT() folded into [0, period) — shared and deterministic like worldT()
// but small enough for a float32 shader uniform or a cycle-phase lookup.
export function worldPhase(period) {
  if (!(period > 0)) return 0;
  const p = worldT() % period;
  return p < 0 ? p + period : p;
}

// Diagnostics for the net HUD: are we on the server's clock, and by how much
// did adopting it move us? A large offset here is the smoking gun when a
// player reports "it's night for me and day for everyone else".
export function isSynced() { return _synced; }
export function offsetMs() { return _offsetMs; }

// Test hook / hard reset — forget the server and re-anchor to this machine.
export function resetClock() {
  if (missionOwner) overrideTod(null);
  raceTime = null;
  roomClock = null;
  resetDevTime();
  _monoAnchor = mono();
  _wallAnchor = Date.now();
  _slewAt = _monoAnchor;
  _offsetMs = _targetMs = 0;
  _bestRtt = Infinity;
  _synced = false;
}
