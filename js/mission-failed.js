import { el, makePanel } from './panel.js';
import { clearVictory } from './mission-passed.js';

let current;
export const failureOpen = () => !!current;

// Disposal or a replacement must never act on the old attempt.
export function clearFailure() {
  const panel = current;
  current = null;
  panel?.close();
}

// Called only after the mission has released its cars and restored the start.
// makePanel treats Escape, the close button and a genuine outside click alike.
export function missionFailed(n, reason, { ctx, retry, free, detail } = {}) {
  if (!globalThis.document?.body?.appendChild) return;
  clearFailure();
  clearVictory();
  ctx?.phone?.close();
  if (ctx?.worldMap?.open) ctx.worldMap.toggle(false);
  window.dispatchEvent(new Event('atc:close-settings'));
  const label = n === 'garage' ? 'Zpátky u Vaška' : 'Mise ' + n;
  let repeat = false, timer;
  const panel = makePanel({
    title:'Mise selhala', narrow:true,
    onClose() {
      clearInterval(timer);
      panel.root.remove();
      if (current !== panel) return;
      current = null;
      if (repeat) retry();
      else free?.();
    },
  });
  current = panel;
  panel.card.setAttribute('aria-label',label + ' · Mise selhala');
  panel.root.classList.add('kb-failure');
  panel.sub.textContent = label;
  const why = el('div','kb-failure-reason',reason);
  why.setAttribute('role','alert');
  panel.body.append(why);
  if (detail) panel.body.append(el('div','atc-pn-note',detail));
  const warning = el('div','atc-pn-note','Nejdřív se ve volné hře zbav policie.');
  const row = el('div','atc-pn-actions');
  const again = el('button','atc-btn','Opakovat misi');
  const leave = el('button','atc-btn ghost','Pokračovat ve volné hře');
  again.type = leave.type = 'button';
  // Keep the pursuit intact. A new attempt during a stealth check would
  // immediately fail and reopen this same dialog.
  function blocked() {
    const pursued = [1,2,3,4,5,8].includes(n) && ctx?.wanted?.stars?.() > 0;
    warning.hidden = !pursued;
    again.disabled = pursued;
    if (pursued) timer ??= setInterval(blocked,250);
    else { clearInterval(timer); timer = null; }
    return pursued;
  }
  blocked();
  again.addEventListener('click',() => {
    if (current !== panel || blocked()) return;
    repeat = true;
    panel.close();
  });
  leave.addEventListener('click',() => panel.close());
  row.append(again,leave);
  panel.body.append(warning,row);
  panel.open();
  leave.focus({preventScroll:true});
}
