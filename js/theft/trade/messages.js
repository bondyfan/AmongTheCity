import { kc } from '../../prices.js';

// Messages are leads, not reservations. Opening one goes back through the
// live list and acceptance checks, including after a car has streamed out.
export function brokerMessages({ phoneHome, phone, dealer, player, notify },tools,contracts) {
  const send = phoneHome?.brokerMessage;
  if (!send) return {};
  let delay = 3, previous, letter, left;
  function clear() {
    if (letter) send(null);
    letter = null;
  }
  function step(dt) {
    if (contracts.active) {
      clear();
      return;
    }
    if (letter && ((phone.screen === dealer.trade.screen && phone.isOpen) || (left -= dt) <= 0)) clear();
    if ((delay -= dt) > 0) return;
    delay = 2;
    if (!contracts.available() || !tools.toolFor(1,'lock')) return;
    delay = 12;
    if (phone.isOpen || dealer.open || player.boarding || player.inCar || player.exiting ||
        player.ragdoll || player.held || globalThis.document?.body.dataset.panelOpen) return;
    const job = contracts.offers().find(o => o.ready && o.car !== previous);
    if (!job) return;
    previous = job.car;
    delay = 270;
    left = 150;
    letter = {
      unread:true, text:'Mám pro tebe práci. ' + job.name + ', barva ' + job.paint +
        '. Jeden takový vůz stojí kousek od tebe. Když ho přivezeš bez škrábnutí, dám ti ' + kc(job.max) + '.',
      open:() => phone.show(dealer.trade.screen),
    };
    send(letter);
    notify('Zprávy · Překupník · ' + job.name + ' · až ' + kc(job.max));
  }
  return { step, clear };
}
