// Momentary help keeps working with the mouse locked to the camera.
export function bindHudHelp(hud, button) {
  let held = false, pointed = false;
  const paint = () => {
    const show = held || pointed;
    hud.classList.toggle('show-help', show);
    button.setAttribute('aria-expanded', String(show));
  };
  const clear = () => {
    if (!held && !pointed) return;
    held = pointed = false;
    paint();
  };
  button.addEventListener('pointerenter', () => { pointed = true; paint(); });
  button.addEventListener('pointerleave', () => { pointed = false; paint(); });
  button.addEventListener('pointercancel', clear);
  button.addEventListener('focus', () => {
    if (button.matches(':focus-visible')) { pointed = true; paint(); }
  });
  button.addEventListener('blur', clear);
  window.addEventListener('keydown', e => {
    if (e.key === 'Escape') return clear();
    if (e.key !== 'F1' || e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey ||
        e.isComposing || e.target?.isContentEditable || /^(INPUT|SELECT|TEXTAREA)$/.test(e.target?.tagName) ||
        hud.classList.contains('hidden') || document.body.dataset.panelOpen) return;
    e.preventDefault();
    if (!held) { held = true; paint(); }
  });
  window.addEventListener('keyup', e => {
    if (e.key === 'F1' && held) { held = false; paint(); }
  });
  window.addEventListener('blur', clear);
  document.addEventListener('pointerlockchange', clear);
}
