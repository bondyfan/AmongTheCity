import { el } from './panel.js';
import { kc } from './prices.js';
import { onChange } from './wallet.js';
import { FARE } from './welcome/kuba/route.js';
import { FIRST_WIN } from './welcome/return.js';
import { icon } from './welcome/premium/icons.js';
import '../css/phone-home.css';

const missions = [
  ['Hoď mě na nádraží', 'Vyzvedni Kubu u Paláce na Palackého třídě.'],
  ['Něco se tu chystá', 'U hlaváku zajeď na parkoviště vpravo k ostatním autům.'],
  ['První jízda', 'Oslov pořadatele u hlaváku a závoď k Lidlu na Dubině.'],
];

const steps = {
  offer:   { index: 0, label: 'Nová kampaň', action: 'Zavolat Kubovi' },
  ringing: { index: 0, label: 'Příchozí hovor', action: 'Zvednout telefon' },
  missed:  { index: 0, label: 'Zmeškaný hovor', action: 'Zavolat zpět' },
  pickup:  { index: 0, label: 'Mise 1 ze 3', action: 'Navigovat ke Kubovi' },
  drive:   { index: 1, label: 'Mise 2 ze 3', action: 'Navigovat na parkoviště' },
  race:    { index: 2, label: 'Mise 3 ze 3', action: 'Navigovat k pořadateli' },
  done:    { index: 3, label: 'Dohráno', action: 'Hrát znovu od Paláce' },
};

function button(label, cls, click) {
  const b = el('button', cls, label);
  b.type = 'button';
  b.addEventListener('click', click);
  return b;
}

function campaignScreen(title, campaign, draw) {
  let body, previous;
  return {
    title,
    build(root) { body = root; previous = null; },
    refresh() {
      const current = campaign();
      // Keep the focused button and scroll position stable between phone ticks.
      const key = current && [current.stage, current.message, current.reboard, current.replaying, current.paid, current.prizePaid,
        current.won, !!current.cancel].join('|');
      if (key === previous && body.childElementCount) return;
      previous = key;
      body.replaceChildren();
      // The mission can finish mounting while the player is reading the offer.
      // Resolve the live action on click without changing the displayed choice.
      const run = name => () => {
        const latest = campaign();
        if (latest?.stage === current?.stage) latest?.[name]?.();
      };
      draw(body, current, run);
    },
  };
}

function showMissions(body, state, run) {
  if (!state) {
    body.append(el('p', 'atc-pn-empty', 'Kubovu kampaň najdeš v Pardubicích ve hře pro jednoho hráče.'));
    return;
  }
  const step = steps[state.stage];
  const cover = el('div', 'ph-cover');
  cover.append(el('small', '', step.label), el('h3', '', 'S Kubou na Dubinu'));
  const list = el('ol', 'ph-missions');
  missions.forEach(([title, detail], i) => {
    const row = el('li');
    if (i < step.index) row.classList.add('ph-complete');
    if (i === step.index) row.setAttribute('aria-current', 'step');
    const copy = el('div');
    copy.append(el('strong', '', title));
    if (i === step.index) copy.append(el('p', '', state.reboard
      ? 'Kuba čeká tam, kde jste naposledy zastavili. Nech ho znovu nastoupit.' : detail));
    if (i === 1 && !state.paid) copy.append(el('small', '', 'Za odvoz ' + kc(FARE)));
    if (i === 2 && !state.prizePaid) copy.append(el('small', '', 'Za první výhru po odvozu ' + kc(FIRST_WIN)));
    row.append(el('span', '', i < step.index ? '✓' : String(i + 1)), copy);
    list.append(row);
  });
  body.append(cover, list);
  if (state.stage === 'done') {
    const result = state.won ? 'Vyhrál jsi závod na Dubinu.' : 'Další závod domluvíš s pořadatelem.';
    body.append(el('p', 'ph-result', result + ' Vyplacené odměny získáš jen jednou.'));
  }
  body.append(button(state.reboard ? steps.pickup.action : step.action, 'ph-primary', run('action')));
  if (state.cancel) body.append(button(state.replaying ? 'Ukončit opakování' : 'Odložit odvoz', 'ph-secondary', run('cancel')));
  else if (state.stage !== 'race') body.append(button('Navigovat k pořadateli', 'ph-secondary', run('organizer')));
}

function showMessages(body, state, run) {
  if (!state || state.stage === 'offer') {
    body.append(el('p', 'atc-pn-empty', 'Zatím nemáš žádné zprávy.'));
    return;
  }
  const messages = {
    ringing: 'Volám ti kvůli odvozu z Paláce. Můžeš?',
    missed: 'Čau, jsem u Paláce. Hodíš mě na nádraží? Ozvi se, až budeš moct.',
    pickup: 'Čekám u Paláce na Palackého třídě. Nech mi prosím místo u pravých dveří.',
    drive: state.reboard ? 'Počkám, kde jsme zastavili. Přijeď pro mě.'
      : 'U nádraží mě vyhoď na parkovišti vpravo. U těch aut je pořadatel závodu.',
    race: 'Díky za odvoz! Zeptej se pořadatele u aut na závod k Lidlu na Dubině.',
    done: 'Stav se zas u hlaváku, jestli si chceš dát další závod.',
  };
  const chat = el('div', 'ph-chat');
  const contact = el('div', 'ph-person');
  contact.append(el('span', 'ph-avatar', 'K'), el('strong', '', 'Kuba'));
  chat.append(contact, el('p', '', state.message || messages[state.stage]));
  if (state.stage === 'done') chat.append(button('Navigovat k pořadateli', 'ph-primary', run('organizer')));
  else chat.append(button(state.reboard ? steps.pickup.action : steps[state.stage].action, 'ph-primary', run('action')));
  body.append(chat);
}

// The wallet notifies once per transaction, even when the phone is closed.
// Loading a different save replaces the balance and starts a fresh statement.
const statement = [];
function recordPayment(total, delta, label) {
  if (label === 'set') statement.length = 0;
  else {
    statement.unshift({ delta, label });
    if (statement.length > 10) statement.pop();
  }
}

function bankScreen(balance) {
  onChange(recordPayment);
  let total, list, latest;
  return {
    title: 'Banka',
    build(body) {
      const card = el('div', 'ph-balance');
      total = el('strong');
      card.append(el('small', '', 'Zůstatek'), total);
      list = el('ul', 'ph-payments');
      body.append(card, el('h3', 'ph-history', 'Poslední pohyby od načtení hry'), list);
      latest = null;
    },
    refresh() {
      total.textContent = kc(balance());
      if (latest === statement[0]) return;
      latest = statement[0];
      list.replaceChildren();
      if (!latest) list.append(el('li', '', 'Zatím žádné platby.'));
      for (const { delta, label } of statement) {
        const row = el('li');
        row.append(el('span', '', label || 'Platba'),
          el('strong', delta > 0 ? 'ph-credit' : '', (delta > 0 ? '+' : '') + kc(delta)));
        list.append(row);
      }
    },
  };
}

export function makePhoneHome({ phone, map, contacts, tickets, campaign, balance }) {
  const missionsApp = campaignScreen('Kampaně', campaign, showMissions);
  const messages = campaignScreen('Zprávy', campaign, showMessages);
  const bank = bankScreen(balance);
  const apps = [
    ['Mapy', 'route', map, 'M'],
    ['Kampaně', 'story', () => phone.show(missionsApp)],
    ['Zprávy', 'messages', () => phone.show(messages)],
    ['Kontakty', 'contacts', () => phone.show(contacts())],
    ['Jízdenky', 'tickets', () => phone.show(tickets()), 'L'],
    ['Banka', 'bank', () => phone.show(bank)],
  ];
  let notification, subject, detail, messagesIcon, stage;
  const home = {
    title: 'Mobil',
    missions: missionsApp,
    build(body) {
      const desktop = el('div', 'ph-desktop');
      notification = button('', 'ph-notice', () => phone.show(stage === 'missed' ? messages : missionsApp));
      notification.hidden = true;
      stage = null;
      subject = el('strong');
      detail = el('small');
      const copy = el('span');
      copy.append(subject, detail);
      notification.append(el('span', 'ph-avatar', 'K'), copy);
      notification.insertAdjacentHTML('beforeend', icon('more'));
      const grid = el('div', 'ph-apps');
      for (const [title, name, launch, shortcut] of apps) {
        const app = button('', 'ph-app', launch);
        const tile = el('span', 'ph-icon ph-' + name);
        tile.setAttribute('aria-hidden', 'true');
        if (name === 'story' || name === 'route') tile.innerHTML = icon(name);
        else tile.append(el('i'));
        if (shortcut) {
          tile.append(el('kbd', '', shortcut));
          app.setAttribute('aria-keyshortcuts', shortcut);
        }
        if (name === 'messages') messagesIcon = tile;
        app.append(tile, el('span', '', title));
        grid.append(app);
      }
      desktop.append(notification, grid);
      body.append(desktop);
    },
    refresh() {
      const current = campaign()?.stage;
      if (stage === current) return;
      stage = current;
      messagesIcon.classList.toggle('ph-missed', stage === 'missed');
      notification.hidden = !stage || stage === 'offer' || stage === 'done';
      if (notification.hidden) return;
      const step = steps[stage];
      subject.textContent = 'Kuba · ' + step.label;
      detail.textContent = stage === 'missed' ? 'Zobrazit zprávu' : missions[step.index][0];
    },
    key(n) {
      const app = apps[n - 1];
      if (!app) return false;
      app[2]();
      return true;
    },
  };
  phone.setHome(home);
  return home;
}
