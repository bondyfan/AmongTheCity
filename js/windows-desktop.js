import { MOBILE } from './mobile.js';
import { el } from './panel.js';

export const downloadURL = '/downloads/AmongTheCity.exe';
export const nativeURL = 'https://github.com/bondyfan/AmongTheCity/releases/download/native-test-20261228-r2/AmongTheCity-Native.exe';
const seenKey = 'atc-win-offer';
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

export const windows = typeof document === 'undefined' ? null : windowsMode(globalThis, MOBILE);
let offered = false;
function remember() {
  offered = true;
  try { sessionStorage.setItem(seenKey, '1'); } catch { /* private browsing */ }
}

function download(label) {
  const a = el('a', 'atc-win-download');
  a.href = downloadURL;
  a.download = 'AmongTheCity.exe';
  a.title = 'Windows 10/11 (64 bitů) · Vyžaduje internet a Chrome nebo Edge. Pozice hosta se ukládají zvlášť.';
  a.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12m-5-5 5 5 5-5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/></svg>';
  a.append(el('span', '', label));
  a.addEventListener('click', remember);
  return a;
}

export function desktopEntry({settings = false} = {}) {
  const row = el('div', 'atc-win-entry');
  if (windows === 'desktop') {
    row.append(el('strong', '', 'Desktopová verze pro Windows'));
    const gpu = el('small', '', 'Výkonnější grafika má přednost');
    gpu.className = 'atc-win-adapter';
    row.append(gpu);
  } else {
    row.append(download('Stáhnout pro Windows'), el('small', '', 'Spouštěč pro Chrome nebo Edge · EXE, 1,8 MB'));
  }
  if (settings) {
    const native = el('a', 'atc-win-native', 'Stáhnout test RTX a FPS bez prohlížeče');
    native.href = nativeURL;
    native.rel = 'noreferrer';
    native.addEventListener('click', remember);
    row.append(native,
      el('small', '', 'Windows x64 · Přes 1 GB · Pouze volná hra v Pardubicích bez ukládání'),
      el('small', '', 'F8 změří výkon za 30 sekund. F9 zkopíruje výsledek.'));
  }
  return row;
}

// Non-overlapping windows of active play. A single stall or a background tab
// cannot trigger the offer. Count slow frames even below the HUD meter's floor.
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

function showNotice(fps) {
  const card = el('aside', 'atc-win-low panel');
  card.setAttribute('aria-label', 'Nízký výkon hry');
  const head = el('div', 'atc-win-head');
  head.setAttribute('role', 'status');
  head.append(el('strong', '', 'Máš málo FPS!'), el('b', '', fps + ' FPS'));
  const close = el('button', '', '×');
  close.type = 'button';
  close.setAttribute('aria-label', 'Zavřít upozornění');
  const link = download('Stáhnout pro Windows');
  const hint = el('small');
  card.append(head, close, el('p', '', 'Desktopová verze dá přednost výkonnější grafice. Můžeš tak získat výrazně víc FPS.'), link, hint);
  const controller = new AbortController();
  const options = { capture:true, signal:controller.signal };
  function updateHint() {
    hint.textContent = document.pointerLockElement ? 'Esc uvolní kurzor' : 'EXE · 1,8 MB · Pozice hosta se ukládají zvlášť';
  }
  function dismiss() {
    controller.abort();
    card.remove();
  }
  close.onclick = dismiss;
  link.addEventListener('click', () => setTimeout(dismiss, 0));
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
  if (windows !== 'browser' || offered) return;
  try { if (sessionStorage.getItem(seenKey)) return; } catch { /* private browsing */ }
  const meter = new SlowFrames();
  let notice, recovered = 0, shownAt;
  return stamp => {
    if (offered && !notice?.card.isConnected) return;
    if (document.body.dataset.panelOpen || document.hidden) stamp = null;
    if (notice && (!Number.isFinite(stamp) || stamp - shownAt > 18000)) {
      if (!Number.isFinite(stamp) || !notice.card.matches(':hover, :focus-within')) notice.dismiss();
      return;
    }
    const result = meter.sample(stamp);
    if (!result) return;
    if (!notice && result.low) {
      remember();
      notice = showNotice(result.fps);
      shownAt = stamp;
    } else if (notice) {
      recovered = result.fps >= 30 ? recovered + 1 : 0;
      if (recovered >= 2 && !notice.card.matches(':hover, :focus-within')) notice.dismiss();
    }
  };
}
