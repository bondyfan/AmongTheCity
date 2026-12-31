import { el } from './panel.js';
import { clearVictory } from './mission-passed.js';

let notice, timer;
export function clearFailure() {
  clearTimeout(timer);
  notice?.remove();
  notice = null;
  globalThis.document?.removeEventListener?.('visibilitychange', visibleTime);
}

function visibleTime() {
  clearTimeout(timer);
  if (!document.hidden) timer = setTimeout(clearFailure, 6800);
}

// Keep the result above the phone and arrest card, out of the reward queue.
// Allow movement and another attempt while the reason is visible.
export function missionFailed(n, reason, retry = 'Zkus to znovu přes Mobil · Kampaně.') {
  if (!globalThis.document?.body?.append) return;
  clearFailure();
  clearVictory();
  const label = n === 'garage' ? 'Zpátky u Vaška' : 'Mise ' + n;
  notice = el('div','atc-toast warn kb-failure');
  notice.setAttribute('role','alert');
  notice.setAttribute('aria-atomic','true');
  notice.style.cssText = 'position:fixed;z-index:65;pointer-events:none;top:max(22%,env(safe-area-inset-top));' +
    'inset-inline:0;margin-inline:auto;width:max-content;max-width:min(90vw,640px);box-sizing:border-box;' +
    'background:#21151af5;border-left:3px solid var(--sem-bad);padding:11px 16px';
  const text = el('div','tt-text','Mise selhala · ' + reason);
  text.style.fontSize = 'clamp(16px,2vw,22px)';
  text.append(el('span','tt-sub',label + ' · ' + retry));
  notice.append(text);
  document.body.append(notice);
  document.addEventListener?.('visibilitychange', visibleTime);
  visibleTime();
}
