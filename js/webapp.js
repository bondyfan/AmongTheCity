import { el, makePanel } from './panel.js';
import { MOBILE } from './mobile.js';

let installPrompt, installed = false;
function onHomeScreen() {
  return installed || navigator.standalone || matchMedia('(display-mode: standalone)').matches
    || (!fullscreenElement() && matchMedia('(display-mode: fullscreen)').matches);
}

function fullscreenElement() {
  return document.fullscreenElement || document.webkitFullscreenElement;
}

function refresh() {
  const full = !!fullscreenElement();
  for (const button of document.querySelectorAll('.atc-fullscreen')) {
    const locked = !full && !!document.pointerLockElement && button.parentElement?.id === 'hud';
    button.setAttribute('aria-pressed', String(full));
    const label = full ? 'Ukončit celou obrazovku' : locked ? 'Celá obrazovka · Esc pro kurzor' : 'Celá obrazovka';
    button.title = label;
    button.setAttribute('aria-label', label);
    button.querySelector('span').textContent = label;
    button.querySelector('path').setAttribute('d', full ? 'M4 9h5V4m6 0v5h5M9 20v-5H4m16 0h-5v5' : expand);
    button.hidden = !full && matchMedia('(display-mode: fullscreen)').matches;
  }
  for (const button of document.querySelectorAll('.atc-install')) {
    button.hidden = onHomeScreen() || (!MOBILE && !installPrompt);
    const label = installPrompt ? 'Nainstalovat' : 'Přidat na plochu';
    button.title = label;
    button.setAttribute('aria-label', label);
    button.querySelector('span').textContent = installPrompt ? label : 'Na plochu';
  }
}

function control(cls, path, title) {
  const b = el('button', cls);
  b.type = 'button';
  b.title = title;
  b.setAttribute('aria-label', title);
  b.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="' + path + '"/></svg>';
  b.append(el('span', '', title));
  return b;
}

const expand = 'M9 4H4v5m11-5h5v5M4 15v5h5m6 0h5v-5';
export function fullscreenControl() {
  const root = document.documentElement;
  const request = document.fullscreenEnabled === true ? root.requestFullscreen
    : document.webkitFullscreenEnabled === true ? root.webkitRequestFullscreen : null;
  if (!request) return null;
  const button = control('atc-fullscreen', expand, 'Celá obrazovka');
  button.onclick = async () => {
    try {
      if (fullscreenElement()) await (document.exitFullscreen || document.webkitExitFullscreen).call(document);
      else await request.call(root, { navigationUI: 'hide' });
    } catch {
      button.querySelector('span').textContent = 'Prohlížeč změnu nepovolil';
    }
  };
  return button;
}

function instructions() {
  const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
  const panel = makePanel({ title: 'Hra bez lišt prohlížeče', narrow: true, onClose: () => panel.root.remove() });
  const steps = el('ol', 'atc-install-steps');
  for (const s of apple ? [
    'V Safari otevři nabídku Sdílet.',
    'Vyber Přidat na plochu.',
    'Pokud vidíš volbu Otevřít jako webovou aplikaci, zapni ji a klepni na Přidat.',
  ] : [
    'Otevři nabídku prohlížeče.',
    'Vyber Nainstalovat aplikaci nebo Přidat na plochu a potvrď.',
  ]) steps.append(el('li', '', s));
  const icon = el('img');
  icon.src = '/icons/city-180.png';
  icon.alt = '';
  const row = el('div', 'atc-installed-icon');
  row.append(icon, el('strong', '', 'Potom spusť Among The City z ikony na ploše.'));
  panel.body.append(steps, row);
  panel.open();
}

export function appMenuActions() {
  const row = el('div', 'atc-app-actions');
  const install = control('atc-install', 'M5 10H3v11h18V10h-2M12 15V3m-4 4 4-4 4 4', 'Přidat na plochu');
  install.hidden = true;
  install.onclick = async () => {
    const prompt = installPrompt;
    if (!prompt) return instructions();
    installPrompt = null;
    try {
      await prompt.prompt();
      if ((await prompt.userChoice).outcome === 'accepted') installed = true;
    } catch { instructions(); }
    refresh();
  };
  row.append(install);
  const screen = fullscreenControl();
  if (screen) row.append(screen);
  queueMicrotask(refresh);
  return row;
}

export function initWebApp() {
  const screen = fullscreenControl();
  if (screen) document.getElementById('hud')?.append(screen);
  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault();
    installPrompt = e;
    refresh();
  });
  window.addEventListener('appinstalled', () => {
    installed = true;
    installPrompt = null;
    refresh();
  });
  for (const type of ['fullscreenchange', 'webkitfullscreenchange', 'pointerlockchange']) document.addEventListener(type, refresh);
  window.addEventListener('pageshow', refresh);
  refresh();
  if (import.meta.env.PROD && 'serviceWorker' in navigator)
    navigator.serviceWorker.register('/sw.js').catch(() => {});
}
