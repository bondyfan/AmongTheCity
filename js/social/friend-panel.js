import { account, onAccountChange } from '../account.js';
import { makePanel, el } from '../panel.js';
import { socialState, socialAction } from './channel.js';
import { friendRoom } from './friend-room.js';

const messages = {
  request:'Žádost odeslána. Teď ji musí druhý hráč přijmout.',
  accept:'Žádost přijata. Teď jste přátelé.',
  decline:'Žádost odmítnuta.', cancel:'Žádost zrušena.', remove:'Přátelství bylo zrušeno.',
};

function button(text, fn, cls = '') {
  const b = el('button', 'fr-btn ' + cls, text);
  b.type = 'button';
  b.onclick = fn;
  return b;
}

export function friendPanel(players, release) {
  const owner = account()?.uid, origin = document.activeElement;
  let resolve, busy = false, confirming = null;
  const closed = new Promise(done => { resolve = done; });
  const p = makePanel({ title:'Přátelé', onClose() {
    offRoom();
    offAccount();
    p.root.remove();
    if (origin?.isConnected) origin.focus({preventScroll:true});
    release();
    resolve();
  } });
  p.root.classList.add('atc-cities', 'atc-friends');
  p.card.setAttribute('aria-label', 'Přátelé');
  const close = p.card.querySelector('.atc-pn-close');
  const tabs = el('div', 'fr-tabs');
  const mine = button('Moji přátelé', () => select(false));
  const others = button('Na serveru', () => select(true));
  tabs.append(mine, others);
  const note = el('div', 'fr-status');
  note.setAttribute('role', 'status');
  const own = el('div', 'fr-own'), code = el('code');
  const copy = button('Kopírovat', async () => {
    try {
      await navigator.clipboard.writeText(code.textContent);
      report('Kód zkopírován.');
    } catch { report('Označ kód a zkopíruj ho ručně.', true); }
  });
  const identity = el('div');
  identity.append(el('small', '', 'Můj herní kód'), code);
  own.append(identity, copy);
  const form = el('form', 'fr-add');
  const input = el('input');
  input.placeholder = 'Kód přítele';
  input.setAttribute('aria-label', input.placeholder);
  input.autocomplete = 'off';
  input.autocapitalize = 'characters';
  input.spellcheck = false;
  input.maxLength = 32;
  const submit = button('Přidat přítele', null, 'primary');
  submit.type = 'submit';
  form.append(input, submit);
  form.onsubmit = e => {
    e.preventDefault();
    const value = input.value.trim();
    if (!value) {
      report('Zadej herní kód přítele.', true);
      input.focus();
    } else send('request', {code:value});
  };
  const hint = el('p', 'fr-hint', 'Žádost musí druhý hráč přijmout. Na mapě se uvidíte ve stejném světě a regionu.');
  const list = el('div');
  p.body.append(tabs, own, form, hint, list);
  p.card.insertBefore(note, p.body);
  const offRoom = friendRoom.subscribe(refresh);
  const offAccount = onAccountChange(() => { if (account()?.uid !== owner) p.close(); });

  function select(next) {
    players = next;
    confirming = null;
    report('');
    refresh();
    p.body.scrollTop = 0;
  }
  function report(text, error = false) {
    note.classList.toggle('error', error);
    note.textContent = text;
  }
  async function send(action, data) {
    const s = socialState();
    if (busy || !p.isOpen || !owner || owner !== account()?.uid || owner !== s.uid || !s.connected) return;
    busy = true;
    confirming = null;
    report('Odesílám…');
    refresh();
    try {
      await socialAction(action, data);
      if (data.code) input.value = '';
      report(messages[action]);
    } catch (e) { report(e.message || 'Akci se nepodařilo dokončit.', true); }
    finally {
      busy = false;
      if (p.isOpen) refresh();
    }
  }

  function group(title, rows, type) {
    if (!rows.length) return;
    const h = el('h3', '', title);
    h.append(el('span', '', rows.length));
    list.append(h);
    for (const person of rows) {
      const { uid, name } = person;
      const row = el('div', 'fr-person');
      const info = el('div', 'fr-info');
      const actions = el('div', 'fr-actions');
      const relation = type === 'players' ? ['friends','incoming','outgoing'].find(key =>
        socialState()[key].some(other => other.uid === uid)) : type;
      const friend = relation === 'friends';
      const text = el('b', '', name || 'Hráč');
      text.append(el('span', 'fr-id', ' ' + friendRoom.tag(uid)));
      info.append(text);
      row.append(el('span', 'fr-avatar', friend ? '★' : (Array.from(name || '?')[0]).toUpperCase()), info, actions);
      row.classList.toggle('friend', friend);
      function add(label, action, cls, handler) {
        const b = button(label, handler || (() => send(action, {uid})), cls);
        b.disabled = busy;
        b.dataset.key = uid + ':' + action;
        b.setAttribute('aria-label', label + ' · ' + text.textContent);
        actions.append(b);
      }
      if (friend) {
        const here = type === 'players';
        const available = here || person.online;
        info.append(el('small', available ? 'online' : '', here ? 'Přítel na serveru' : available ? 'Online' : 'Offline'));
        if (confirming === uid) {
          add('Zpět', 'back', '', () => { confirming = null; refresh(); });
          add('Ano, odebrat', 'remove', 'danger');
        } else add('Odebrat', 'confirm', 'quiet', () => { confirming = uid; refresh(); });
      } else if (relation === 'incoming') {
        info.append(el('small', '', 'Chce se spřátelit'));
        add('Přijmout', 'accept', 'primary');
        add('Odmítnout', 'decline');
      } else if (relation === 'outgoing') {
        info.append(el('small', '', 'Čeká na přijetí'));
        add('Zrušit žádost', 'cancel');
      } else add('Přidat přítele', 'request', 'primary');
      list.append(row);
    }
  }

  function refresh() {
    const s = socialState();
    const ready = !!owner && owner === s.uid && s.connected;
    if (!friendRoom.active) players = false;
    tabs.hidden = !friendRoom.active;
    mine.textContent = 'Moji přátelé' + (ready && s.incoming.length ? ' (' + s.incoming.length + ')' : '');
    others.textContent = 'Na serveru (' + friendRoom.players.length + ')';
    mine.setAttribute('aria-pressed', String(!players));
    others.setAttribute('aria-pressed', String(players));
    code.textContent = ready ? s.code : '';
    own.hidden = form.hidden = hint.hidden = players || !ready;
    submit.disabled = busy || !ready;
    input.readOnly = busy;
    const focused = document.activeElement;
    const key = focused?.dataset?.key;
    const scroll = p.body.scrollTop;
    list.replaceChildren();
    if (!ready) {
      confirming = null;
      list.append(el('p', 'fr-empty', owner ? 'Připojuji se k přátelům…' : 'Pro přidání přátel se přihlas přes Google v nabídce hry.'));
    } else if (players) {
      group('Další hráči na serveru', friendRoom.players, 'players');
      if (!friendRoom.players.length) list.append(el('p', 'fr-empty', 'Zatím jsi na serveru sám.'));
    } else {
      group('Přijaté žádosti', s.incoming, 'incoming');
      group('Odeslané žádosti', s.outgoing, 'outgoing');
      group('Přátelé', [...s.friends].sort((a,b) => Number(b.online) - Number(a.online)), 'friends');
      if (!list.childElementCount) list.append(el('p', 'fr-empty', 'Zatím tu nikdo není. Pošli příteli svůj kód nebo zadej jeho.'));
    }
    p.body.scrollTop = scroll;
    if (key && !busy) {
      const controls = [...list.querySelectorAll('button:enabled')];
      const same = controls.find(b => b.dataset.key === key);
      const next = controls.find(b => b.dataset.key.split(':')[0] === confirming);
      (same || next || (players ? others : close)).focus({preventScroll:true});
    } else if (key || focused === submit && busy) close.focus({preventScroll:true});
  }
  p.card.addEventListener('keydown', e => {
    e.stopPropagation();
    if (e.key !== 'Tab') return;
    const items = [...p.card.querySelectorAll('button:enabled,input')].filter(b => b.getClientRects().length);
    const first = items[0], end = items.at(-1);
    if (e.target === (e.shiftKey ? first : end)) {
      e.preventDefault();
      (e.shiftKey ? end : first).focus();
    }
  });
  p.open();
  refresh();
  (players ? others : close).focus();
  return {closed};
}
