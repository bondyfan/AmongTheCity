// A single silent loop from the two in-game camera shots. No game renderer
// is started until the player picks a mode.
import { MOBILE } from './mobile.js';
const film = '/assets/menu/pardubice-praha.mp4';
const autoplay = motion => !(motion.matches || navigator.connection?.saveData);
let preview;
let detachPreview;

function configure(video) {
  video.defaultMuted = video.muted = video.loop = video.playsInline = true;
  video.disablePictureInPicture = true;
  video.setAttribute('aria-hidden', 'true');
  video.poster = '/assets/menu/trida-miru.jpg';
  video.preload = 'none';
}

// Reuse this exact element, including its loaded bytes and playback position.
export function previewMenuFilm(container) {
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  if (!container || document.hidden || !autoplay(motion)) return;
  preview = document.createElement('video');
  preview.className = 'atc-menu-film';
  configure(preview);
  container.append(preview);
  preview.src = film;
  document.addEventListener('visibilitychange', stopPreview);
  motion.addEventListener('change', stopPreview);
  detachPreview = () => {
    document.removeEventListener('visibilitychange', stopPreview);
    motion.removeEventListener('change', stopPreview);
    detachPreview = null;
  };
  preview.play().catch(() => {}); // The menu will offer manual playback.
}

export function stopPreview() {
  if (!preview) return;
  detachPreview();
  preview.pause();
  preview.removeAttribute('src');
  preview.load();
  preview.remove();
  preview = null;
}

export function startMenuFilm(menu, video) {
  if (preview) {
    detachPreview();
    const parent = video.parentNode;
    if (parent.moveBefore) {
      parent.moveBefore(preview, video);
      video.remove();
    } else video.replaceWith(preview);
    video = preview;
    preview = null;
  } else configure(video);
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const controls = document.createElement('div');
  controls.className = 'atc-film-place';
  controls.innerHTML = '<div><b>Pardubice</b><small>Třída Míru</small></div><button type="button"></button>';
  const button = controls.querySelector('button');
  const city = controls.querySelector('b'), place = controls.querySelector('small');
  menu.querySelector('.atc-menu-inner').append(controls);
  menu.dataset.scroll = 'film';

  let night = false, disposed = false, manual;
  function locationLabel() {
    const next = video.currentTime >= 7.5 && !video.error;
    if (night === next) return;
    night = next;
    city.textContent = night ? 'Praha' : 'Pardubice';
    place.textContent = night ? 'Staroměstské náměstí' : 'Třída Míru';
  }
  function toggleLabel(enabled) {
    button.dataset.playing = String(enabled);
    button.title = enabled ? 'Pozastavit video' : 'Přehrát video';
    button.setAttribute('aria-label', button.title);
  }
  function update() {
    const enabled = manual ?? autoplay(motion);
    toggleLabel(enabled);
    if (!enabled || document.hidden || menu.inert || document.body.dataset.panelOpen || video.error) {
      video.pause();
      // The character picker is opaque and needs its own GPU device. Release
      // the hidden decoder until the menu is actually visible again.
      if (MOBILE && menu.inert && video.hasAttribute('src')) {
        video.removeAttribute('src');
        video.load();
      }
      return;
    }
    if (!video.hasAttribute('src')) video.src = film;
    if (video.paused) video.play().catch(err => {
      if (disposed || err.name === 'AbortError') return;
      manual = false;
      toggleLabel(false);
    });
  }
  video.ontimeupdate = locationLabel;
  video.onerror = () => {
    locationLabel();
    video.hidden = button.hidden = true;
  };
  button.onclick = () => {
    manual = button.dataset.playing !== 'true';
    update();
  };
  const observer = new MutationObserver(update);
  observer.observe(document.body, {attributeFilter:['data-panel-open']});
  observer.observe(menu, {attributeFilter:['inert']});
  motion.addEventListener('change', update);
  document.addEventListener('visibilitychange', update);
  locationLabel();
  if (video.error) video.onerror();
  else update();
  return () => {
    disposed = true;
    observer.disconnect();
    motion.removeEventListener('change', update);
    document.removeEventListener('visibilitychange', update);
    video.ontimeupdate = video.onerror = button.onclick = null;
    video.pause();
    video.removeAttribute('src');
    video.load();
  };
}
