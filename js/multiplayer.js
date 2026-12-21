// Google credentials only travel to the login endpoint. The tab keeps an
// opaque game session so a flight between regions can reconnect to its world.
import { SERVER_URL } from '../server-config.js';
import { isDevMode, setAccountDevMode } from './devaccess.js';
import { makePanel, confirmPanel, el } from './panel.js';
import { chooseCity } from './freecities.js';
import { sanitizeName } from './nickname.js';
import { whenPeople } from './characters/peopleload.js';
import { showCreator } from './characters/creator.js';
import { newPlayerLook, validLook } from './characters/appearance.js';
import { REGIONS } from './regions.js';
import { placeOf } from './startplace.js';

const KEY = 'atc-multiplayer';
let session = '';
try { session = sessionStorage.getItem(KEY) || ''; } catch {}
function remember(value, profile) {
  session = value;
  setAccountDevMode(profile?.devModeMs);
  try {
    if (value) sessionStorage.setItem(KEY, value);
    else sessionStorage.removeItem(KEY);
  } catch {}
}

async function request(action, body = {}, credential = session) {
  const res = await fetch(SERVER_URL + '/account/' + action, {
    method: 'POST', cache: 'no-store', signal: AbortSignal.timeout(15000),
    headers: { Authorization: 'Bearer ' + credential, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (res.status === 401 && credential === session) remember('');
  if (!res.ok) {
    const errors = {
      401: 'Přihlášení vypršelo. Přihlas se prosím znovu.',
      403: 'Použij ověřený účet Gmail.',
      409: 'Postava se změnila v jiné kartě. Otevři multiplayer znovu.',
      422: 'Zkontroluj přezdívku a vzhled postavy.',
      429: 'Příliš mnoho pokusů. Zkus to za minutu.',
    };
    throw new Error(errors[res.status] || 'Server teď neodpovídá.');
  }
  const data = await res.json();
  if (action === 'profile' || action === 'join') {
    if (credential !== session) throw new Error('Účet se změnil. Otevři multiplayer znovu.');
    setAccountDevMode(data.devModeMs);
  }
  return data;
}

// Restore the tab's existing session without holding up single-player boot.
// Opening the lobby also retries if the server is temporarily unreachable.
export function restoreAccount() {
  if (session && SERVER_URL) return request('profile').catch(() => {});
}

let gis;
async function googleButton(box, clientId, callback, onClick) {
  if (!globalThis.google?.accounts?.id) {
    gis ??= new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://accounts.google.com/gsi/client';
      s.async = true;
      s.onload = resolve;
      s.onerror = () => { gis = null; s.remove(); reject(Error('Google se nepodařilo načíst.')); };
      document.head.appendChild(s);
    });
    await gis;
  }
  if (!box.isConnected) return;
  const id = globalThis.google.accounts.id;
  id.initialize({ client_id: clientId, callback, auto_select: false, ux_mode: 'popup' });
  id.renderButton(box, {
    type: 'standard', theme: 'outline', size: 'large', shape: 'pill', locale: 'cs', text: 'signin_with',
    click_listener: onClick,
  });
}

const link = (label, fn) => {
  const b = el('button', 'mp-link', label);
  b.type = 'button';
  b.addEventListener('click', fn);
  return b;
};

const worlds = {
  relaxed: ['Volný server', 'Bez policie, odemčená auta a nákupy i letenky zdarma.'],
  realistic: ['Realistická pravidla', 'Policie, většina aut zamčená a platby za palivo, nákupy i letenky.'],
};

function canResume(pos) {
  return pos && Object.hasOwn(REGIONS, pos.rg) && [pos.x, pos.y, pos.z, pos.h, pos.at].every(Number.isFinite);
}

function positionLabel(pos) {
  if (!canResume(pos)) return '';
  let where = REGIONS[pos.rg].name;
  if (pos.rg === 'cz') {
    const city = placeOf(pos.x, pos.z);
    if (Math.hypot(city.x - pos.x, city.z - pos.z) < 5000) where = city.name;
  }
  return where + ' · ' + new Date(pos.at).toLocaleString('cs-CZ', { dateStyle: 'short', timeStyle: 'short' });
}

function lobby() {
  return new Promise(resolve => {
    let result = null, character = null, positions, status;
    const p = makePanel({ title: 'Multiplayer', onClose() {
      window.removeEventListener('focus', restoreFocus);
      p.root.remove();
      resolve(result);
    } });
    // Key events inside Google's cross-origin button cannot reach the panel.
    // When the account picker closes, return Escape to the game. Keep normal
    // keyboard navigation into the button intact while the page has focus.
    function restoreFocus() {
      if (p.isOpen && document.activeElement?.matches('.mp-google iframe'))
        p.card.querySelector('button').focus({ preventScroll: true });
    }
    window.addEventListener('focus', restoreFocus);
    p.root.classList.add('atc-cities', 'atc-lobby');
    p.card.setAttribute('aria-label', 'Multiplayer');
    const page = el('div', 'mp-page'), note = el('div', 'mp-note');
    note.setAttribute('role', 'status');
    const privacy = el('a', 'mp-link', 'Soukromí a údaje hráčů');
    privacy.href = '/soukromi'; privacy.target = '_blank'; privacy.rel = 'noopener';
    p.body.append(page, note, privacy);
    function done(value) { result = value; p.close(); }
    function fail(e) {
      if (!p.isOpen) return;
      note.textContent = e instanceof TypeError ? 'Spojení se nezdařilo. Zkontroluj internet.' : e.message;
      page.replaceChildren(link('Zkusit znovu', init));
    }
    function display() {
      if (!p.isOpen) return;
      page.replaceChildren();
      note.textContent = '';
      if (!session) {
        const google = el('div', 'mp-google');
        page.append(el('strong', '', 'Přihlas se ke své postavě'), el('p', '',
          'Pro oba servery stačí jeden účet Gmail. Ostatní uvidí jen tvou přezdívku a herní postavu.'), google);
        googleButton(google, status.clientId, async response => {
          if (!p.isOpen || !google.isConnected) return;
          google.replaceChildren();
          note.textContent = 'Ověřuji účet…';
          try {
            const data = await request('login', {}, response.credential);
            if (!p.isOpen) return;
            remember(data.session, data);
            character = data.character;
            positions = data.positions;
            display();
          } catch (e) { fail(e); }
        }, () => {
          // A popup can close without a focus event on the parent window.
          if (p.isOpen && google.isConnected) p.card.querySelector('button').focus({ preventScroll: true });
        }).catch(fail);
        return;
      }
      const row = el('div', 'mp-profile');
      const signOut = link('Odhlásit se', async () => {
        const old = session;
        remember(''); character = null; positions = {}; display();
        try { await request('logout', {}, old); } catch { /* already cleared locally */ }
      });
      row.append(el('strong', '', character?.name || 'Nová postava'), signOut);
      page.append(row);
      if (!character) {
        const b = el('button', 'atc-menu-btn primary', 'Vytvořit postavu');
        b.onclick = () => done({ action: 'edit' });
        page.append(el('p', '', 'Vyber si přezdívku a vzhled. Postavu najdeš i na jiném zařízení po přihlášení stejným účtem.'), b);
        b.focus();
        return;
      }
      page.append(el('p', '', 'Postavu máš společnou. Každý server si pamatuje vlastní místo návratu.'));
      for (const w of status.worlds) {
        const [label, detail] = worlds[w.id];
        const b = el('button', 'mp-world ' + w.id);
        b.type = 'button';
        const top = el('span', 'mp-profile');
        top.append(el('strong', '', label), el('small', '', w.ready ? w.players + ' / ' + w.capacity + ' hráčů' :
          w.players >= w.capacity ? 'Obsazeno' : 'Nedostupný'));
        b.append(top, el('span', '', detail));
        b.disabled = !w.ready;
        b.onclick = () => done({ world: w.id, character, lastPlace: positionLabel(positions?.[w.id]) });
        page.append(b);
      }
      const actions = el('div', 'mp-profile');
      actions.append(link('Upravit postavu', () => done({ action: 'edit', character })),
        link('Smazat postavu', () => done({ action: 'delete' })));
      page.append(actions);
      page.querySelector('.mp-world:enabled')?.focus();
    }
    async function init() {
      page.replaceChildren();
      note.textContent = 'Načítám servery…';
      try {
        status = await (await fetch(SERVER_URL + '/health', { cache: 'no-store', signal: AbortSignal.timeout(8000) })).json();
        if (!status.clientId || !status.worlds) throw Error('Přihlášení na server se teprve připravuje.');
        if (session) {
          try { ({ character, positions } = await request('profile')); }
          catch (e) { if (session) throw e; }
        }
        display();
      } catch (e) { fail(e); }
    }
    p.open();
    p.card.querySelector('button').focus();
    init();
  });
}

function nickname(character) {
  return new Promise(resolve => {
    let value = '';
    const p = makePanel({ title: 'Jméno postavy', onClose() { p.root.remove(); resolve(value); } });
    p.root.classList.add('atc-cities', 'atc-lobby');
    const nameIn = el('input', 'atc-menu-name');
    nameIn.maxLength = 14; nameIn.autocomplete = 'off';
    nameIn.placeholder = 'Přezdívka'; nameIn.setAttribute('aria-label', 'Přezdívka');
    nameIn.value = character?.name ?? '';
    const label = el('p', '', 'Tuhle přezdívku uvidí ostatní hráči. Použij nejvýš 14 znaků.');
    const next = el('button', 'atc-menu-btn primary', 'Vybrat vzhled');
    next.onclick = () => {
      value = sanitizeName(nameIn.value);
      if (value) p.close();
      else { label.textContent = 'Vyplň viditelnou přezdívku.'; nameIn.focus(); }
    };
    nameIn.onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) next.click(); };
    p.body.append(label, nameIn, next);
    p.open();
    nameIn.focus();
  });
}

export async function chooseMultiplayer() {
  for (;;) {
    const pick = await lobby();
    if (!pick) return null;
    const { character, action, world } = pick;
    try {
      if (action === 'delete') {
        if (await confirmPanel({ title: 'Smazat postavu?', text: 'Přijdeš o postavu na obou serverech. Tuto akci nelze vrátit.',
          yes: 'Smazat', no: 'Zpět', danger: true })) {
          await request('delete'); remember('');
        }
      } else if (action === 'edit') {
        const name = await nickname(character);
        if (!name) continue;
        const { ready } = await loadRoster();
        if (!ready) continue;
        const look = await showCreator({ code: character?.look || newPlayerLook(name), modal: true, commit: false,
          start: 'Uložit postavu' });
        if (look) await request('character', { name, look, version: character?.version });
      } else {
        const place = await chooseCity(null, null, null, world, pick.lastPlace);
        if (!place) continue;
        return { mode: 'server', world, start: place.id, resume: !!place.resume, version: character.version };
      }
    } catch (e) {
      await confirmPanel({ title: 'Postavu se nepodařilo uložit', text: e.message, yes: 'Zpět', no: 'Zavřít' });
    }
  }
}

async function loadRoster() {
  let cancel;
  const closed = new Promise(resolve => { cancel = resolve; });
  const p = makePanel({ title: 'Načítám postavy', onClose() { p.root.remove(); cancel(false); } });
  p.root.classList.add('atc-cities');
  p.open();
  const ready = await Promise.race([closed, whenPeople(180000, (n, total) => { p.body.textContent = n + ' / ' + total; })]);
  const dismissed = !p.isOpen;
  p.close();
  if (!ready && !dismissed) throw Error('Nepodařilo se načíst modely postav. Obnov stránku.');
  return { ready };
}

export async function updateHaircut(name, version, look) {
  const result = await request('character', { name, version, look });
  return result.character;
}

export async function admission(choice) {
  if (!session || !Object.hasOwn(worlds, choice.world)) throw Error('Přihlas se znovu.');
  if (!await whenPeople(180000)) throw Error('Modely postav se nepodařilo načíst.');
  const result = await request('join', { world: choice.world, version: choice.version });
  if (choice.resume && !canResume(result.position))
    throw Error('Poslední místo není dostupné. Vyber prosím město.');
  if (validLook(result.character.look) !== result.character.look)
    throw Error('Model postavy se nepodařilo načíst. Otevři úpravu postavy.');
  return { ...result, world: choice.world, dev: isDevMode() };
}
