import { el } from '../panel.js';

// onStars lasts for the whole game. Keep just one listener per wanted
// system, and drop each mission's callback when that attempt ends.
const watchers = new WeakMap();
function subscribers(wanted) {
  if (!wanted?.onStars) return;
  let active = watchers.get(wanted);
  if (!active) {
    active = new Set();
    watchers.set(wanted,active);
    wanted.onStars(stars => {
      if (stars > 0) for (const catchStar of active) catchStar();
    });
  }
  return active;
}

export function watchPolice(wanted, fail) {
  clearFailure();
  const active = subscribers(wanted);
  let caught = false, disposed = false;
  function catchStar() {
    if (caught) return;
    caught = true;
    // A crime can be reported while the world is iterating over vehicles.
    // Defer removal until that step ends, even if the game is now paused.
    queueMicrotask(check);
  }
  function dispose() {
    disposed = true;
    active?.delete(catchStar);
  }
  function check() {
    // Also cover a restored pursuit and callbacks before the microtask.
    if (disposed || (!caught && (wanted?.stars?.() ?? 0) < 1)) return false;
    dispose();
    fail();
    return true;
  }
  active?.add(catchStar);
  return { check, dispose };
}

let notice, timer;
function clearFailure() {
  clearTimeout(timer);
  notice?.remove();
  notice = null;
}

// The normal toast stack is behind the phone. Keep this one readable
// above it without closing the phone, taking focus or intercepting taps.
export function policeFailure(mission, replay = false) {
  if (typeof document === 'undefined') return;
  clearFailure();
  const retry = mission === 1 && !replay ? 'Zavolej Kubovi zpátky ze Zpráv.' :
    'Zkus to znovu přes Mobil · Kampaně.';
  notice = el('div','atc-toast warn kb-failure');
  notice.setAttribute('role','alert');
  notice.style.cssText = 'position:fixed;z-index:45;pointer-events:none;top:max(22%,env(safe-area-inset-top));' +
    'inset-inline:0;margin-inline:auto;width:max-content;max-width:90vw;box-sizing:border-box;' +
    'background:#21151af5;border-left:3px solid var(--sem-bad);padding:11px 16px';
  const text = el('div','tt-text','Mise selhala · Hledá tě policie');
  text.style.fontSize = 'clamp(16px,2vw,22px)';
  text.append(el('span','tt-sub','Mise ' + mission + ' · ' + retry));
  notice.append(text);
  document.body.append(notice);
  timer = setTimeout(clearFailure,6500);
}
