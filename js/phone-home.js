import { el } from './panel.js';
import { kc } from './prices.js';
import { onChange } from './wallet.js';
import { FARE } from './welcome/kuba/route.js';
import { continuation } from './welcome/story/phone.js';
import { chapter } from './welcome/story/chapters.js';
import { icon } from './welcome/premium/icons.js';
import { appTile, groupNames } from './premium/personal/launcher.js';
import '../css/phone-home.css';

const missions = [
  ['Hoď mě na nádraží', 'Sejdi se s Kubou u Paláce na Palackého třídě. Na odvoz potřebuješ auto s volným místem.'],
  ['Jedna zastávka', 'Sejdi se s Kubou na parkovišti u hlavního nádraží v Pardubicích. Společně pojedete vlakem do Přelouče pro dvě auta.'],
  ['První jízda', 'Vyzvi pořadatele u hlaváku. Počkej na výstřel, brzdi před zatáčkou a dojeď k Lidlu na Dubině dřív než on.'],
];

const steps = {
  offer:   { index: 0, label: 'Nová kampaň', action: 'Navigovat ke Kubovi' },
  ringing: { index: 0, label: 'Příchozí hovor', action: 'Navigovat ke Kubovi' },
  missed:  { index: 0, label: 'Zmeškaný hovor', action: 'Navigovat ke Kubovi' },
  pickup:  { index: 0, label: 'Mise 1 z 9', action: 'Navigovat ke Kubovi' },
  drive:   { index: 0, label: 'Mise 1 z 9', action: 'Navigovat na parkoviště' },
  train:   { index: 1, label: 'Mise 2 z 9', action: 'Navigovat ke Kubovi na hlavák' },
  race:    { index: 2, label: 'Mise 3 z 9', action: 'Navigovat k pořadateli' },
  done:    { index: 3, label: 'Dohráno', action: 'Navigovat k Paláci · opakovat odvoz' },
};

function routeLabel(state) {
  if (state.reboard) return steps.pickup.action;
  if (state.stage === 'train' && state.returning) return 'Navigovat k autům v Přelouči';
  return steps[state.stage].action;
}

function button(label, cls, click) {
  const b = el('button', cls, label);
  b.type = 'button';
  b.addEventListener('click', click);
  return b;
}

function campaignScreen(title, campaign, draw, extra = () => null) {
  let body, previous;
  return {
    title,
    build(root) { body = root; previous = null; },
    refresh() {
      const current = campaign();
      // Keep the focused button and scroll position stable between phone ticks.
      const message = extra();
      const story = current?.continuation;
      const key = [current?.stage, current?.message, current?.reboard, current?.waitingInCar, current?.replaying, current?.paid,
        current?.won, !!current?.cancel, message?.text, story?.through, story?.number,
        story?.hint, story?.ready, story?.ending, story?.past?.completed, story?.past?.required,
        story?.past?.returned, current?.returning, current?.trainDone].join('|');
      if (key === previous && body.childElementCount) return;
      previous = key;
      body.replaceChildren();
      // The mission can finish mounting while the player is reading the offer.
      // Resolve the live action on click without changing the displayed choice.
      const run = name => () => {
        const latest = campaign();
        if (latest?.stage === current?.stage) latest?.[name]?.();
      };
      draw(body, current, run, message);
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
    const optional = i === 1 && i < step.index && !state.trainDone;
    const complete = i < step.index && !optional;
    if (complete) row.classList.add('ph-complete');
    if (i === step.index) row.setAttribute('aria-current', 'step');
    const copy = el('div');
    copy.append(el('strong', '', title));
    if (i === step.index) {
      const objective = state.waitingInCar ? 'Kuba čeká v autě. Vrať se za volant, než vyprší čas.'
        : state.reboard ? 'Kuba čeká tam, kde jste naposledy zastavili. Nech ho znovu nastoupit.'
        : state.stage === 'drive' ? 'Sleduj navigaci k hlaváku. Na parkovišti vpravo zastav a počkej, až Kuba vystoupí.'
        : state.stage === 'train' && state.returning ? 'Auta jsou před nádražím v Přelouči. Dostaň je s Kubou zpátky na hlavák v Pardubicích.'
        : detail;
      copy.append(el('p', '', objective));
    }
    if (i === 0 && !state.paid) copy.append(el('small', '', 'Za odvoz ' + kc(FARE)));
    if (optional) copy.append(el('small', '', 'Volitelná mise v této uložené hře'));
    if (i === 2 && state.stage === 'race') copy.append(el('small', '',
      'V sázce je celý zůstatek. S nulou můžeš jet o postup.'));
    row.append(el('span', '', complete ? '✓' : String(i + 1)), copy);
    list.append(row);
  });
  if (state.continuation) {
    continuation(body, state.continuation, button);
    if (state.continuation.number) return;
    body.append(list);
  } else body.append(cover, list);
  if (state.stage === 'done') {
    const result = state.won ? 'Vyhrál jsi závod na Dubinu.' : 'Kampaň je za tebou.';
    body.append(el('p', 'ph-result', result + ' U nádraží můžeš znovu vyzvat pořadatele a zvolit si sázku.'));
  }
  body.append(button(routeLabel(state), 'ph-primary', run('action')));
  if (state.train && state.stage !== 'train')
    body.append(button(state.returning ? 'Navigovat k autům v Přelouči' : 'Navigovat na začátek mise 2', 'ph-secondary', run('train')));
  if (state.cancel) body.append(button(state.replaying ? 'Ukončit opakování' : 'Odložit odvoz', 'ph-secondary', run('cancel')));
  else if (state.stage !== 'race' && state.stage !== 'train') body.append(button('Navigovat k pořadateli', 'ph-secondary', run('organizer')));
}

function showMessages(body, state, run, offer) {
  if (offer) {
    const chat = el('div','ph-chat');
    const contact = el('div','ph-person');
    contact.append(el('span','ph-avatar','P'),el('strong','','Překupník'));
    chat.append(contact,el('p','',offer.text),button('Zobrazit zakázky','ph-primary',offer.open));
    body.append(chat);
    offer.unread = false;
  }
  if (!state || state.stage === 'offer' || state.continuation?.number || state.continuation?.ending === 'betray') {
    if (!offer) body.append(el('p', 'atc-pn-empty', 'Zatím nemáš žádné zprávy.'));
    return;
  }
  const messages = {
    ringing: 'Volám ti kvůli odvozu z Paláce. Můžeš?',
    missed: 'Čau, jsem u Paláce. Hodíš mě na nádraží? Ozvi se, až budeš moct.',
    pickup: 'Čekám u Paláce na Palackého třídě. Nech mi prosím místo u pravých dveří.',
    drive: state.waitingInCar ? 'Sedím pořád v autě. Pospěš si, musím na nádraží.'
      : state.reboard ? 'Počkám, kde jsme zastavili. Přijeď pro mě.'
      : 'U nádraží mě vyhoď na parkovišti vpravo. U těch aut je pořadatel závodu.',
    train: state.returning ? 'Počkám u aut před nádražím v Přelouči.' : 'Sejdeme se na parkovišti u hlaváku. Vezmeme to rychlíkem do Přelouče.',
    race: 'Pořadatel u aut tě vyzve na závod. Kdo bude první u Lidlu, vyhrává.',
    done: 'Stav se zas u hlaváku, jestli si chceš dát další závod.',
  };
  const chat = el('div', 'ph-chat');
  const contact = el('div', 'ph-person');
  contact.append(el('span', 'ph-avatar', 'K'), el('strong', '', 'Kuba'));
  chat.append(contact, el('p', '', state.message || messages[state.stage]));
  if (state.stage === 'done') chat.append(button('Navigovat k pořadateli', 'ph-primary', run('organizer')));
  else chat.append(button(routeLabel(state), 'ph-primary', run('action')));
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

export function makePhoneHome({ phone, map, contacts, tickets, campaign, balance, classic, navigateClassic }) {
  const missionsApp = campaignScreen('Kampaně', campaign, (body,state,run) => {
    const parts = !state && classic?.();
    if (!parts) return showMissions(body,state,run);
    // Standalone Kolín saves use the original two parts, not Kuba's memories.
    for (const part of parts) {
      body.append(el('h3','',part.title), el('p','',part.sub), el('p','ph-result',part.place),
        button(part.done ? 'Navigovat na start opakování' : 'Navigovat na start','ph-primary',()=>navigateClassic(part.id)));
    }
  });
  let offer;
  const messages = campaignScreen('Zprávy', campaign, showMessages, () => offer);
  const bank = bankScreen(balance);
  const apps = [
    ['Mapy', 'route', map, 'M'],
    ['Kampaně', 'story', () => phone.show(missionsApp)],
    ['Zprávy', 'messages', () => phone.show(messages)],
    ['Kontakty', 'contacts', () => phone.show(contacts())],
    ['Jízdenky', 'tickets', () => phone.show(tickets()), 'L'],
    ['Banka', 'bank', () => phone.show(bank)],
  ];
  const registered = new Map(), groups = new Map();
  let desktop, body, grid, previousScroll = 0;
  let notification, subject, detail, messagesIcon, stage;
  function addApp([title, name, launch, shortcut], extra) {
    const app = button('', 'ph-app', launch);
    app.dataset.app = name;
    const tile = el('span', 'ph-icon ph-' + name);
    tile.setAttribute('aria-hidden', 'true');
    app.append(tile, el('span', 'ph-label', title));
    if (extra) {
      const { label, color, path, order } = appTile(name);
      tile.style.setProperty('--tile', color);
      if (path) tile.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="' + path + '"/></svg>';
      else tile.textContent = Array.from(title)[0].toLocaleUpperCase('cs');
      const group = groups.get(label);
      group.hidden = false;
      const next = Array.from(group.children).find(child => child.dataset.app && appTile(child.dataset.app).order > order);
      group.insertBefore(app, next || null);
      extra.app = app;
      extra.tile = tile;
      return;
    }
    if (name === 'story' || name === 'route') tile.innerHTML = icon(name);
    else tile.append(el('i'));
    if (shortcut) {
      tile.append(el('kbd', '', shortcut));
      app.setAttribute('aria-keyshortcuts', shortcut);
    }
    if (name === 'messages') messagesIcon = tile;
    grid.append(app);
  }
  function updateBadge(extra) {
    if (!extra.badge || !extra.tile) return;
    try {
      extra.tile.classList.toggle('ph-missed', !!extra.badge());
    } catch (error) {
      // One unavailable app must not freeze the launcher or mission updates.
      extra.tile.classList.remove('ph-missed');
      extra.badge = null;
      console.warn('[phone]', extra.app.dataset.app, error);
    }
  }
  const home = {
    title: 'Mobil',
    missions: missionsApp,
    brokerMessage(message) { offer = message; },
    registerApp({ id, title, open, badge }) {
      if (typeof id !== 'string' || !/^[a-z][a-z0-9-]*$/.test(id) || typeof title !== 'string' ||
          !title.trim() || typeof open !== 'function' || apps.some(app => app[1] === id)) return () => {};
      const entry = [title.trim(), id, open];
      const extra = { badge: typeof badge === 'function' ? badge : null };
      registered.set(id, extra);
      apps.push(entry);
      if (desktop) {
        addApp(entry, extra);
        if (phone.isOpen && phone.screen === home) updateBadge(extra);
      }
      return () => {
        const index = apps.indexOf(entry);
        if (index < 0) return;
        apps.splice(index, 1);
        registered.delete(id);
        if (!extra.app) return;
        const group = extra.app.parentElement;
        if (document.activeElement === extra.app) phone.panel.card.focus({ preventScroll: true });
        extra.app.remove();
        group.hidden = group.childElementCount === 1;
      };
    },
    leave() { previousScroll = phone.isOpen ? body.scrollTop : 0; },
    build(root) {
      body = root;
      desktop = el('div', 'ph-desktop');
      notification = button('', 'ph-notice', () => phone.show(stage === 'missed' ? messages : missionsApp));
      notification.hidden = true;
      stage = null;
      subject = el('strong');
      detail = el('small');
      const copy = el('span');
      copy.append(subject, detail);
      notification.append(el('span', 'ph-avatar', 'K'), copy);
      notification.insertAdjacentHTML('beforeend', icon('more'));
      grid = el('div', 'ph-apps');
      desktop.append(notification, grid);
      for (const label of groupNames) {
        const group = el('section', 'ph-apps ph-group');
        group.hidden = true;
        group.setAttribute('aria-label', label);
        group.append(el('h3', '', label));
        groups.set(label, group);
        desktop.append(group);
      }
      for (const entry of apps) addApp(entry, registered.get(entry[1]));
      body.append(desktop);
    },
    refresh() {
      if (previousScroll) { body.scrollTop = previousScroll; previousScroll = 0; }
      for (const entry of registered.values()) updateBadge(entry);
      const card = campaign(), story = card?.continuation;
      const n = story?.number ?? (story && story.through + 1);
      const current = story?.number ?? (story?.past?.required ? 'past' :
        story?.available(n) ? n : card?.stage);
      messagesIcon.classList.toggle('ph-missed', current === 'missed' || !!offer?.unread);
      if (stage === current && current !== 'past') return;
      stage = current;
      notification.hidden = !stage || stage === 'offer' || stage === 'done';
      if (notification.hidden) return;
      if (stage === 'past' || stage === 'garage') {
        subject.textContent = 'Poslední vlak';
        const label = stage === 'garage' || story.past?.completed === 2 ? 'Zpátky u Vaška' :
          story.past?.completed === 1 ? '7B · Pod Kunětickou horou' : '7A · Kolín';
        if (detail.textContent !== label) detail.textContent = label;
        return;
      }
      if (typeof stage === 'number') {
        subject.textContent = (stage === 2 ? 'Kuba' : 'Špinavý prachy') + ' · Mise ' + stage;
        detail.textContent = chapter(stage)[1];
        return;
      }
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
