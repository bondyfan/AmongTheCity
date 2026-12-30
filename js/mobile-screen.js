import { MOBILE } from './mobile.js';

// Neither a sensor event nor a resize alone proves the phone has turned.
export let needsLandscape = false;
let syncOrientation;

// Recheck the viewport on both sides of the transition. A puzzle may
// open or finish while the browser is still delivering resize events.
export function carPuzzleOrientation() {
  syncOrientation?.();
}

export function waitForLandscape() {
  if (!needsLandscape) return;
  return new Promise(resolve => document.addEventListener('atc:orientation', resolve, { once: true }));
}

export function initMobileScreen() {
  if (!MOBILE) return;
  document.documentElement.classList.add('mobile');
  const notice = document.getElementById('atc-rotate');
  const landscape = matchMedia('(orientation: landscape)');
  function sync() {
    // Safari can report wide dimensions during a fullscreen transition
    // while the screen is still upright. A keyboard can do the same.
    const blocked = !landscape.matches || innerWidth <= innerHeight ||
      screen.orientation?.type?.startsWith('portrait') === true;
    if (blocked === needsLandscape) return;
    needsLandscape = blocked;
    // The full-page screen owns focus and makes even newly mounted game
    // controls inert without changing the open panel or its own inert state.
    if (blocked) notice.showModal();
    else notice.close();
    document.dispatchEvent(new Event('atc:orientation'));
  }
  notice.addEventListener('cancel', event => event.preventDefault());
  // Keyboard shortcuts and captured pointers can reach window even while
  // a native modal makes everything underneath it inert.
  function guard(event) {
    if (!needsLandscape) return;
    event.stopImmediatePropagation();
    if (event.cancelable) event.preventDefault();
  }
  for (const type of ['keydown', 'keyup', 'pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'wheel'])
    window.addEventListener(type, guard, { capture: true, passive: false });
  landscape.addEventListener('change', sync);
  for (const type of ['resize', 'pageshow', 'orientationchange']) window.addEventListener(type, sync);
  window.visualViewport?.addEventListener('resize', sync);
  screen.orientation?.addEventListener('change', sync);
  for (const type of ['fullscreenchange', 'webkitfullscreenchange', 'visibilitychange'])
    document.addEventListener(type, sync);
  syncOrientation = sync;
  sync();
}
