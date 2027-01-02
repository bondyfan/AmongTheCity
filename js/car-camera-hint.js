import { soloKey } from './account-saves.js';
import { dry } from './fuel.js';
import { el } from './panel.js';

const heavyVehicles = new Set(['bus', 'trolleybus', 'truck', 'semi']);
const hintCar = car => car && !car.armourKind && !heavyVehicles.has(car.kind);

function drivingHint(start, view, touch) {
  const hint = el('div', 'car-camera-hint');
  hint.setAttribute('role', 'status');
  if (view) {
    const row = el('div', 'car-view-hint');
    row.append(touch ? 'Klepni na ' : 'Stiskni ', el('kbd', '', touch ? 'Kamera' : 'C'),
      view === 'gps' ? ' pro zobrazení GPS' : ' pro změnu pohledu');
    hint.append(row);
  }
  if (start) {
    const row = el('div', 'car-start-hint');
    row.append('Podrž ', el('kbd', '', touch ? 'Světla' : 'F'), ' pro nastartování');
    hint.append(row);
  }
  document.getElementById('hud').append(hint);
  return hint;
}

export function createCarCameraHint({ touch, blocked }) {
  let prompt, button, profile, id, gpsPin;
  let starting = false, view = null;
  const started = new Set(), learned = new Set();

  function character(next) {
    if (next === id) return;
    hide();
    gpsPin = null;
    id = next;
  }

  // Each roster character learns C independently. Keep the original account
  // key for older saves and disposable race sessions.
  function pending() {
    const current = soloKey(id ? 'atc-car-camera-used-' + id : 'atc-car-camera-used');
    if (profile !== current) {
      hide();
      profile = current;
      try {
        if (localStorage.getItem(profile) === '1') learned.add(profile);
        if (localStorage.getItem(profile+'-start') === '1') started.add(profile);
      } catch { /* Local storage may be disabled. */ }
    }
    return !learned.has(current);
  }

  function canSwitch(game, player) {
    const focus = document.activeElement;
    return game.mode === 'play' && !!game.car && player?.inCar === game.car && player.seat === 0 &&
      !player.boarding && !player.exiting && !player.ragdoll && player.held == null &&
      !game.heli && !game.jet && !blocked() && !document.hidden &&
      !focus?.isContentEditable && !/^(INPUT|TEXTAREA|SELECT)$/.test(focus?.tagName) &&
      !document.body.classList.contains('story-cinema') && !document.body.classList.contains('db-arriving') &&
      !document.getElementById('enter-overlay');
  }

  function hide() {
    starting = false;
    view = null;
    prompt?.remove();
    button?.classList.remove('car-camera-tip');
    prompt = button = null;
  }

  function show(start, next) {
    if (starting === start && view === next) return;
    hide();
    starting = start;
    view = next;
    if (touch && view) {
      button = document.querySelector('.touch-tools [data-control="KeyC"]');
      button?.classList.add('car-camera-tip');
    }
    const label = touch && view === 'camera' ? null : view;
    if (starting || label) prompt = drivingHint(starting, label, touch);
  }

  function update(game, player, fpView, waypoint) {
    const car = game.car;
    // The map replaces the waypoint object on a reroute. Never send the
    // driver back into the cabin after they have already seen this route.
    if (gpsPin && (gpsPin !== waypoint || (car && fpView))) gpsPin = null;
    if (!hintCar(car) || !canSwitch(game, player)) return hide();
    const camera = pending();
    if (document.querySelector('.db-count:not(:empty)')) return hide();
    if (car.ignition === 'running' && !started.has(profile)) {
      started.add(profile);
      try { localStorage.setItem(profile+'-start','1'); } catch { /* session only */ }
    }
    const start = car.ignition === 'off' && !started.has(profile) && !car.hotwire &&
      car.theftAccess !== 'open' && !(car.damage >= 1) && !dry(car) && !(Math.abs(car.speed) > .035);
    show(start, gpsPin ? 'gps' : camera ? 'camera' : null);
  }

  // A real view change acknowledges the hint immediately, even before its first frame.
  function switched(car) {
    if (!hintCar(car)) return;
    gpsPin = null;
    const camera = pending();
    show(starting, null);
    if (!camera) return;
    learned.add(profile);
    try { localStorage.setItem(profile, '1'); } catch { /* Keep it for this session. */ }
  }

  return {
    canSwitch, update, switched, character,
    startInCabin: car => hintCar(car) && pending(),
    kubaLocation(pin) { gpsPin = pin; },
    get starting() { return starting; },
  };
}
