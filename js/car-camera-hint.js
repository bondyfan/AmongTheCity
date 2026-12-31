import { soloKey } from './account-saves.js';
import { dry } from './fuel.js';
import { el } from './panel.js';

// Each new roster character has a stable storage id independent of its look.
// Keep the original account key for older saves and disposable race sessions.
const heavyVehicles = new Set(['bus', 'trolleybus', 'truck', 'semi']);
const hintCar = car => car && !car.armourKind && !heavyVehicles.has(car.kind);

function keyboardHint(start,touch) {
  const hint = el('div', 'car-camera-hint');
  hint.setAttribute('role', 'status');
  if (start) {
    hint.className+=' car-start-hint';
    hint.append('Podrž ',el('kbd','',touch?'Světla':'F'),' pro nastartování');
  } else hint.append('Stiskni ', el('kbd', '', 'C'), ' pro přepnutí kamery');
  document.getElementById('hud').append(hint);
  return hint;
}

export function createCarCameraHint({ touch, blocked }) {
  let prompt, button, profile, remaining = 7, id;
  let vehicle, delay, starting=false;
  const started=new Set();
  function character(next) {
    if (next === id) return;
    hide();
    id = next;
  }
  const learned = new Set();
  function pending() {
    const current = soloKey(id ? 'atc-car-camera-used-' + id : 'atc-car-camera-used');
    if (profile !== current) {
      hide();
      delay=null;
      profile = current;
      remaining = 7;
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
    starting=false;
    prompt?.remove();
    button?.classList.remove('car-camera-tip');
    prompt = button = null;
  }

  function update(game, player, dt = 0) {
    const car=game.car;
    if (vehicle!==car) {
      hide();
      vehicle=car;
      delay=null;
    }
    if (!hintCar(car) || !canSwitch(game, player)) return hide();
    const camera=pending();
    if (document.querySelector('.db-count:not(:empty)')) return hide();
    if (car.ignition!=='running') {
      delay=null;
      if (car.ignition!=='off' || started.has(profile) || car.hotwire || car.theftAccess==='open' ||
          car.damage>=1 || dry(car) || Math.abs(car.speed)>.035) return hide();
      if (!starting) {
        hide();
        starting=true;
        prompt=keyboardHint(true,touch);
      }
      return;
    }
    if (starting) hide();
    if (!started.has(profile)) {
      started.add(profile);
      try { localStorage.setItem(profile+'-start','1'); } catch { /* session only */ }
    }
    if (!camera) return;
    if (delay==null) {
      if (!(Math.abs(car.speed)>.5)) return;
      delay=5;
    }
    if (delay>0 && (delay-=dt)>0) return;
    if (prompt || button) {
      if (document.body.querySelector?.(':scope > .mission-pass')) return;
      remaining -= dt;
      if (remaining <= 0) switched(game.car);
      return;
    }
    if (touch) {
      button = document.querySelector('.touch-tools [data-control="KeyC"]');
      button?.classList.add('car-camera-tip');
    } else prompt = keyboardHint();
  }

  // A real view change acknowledges the hint immediately, even before its first frame.
  function switched(car) {
    if (!hintCar(car) || !pending()) return;
    if (!starting) hide();
    learned.add(profile);
    try { localStorage.setItem(profile, '1'); } catch { /* Keep it for this session. */ }
  }

  return { canSwitch, update, switched, character, get starting(){ return starting; } };
}
