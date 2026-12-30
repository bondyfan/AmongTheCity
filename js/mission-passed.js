import { el } from './panel.js';
import { kc } from './prices.js';
import { sfx, warmSounds } from './audio.js';

const cue = 'mission-passed';
export const warmVictory = () => warmSounds([cue],true);

// The wallet clamps credits. Show the actual change, without counting expenses
// incurred on the way or money the player had before accepting the mission.
export function missionCredit(wallet, amount, label) {
  if (!amount) return 0;
  const before = wallet.money?.();
  wallet.earn(amount,label);
  return before == null ? amount : wallet.money()-before;
}

let last, removal;
export function clearVictory() {
  clearTimeout(removal);
  last?.remove();
  last = null;
}

// A non-blocking result in the city. The Dubina receipt embeds the same result
// in its own card, after the handover, so the two never cover one another.
export function missionPassed(name,{amount=0,detail='',into=null}={}) {
  if (typeof document === 'undefined' || !document.body?.append) return;
  clearVictory();
  const box = el('div','mission-pass');
  box.setAttribute('role','status');
  box.setAttribute('aria-atomic','true');
  const label = el('div','mp-label');
  label.append(el('span','',name));
  const title = el('strong','mp-title','Mise splněna');
  box.append(label,title);
  if (amount>0) box.append(el('div','mp-amount','+'+kc(amount)));
  if (detail) box.append(el('div','mp-detail',detail));
  const hint = el('div','mp-guide');
  if (document.documentElement?.classList?.contains('mobile')) {
    hint.append('Přehled misí najdeš v nabídce Mobil → Kampaně');
  } else {
    hint.append(el('kbd','','P'),' Otevři telefon → ',el('b','','Kampaně'));
  }
  box.append(hint);
  (into ?? document.body).append(box);
  if (!into) {
    last = box;
    removal = setTimeout(clearVictory,5600);
  }
  sfx(cue,.57);
}
