import { captions, freeCaptions, ease, filmEnd } from './cut.js';
import { needsLandscape } from '../../mobile-screen.js';

export function titles(skip, pause, reduced) {
  const root = document.createElement('div');
  root.className = 'welcome-film';
  root.lang = 'cs';
  root.innerHTML = `
    <div class="wf-matte" aria-hidden="true"></div>
    <div class="wf-title"><small>Vítej v</small>Pardubicích</div>
    <div class="wf-text" aria-live="polite" aria-atomic="true"></div>
    <div class="wf-in" aria-hidden="true"></div>
    <button type="button" aria-keyshortcuts="Escape Space" aria-label="Přeskočit film">
      <kbd>Esc</kbd> Přeskočit
      <svg viewBox="0 0 16 16" width="15" height="15" fill="currentColor" aria-hidden="true">
        <path d="M2 3v10l9-5zm10 0h2v10h-2z"/>
      </svg>
    </button>`;
  const [matte, title, caption, fade, button] = root.children;
  // The mobile loader is still covering this shot until it is drawn.
  if (document.getElementById('enter-overlay')) fade.remove();
  button.onclick = event => {
    event.stopPropagation();
    skip();
  };
  const visibility = () => { if (document.hidden || needsLandscape) pause(); };
  document.addEventListener('visibilitychange', visibility);
  document.addEventListener('atc:orientation', visibility);
  document.body.append(root);
  function insert(shot, video) {
    if (root.dataset.shot === shot) return;
    root.dataset.shot = shot;
    matte.hidden = video;
    // The opening movie has already revealed the world.
    // Never cut back to the black boot cover on the first arrival frame.
    fade.remove();
    title.hidden = fade.hidden = true;
    caption.textContent = '';
  }
  function show(t, shot, extended = false) {
    if (root.dataset.shot !== shot) {
      root.dataset.shot = shot;
      matte.hidden = title.hidden = fade.hidden = false;
    }
    if (fade.isConnected) {
      if (t > .55) fade.remove();
      else fade.style.opacity = 1 - ease(t, 0, .55);
    }
    if (title.isConnected) {
      if (t > 2.58) title.remove();
      else {
        const k = ease(t, .21, .78);
        title.style.opacity = k * (1 - ease(t, 2.08, 2.55));
        if (!reduced) title.style.transform = 'translateY(' + 9 * (1 - k) + 'px)';
      }
    }
    const text = (extended ? freeCaptions : captions).find(([from, to]) => from <= t && t < to)?.[2] ?? '';
    if (caption.textContent !== text) caption.textContent = text;
    if (t > filmEnd - 1.8) {
      const k = ease(t, filmEnd - 1.8, filmEnd - .08);
      matte.style.opacity = 1 - k;
      if (!reduced) matte.style.borderBlockWidth = (1 - k) * 4.2 + 'vh';
      button.style.opacity = 1 - ease(t, filmEnd - .7, filmEnd - .1);
    }
    return !fade.isConnected || Number(fade.style.opacity) < .96;
  }
  return {
    show, insert, root,
    cheer(elapsed) {
      const text = elapsed >= .45 && elapsed < 2.35 ? 'Jo! Jo! Góóól!' : '';
      if (caption.textContent !== text) caption.textContent = text;
    },
    videoVisible() {
      // The decoded movie starts transparent. Wait for its actual fade,
      // including after a decoder restart, before releasing the artwork.
      const video = document.querySelector('.wf-montage video');
      return !!video && Number(video.style.opacity) >= .5;
    },
    dispose() {
      document.removeEventListener('visibilitychange', visibility);
      document.removeEventListener('atc:orientation', visibility);
      button.onclick = null;
      root.remove();
    },
  };
}
