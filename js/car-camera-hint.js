import { soloKey } from './account-saves.js';
import { el } from './panel.js';

// Keep this independent of the career slot. The station race borrows the
// profile but replaces the career with a disposable one.
const key = () => soloKey('atc-car-camera-used');
const heavyVehicles = new Set(['bus', 'trolleybus', 'truck', 'semi']);
const hintCar = car => car && !car.armourKind && !heavyVehicles.has(car.kind);

function keyboardHint() {
  const hint = el('div', 'car-camera-hint');
  hint.setAttribute('role', 'status');
  hint.append('Stiskni ', el('kbd', '', 'C'), ' pro přepnutí kamery');
  document.getElementById('hud').append(hint);
  return hint;
}

export function createCarCameraHint({ touch, blocked }) {
  let prompt, button, profile;
  const learned = new Set();
  function pending() {
    const current = key();
    if (profile !== current) {
      profile = current;
      try {
        if (localStorage.getItem(profile) === '1') learned.add(profile);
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
    prompt?.remove();
    button?.classList.remove('car-camera-tip');
    prompt = button = null;
  }

  function update(game, player) {
    if (!hintCar(game.car) || !pending() || !canSwitch(game, player)) return hide();
    if (prompt || button) return;
    // The race unlocks steering while the last start cue is still on screen.
    if (document.querySelector('.db-count:not(:empty)')) return;
    if (touch) {
      button = document.querySelector('.touch-tools [data-control="KeyC"]');
      button?.classList.add('car-camera-tip');
    } else prompt = keyboardHint();
  }

  // Called only by the driver's actual view toggle, also when the first
  // press happens between sitting down and the next HUD frame.
  function switched(car) {
    if (!hintCar(car) || !pending()) return;
    hide();
    learned.add(profile);
    try { localStorage.setItem(profile, '1'); } catch { /* Keep it for this session. */ }
  }

  return { canSwitch, update, switched };
}
