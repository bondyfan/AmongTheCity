import { el } from '../panel.js';
import { kc } from '../prices.js';
import { validStake } from '../welcome/organizer-bet.js';
import { hostQuote, offerLine } from './organizer-speech.js';
import { racePanel, button } from './panels.js';

// Keep this invitation local. Opening the public picker is a separate action,
// so no nickname, personal replay, duel or leaderboard ticket enters the bet.
export function organizerOffer({ mission, money, start, otherRaces }) {
  const heading = mission ? 'První jízda' : 'Závod s pořadatelem';
  const holdKeys = e => e.stopPropagation();
  let voice;
  const panel = racePanel(heading, () => {
    voice?.stop();
    document.removeEventListener('keydown', holdKeys);
    panel.root.remove();
  });
  panel.card.classList.add('db-bet');
  panel.card.setAttribute('aria-label', heading);
  const route = el('div','db-route');
  const quote = el('p','db-challenge');
  quote.setAttribute('role','status');
  route.append(el('b','','Hlavní nádraží → Lidl Dubina'),el('span','','4,4 km · Škoda Octavia · Bez žebříčku'),quote);
  const funds = el('div','db-bet-funds');
  const wallet = el('strong');
  funds.append(el('span','','Zůstatek'),wallet);

  const field = el('input','db-bet-input');
  field.inputMode = 'numeric';
  field.autocomplete = 'off';
  field.enterKeyHint = 'done';
  field.setAttribute('aria-label','Sázka v Kč');
  field.addEventListener('focus', () => field.select());
  field.addEventListener('input', () => { error.textContent = ''; render(); });
  field.addEventListener('keydown', e => { if (e.key === 'Enter') field.blur(); });
  const all = button('Všechno', () => {
    field.value = String(balance);
    error.textContent = '';
    render();
  });
  const amount = el('div','db-bet-amount');
  amount.append(el('span','','Sázka v Kč'),field,all);
  const wager = el('strong','db-bet-wager');
  const outcomes = el('div','db-bet-results');
  outcomes.setAttribute('role','status');
  const win = el('strong'), loss = el('strong');
  const rules = el('div','db-note');
  const error = el('div','db-note db-bet-error');
  error.setAttribute('role','alert');
  const accept = button('',confirm,true);
  const decline = button('Odmítnout',() => panel.close());
  const actions = el('div','db-actions');
  actions.append(decline, accept);
  const alternatives = button('Časovka, žebříček a přátelé',() => {
    if (!panel.isOpen) return;
    panel.close();
    otherRaces();
  });
  alternatives.classList.add('db-bet-other');
  panel.body.append(route,funds,amount,wager,outcomes,rules,error,actions,alternatives);

  let balance = money();
  field.value = String(Math.max(1, Math.floor(balance / 2)));
  function readStake() {
    if (mission) return Math.max(0, balance);
    const digits = field.value.replace(/[ \u00a0\u202f]/g,'');
    return /^\d+$/.test(digits) ? Number(digits) : NaN;
  }
  function render() {
    const stake = readStake();
    const valid = validStake(stake, mission, balance);
    const broke = balance <= 0;
    outcomes.classList.toggle('db-bet-long', Math.abs(balance) >= 1e9);
    wallet.textContent = kc(balance);
    amount.hidden = mission || broke;
    wager.hidden = !mission;
    wager.textContent = mission ? 'Sázka · ' + kc(stake) + (stake ? ' (všechno)' : '') : '';
    field.setAttribute('aria-invalid', String(!valid));
    accept.disabled = !valid;
    accept.hidden = !mission && broke;
    accept.textContent = !valid ? 'Vsadit a jet' : stake ? 'Vsadit ' + kc(stake) + ' a jet' : 'Jet o postup';
    if (!valid) {
      const tooLarge = Number.isSafeInteger(stake) && stake <= balance && balance + stake > Number.MAX_SAFE_INTEGER;
      outcomes.replaceChildren(broke ? 'Bez sázky' : tooLarge ? 'Tak vysokou výhru už hra nedokáže přesně uložit.'
        : 'Zadej celé koruny od 1 do ' + kc(balance) + '.');
      rules.textContent = '';
      return;
    }
    win.textContent = kc(balance + stake);
    loss.textContent = kc(balance - stake);
    outcomes.replaceChildren(el('span','','Výhra' + (stake ? '  +' + kc(stake) : '')),win,
      el('span','','Prohra' + (stake ? '  −' + kc(stake) : '')),loss);
    rules.textContent = stake ? 'Když po startu závod opustíš, prohráváš. Při remíze si každý nechá svoje.'
      : 'Jedeš jen o postup v misi. Peníze se nezmění.';
  }
  panel.refreshBalance = () => {
    const current = money();
    if (current === balance) return false;
    const changedOffer = (current > 0) !== (balance > 0);
    balance = current;
    render();
    if (changedOffer && panel.isOpen) voice = hostQuote(quote,offerLine(mission,balance));
    error.textContent = 'Zůstatek se změnil. Zkontroluj sázku.';
    return true;
  };
  function open() {
    document.addEventListener('keydown',holdKeys);
    panel.open();
  }
  function confirm() {
    if (!panel.isOpen || panel.refreshBalance()) return;
    const stake = readStake();
    if (!validStake(stake, mission, balance)) return;
    // The station checks that there is no open panel before saving.
    panel.close();
    if (start({name:'Jezdec',musicMode:'radio',organizerBet:{stake,mission}})) return;
    document.body.append(panel.root);
    error.textContent = 'Start se nezdařil. Zkontroluj uložení hry. Sázka se neodečetla.';
    open();
    error.scrollIntoView({block:'nearest'});
  }
  render();
  open();
  voice = hostQuote(quote,offerLine(mission,balance));
  return panel;
}
