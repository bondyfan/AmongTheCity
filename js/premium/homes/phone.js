import { el } from '../../panel.js';
import { kc } from '../../prices.js';
import { charge } from '../../playrules.js';
import { hasPremium, premiumStatus } from '../access.js';
import { offerPremium, premiumHint } from '../offers.js';
import { catalog, matchesEntrance } from './catalog.js';
import { homeChange, readHomes } from './ledger.js';

const source = 'realty';
const details = {
  studio: 'Zařízená garsonka v ceně Premium. Klíče máš hned po aktivaci.',
  apartment: 'Byt s oddělenou ložnicí a výtahem.',
  cottage: 'Malá přízemní chata bez čísla. Navigace tě dovede ke dveřím.',
  house: 'Přízemní dům s vlastní kuchyní a obývacím pokojem.',
  villa: 'Dvě podlaží propojená vnitřním schodištěm.',
};
const where = home => home.flat ? home.floor + '. patro · byt č. ' + home.number : 'Vlastní vchod';
const cost = home => !home.price ? 'V ceně Premium' : charge(home.price) ? kc(home.price) : 'Bez platby v tomto režimu';

function button(title, run, cls = 'ph-secondary') {
  const b = el('button', cls, title);
  b.type = 'button';
  b.addEventListener('click', () => run(b));
  return b;
}

export function realtyScreen(ctx, session) {
  let body, selected, status, confirmation, previous, lastBalance;
  const open = () => ctx.phone.isOpen && ctx.phone.screen === screen && session.valid();
  const allowed = () => open() && !ctx.isBusy() && !ctx.inInterior?.();
  function note(message) {
    status.textContent = message;
    status.scrollIntoView?.({ block: 'nearest' });
  }
  function show(home, message = '') {
    selected = home;
    confirmation = null;
    previous = null;
    screen.refresh();
    body.scrollTop = 0;
    body.querySelector('h3')?.focus({ preventScroll: true });
    if (message) note(message);
  }

  function navigate(home) {
    if (!allowed() || ctx.worldMap?.followUid || !ctx.worldMap?.setWaypoint)
      return note('Teď nejde změnit cíl navigace.');
    ctx.worldMap.setWaypoint(home.x, home.z);
    ctx.phone.close();
    ctx.hint(home.address + ' · ' + where(home));
  }

  async function travel(home) {
    if (!allowed() || session.book()?.active !== home) return note('Návrat domů teď není dostupný.');
    const trip = await import('../travel/journey.js').catch(() => null);
    if (!allowed() || selected !== home || session.book()?.active !== home) return;
    if (!await trip?.requestTrip({ ...home, kind: 'home' }) && open() && selected === home)
      note('Cesta se nespustila. Zkus navigaci ke vchodu.');
  }

  function change(home, action, raw) {
    if (!allowed() || !hasPremium() || selected !== home || raw !== ctx.career.homeState() ||
        (confirmation === home && lastBalance !== ctx.wallet.money()))
      return show(home, 'Situace se změnila. Zkontroluj výběr.');
    const model = ctx.world.interiors?.models?.get(home.buildingId);
    if (model && (model.damaged || !matchesEntrance(home, model.plan.entrance)))
      return show(home, 'Vchod je dočasně nepřístupný.');
    const p = ctx.player;
    if (!p.grounded || p.inCar || p.bike || p.boarding || p.exiting || p.ragdoll || p.vault ||
        p.held || p.doorAnim || p.cover || ctx.hunting?.handsBusy || ctx.waterPlay?.active ||
        p.swimming || p.transitRide || ctx.game.car || ctx.game.heli || ctx.game.jet ||
        ctx.trains?.riding || ctx.world.interiors?.visit?.house?.ride)
      return show(home, 'Nejdřív se postav pěšky na bezpečné místo.');
    const offer = homeChange(raw, home.id, action);
    if (!offer) return show(home, 'Zkontroluj aktuální nabídku.');
    if (!ctx.wallet.canPay(offer.cost)) return show(home, 'V peněžence chybí ' + kc(offer.cost - ctx.wallet.money()) + '.');
    if (action === 'buy' && confirmation !== home) {
      confirmation = home;
      previous = null;
      screen.refresh();
      body.querySelector('.ph-primary')?.focus();
      return;
    }
    if (!ctx.career.saveHome(raw, home.id, action)) return show(home, 'Změnu se nepodařilo uložit. Peníze ti zůstaly.');
    session.check();
    show(home, action === 'buy' ? 'Klíče jsou tvoje. Domov si můžeš změnit níže.' : 'Sem se teď budeš vracet.');
  }

  function draw(home, raw, book, active, ready) {
    const owned = book?.owned.includes(home);
    const chosen = book?.active === home;
    const root = el('div', 'atc-realty');
    const card = el('section', 'realty-view');
    const heading = el('h3', '', home.name);
    heading.tabIndex = -1;
    const badge = !active && owned && (raw || home.price) ? 'V archivu' :
      active && chosen ? 'Můj domov' : active && owned ? 'Vlastním' : cost(home);
    card.append(el('small', '', badge), heading, el('p', '', home.address), el('strong', '', where(home)));
    root.append(card);
    status = el('p', 'realty-status');
    status.setAttribute('role', 'status');
    root.append(status);
    if (!book) {
      root.append(el('p', '', 'Záznam o bydlení nelze načíst. Původní data zůstala zachovaná.'));
    } else if (active && confirmation === home) {
      const after = ctx.wallet.money() - charge(home.price);
      root.append(el('p', '', 'Po koupi ti ve hře zbude ' + kc(after) + '. Současný domov ti zůstane.'),
        button('Potvrdit koupi za ' + kc(charge(home.price)), () => change(home, 'buy', raw), 'ph-primary'),
        button('Zrušit', () => show(home)));
    } else {
      root.append(el('p', '', details[home.kind]));
      if (active && owned) {
        root.append(el('p', '', home.flat ? 'Vejdi hlavním vchodem. Vyjeď výtahem do ' + home.floor + '. patra a otevři byt č. ' + home.number + '.' :
          'Otevři vstupní dveře a vejdi dovnitř.'));
        if (!chosen) root.append(button('Nastavit jako domov', () => change(home, 'select', raw), 'ph-primary'));
        else if (!ctx.net && !ctx.career.multiplayerKey() && session.inside() !== home)
          root.append(button('Vrátit se domů', () => travel(home), 'ph-primary'));
      } else if (active) {
        root.append(el('p', '', 'Herní peněženka · ' + kc(ctx.wallet.money())),
          button('Koupit za ' + kc(charge(home.price)), () => change(home, 'buy', raw), 'ph-primary'));
      } else if (ready) {
        root.append(el('p', '', raw ? 'Po obnovení Premium tu najdeš své domovy i uložené úpravy.' :
          'Jako host můžeš k přátelům zdarma.'),
          button(premiumHint('homes', { source }), anchor => {
            if (allowed() && !hasPremium() && premiumStatus().ready)
              void offerPremium('homes', { source, anchor });
            else note('Nabídka teď není dostupná.');
          }));
      } else root.append(el('p', '', 'Čekáme na ověření Premium. Uložené domovy zůstávají v bezpečí.'));
    }
    if (!confirmation) root.append(button('Navigovat ke vchodu', () => navigate(home)));
    const list = el('div', 'realty-list');
    for (const other of catalog) {
      if (other === home) continue;
      const row = button('', () => show(other), 'realty-row');
      const held = book?.owned.includes(other);
      const label = held && active ? other === book.active ? 'Můj domov' : 'Vlastním' :
        held && raw ? 'V archivu' : cost(other);
      row.append(el('strong', '', other.name), el('small', '', label), el('span', '', other.address));
      list.append(row);
    }
    root.append(el('h4', '', 'Další nemovitosti'), list);
    body.replaceChildren(root);
  }

  const screen = {
    title: 'Reality',
    build(root) { body = root; screen.enter(); },
    enter() {
      previous = confirmation = null;
      selected = session.book()?.active ?? catalog[0];
    },
    leave() { confirmation = null; previous = null; },
    refresh() {
      if (!session.valid()) { body.replaceChildren(); return; }
      const { ready, active } = premiumStatus();
      const raw = ctx.career.homeState(), balance = ctx.wallet.money();
      if (previous && previous.raw === raw && previous.active === active &&
          previous.ready === ready && lastBalance === balance) return;
      if (previous) confirmation = null;
      previous = { raw, ready, active };
      lastBalance = balance;
      draw(selected, raw, readHomes(raw), active, ready);
    },
  };
  return screen;
}
