import { makePanel } from '../../panel.js';
import { needsLandscape } from '../../mobile-screen.js';
import { Lock } from './mechanism.js';
import { makeCues } from './sound.js';
import { bindControls } from './input.js';
import { mount } from './view.js';

/**
 * Opens a live, unpaused door puzzle. Inventory, permission to try a tier and
 * the actual state of the vehicle remain with the caller.
 */
export function openLockGame(options = {}) {
  const previous = document.activeElement;
  const events = new AbortController();
  let result = 'cancel', frame, controls;
  const panel = makePanel({ onClose() {
    cancelAnimationFrame(frame);
    events.abort();
    controls.reset();
    panel.root.remove();
    if (previous?.isConnected && !document.body.dataset.panelOpen) previous.focus?.({ preventScroll: true });
    options.onFinish?.(result);
  } });
  function close(reason) {
    if (!panel.isOpen) return;
    result = reason;
    panel.close();
  }
  const lock = new Lock(options, makeCues(options.tier === 5), report => {
    try {
      if (options.onMistake?.(report) === false) close('fail');
    } catch (error) {
      close('fail');
      throw error;
    }
  });
  const slow = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (slow) lock.stroke *= 1.65;
  const view = mount(panel, lock, options.carName);
  let last = performance.now();

  // Sample on input edges too. A release must include the final fraction
  // of a frame, particularly when the city is running at 30 Hz.
  function advance() {
    const now = performance.now();
    const dt = Math.min(.09, (now - last) / 1000);
    last = now;
    if (needsLandscape || document.hidden || !document.hasFocus() || !panel.isOpen) return;
    controls.steer(dt);
    lock.tick(dt);
    if (lock.done && !lock.cooldown) close('success');
  }
  function update() {
    advance();
    if (!panel.isOpen) return;
    view.paint();
    frame = requestAnimationFrame(update);
  }
  panel.open();
  controls = bindControls(panel, view, lock, advance, events.signal);
  view.slider.focus({ preventScroll: true });
  frame = requestAnimationFrame(update);
  return { card: panel.card, close: () => close('cancel') };
}
