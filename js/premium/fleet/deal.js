import { el } from '../../panel.js';
import { charge, relaxed } from '../../playrules.js';
import { kc } from '../../prices.js';
import { hasPremium, premiumStatus } from '../access.js';
import { offerPremium, premiumHint } from '../offers.js';
import { action, identity, renderFleet } from './screen.js';

const cost = n => relaxed ? 'zdarma' : kc(n);

// Both counters show the full price first. A trade is a separate review,
// bound to the exact vehicle and credit that the player is looking at.
export function renderDeal({ root, garage, price, money, purchase, source, valid }) {
  const showroom = source === 'dealer';
  const status = el('div', showroom ? 'show-message' : 'atc-pn-note');
  status.setAttribute('role','status');
  const note = text => el('p','atc-pn-note',text);
  const short = q => Math.max(0, charge(q.total) - money());
  const live = () => root.isConnected && valid() && garage.current() && garage.available();
  const draw = (review = false) => {
    root.replaceChildren();
    status.textContent = '';
    if (garage.unplaced || garage.choosing) {
      renderFleet(root,garage,() => draw());
      return;
    }
    const car = garage.car, extra = garage.count < garage.capacity;
    const q = garage.quote(price,review);
    const actions = el('div','atc-pn-actions');
    const order = (label, cls) => {
      const buy = action(label, () => {
        if (buy.disabled || !root.contains(buy)) return;
        buy.disabled = true;
        const failure = live() ? purchase(q) : 'Prodej už není dostupný.';
        if (failure) { draw(); status.textContent = failure; }
      }, cls);
      buy.disabled = short(q) > 0;
      if (buy.disabled) status.textContent = 'Chybí ti ' + kc(short(q)) + '.';
      actions.append(buy);
    };
    if (car) {
      const cars = garage.listCars(), {name,chip} = identity(garage,cars[0],cars);
      const text = review ? 'Odevzdáš ' + name + '. Vůz už nebude v garáži.' : 'Aktivní vůz · ' + name;
      const owner = note(text);
      owner.prepend(chip);
      root.append(owner);
    }
    if (review) {
      if (!relaxed) root.append(note('Cena ' + kc(price) + ' · protiúčet ' + kc(q.credit) +
        ' · doplatek ' + kc(q.total) + (q.credit > price ? '. Rozdíl se nevyplácí.' : '')));
      actions.append(action('Zpět', () => { draw(); root.querySelector('button:enabled')?.focus(); }, 'atc-btn ghost'));
      order('Potvrdit výměnu · ' + cost(q.total), 'atc-btn danger');
    } else {
      if (extra) {
        if (car) root.append(note('Původní vůz zůstane v garáži. Po nákupu budeš mít ' +
          (garage.count + 1) + ' z ' + garage.capacity + ' aut.'));
        const verb = car ? 'Přikoupit' : relaxed ? 'Převzít' : 'Koupit';
        order(verb + (relaxed ? ' ' : ' za ') + cost(price), showroom ? 'show-buy' : 'atc-btn');
      } else if (hasPremium()) {
        root.append(note('Všech ' + garage.capacity + ' míst je obsazených.'));
      } else if (premiumStatus().ready) {
        const keep = action(premiumHint('fleet',{source}), e => {
          if (!live() || !root.contains(keep) || short(q) || hasPremium() ||
              garage.car?.fleetId !== q.activeId || !garage.canStore()) return;
          void offerPremium('fleet',{source,anchor:e.currentTarget});
        },'atc-btn ghost');
        keep.disabled = short(q) > 0;
        root.append(note('Free má místo pro jedno auto. S Premium zaplatíš za nové auto plnou herní cenu a původní ti zůstane.'));
        actions.append(keep);
      } else root.append(note('Členství nelze ověřit. Další místo je zatím nedostupné.'));
      if (car) {
        const trade = garage.quote(price,true);
        const reviewButton = action('Protiúčet · ' + (relaxed ? 'zdarma' : 'doplatek ' + kc(trade.total)), () => {
          if (garage.car !== car || !root.contains(reviewButton)) { draw(); return; }
          draw(true);
        },'atc-btn ghost');
        actions.append(reviewButton);
        if (!extra && short(trade)) status.textContent = 'Na výměnu ti chybí ' + kc(short(trade)) + '.';
      }
    }
    root.append(actions,status);
    if (review) actions.firstElementChild?.focus();
  };
  draw();
}
