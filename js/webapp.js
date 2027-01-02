import { el, makePanel } from './panel.js';
import { windows } from './windows-desktop.js';
import { MOBILE } from './mobile.js';
import { needsLandscape } from './mobile-screen.js';
import { safariToolbar } from './safari-toolbar.js';

let installPrompt, installed = false;
let toolbar, requesting = false, wasFull = false, interrupted = false, optedOut = false;
const attempted = new Set();
let nameFocusedAt = -Infinity;
function onHomeScreen() {
  // Installing does not switch the current tab to the installed app.
  return navigator.standalone || matchMedia('(display-mode: standalone)').matches
    || (!fullscreenElement() && matchMedia('(display-mode: fullscreen)').matches);
}

function fullscreenElement() {
  return document.fullscreenElement || document.webkitFullscreenElement;
}

function fullscreenRequest() {
  const root = document.documentElement;
  if (root.requestFullscreen && document.fullscreenEnabled !== false)
    return () => root.requestFullscreen({ navigationUI: 'hide' });
  if (root.webkitRequestFullscreen && document.webkitFullscreenEnabled !== false)
    return () => root.webkitRequestFullscreen();
}

function inBrowser() {
  return !needsLandscape && !document.hidden && !fullscreenElement() && !onHomeScreen();
}

// Navigation from the landing page doesn't carry a tap into /hra. A direct
// return can also skip the menu entirely. Limit retries to distinct gestures.
function enterOnPlay(event) {
  if (!event.isTrusted || requesting || optedOut) return;
  const target = event.target;
  // Safari can notify us of the system exit before focusin, or after
  // the field has already blurred. Remember the gesture that opens it.
  if (toolbar && event.type === 'click' && fullscreenElement() &&
      target.closest?.('.fp-new, .fp-name input')) nameFocusedAt = performance.now();
  let step;
  if (event.type === 'pointerup') {
    if (attempted.size || event.pointerType !== 'touch' || !event.isPrimary ||
        !target.closest?.('#game canvas, .touch-controls, .welcome-film, #enter-overlay')) return;
    step = 'resume';
  } else if (target.closest?.('#atc-menu .atc-menu-btn')) step = 'menu';
  else if (target.closest?.('.fp .fp-play')) step = 'character';
  else return;
  if (attempted.has(step) || !inBrowser() || toolbar?.expanded()) return;
  attempted.add(step);
  enterFullscreen();
}

async function enterFullscreen(button) {
  if (requesting) return;
  const request = fullscreenRequest();
  if (!request) {
    toolbar?.retry();
    if (button) fullscreenHelp(button);
    return;
  }
  requesting = true;
  try {
    const result = request();
    // Older WebKit returns void. Wait for the element to become active
    // instead of treating a missing return value as success.
    if (result) await result;
    else await new Promise(resolve => setTimeout(resolve, 750));
  } catch { /* The same swipe and manual controls remain usable. */ }
  requesting = false;
  refresh();
  if (!optedOut && inBrowser() && !toolbar?.expanded()) {
    toolbar?.retry();
    if (button?.isConnected) fullscreenHelp(button);
  }
}

function refresh() {
  const full = !!fullscreenElement();
  // iPhone Safari can leave fullscreen as the name keyboard opens. Wait
  // for the actual play tap. Never request it on a focus or blur event.
  if (wasFull && !full && !document.hidden && !interrupted) {
    if (toolbar && performance.now()-nameFocusedAt < 1200)
      attempted.delete('character');
    else {
      // Respect a manual exit during play. The menu still offers a deliberate swipe.
      optedOut = true;
      toolbar?.dismiss();
    }
    nameFocusedAt = -Infinity;
  }
  interrupted = full && (document.hidden || needsLandscape);
  wasFull = full;
  toolbar?.schedule();
  const standalone = MOBILE && !full && onHomeScreen();
  const guide = MOBILE && !full && !standalone && !fullscreenRequest() && window === window.top;
  // Only the native API can offer an exit. Keep it in settings on mobile.
  const hideTop = MOBILE && (full || !!toolbar?.expanded());
  for (const button of document.querySelectorAll('.atc-fullscreen')) {
    button.hidden = standalone || (hideTop && (guide || !button.closest('#atc-set')));
    const locked = !full && !!document.pointerLockElement && button.parentElement?.id === 'hud';
    button.setAttribute('aria-pressed', String(full));
    const label = full ? 'Zpět do okna' : guide ? 'Jak skrýt lišty' :
      locked ? 'Celá obrazovka · Esc pro kurzor' : 'Celá obrazovka';
    button.title = label;
    button.setAttribute('aria-label', label);
    button.querySelector('span').textContent = label;
    button.querySelector('path').setAttribute('d', full ? 'M4 9h5V4m6 0v5h5M9 20v-5H4m16 0h-5v5' : expand);
  }
  for (const button of document.querySelectorAll('button.atc-install')) {
    button.hidden = installed || onHomeScreen() || (!installPrompt && (!MOBILE || guide));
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
async function toggleFullscreen(button) {
  if (!fullscreenElement()) {
    optedOut = false;
    return enterFullscreen(button);
  }
  optedOut = true;
  try {
    await (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    refresh();
  } catch {
    fullscreenHelp(button);
  }
}

export function fullscreenControl() {
  const button = control('atc-fullscreen', expand, 'Celá obrazovka');
  button.onclick = () => toggleFullscreen(button);
  if (MOBILE) queueMicrotask(refresh);
  return button;
}

function fullscreenHelp(button) {
  if (button.closest('#atc-set')) window.dispatchEvent(new Event('atc:close-settings'));
  if (toolbar && !onHomeScreen() && !fullscreenElement()) {
    const panel = makePanel({ title: 'Skrytí lišty Safari', narrow: true, onClose: () => panel.root.remove() });
    if (!toolbar.expanded()) {
      const retry = el('button', 'atc-btn', 'Zkusit přejetí');
      retry.onclick = () => { panel.close(); toolbar.retry(); };
      panel.body.append(el('p', 'atc-toolbar-help',
        'Polož prst na oranžové madlo a táhni nahoru ve směru šipek.'), retry);
    }
    panel.body.append(el('p', 'atc-toolbar-help',
      'Lištu můžeš skrýt i ručně. V Safari otevři Nabídku stránky a zvol Skrýt panel nástrojů.'));
    panel.open();
    panel.card.querySelector('.atc-pn-close').focus({ preventScroll:true });
    return;
  }
  if (MOBILE && window === window.top && !onHomeScreen() && !fullscreenElement()) return instructions({ toolbar: true });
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
    link.href = '/hra';
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    panel.body.append(link);
  }
  panel.open();
  panel.card.querySelector('.atc-pn-close').focus({ preventScroll: true });
}

function instructions({ toolbar = false } = {}) {
  const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
  const panel = makePanel({ title: 'Hra bez lišt prohlížeče', narrow: true, onClose: () => panel.root.remove() });
  if (apple && toolbar) {
    panel.body.append(el('p', 'atc-toolbar-help',
      'V Safari otevři Nabídku stránky a zvol Skrýt panel nástrojů.'));
    panel.body.append(el('strong', '', 'Pro hraní bez lišt Safari'));
  }
  const steps = el('ol', 'atc-install-steps');
  for (const s of apple ? [
    'V Safari klepni na Sdílet a vyber Přidat na plochu.',
    'Zapni Otevřít jako webovou aplikaci, pokud tu volbu vidíš, a klepni na Přidat.',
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
  panel.card.querySelector('.atc-pn-close').focus({ preventScroll: true });
}

function installControl() {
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
  if (!windows) row.append(installControl());
  row.append(fullscreenControl());
  queueMicrotask(refresh);
  return row;
}

export function initWebApp() {
  document.getElementById('hud')?.append(fullscreenControl());
  if (MOBILE) {
    toolbar = safariToolbar(inBrowser, toggleFullscreen, !!fullscreenRequest(), refresh);
    if (toolbar) document.addEventListener('focusin', event => {
      if (event.target.matches?.('.fp-name input')) nameFocusedAt = performance.now();
    });
    document.addEventListener('click', enterOnPlay, true);
    document.addEventListener('pointerup', enterOnPlay, true);
    function resume() {
      if (!document.hidden && !needsLandscape) attempted.clear();
      refresh();
    }
    document.addEventListener('visibilitychange', resume);
    document.addEventListener('atc:orientation', resume);
    window.addEventListener('pageshow', resume);
    for (const mode of ['standalone', 'fullscreen'])
      matchMedia('(display-mode: ' + mode + ')').addEventListener('change', refresh);
  }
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
  if (!MOBILE) window.addEventListener('pageshow', refresh);
  refresh();
  if (import.meta.env.PROD && 'serviceWorker' in navigator)
    navigator.serviceWorker.register('/sw.js').catch(() => {});
}
