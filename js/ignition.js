import { engineKind } from './enginekinds.js';
import { crankTime, startFlare } from './engine-start.js';
import { dry } from './fuel.js';
import { setHeadlights } from './car-lights.js';
export { crankTime };

const electricCar = car => car.kind === 'tesla' || car.kind === 'roadster';
const switchable = car => !!engineKind(car.kind) || electricCar(car);

// Before a takeover the traffic schedule owns the motor. Once released, the
// car keeps its own state even while stationary or between two drivers.
export function takeWheel(car) {
  if (car.theftAccess === 'open') {
    car.ignition = 'off';
    return false;
  }
  if (car.hotwire) return false; // the villa has its own scripted key sequence
  if (!switchable(car)) car.ignition = 'running';
  else if (car.damage >= 1 || dry(car)) car.ignition = 'off';
  else car.ignition ??= electricCar(car) ? 'running' : 'off';
  return car.ignition === 'running';
}

export function releaseWheel(car) {
  if (car.headlights != null) {
    if (!car.headlights) car._litT = 0;
    setHeadlights(car, undefined);
  }
  if (car.ignition === 'cranking' || car.sinking || car.damage >= 1) shutDown(car);
  car.flare = 0;
}

function shutDown(car) {
  if (car.theftAccess === 'starting') car.theftAccess = 'open';
  car.ignition = 'off';
  car.fireAt = 0;
  car.flare = 0;
  car.driveLoad = 0;
  return 'stop';
}

export function turnKey(car, now) {
  if (car.ignition !== 'off' || car.hotwire || car.theftAccess === 'open' || car.damage >= 1 || dry(car)) return false;
  const duration = crankTime(car.armourDrive?.engine ?? car.kind);
  if (!duration) return false;
  car.ignition = 'cranking';
  car.fireAt = now + duration;
  return true;
}

// Match the small residual motion allowed for a stopped car on a slope.
// Include sideways motion and spin, even at zero forward speed.
export function stopped(car) {
  return !car.air && !car._pivot && Math.hypot(car.speed, car._lat ?? 0) < .035 &&
    Math.abs(car.vGround ?? 0) < .035 && Math.abs(car.yaw ?? 0) < .025;
}

function manual(car) {
  return car && !car.hotwire && !car.scriptedIgnition && !car.proxy && !car.sinking &&
    !car.ai && !car.gone && !car.rocketWreck && (!car.armourModel || car.stolen && !car.pursuit);
}

export function toggleIgnition(car, now, radio) {
  if (!manual(car) || car.theftAccess === 'open' || !switchable(car) || !stopped(car)) return;
  if (car.ignition === 'running') {
    setHeadlights(car, false);
    if (radio?.car === car) radio.stop();
    return shutDown(car);
  }
  if (car.ignition === 'off' && electricCar(car) && !(car.damage >= 1) && !dry(car)) {
    car.ignition = 'running';
    return 'start';
  }
  if (turnKey(car, now)) return 'crank';
}

// Return the edge once. No timer can fire after an exit or a change of car.
export function ignitionStep(car, now) {
  if (!car.ignition || !switchable(car) || car.ignition === 'off') return;
  if (car.damage >= 1 || dry(car)) return shutDown(car);
  if (car.ignition === 'cranking') {
    if (now < car.fireAt) return;
    car.ignition = 'running';
    car.flare = startFlare(car.armourDrive?.engine ?? car.kind, now - car.fireAt);
    return 'start';
  }
  if (car.flare) car.flare = startFlare(car.armourDrive?.engine ?? car.kind, now - car.fireAt);
}

export function ignitionHint(car, showStop = false) {
  if (!manual(car)) return '';
  if (car.damage >= 1) return 'Motor je zničený';
  if (car.ignition === 'cranking') return 'Startuji…';
  if (car.ignition === 'off' && dry(car)) return electricCar(car) ? 'Vybitá baterie' : 'Prázdná nádrž';
  if (!stopped(car)) return '';
  if (car.ignition === 'off') return 'Podrž <kbd>F</kbd> pro nastartování';
  if (showStop && car.ignition === 'running' && switchable(car))
    return 'Podrž <kbd>F</kbd> pro vypnutí motoru';
  return '';
}

function editing(e) {
  return e.isComposing || e.target?.isContentEditable || /^(INPUT|SELECT|TEXTAREA)$/.test(e.target?.tagName);
}

export function pumpFor(car, pumpAt) {
  return manual(car) && stopped(car) && car.ignition !== 'cranking' ? pumpAt(car.x, car.z) : null;
}

export const HOLD_MS = 600;
// Native DOM events can have an epoch timestamp, unlike the simulation clock.
const eventTime = e => e.timeStamp > 1e12 ? performance.now() : e.timeStamp;
const blocked = e => e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || editing(e);

// One input owns a gesture until release. A tap is committed only on release.
// Movement permanently disqualifies a hold, even if the car stops again.
export function bindIgnition(target, driver, pumpAt, toggle, lights) {
  let held = null;
  function cancel() { held = null; }
  function press(code, now, source) {
    if (held?.code === 'KeyU' && code === 'KeyF') cancel();
    if (held) return;
    const car = driver();
    if (!manual(car)) return;
    const pump = code === 'KeyU' ? pumpFor(car, pumpAt) : null;
    if (code === 'KeyU' && !pump) return;
    held = { code, source, car, pump, at:now, ignition:car.ignition, eligible:stopped(car) };
  }
  function check() {
    if (!held) return;
    const { car, pump } = held;
    if (driver() !== car || !manual(car) || (pump && pumpFor(car, pumpAt) !== pump)) return cancel();
    if (car.ignition !== held.ignition || !stopped(car)) held.eligible = false;
    return held;
  }
  function step(now) {
    const key = check();
    if (!key) return;
    if (key.pump) return now - key.at >= 350 ? key.pump : null;
    if (!key.consumed && now - key.at >= HOLD_MS) {
      key.consumed = true;
      if (key.eligible) toggle(key.car);
    }
  }
  function release(code, now, source, cancelled = false) {
    if (!held || held.code !== code || held.source !== source) return;
    if (!cancelled) {
      const key = check();
      if (key && !key.pump && !key.consumed) {
        if (now - key.at < HOLD_MS) lights(key.car);
        else step(now); // keyup can arrive between two simulation frames
      }
    }
    cancel();
  }
  target.addEventListener('keydown', e => {
    if (held && (e.code === 'Escape' || editing(e) || e.metaKey || e.ctrlKey || e.altKey)) cancel();
    if ((e.code !== 'KeyF' && e.code !== 'KeyU') || e.repeat || blocked(e)) return;
    press(e.code, eventTime(e), 'keyboard');
  });
  target.addEventListener('keyup', e => release(e.code, eventTime(e), 'keyboard', blocked(e)));
  target.addEventListener('focusin', e => { if (editing(e)) cancel(); });
  target.addEventListener('blur', cancel);
  target.addEventListener('pagehide', cancel);
  target.document?.addEventListener('visibilitychange', cancel);
  // A panel can open and close between frames, including during a pause.
  if (target.document?.body && target.MutationObserver)
    new target.MutationObserver(cancel).observe(target.document.body,
      { attributes:true, attributeFilter:['data-panel-open'] });
  // Read-only anticipation for the local driver's hand. Only step/release
  // may commit the gesture, including on a slow frame or on touch.
  function preview(car, now) {
    if (!held || held.car !== car || held.code !== 'KeyF' || !held.eligible || held.consumed ||
        held.ignition !== car.ignition || !stopped(car) || car.damage >= 1 || dry(car)) return 0;
    return Math.max(0, Math.min(HOLD_MS, now - held.at));
  }
  return { press, release, cancel, check, step, preview };
}
