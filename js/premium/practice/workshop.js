import { hasPremium, premiumStatus } from '../access.js';
import { offerPremium } from '../offers.js';
import { carPuzzleOrientation, needsLandscape } from '../../mobile-screen.js';
import { openLockGame } from '../../theft/lock/index.js';
import { openStartGame } from '../../theft/start/index.js';
import { createSession } from './session.js';
import { showBench } from './bench.js';

export function createWorkshop(input) {
  const session = createSession();
  let visit, panel, clock;
  function watchClock() {
    // Both instruments stop ticking when the page loses focus or rotates.
    clock = new AbortController();
    const sync = () => session.pause(needsLandscape || document.hidden || !document.hasFocus());
    for (const type of ['focus', 'blur']) window.addEventListener(type, sync, { signal: clock.signal });
    for (const type of ['atc:orientation', 'visibilitychange'])
      document.addEventListener(type, sync, { signal: clock.signal });
    sync();
  }
  function clearInput() {
    input.keys.clear();
    input.cancelCombat();
    input.takeDrag();
    input.takeWheel();
  }
  function close() {
    const old = visit;
    if (!old) return;
    visit = null;
    clock?.abort();
    session.stop();
    panel?.close();
    panel = null;
    clearInput();
    if (old.anchor?.isConnected && !document.body.dataset.panelOpen) old.anchor.focus({ preventScroll: true });
  }
  function show(entry, message) {
    visit = entry;
    clearInput();
    panel = showBench(session, play, () => {
      // Handing off to the puzzle also closes the selector via makePanel.
      panel = null;
      if (!session.playing) close();
    }, message);
  }
  function play(repeat, anchor) {
    if (!visit || !panel?.isOpen || !anchor.isConnected || session.playing) return;
    if (!visit.valid()) return close();
    if (!hasPremium()) {
      if (premiumStatus().ready) void offerPremium('practice', { source: visit.source, anchor });
      return;
    }
    const entry = visit;
    function back(message) {
      clock?.abort();
      // A sibling may have cancelled this game to take the panel slot.
      // Wait until it has opened before deciding whether to show the score.
      queueMicrotask(() => {
        if (visit !== entry) return;
        if (!entry.valid() || document.body.dataset.panelOpen) return close();
        show(entry, message);
      });
    }
    clearInput();
    carPuzzleOrientation();
    try {
      session.start(session.phase === 'lock' ? openLockGame : openStartGame, repeat, () => back());
      if (session.playing) watchClock();
    } catch (error) {
      console.warn('[practice]', error);
      if (panel) return close();
      back('Minihra se nenačetla. Zkus to znovu.');
    }
  }
  return { show, close, get active() { return visit?.source; }, get playing() { return session.playing; } };
}
