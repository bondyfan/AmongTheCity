import { el } from '../../panel.js';
import { REGIONS } from '../../regions.js';
import { premiumStatus } from '../access.js';
import { offerPremium } from '../offers.js';
import { CAPACITY, DEFAULTS, WEATHER } from './protocol.js';
import './screen.css';

const forecasts = { clear: 'Jasno', auto: 'Proměnlivo', fog: 'Mlha', rain: 'Déšť', snow: 'Sníh' };
const time = h => String(h).padStart(2, '0') + ':00';
const profile = id => REGIONS[id]?.name ?? 'Jiný region';

export function roomScreen(ctx, client) {
  const state = client.state;
  let root, active = false, draft = { ...DEFAULTS }, last, confirm;
  function button(text, run, options = {}) {
    const node = el('button', options.style, text);
    node.type = 'button';
    node.disabled = !!options.disabled || state.pending;
    node.dataset.control = options.key || text;
    if (options.label) node.setAttribute('aria-label', options.label);
    node.onclick = () => { if (!node.disabled && active) run(node); };
    return node;
  }
  function group(title) {
    const section = el('section');
    section.append(el('h3', '', title));
    root.append(section);
    return section;
  }
  function row(text, ...actions) {
    const r = el('div', 'rm-line');
    r.append(el('span', '', text), ...actions);
    return r;
  }
  function ask(target, key, text, action) {
    if (confirm !== key) {
      target.append(button(text, () => { confirm = key; draw(); }, { style: 'rm-danger', key }));
    } else {
      target.append(button('Zpět', () => { confirm = null; draw(); }, { key: 'cancel' }),
        button('Potvrdit', () => { confirm = null; action(); }, { style: 'rm-danger', key }));
    }
  }
  function rules(room, editable = true) {
    const box = group(room ? 'Pravidla světa' : 'Nový svět');
    const next = (key, value) => { draft[key] = value; draw(); };
    const flag = (key, label) => {
      const value = draft[key] ? 'Ano' : 'Ne';
      if (!editable) return row(label, value);
      const b = button(value, () => next(key, !draft[key]), { key, label });
      b.setAttribute('aria-pressed', String(draft[key]));
      return row(label, b);
    };
    box.append(row('Počasí', editable ? button(forecasts[draft.weather],
      () => next('weather', WEATHER[(WEATHER.indexOf(draft.weather) + 1) % WEATHER.length]),
      { key: 'weather', label: 'Změnit počasí, nyní ' + forecasts[draft.weather] }) : forecasts[draft.weather]));
    const hour = time(draft.hour);
    box.append(editable ? row('Čas',
      button('−', () => next('hour', (draft.hour + 23) % 24), { label: 'O hodinu dříve' }),
      el('strong', '', hour),
      button('+', () => next('hour', (draft.hour + 1) % 24), { label: 'O hodinu později' })) : row('Čas', hour));
    box.append(flag('police', 'Policie'), flag('traffic', 'Provoz'));
    if (editable) box.append(button(room ? 'Uložit pravidla' : 'Založit svět',
      () => client.action(room ? 'settings' : 'create', { settings: draft }),
      { style: 'rm-main', disabled: !!room && JSON.stringify(room.settings) === JSON.stringify(draft) }));
  }
  function lobby() {
    const list = group('Pozvánky od přátel');
    list.append(el('p', '', 'Připojení je zdarma. Pozvánka platí 5 minut.'));
    if (!state.inbox.length) list.append(el('p', '', 'Zatím tu žádná není.'));
    for (const inv of state.inbox) {
      const where = profile(inv.region), here = inv.region === ctx.regionId();
      list.append(row(inv.name + ' · ' + where,
        button('Přijmout', () => client.action('join', { key: inv.key }), {
          key: 'join' + inv.key, disabled: !here, label: 'Přijmout pozvání od ' + inv.name }),
        button('Odmítnout', () => client.action('decline', { key: inv.key }),
          { key: 'decline' + inv.key, label: 'Odmítnout pozvání od ' + inv.name })));
      if (!here) list.append(el('p', '', 'Nejdřív se přesuň do regionu ' + where + '.'));
    }
    const status = premiumStatus();
    if (status.active) rules(null);
    else {
      const box = group('Vlastní svět · Premium');
      box.append(el('p', '', 'Jako hostitel zveš přátele a nastavuješ počasí, čas, policii a provoz.'));
      if (status.ready) box.append(button('Zjistit víc o Premium',
        anchor => offerPremium('rooms', { source: 'rooms', anchor })));
      else box.append(el('p', '', 'Předplatné se teď nedaří ověřit.'));
    }
  }
  function members(r) {
    const host = r.selfId === r.hostId;
    const editable = r.isHost && premiumStatus().active;
    const list = group(profile(r.region) + ' · ' + r.members.length + ' z ' + CAPACITY);
    for (const m of r.members) {
      const line = row(m.name + (m.id === r.selfId ? ' (ty)' : '') + (m.id === r.hostId ? ' · hostitel' : ''));
      list.append(line);
      if (m.id !== r.selfId) line.append(button('Najít', () => client.locate(m.id),
        { key: 'locate' + m.id, label: 'Najít na mapě · ' + m.name }));
      if (host && m.id !== r.hostId)
        ask(line, m.id, 'Odebrat', () => client.action('kick', { toId: m.id }));
    }
    if (host && !editable) {
      draft = { ...r.settings };
      list.append(el('p', '', 'Správa je pozastavená do ověření Premium. Rozehraný svět zůstává otevřený.'));
    }
    rules(r, editable);
    if (host) {
      const friends = group('Přátelé');
      friends.append(el('p', '', 'Kamarád přijme pozvánku v mobilu ve Světech do 5 minut.'));
      if (!state.contacts.length) friends.append(el('p', '', 'Další přátele přidáš přes herní účet.'));
      for (const friend of state.contacts) {
        const invite = state.waiting.find(i => i.uid === friend.uid);
        const full = r.members.length + state.waiting.length >= CAPACITY;
        friends.append(row(friend.name, invite ?
          button('Odvolat', () => client.action('revoke', { key: invite.key }), {
            key: friend.uid, label: 'Odvolat pozvánku pro ' + friend.name }) :
          button('Pozvat', () => client.action('invite', { uid: friend.uid }), {
            key: friend.uid, disabled: full || !editable, label: 'Pozvat ' + friend.name })));
      }
    }
    const exit = group('Odchod');
    if (host) exit.append(el('p', '', 'Když odejdeš, svět skončí všem.'));
    ask(exit, 'leave', host ? 'Ukončit svět' : 'Opustit svět', () => client.action('leave'));
  }
  function draw() {
    if (!active) return;
    const focus = root.contains(document.activeElement) && document.activeElement.dataset.control;
    const scroll = root.parentNode.scrollTop;
    const r = state.room;
    const key = r ? r.id + JSON.stringify(r.settings) + r.isHost : null;
    if (key !== last) { last = key; draft = { ...(r?.settings ?? DEFAULTS) }; confirm = null; }
    root.replaceChildren();
    const status = el('p', 'rm-status', state.pending ? 'Čekám na potvrzení…' : state.note || 'Soukromé světy · místní test');
    status.setAttribute('role', 'status');
    root.append(status);
    if (state.ready) {
      if (r) members(r);
      else {
        root.append(el('p', '', 'Ve světě vidí ostatní členové tvé jméno, postavu, polohu a vozidlo.'));
        lobby();
      }
    } else {
      root.append(el('p', '', 'Přátelé hrají zdarma. Vlastní svět až pro osm lidí založí hráč s Premium.'));
      if (state.retry) root.append(button('Zkusit znovu', client.show));
    }
    if (focus) [...root.querySelectorAll('button')].find(b => b.dataset.control === focus)?.focus({ preventScroll: true });
    root.parentNode.scrollTop = scroll;
  }
  function enter() { active = true; client.show(); draw(); }
  return {
    title: 'Světy', draw, enter,
    build(body) { root = el('div', 'rm-world'); body.append(root); enter(); },
    leave() { active = false; confirm = null; root.replaceChildren(); client.hide(); },
  };
}
