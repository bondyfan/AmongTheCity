import { el } from '../panel.js';

// A free edit belongs to one control. Dragging, tapping or using the arrow
// keys on that same slider must leave its preview intact.
export function creatorPreview(box, stage, go, back, restore) {
  const root = box.closest('.fp,#atc-creator');
  const notice = el('div','atc-cr-reverted');
  notice.setAttribute('role','status');
  notice.hidden = true;
  root.querySelector('.fp-stage,.atc-cr-stage').append(notice);
  let source, hide, advance;
  function clear() {
    source = null;
    clearTimeout(hide);
    notice.hidden = true;
  }
  function reset() {
    const previous = restore();
    if (!previous) return false;
    clear();
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (!reduced) stage.rewind(previous,420);
    notice.textContent = 'Vlastní úpravy uložíš s Premium.';
    notice.hidden = false;
    hide = setTimeout(() => { notice.hidden = true; },3000);
    return true;
  }
  function leave(event) {
    const target = event.target;
    if (advance || !source || source.contains(target) || go.contains(target) || back.contains(target)) return;
    reset();
  }
  root.addEventListener('pointerdown',leave,true);
  root.addEventListener('focusin',leave,true);
  root.addEventListener('click',leave,true);
  return {
    changed(input) {
      source = input?.closest('label') || input || box.querySelector('.atc-face-row');
    },
    clear,
    proceed(next,final) {
      if (advance) return;
      if (!reset()) return next();
      // Keep the portrait visible for the return, then continue with the
      // original action. Closing the editor cancels the pending action.
      box.inert = true;
      go.disabled = back.disabled = true;
      advance = setTimeout(() => {
        advance = null;
        box.inert = false;
        go.disabled = back.disabled = false;
        if (box.isConnected) next();
      },final ? 1200 : 480);
    },
    dispose() {
      clearTimeout(advance);
      clear();
      root.removeEventListener('pointerdown',leave,true);
      root.removeEventListener('focusin',leave,true);
      root.removeEventListener('click',leave,true);
      notice.remove();
    }
  };
}
