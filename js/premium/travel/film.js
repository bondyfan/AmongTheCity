import { el, makePanel } from '../../panel.js';

export function showFilm(ctx, target, cancel) {
  const panel = makePanel({ title: 'Rychlá cesta', onClose: () => { if (!closed) cancel(); } });
  let closed = false, done = false;
  panel.root.classList.add('atc-travel-cut');
  panel.card.setAttribute('aria-label', 'Cesta do cíle ' + target.name);
  const scene = el('div', 'trip-scenery');
  scene.setAttribute('aria-hidden', 'true');
  scene.append(el('div', 'trip-ridge'), el('div', 'trip-city'), el('div', 'trip-bridge'));
  const info = el('div', 'trip-info');
  const label = el('small', '', { rail: 'Rychlík', home: 'Cesta domů', transit: 'MHD' }[target.kind]);
  const status = el('p', '', 'Na cestě');
  status.setAttribute('role','status');
  info.append(label, el('h2','',target.name), status);
  const controls = el('div', 'trip-controls');
  const skip = el('button', 'atc-btn', 'Přeskočit');
  const back = el('button', 'atc-btn ghost', 'Zrušit cestu');
  skip.type = back.type = 'button';
  skip.setAttribute('aria-keyshortcuts', 'Space');
  back.setAttribute('aria-keyshortcuts', 'Escape');
  controls.append(skip, back);
  panel.body.append(scene, info, controls);

  function finishCut() {
    if (done || closed) return;
    done = true;
    scene.classList.add('still');
    status.textContent = 'Načítám okolí cíle…';
    const focused = document.activeElement === skip;
    skip.hidden = true;
    if (focused) back.focus({ preventScroll: true });
  }
  function key(event) {
    // Escape and outside gestures belong to the shared panel. Don't let
    // movement, phone hotkeys or a held jump reach the walker underneath.
    if (event.key === 'Escape' || event.metaKey || event.ctrlKey || event.altKey) return;
    event.stopImmediatePropagation();
    if (event.key === 'Tab') {
      event.preventDefault();
      (done || document.activeElement === skip ? back : skip).focus();
    } else if (event.code === 'Space' || event.key === 'Enter') {
      event.preventDefault();
      if (!event.repeat) {
        if (document.activeElement === back) panel.close();
        else finishCut();
      }
    }
  }
  skip.addEventListener('click', finishCut);
  back.addEventListener('click', panel.close);
  ctx.input.keys.clear();
  ctx.input.cancelCombat();
  ctx.input.touch.active = false;
  ctx.phone.close();
  panel.open();
  window.addEventListener('keydown', key, true);
  skip.focus({ preventScroll: true });
  const timer = setTimeout(finishCut, 2100);
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) finishCut();
  return {
    finished: () => done,
    close() {
      closed = true;
      clearTimeout(timer);
      window.removeEventListener('keydown', key, true);
      panel.close();
      panel.root.remove();
    },
  };
}
