import { engineKind } from './enginekinds.js';
import { dry } from './fuel.js';

// Before a takeover the traffic schedule owns the motor. Once released, the
// car keeps its own state even while stationary or between two drivers.
export function takeWheel(car) {
  if (car.hotwire) return false; // the villa has its own scripted key sequence
  if (!engineKind(car.kind)) car.ignition = 'running';
  else if (car.damage >= 1 || dry(car)) car.ignition = 'off';
  else car.ignition ??= 'off';
  return car.ignition === 'running';
}

export function releaseWheel(car) {
  if (car.ignition === 'cranking' || car.sinking || car.damage >= 1) shutDown(car);
  car.flare = 0;
}

function shutDown(car) {
  car.ignition = 'off';
  car.fireAt = 0;
  car.flare = 0;
  car.driveLoad = 0;
  return 'stop';
}

// Time to first sustained firing, in ms. A heavier flywheel spins up more
// slowly. The starter sound uses this same duration, including on a passenger.
export function crankTime(kind) {
  const spec = engineKind(kind);
  if (!spec) return 0;
  return spec.air ? 1370 : spec.eng.diesel ? 1120 : spec.eng.cyl === 6 ? 780 : 890;
}

export function turnKey(car, now) {
  if (car.ignition !== 'off' || car.hotwire || car.damage >= 1 || dry(car)) return false;
  const duration = crankTime(car.kind);
  if (!duration) return false;
  car.ignition = 'cranking';
  car.fireAt = now + duration;
  return true;
}

function canSwitchOff(car) {
  return car.ignition === 'running' && !car.scriptedIgnition && !!engineKind(car.kind);
}

// turnKey stays a start-only operation. Only the driver's F gesture toggles.
export function toggleIgnition(car, now) {
  if (car.hotwire || car.proxy || car.sinking) return;
  if (canSwitchOff(car)) return shutDown(car);
  if (turnKey(car, now)) return 'crank';
}

// Return the edge once. No timer can fire after an exit or a change of car.
export function ignitionStep(car, now) {
  if (!car.ignition || !engineKind(car.kind) || car.ignition === 'off') return;
  if (car.damage >= 1 || dry(car)) return shutDown(car);
  if (car.ignition === 'cranking') {
    if (now < car.fireAt) return;
    car.ignition = 'running';
    car.flare = .12;
    return 'start';
  }
  if (car.flare) {
    const t = (now - car.fireAt) / 1000;
    car.flare = t >= 1.5 ? 0 : t < .16 ? .12 + 5.5 * t : Math.exp(-3.6 * (t - .16));
  }
}

export function ignitionHint(car, showStop = false) {
  if (!car || car.hotwire) return '';
  if (car.damage >= 1) return 'Motor je zničený';
  if (car.ignition === 'cranking') return 'Startuji…';
  if (car.ignition === 'off') return dry(car) ? 'Prázdná nádrž' : '<kbd>F</kbd> nastartovat';
  if (showStop && canSwitchOff(car)) return '<kbd>F</kbd> vypnout motor';
  return '';
}

function editing(e) {
  return e.isComposing || e.target?.isContentEditable || /^(INPUT|SELECT|TEXTAREA)$/.test(e.target?.tagName);
}

// At a pump, wait for release before deciding whether F was a tap.
// Elsewhere act on press, even if the driver holds F through the whole crank.
export function bindIgnition(target, driver, pumpAt, toggle) {
  const hold = 350;
  let held = false, pending = null;
  const cancel = () => { held = false; pending = null; };
  function press(now) {
    if (held) return;
    const car = driver();
    if (!car || car.hotwire || car.proxy || car.ignition === 'cranking') return;
    held = true;
    if (Math.abs(car.speed) <= .6 && pumpAt(car.x, car.z)) pending = { car, at: now, ignition: car.ignition };
    else toggle(car);
  }
  function release(now) {
    const tap = pending;
    cancel();
    if (!tap || now - tap.at >= hold) return;
    const { car } = tap;
    if (car === driver() && car.ignition === tap.ignition && Math.abs(car.speed) <= .6) toggle(car);
  }
  target.addEventListener('keydown', e => {
    if (e.code !== 'KeyF' || e.repeat || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || editing(e)) return;
    press(e.timeStamp);
  });
  target.addEventListener('keyup', e => {
    if (e.code !== 'KeyF') return;
    if (e.defaultPrevented || editing(e)) cancel();
    else release(e.timeStamp);
  });
  target.addEventListener('focusin', e => { if (editing(e)) cancel(); });
  target.addEventListener('blur', cancel);
  return {
    press, release, cancel,
    filling(now) {
      if (!pending) return false;
      if (driver() !== pending.car || Math.abs(pending.car.speed) > .6) cancel();
      return !!pending && now - pending.at >= hold;
    },
  };
}
