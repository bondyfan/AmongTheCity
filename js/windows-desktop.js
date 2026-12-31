import { nativeDisplay } from './render-host.js';
import { MOBILE } from './mobile.js';
import { el } from './panel.js';
import { gpuGuide, isChrome, openGpuGuide } from './windows-gpu-help.js';

const seenKey = 'atc-win-gpu-help';
const appKey = 'atc-win-app';

export function windowsMode(host, mobile) {
  const nav = host.navigator;
  if (mobile || !nav || nav.userAgentData?.mobile) return null;
  const platform = nav.userAgentData?.platform || nav.platform;
  if (!(/^Win(dows|32|64)$/i.test(platform) || (!platform && /Windows NT/.test(nav.userAgent)))) return null;
  // This marker only controls presentation. Keep it across region changes.
  const desktop = new URLSearchParams(host.location?.search).get('desktop') === 'windows';
  try {
    if (desktop) host.sessionStorage.setItem(appKey, '1');
    if (host.sessionStorage.getItem(appKey) === '1') return 'desktop';
  } catch { /* Restricted storage. */ }
  return desktop ? 'desktop' : 'browser';
}

export const windows = typeof document === 'undefined' || nativeDisplay ? null : windowsMode(globalThis, MOBILE);
// The old app-mode launcher already requests the faster GPU on startup.
const chrome = windows === 'browser' && isChrome(navigator);
let notified = false;
function remember() {
  notified = true;
  try { sessionStorage.setItem(seenKey, '1'); } catch { /* private browsing */ }
}

export function launcherEntry() {
  const row = el('div', 'atc-win-entry');
  row.append(el('strong', '', 'Webová hra ve spouštěči pro Windows'),
    el('small', 'atc-win-adapter', 'Výkonnější grafika má přednost'));
  return row;
}

export function gpuHelpEntry() {
  const row = el('details', 'atc-win-entry');
  const title = chrome ? 'Jak zapnout výkonnější grafiku v Chromu' : 'Jak zapnout výkonnější grafiku ve Windows';
  const summary = el('summary', '', title);
  summary.append(el('small', 'atc-win-adapter'));
  row.append(summary, gpuGuide(chrome));
  return row;
}

// Non-overlapping windows of active play. A single stall or a background tab
// cannot trigger the notice. Count slow frames even below the HUD meter's floor.
export class SlowFrames {
  last = null;
  slow = 0;
  frames = 0;

  sample(stamp) {
    if (!Number.isFinite(stamp) || this.last === null || stamp <= this.last || stamp - this.last > 1000) {
      this.last = Number.isFinite(stamp) ? stamp : null;
      this.start = this.last;
      this.frames = this.slow = 0;
      return;
    }
    this.last = stamp;
    this.frames++;
    const elapsed = stamp - this.start;
    if (elapsed < 1000 - 1e-6) return;
    const fps = 1000 * this.frames / elapsed;
    this.start = stamp;
    this.frames = 0;
    this.slow = fps < 25 - 1e-6 ? this.slow + elapsed : 0;
    return { fps:Math.max(1, Math.round(fps)), low:this.slow >= 6000 - 1e-6 };
  }
}

function showNotice(fps, adapter) {
  const card = el('aside', 'atc-win-low panel');
  card.setAttribute('aria-label', 'Nízký výkon hry');
  const head = el('div', 'atc-win-head');
  head.setAttribute('role', 'status');
  head.append(el('strong', '', 'Máš málo FPS!'), el('b', '', fps + ' FPS'));
  const close = el('button', 'atc-win-close', '×');
  close.type = 'button';
  close.setAttribute('aria-label', 'Zavřít upozornění');
  const help = el('button', 'atc-win-help', chrome ? 'Ukázat postup pro Chrome' : 'Ukázat postup pro Windows');
  help.type = 'button';
  help.setAttribute('aria-haspopup', 'dialog');
  const hint = el('small');
  card.append(head, close);
  if (adapter) card.append(el('small', 'atc-win-adapter', 'WebGPU · ' + adapter));
  card.append(el('p', '', chrome
    ? 'Máš RTX nebo jinou samostatnou kartu? V Chromu zkus zapnout Force High Performance GPU.'
    : 'Máš dvě grafické karty? Ve Windows zkus pro svůj prohlížeč nastavit vysoký výkon.'), help, hint);
  const controller = new AbortController();
  const options = { capture:true, signal:controller.signal };
  function updateHint() {
    hint.textContent = document.pointerLockElement ? 'Esc uvolní kurzor' : '';
  }
  function dismiss() {
    controller.abort();
    card.remove();
  }
  close.onclick = dismiss;
  help.onclick = () => {
    dismiss();
    openGpuGuide(chrome);
  };
  document.addEventListener('pointerlockchange', updateHint, options);
  document.addEventListener('visibilitychange', dismiss, options);
  window.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !document.pointerLockElement) {
      e.stopPropagation();
      dismiss();
    }
  }, options);
  // A non-modal HUD notice never intercepts input directed at the game.
  let outside = null;
  window.addEventListener('pointerdown', e => {
    if (e.isPrimary && e.button === 0)
      outside = !document.pointerLockElement && !card.contains(e.target) ? e.pointerId : null;
  }, options);
  window.addEventListener('pointercancel', e => {
    if (outside === e.pointerId) outside = null;
  }, options);
  window.addEventListener('pointerup', e => {
    if (outside !== e.pointerId) return;
    outside = null;
    const end = document.elementFromPoint(e.clientX, e.clientY);
    if (end && !card.contains(e.target) && !card.contains(end)) dismiss();
  }, options);
  updateHint();
  document.getElementById('hud').append(card);
  return { card, dismiss };
}

export function desktopMonitor() {
  if (!windows || notified) return;
  try { if (sessionStorage.getItem(seenKey)) return; } catch { /* private browsing */ }
  const meter = new SlowFrames();
  let notice, recovered = 0, shownAt;
  return (stamp, adapter) => {
    if (notified && !notice?.card.isConnected) return;
    if (document.body.dataset.panelOpen || document.hidden) stamp = null;
    if (notice && (!Number.isFinite(stamp) || stamp - shownAt > 18000)) {
      if (!Number.isFinite(stamp) || !notice.card.matches(':hover, :focus-within')) notice.dismiss();
      return;
    }
    const result = meter.sample(stamp);
    if (!result) return;
    if (!notice && result.low) {
      remember();
      notice = showNotice(result.fps, adapter);
      shownAt = stamp;
    } else if (notice) {
      recovered = result.fps >= 30 ? recovered + 1 : 0;
      if (recovered >= 2 && !notice.card.matches(':hover, :focus-within')) notice.dismiss();
    }
  };
}
