import { PRICES, onPremiumChange, premiumStatus } from '../access.js';
import { el } from '../../panel.js';

export function billingMode(status) {
  return status?.ready === true && status.active === true ? 'active' : 'preview';
}

export function mountPlans(parent, signal) {
  const prices = el('div', 'premium-prices');
  const pay = el('button', '', 'Zaplatit');
  pay.type = 'button';
  const cost = el('span');
  cost.append(el('strong', '', PRICES.monthly + ' Kč'), ' měsíčně');
  prices.append(cost, pay);
  const note = el('p', 'premium-status');
  note.setAttribute('role', 'status');
  parent.append(prices, note);

  let requested = false;
  function paint(status) {
    const active = billingMode(status) === 'active';
    if (active && document.activeElement === pay)
      parent.closest('dialog').querySelector('.premium-back').focus({ preventScroll: true });
    pay.hidden = active;
    if (active) requested = false;
    prices.hidden = pay.hidden && status.plan === 'admin';
    note.textContent = prices.hidden ? 'Premium máš jako administrátor zdarma.'
      : pay.hidden ? 'Premium je aktivní.'
      : requested ? 'Platby připravujeme. Premium bude brzy dostupné.' : '';
  }
  pay.addEventListener('click', () => {
    requested = true;
    paint(premiumStatus());
  }, {signal});
  paint(premiumStatus());
  signal.addEventListener('abort', onPremiumChange(paint), {once:true});
}
