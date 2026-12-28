import { el, makePanel } from './panel.js';
import { windows, nativeDownload } from './windows-desktop.js';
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
    const label = full ? 'Zpět do okna' : locked ? 'Celá obrazovka · Esc pro kurzor' : 'Celá obrazovka';
    button.title = label;
    button.setAttribute('aria-label', label);
    button.querySelector('span').textContent = label;
    button.querySelector('path').setAttribute('d', full ? 'M4 9h5V4m6 0v5h5M9 20v-5H4m16 0h-5v5' : expand);
  }
  for (const button of document.querySelectorAll('button.atc-install')) {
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
  const button = control('atc-fullscreen', expand, 'Celá obrazovka');
  button.onclick = async () => {
    // The browser window can be fullscreen independently of the game.
    const root = document.documentElement;
    try {
      if (fullscreenElement()) {
        await (document.exitFullscreen || document.webkitExitFullscreen).call(document);
      } else if (root.requestFullscreen && document.fullscreenEnabled !== false) {
        await root.requestFullscreen({ navigationUI: 'hide' });
      } else if (root.webkitRequestFullscreen && document.webkitFullscreenEnabled !== false) {
        await root.webkitRequestFullscreen();
      } else {
        fullscreenHelp(button);
      }
    } catch {
      fullscreenHelp(button);
    }
  };
  return button;
}

function fullscreenHelp(button) {
  if (button.closest('#atc-set')) window.dispatchEvent(new Event('atc:close-settings'));
  if (MOBILE && window === window.top && !onHomeScreen() && !fullscreenElement()) return instructions();
  const panel = makePanel({ title: 'Celá obrazovka', narrow: true, onClose: () => {
    panel.root.remove();
    button.focus({ preventScroll: true });
  } });
  let hint;
  if (fullscreenElement()) hint = 'Pro návrat do okna stiskni Esc.';
  else if (matchMedia('(display-mode: fullscreen)').matches) hint = 'Okno už zabírá celou obrazovku.';
  else if (window !== window.top) hint = 'Otevři hru v samostatné kartě a tam klikni na Celá obrazovka.';
  else if (MOBILE) hint = 'Hra už běží jako samostatná aplikace. O zobrazení horní lišty rozhoduje zařízení.';
  else if (/Mac/.test(navigator.platform)) hint = 'Klikni na zelené tlačítko vlevo nahoře v okně prohlížeče.';
  else hint = 'Stiskni F11 nebo v nabídce prohlížeče vyber režim celé obrazovky.';
  panel.body.append(el('p', '', hint));
  if (window !== window.top && !fullscreenElement()) {
    const link = el('a', 'atc-btn', 'Otevřít hru v nové kartě');
    link.href = '/';
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    panel.body.append(link);
  }
  panel.open();
  panel.card.querySelector('.atc-pn-close').focus({ preventScroll: true });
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

function installControl() {
  if (windows) return nativeDownload('Nainstalovat', 'atc-install');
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
  return install;
}

export function appMenuActions() {
  const row = el('div', 'atc-app-actions');
  row.append(installControl(), fullscreenControl());
  queueMicrotask(refresh);
  return row;
}

export function initWebApp() {
  document.getElementById('hud')?.append(fullscreenControl());
  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault();
    if (windows) return;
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
