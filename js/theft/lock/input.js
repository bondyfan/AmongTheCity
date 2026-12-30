import { LIMIT } from './mechanism.js';

const left = ['ArrowLeft', 'ArrowDown', 'KeyA'];
const right = ['ArrowRight', 'ArrowUp', 'KeyD'];
const power = ['Space', 'Enter', 'NumpadEnter'];

export function bindControls(panel, view, lock, advance, signal) {
  const { face, slider, rail, action, close } = view;
  const keys = new Set();
  const tabs = [slider, action, close];
  const listen = (node, type, fn, capture = false) => node?.addEventListener(type, fn, { capture, signal });
  let drag, lever, key;
  function reset() {
    keys.clear();
    const held = [drag, lever];
    drag = lever = key = null;
    lock.interrupt();
    for (const finger of held) {
      if (finger?.node.hasPointerCapture?.(finger.id)) finger.node.releasePointerCapture(finger.id);
    }
  }
  for (const type of ['blur', 'resize', 'orientationchange', 'pagehide']) listen(window, type, reset);
  listen(window.visualViewport, 'resize', reset);
  listen(window.screen?.orientation, 'change', reset);
  listen(document, 'atc:orientation', reset);
  listen(document, 'visibilitychange', reset);
  listen(panel.root, 'contextmenu', e => e.preventDefault());
  // A stray finger outside during a two-thumb gesture is not a dismissal.
  listen(panel.root, 'pointerdown', e => {
    if (e.target === panel.root && (drag || lever)) e.stopImmediatePropagation();
  }, true);

  function slide(x) {
    // The graduated wheel uses relative motion to allow re-gripping. Tapping
    // the track jumps directly, with no finger over the live instrument.
    // Let a resting thumb drift slightly without unseating a tuned dial.
    const degrees = drag.base + (x - drag.x) * drag.gain;
    if (drag.touch && lock.ready && Math.abs(degrees - lock.angle) < 2.5 * drag.gain) return;
    lock.turn(degrees);
  }
  for (const node of [face, slider, action]) {
    const isLever = node === action;
    listen(node, 'pointerdown', e => {
      if (e.button !== 0 || (isLever ? lever || key : drag)) return;
      e.preventDefault();
      advance();
      if (signal.aborted) return;
      const finger = { node, id: e.pointerId };
      node.setPointerCapture?.(e.pointerId);
      if (isLever) {
        lever = finger;
        lock.press();
      } else {
        const rect = rail.getBoundingClientRect();
        const width = Math.max(1, rect.width);
        const touch = e.pointerType === 'touch';
        const thumb = rect.left + (lock.angle + LIMIT) / (2 * LIMIT) * width;
        const relative = node === face || (touch && lock.ready && Math.abs(thumb - e.clientX) < 16);
        drag = { ...finger, touch, x: relative ? e.clientX : rect.left,
          base: relative ? lock.angle : -LIMIT, gain: relative ? 78 / width : 2 * LIMIT / width };
        slide(e.clientX);
      }
    });
    listen(node, 'pointermove', e => {
      if (drag?.id !== e.pointerId || node !== drag.node) return;
      advance();
      if (drag) slide(e.clientX);
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      listen(node, type, e => {
        const sliding = drag?.id === e.pointerId && drag.node === node;
        const pulling = lever?.id === e.pointerId && lever.node === node;
        if (!sliding && !pulling) return;
        if (type !== 'pointerup') return reset();
        if (sliding) {
          slide(e.clientX);
          drag = null;
        } else {
          lever = null;
          advance();
          if (!signal.aborted) lock.release();
        }
      });
    }
  }
  // Voice control and screen readers can dispatch a click without a down/up
  // pair. Use two activations for a mechanical stroke in that case.
  listen(action, 'click', e => {
    if (e.detail !== 0 || key || lever) return;
    advance();
    if (!signal.aborted) lock.held ? lock.release() : lock.press();
  });
  listen(window, 'keydown', e => {
    if (e.key === 'Escape') return; // makePanel owns it
    if (e.metaKey || e.ctrlKey || e.altKey || e.isComposing) {
      if (key || keys.size) reset();
      return;
    }
    e.stopPropagation();
    if (e.target === close && power.includes(e.code)) return;
    e.preventDefault();
    if (e.code === 'Tab') {
      const at = tabs.indexOf(document.activeElement);
      tabs[(at + tabs.length + (e.shiftKey ? -1 : 1)) % tabs.length].focus({ preventScroll: true });
      return;
    }
    if (e.repeat || keys.has(e.code)) return;
    advance();
    if (signal.aborted) return;
    const direction = right.includes(e.code) ? 1 : left.includes(e.code) ? -1 : 0;
    if (direction) {
      keys.add(e.code);
      if (!drag) lock.turn(lock.angle + 2 * direction);
    } else if (e.code === 'Home' || e.code === 'End') {
      lock.turn(e.code === 'Home' ? -LIMIT : LIMIT);
    } else if (power.includes(e.code) && !lever && !key) {
      key = e.code;
      lock.press();
    }
  }, true);
  listen(window, 'keyup', e => {
    if (!keys.has(e.code) && e.code !== key) return;
    advance();
    keys.delete(e.code);
    if (!signal.aborted && key === e.code) {
      e.preventDefault();
      key = null;
      lock.release();
    }
  }, true);
  function steer(dt) {
    if (drag || !keys.size) return;
    const direction = Number(right.some(code => keys.has(code))) - Number(left.some(code => keys.has(code)));
    // Ease in the last few degrees so key release is forgiving at 30 Hz.
    const speed = 104 - 76 * lock.signal;
    if (direction) lock.turn(lock.angle + direction * speed * dt);
  }
  return { reset, steer };
}
