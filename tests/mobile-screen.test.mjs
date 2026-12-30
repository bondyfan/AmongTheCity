import test from 'node:test';
import assert from 'node:assert/strict';

test('portrait owns focus, inputs and loading timeout until the viewport really turns', async () => {
  const viewport = new EventTarget();
  const orientation = new EventTarget();
  const notice = Object.assign(new EventTarget(), {
    open: false,
    showModal() { assert.ok(!this.open); this.open = true; },
    close() { assert.ok(this.open); this.open = false; },
  });
  const document = Object.assign(new EventTarget(), {
    documentElement: { classList: { add(name) { assert.equal(name, 'mobile'); } } },
    getElementById: id => id === 'atc-rotate' && notice,
  });
  const timers = new Set();
  const window = Object.assign(new EventTarget(), {
    document, visualViewport: viewport,
    setTimeout(fn) { timers.add(fn); return fn; },
    clearTimeout(id) { timers.delete(id); },
  });
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { maxTouchPoints: 5, userAgent: 'iPhone' } });
  Object.assign(globalThis, {
    document, window, screen: { orientation }, innerWidth: 440, innerHeight: 956,
  });
  const media = new EventTarget();
  Object.defineProperty(media, 'matches', { get: () => innerWidth > innerHeight });
  globalThis.matchMedia = () => media;
  const state = await import('../js/mobile-screen.js');
  const { mobileStart } = await import('../js/loading/mobile-start.js');
  state.initMobileScreen();
  assert.ok(state.needsLandscape && notice.open);
  const start = state.waitForLandscape();
  let pressed = 0;
  window.addEventListener('keydown', () => pressed++);
  window.dispatchEvent(new Event('keydown'));
  assert.equal(pressed, 0);
  assert.equal(notice.dispatchEvent(new Event('cancel', { cancelable:true })), false);
  // An early sensor change without the corresponding layout change is insufficient.
  orientation.type = 'landscape-primary';
  orientation.dispatchEvent(new Event('change'));
  assert.ok(notice.open);
  Object.assign(globalThis, { innerWidth: 956, innerHeight: 440 });
  viewport.dispatchEvent(new Event('resize'));
  await start;
  assert.ok(!notice.open && !state.needsLandscape);
  window.dispatchEvent(new Event('keydown'));
  assert.equal(pressed, 1);
  mobileStart.begin('Načítám město');
  assert.equal(timers.size, 1);
  Object.assign(globalThis, { innerWidth: 440, innerHeight: 956 });
  document.dispatchEvent(new Event('fullscreenchange'));
  mobileStart.progress(60);
  assert.ok(notice.open);
  assert.equal(timers.size, 0);
  // An iPhone fullscreen transition can deliver a wide viewport before
  // the screen changes orientation. Never resume on that resize alone.
  orientation.type = 'portrait-primary';
  Object.assign(globalThis, { innerWidth: 844, innerHeight: 390 });
  window.dispatchEvent(new Event('pageshow'));
  assert.ok(notice.open && state.needsLandscape);
  assert.equal(timers.size, 0);
  orientation.type = 'landscape-secondary';
  orientation.dispatchEvent(new Event('change'));
  assert.ok(!notice.open && !state.needsLandscape);
  assert.equal(timers.size, 1);
  assert.equal(mobileStart.percent, 60);
  mobileStart.stop();
  assert.equal(timers.size, 0);
  Object.assign(globalThis, { innerWidth: 390, innerHeight: 844 });
  state.carPuzzleOrientation(true);
  viewport.dispatchEvent(new Event('resize'));
  assert.ok(notice.open && state.needsLandscape);
  window.dispatchEvent(new Event('keydown'));
  assert.equal(pressed, 1);
  state.carPuzzleOrientation(false);
  assert.ok(notice.open && state.needsLandscape);
  window.dispatchEvent(new Event('keydown'));
  assert.equal(pressed, 1);
  delete orientation.type;
  Object.assign(globalThis, { innerWidth: 844, innerHeight: 390 });
  orientation.dispatchEvent(new Event('change'));
  assert.ok(!notice.open && !state.needsLandscape);
  window.dispatchEvent(new Event('keydown'));
  assert.equal(pressed, 2);
});
