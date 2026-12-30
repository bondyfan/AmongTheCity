import { el } from '../../panel.js';
import { RADIUS, REWARD, ROLES, STOPS, stopAt } from './contract.js';

const note = text => el('p', 'job-note', text);
const sub = text => el('h4', 'job-sub', text);

function render(root, state, run, confirm) {
  const s = state;
  function button(label, action, value, { primary, selected, disabled } = {}) {
    const b = el('button', primary ? 'ph-primary' : 'ph-secondary', label);
    b.type = 'button';
    b.disabled = !!disabled;
    b.dataset.action = action + '-' + (value ?? '');
    if (selected !== undefined) b.setAttribute('aria-pressed', String(selected));
    b.addEventListener('click', () => run(action, value, b));
    return b;
  }
  function main(label, action, disabled = false) {
    root.append(button(label, action, null, { primary: true, disabled: disabled || s.busy }));
  }
  function roles(guest) {
    root.append(sub(guest ? 'Vyber roli a přidej se zdarma' : 'Tvoje role'));
    ROLES.forEach(({ name, rule }, i) => {
      const taken = guest && s.taken.includes(i);
      const b = button(name + (taken ? ' · obsazeno' : ''), guest ? 'join' : 'role', i, {
        selected: s.role === i, disabled: taken || s.busy || !s.walking || (!guest && !s.allowed),
      });
      b.classList.add('job-choice');
      b.append(el('small', '', rule));
      root.append(b);
    });
  }
  function roster() {
    if (!s.group.length) return;
    root.append(sub('Spoluhráči'));
    for (const m of s.group) {
      const label = m.role === null ? 'vybírá roli' : ROLES[m.role].name;
      root.append(note(m.name + ' · ' + label + (m.done ? ' ✓' : '')));
      if (s.page === 'plan') {
        if (m.role === null) root.append(button('Poslat pozvání znovu', 'invite', m.id, { disabled: !s.allowed }));
        root.append(button(m.role === null ? 'Stáhnout pozvání' : 'Odebrat z plánu', 'withdraw', m.id, { disabled: !s.allowed }));
      }
    }
  }

  const hero = el('div', 'job-cover');
  const label = s.page === 'run' ? 'STOPA ' + (s.leg + 1) + ' / 2' : 'PARDUBICE  /  1–3 HRÁČI';
  hero.append(el('small', '', label), el('h3', '', s.page === 'run' ? s.target.name : 'Loupež světla'));
  root.append(hero);
  if (s.page === 'unavailable') {
    root.append(note('Zakázka je dostupná ve volné hře v Česku.'));
    return;
  }
  if (s.busy) root.append(note('Zakázka počká. Pokračuj, až bude ve městě klid.'));
  if (s.notice) {
    const status = note(s.notice);
    status.setAttribute('role', 'status');
    root.append(status);
  }

  if (s.page === 'intro') {
    root.append(note('Ukradni hologram ze dvou světelných stop. Doma vyber trasu a roli. Na každé zastávce otevři Zakázky a propoj světla.'));
    root.append(sub('Každý získá ' + REWARD + ' herních Kč'));
    if (s.visiting) {
      root.append(note('Jsi na návštěvě. Hostitel ti může poslat pozvánku přímo sem.'));
    } else if (s.premium) {
      if (s.home) {
        root.append(note(s.home));
        main('Připravit doma', 'prepare', !s.walking);
      } else if (s.address) {
        root.append(note('Vejdi do svého bytu. Tvůj domov je na adrese ' + s.address + '.'));
        main('Navigovat domů', 'home');
      } else root.append(note('Vyber si domov v aplikaci Reality.'));
    } else if (s.ready) {
      root.append(button('Vlastní plán · Premium', 'offer', null, { disabled: s.busy }));
    } else root.append(note('Čekáme na ověření Premium.'));
    if (!s.visiting) {
      root.append(note('Hosté hrají zdarma. Ve Světech přijmi pozvání od kamaráda a přijď k němu domů.'));
      root.append(button('Otevřít Světy', 'rooms', null, { disabled: s.busy }),
        button('Návštěvy', 'visit', null, { disabled: s.busy }));
    }
    return;
  }

  if (s.page === 'plan') {
    if (!s.allowed) root.append(note(!s.premium ? 'Nový start vyžaduje ověřené Premium.' :
      'Pro start se vrať pěšky do stejného bytu.'));
    if (!s.linked) {
      root.append(sub('Kde začneme?'));
      STOPS.forEach(({ name }, i) => root.append(button(name + ' → ' + STOPS[1-i].name, 'route', i,
        { selected: i === s.route, disabled: !s.allowed })));
      roles(false);
    } else {
      root.append(note(stopAt(s.route, 0).name + ' → ' + stopAt(s.route, 1).name + ' · ' + ROLES[s.role].name));
      roster();
    }
    const waiting = s.group.some(m => m.role === null);
    main(waiting ? 'Čekáme na výběr rolí' : s.linked ? 'Vyrazit s partou' : 'Vyrazit sólo', 'start', waiting || !s.allowed);
    if (s.group.length < 2) {
      root.append(sub('Přizvat hosty zdarma'));
      if (!s.visitors.length) root.append(note('Pozvi přátele do soukromého světa a přes Návštěvy je pusť k sobě domů.'));
      for (const g of s.visitors) root.append(button('Pozvat · ' + g.name, 'invite', g.id, { disabled: !s.allowed }));
      root.append(button(s.host ? 'Návštěvy' : 'Otevřít Světy', s.host ? 'visit' : 'rooms', null, { disabled: s.busy }));
    }
  } else if (s.page === 'invite') {
    root.append(note(s.host + ' tě zve do party. Každý získá ' + REWARD + ' herních Kč za obě stopy.'));
    root.append(sub(stopAt(s.route, 0).name + ' → ' + stopAt(s.route, 1).name));
    if (s.role === null) roles(true);
    else {
      root.append(note('Tvoje role · ' + ROLES[s.role].name));
      if (!s.confirmed) main('Potvrdit roli znovu', 'sync', !s.walking);
      else {
        roster();
        root.append(note('Zůstaň na návštěvě, než hostitel odstartuje.'));
        root.append(button('Obnovit stav party', 'sync', null, { disabled: s.busy || !s.walking }));
      }
    }
  } else if (s.page === 'run') {
    if (s.solved) {
      root.append(sub('Tvoje stopa svítí'));
      root.append(note('Čekáme na zbytek party. Zůstaň u cíle, dokud se plán neaktualizuje.'));
    } else if (!s.here || s.visiting || s.busy) {
      const distance = sub('');
      distance.classList.add('job-distance');
      root.append(distance);
      root.append(note(s.target.clue + ' Dojdi pěšky do ' + RADIUS + ' m od značky a otevři Zakázky.'));
      if (s.visiting) root.append(button('Otevřít Návštěvy', 'visit', null, { disabled: s.busy }));
      main('Navigovat k cíli', 'pin');
    } else {
      const role = ROLES[s.role];
      root.append(note(role.name + ' · ' + role.rule + ' Stojíš na poli ' + (s.trace.at(-1) || s.start) + '. Zvol další pole.'));
      const strip = el('div', 'job-arrows');
      strip.setAttribute('aria-live', 'polite');
      s.arrows.forEach((a, i) => {
        const cell = el('span', i < s.trace.length ? 'passed' : '', a);
        if (i === s.trace.length) cell.setAttribute('aria-current', 'step');
        strip.append(cell);
      });
      const pad = el('div', 'job-pad');
      const path = s.start + s.trace;
      for (let i = 1; i <= 9; i++) {
        const b = button(String(i), 'tap', i);
        const here = path.endsWith(String(i));
        if (here) b.setAttribute('aria-current', 'location');
        if (path.includes(String(i))) b.classList.add('passed');
        b.setAttribute('aria-label', 'Pole ' + i + (here ? ', tady jsi' : ''));
        pad.append(b);
      }
      root.append(strip, pad);
    }
    roster();
    if (s.linked) {
      root.append(button(s.solved ? 'Odeslat řešení znovu' : 'Obnovit stav party', 'sync', null, { disabled: s.busy }));
      root.append(button('Dokončit sólo', 'solo'));
    }
  } else if (s.page === 'result') {
    root.append(sub('Hologram je váš!'), note('Obě stopy svítí. ' + (s.paid
      ? 'V bance máš navíc ' + REWARD + ' herních Kč.' : 'Odměna čeká v této hře.')));
    if (s.paid) main('Hrát znovu', 'cancel');
    return;
  }

  const decline = s.page === 'invite' && s.role === null;
  if (confirm) {
    root.append(note('Ukončit pokus bez odměny? Spoluhráči mohou pokračovat sólo.'));
    root.append(button('Ukončit pokus', 'cancel'), button('Pokračovat', 'back'));
  } else root.append(button(decline ? 'Odmítnout' : 'Zrušit pokus', decline ? 'cancel' : 'confirm'));
}

export function jobsScreen(game) {
  let root, previous, current, confirm = false;
  function run(action, value, anchor) {
    if (!root?.contains(anchor)) return;
    confirm = action === 'confirm';
    if (!confirm && action !== 'back') game.act(current, action, value, anchor);
    refresh();
  }
  function refresh() {
    const s = game.view();
    const pageChanged = current?.page !== s.page || current?.leg !== s.leg;
    if (pageChanged) confirm = false;
    // Let a moving passenger tap Navigate without replacing the button under
    // their finger each time the remaining distance ticks down.
    const { meters, ...state } = s;
    const key = JSON.stringify([state, confirm]);
    const updateDistance = () => {
      const label = root.querySelector('.job-distance');
      if (label) label.textContent = Number.isFinite(meters) ? meters + ' m od cíle' : 'Cíl v Pardubicích';
    };
    if (previous === key) return updateDistance();
    const focus = root.contains(document.activeElement) && document.activeElement.dataset.action;
    previous = key;
    current = s;
    root.replaceChildren();
    render(root, s, run, confirm);
    updateDistance();
    if (pageChanged) root.parentNode.scrollTop = 0;
    if (focus) {
      const buttons = [...root.querySelectorAll('button:enabled')];
      const next = buttons.find(b => b.dataset.action === focus) ?? buttons[0];
      next?.focus({ preventScroll: true });
    }
  }
  return {
    title: 'Zakázky',
    build(body) {
      root = el('section', 'atc-job');
      previous = current = null;
      body.append(root);
    },
    refresh,
    key(n) {
      const b = root?.querySelector('.job-pad [data-action="tap-' + n + '"]');
      b?.click();
      return !!b;
    },
    leave() { confirm = false; },
  };
}
