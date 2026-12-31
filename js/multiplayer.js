import { nativeDisplay } from './render-host.js';
import { SERVER_URL } from '../server-config.js';
import { account, request, restoreAccount } from './account.js';
import { guestCopies } from './account-saves.js';
import { isDevMode } from './devaccess.js';
import { makePanel, confirmPanel, anyPanelOpen, el } from './panel.js';
import { openFriends, bindFriendButton } from './social/friends.js';
import { chooseCity } from './freecities.js';
import { nameConflict } from './free-slots.js';
import { freeNameConflict } from './free-profiles.js';
import { sanitizeName } from './nickname.js';
import { loading } from './loading/screen.js';
import { validLook } from './characters/appearance.js';
import { allowedChoice, sameIdentity, starterLook } from './premium/creator/model.js';
import { adminPremiumEnabled, hasPremium, onPremiumChange, premiumStatus, refreshPremium, setAdminPremium } from './premium/access.js';
import { REGIONS, regionKey } from './regions.js';
import { placeOf } from './startplace.js';

let gis;
async function googleButton(box, clientId, callback, onClick) {
  if (nativeDisplay?.signIn) {
    const button = el('button','atc-menu-btn primary','Přihlásit přes Google');
    box.append(button);
    button.onclick = async () => {
      button.disabled = true;
      button.textContent = 'Čekám na potvrzení v prohlížeči…';
      try {
        await nativeDisplay.signIn(() => button.isConnected);
        if (button.isConnected) await callback({ native:true });
      } catch {
        button.disabled = false;
        button.textContent = 'Přihlášení se nezdařilo. Zkusit znovu';
      }
    };
    return;
  }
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

async function deleteAccount() {
  const uid = account()?.uid;
  if (!uid) return;
  if (await confirmPanel({ title: 'Smazat herní účet?', text: 'Smažeš uloženou kampaň, volnou hru, postavu na obou serverech i své návrhy a hlasy. Tuto akci nelze vrátit.',
    yes: 'Smazat účet', no: 'Zpět', danger: true })) await request('delete', { uid });
}

async function removeCharacter({ owner: uid, character: { name, version } }) {
  if (!await confirmPanel({
    title: 'Smazat postavu „' + name + '“?',
    text: 'Natrvalo smažeš postavu a místa návratu na obou serverech. V tomto prohlížeči se smaže i její postup a batoh. Účet, přátelé, Premium, kampaň a volná hra ti zůstanou.',
    yes: 'Smazat postavu', no: 'Zpět', danger: true,
  })) return;
  const user = account();
  if (!uid || user?.uid !== uid || user.character?.version !== version || user.character?.name !== name)
    throw Error('Účet nebo postava se změnily. Zkus to znovu.');
  await request('character', { remove: true, uid, version });
  // Match career and inventory keys exactly, including separate regional saves.
  try {
    for (const world of Object.keys(worlds)) {
      const key = 'atc-mp-' + uid + '-' + world;
      for (const region of Object.values(REGIONS)) {
        const save = regionKey(key, region);
        for (const suffix of ['', '-corrupt', '-newer']) localStorage.removeItem(save + suffix);
        localStorage.removeItem(regionKey(key + '-bag', region));
      }
    }
  } catch {
    await confirmPanel({ title: 'Postava smazána', text: 'Místní postup a batoh se nepodařilo vymazat.', yes:'Zpět', no:'Zavřít' });
  }
}

export async function openAccount() {
  const choice = await lobby(true);
  if (choice?.action === 'delete') {
    try { await deleteAccount(); }
    catch (e) { await confirmPanel({ title: 'Účet se nepodařilo smazat', text:e.message, yes:'Zpět', no:'Zavřít' }); }
  }
}

function bindAdminPremium(page, owner) {
  const toggle = el('button', 'mp-premium');
  toggle.type = 'button';
  toggle.setAttribute('role','switch');
  toggle.setAttribute('aria-label','Premium účet');
  const status = el('span');
  toggle.append(el('strong','','Premium účet'),status);
  function sync() {
    const enabled = adminPremiumEnabled(owner);
    if (enabled === null) return toggle.remove();
    toggle.setAttribute('aria-checked',String(enabled));
    status.textContent = enabled ? 'Zapnuto' : 'Vypnuto';
    if (!toggle.parentNode) page.querySelector('.mp-profile')?.after(toggle);
  }
  toggle.onclick = () => setAdminPremium(owner,toggle.getAttribute('aria-checked') !== 'true');
  sync();
  return onPremiumChange(sync);
}

async function lobby(accountOnly = false) {
  for (;;) {
    const choice = await lobbyPage(accountOnly);
    if (choice?.action === 'edit') {
      const { character, owner } = choice;
      const { name, keep } = await nickname(character);
      if (!name) continue;
      try {
        await editAccountLook({ character, owner, name, keep, accountOnly });
      } catch (e) {
        await confirmPanel({ title:'Postavu se nepodařilo uložit', text:e.message, yes:'Zpět', no:'Zavřít' });
      }
    } else if (choice?.action === 'removeCharacter') {
      try { await removeCharacter(choice); }
      catch (e) {
        if (e.status === 409) await restoreAccount();
        await confirmPanel({ title:'Postavu se nepodařilo smazat', text:e.message, yes:'Zpět', no:'Zavřít' });
      }
    } else if (choice?.action === 'feedback') await choice.open(choice.owner);
    else if (choice?.action === 'friends') await openFriends();
    else return choice;
    if (anyPanelOpen() || !account()) return null;
  }
}

async function editAccountLook({ character, owner, name, keep, accountOnly }) {
  const checkProfile = () => {
    const user = account();
    if (!owner || user?.uid !== owner || user.character?.version !== character?.version ||
        user.character?.look !== character?.look) throw Error('Účet nebo postava se změnily. Zkus to znovu.');
  };
  checkProfile();
  let look = character?.look;
  if (!keep) {
    if (!(await loadRoster()).ready) return;
    const { showCreator } = await import('./characters/creator.js');
    checkProfile();
    look = await showCreator({ code: look || starterLook(name,hasPremium()), modal:true, commit:false,
      source: accountOnly ? 'creator/account' : 'creator/multiplayer', start:'Uložit postavu' });
    if (!look) return;
    checkProfile();
    if (!allowedChoice(look,character?.look,hasPremium())) throw Error('Vlastní úpravy uložíš s Premium.');
  }
  while (look && (look !== character?.look || name !== character?.name)) {
    try {
      await request('character', { name, look, version:character?.version });
      return;
    } catch (e) {
      if (e.code!=='name_taken') throw e;
      ({name}=await nickname({name,look},e.message));
      if (!name) return;
      checkProfile();
      if (!allowedChoice(look,character?.look,hasPremium())) throw Error('Vlastní úpravy uložíš s Premium.');
    }
  }
}

function lobbyPage(accountOnly) {
  return new Promise(resolve => {
    let result = null, character = null, positions, status, unbindFriends, unbindPremium;
    const title = accountOnly ? 'Herní účet' : 'Multiplayer';
    const p = makePanel({ title, onClose() {
      window.removeEventListener('focus', restoreFocus);
      unbindFriends?.();
      unbindPremium?.();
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
    p.card.setAttribute('aria-label', title);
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
      unbindFriends?.();
      unbindPremium?.();
      page.replaceChildren();
      note.textContent = '';
      if (!account()) {
        const google = el('div', 'mp-google');
        page.append(el('strong', '', accountOnly ? 'Pokračuj i na jiném zařízení' : 'Přihlas se ke své postavě'),
          el('p', '', accountOnly
            ? (nativeDisplay ? 'Přihlášení platí do ukončení hry. Postavu a postup účtu načteš i na jiném zařízení.' : 'Přes Gmail se ti kampaň a volná hra uloží na účet při každém automatickém uložení. Na tomhle zařízení zůstaneš přihlášený.')
            : 'S účtem Gmail můžeš hrát zdarma na realistickém serveru. Volný server vyžaduje Premium.'), google);
        if (accountOnly) page.append(link('Hrát jako host', () => done(null)));
        googleButton(google, status.clientId, async response => {
          if (!p.isOpen || !google.isConnected) return;
          google.replaceChildren();
          note.textContent = 'Ověřuji účet…';
          try {
            const data = response.native && nativeDisplay ? await request('profile') : await request('login', {}, response.credential);
            if (!p.isOpen) return;
            if (accountOnly && !guestCopies().length) return done(true);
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
        signOut.disabled = true;
        try {
          await request('logout');
          if (accountOnly) return done(null);
          character = null; positions = {}; display();
        } catch (e) { fail(e); }
      });
      row.append(el('strong', '', character?.name || (accountOnly ? 'Přihlášeno přes Google' : 'Nová postava')), signOut);
      const friends = el('button', 'mp-profile atc-btn ghost mp-friends');
      friends.type = 'button';
      friends.onclick = () => done({ action:'friends' });
      unbindFriends = bindFriendButton(friends);
      page.append(row, friends);
      const owner = account().uid;
      const edit = () => done({ action:'edit', character, owner });
      const remove = () => done({ action:'removeCharacter', character, owner });
      if (accountOnly) {
        unbindPremium = bindAdminPremium(page,owner);
        const feedback = el('button', 'mp-profile atc-btn ghost mp-feedback');
        feedback.type = 'button';
        feedback.setAttribute('aria-haspopup','dialog');
        feedback.append(el('span', '', 'Návrhy do hry'), el('span', '', 'Hlasovat zdarma ›'));
        feedback.onclick = async () => {
          feedback.disabled = true;
          try {
            const { openFeedback } = await import('./premium/feedback/board.js');
            if (p.isOpen && feedback.isConnected) done({ action:'feedback', owner, open:openFeedback });
          } catch {
            feedback.disabled = false;
            note.textContent = 'Návrhy se nepodařilo načíst. Zkus to znovu.';
          }
        };
        page.append(feedback);
        page.append(link(character ? 'Upravit postavu pro multiplayer' : 'Vytvořit postavu pro multiplayer', edit));
        if (character) page.append(link('Smazat postavu pro multiplayer', remove));
        page.append(el('p', '', 'Kampaň a volná hra se ukládají zvlášť. Jako host máš v tomto prohlížeči vlastní postup.'));
        for (const { name,label,copy } of guestCopies()) {
          page.append(link('Zkopírovat ' + label + ' hosta na účet', () => {
            const conflict=freeNameConflict(name);
            if (conflict) note.textContent=nameConflict(conflict);
            else if (copy()) display();
            else note.textContent = 'Kopii se nepodařilo uložit.';
          }));
        }
        const back = el('button', 'atc-menu-btn primary', 'Zpět do hry');
        back.onclick = () => done(true);
        page.append(back, link('Smazat herní účet', () => done({ action: 'delete' })));
        // Keep the account actions in view even on a short landscape screen.
        back.focus({preventScroll:true});
        return;
      }
      if (!character) {
        const b = el('button', 'atc-menu-btn primary', 'Vytvořit postavu');
        b.onclick = edit;
        page.append(el('p', '', 'Vyber si přezdívku a vzhled. Postavu najdeš i na jiném zařízení po přihlášení stejným účtem.'), b);
        b.focus();
        return;
      }
      page.append(el('p', '', 'Vyber server a potom město. Každý server si pamatuje vlastní místo návratu.'));
      for (const w of status.worlds) {
        const [label, detail] = worlds[w.id];
        const b = el('button', 'mp-world ' + w.id);
        b.type = 'button';
        const top = el('span', 'mp-profile');
        const availability = w.ready ? w.players + ' / ' + w.capacity + ' hráčů' :
          w.players >= w.capacity ? 'Obsazeno' : 'Nedostupný';
        const badge = el('small', '', availability);
        top.append(el('strong', '', label), badge);
        b.append(top, el('span', '', detail));
        b.disabled = !w.ready;
        if (w.id === 'relaxed') {
          const sync = ({ active, ready }) => {
            const locked = !active || account()?.uid !== owner;
            b.disabled = !w.ready || locked;
            b.classList.toggle('mp-locked', locked);
            badge.textContent = locked ? (ready ? 'Pouze Premium' : 'Ověřuji Premium…') : availability;
          };
          sync(premiumStatus());
          unbindPremium = onPremiumChange(sync);
        }
        b.onclick = () => {
          if (!w.ready || account()?.uid !== owner || (w.id === 'relaxed' && !hasPremium())) return;
          done({ world: w.id, character, owner, lastPlace: positionLabel(positions?.[w.id]) });
        };
        page.append(b);
      }
      const actions = el('div', 'mp-profile');
      actions.append(link('Upravit postavu', edit), link('Smazat postavu', remove));
      page.append(actions);
      page.querySelector('.mp-world:enabled')?.focus();
    }
    async function init() {
      page.replaceChildren();
      note.textContent = accountOnly ? 'Načítám účet…' : 'Načítám servery…';
      try {
        if (account() === undefined || !accountOnly) await restoreAccount();
        if (!accountOnly || !account()) {
          status = await (await fetch(SERVER_URL + '/health', { cache: 'no-store', signal: AbortSignal.timeout(8000) })).json();
          if (!status.clientId || !status.worlds) throw Error('Přihlášení na server se teprve připravuje.');
        }
        if (account()) ({ character, positions } = account());
        display();
      } catch (e) { fail(e); }
    }
    p.open();
    p.card.querySelector('button').focus();
    init();
  });
}

function nickname(character,retry=false) {
  return new Promise(resolve => {
    let value = '', keep = false;
    const p = makePanel({ title: 'Jméno postavy', onClose() { p.root.remove(); resolve({name:value,keep}); } });
    p.root.classList.add('atc-cities', 'atc-lobby');
    const nameIn = el('input', 'atc-menu-name');
    nameIn.maxLength = 14; nameIn.autocomplete = 'off';
    nameIn.placeholder = 'Přezdívka'; nameIn.setAttribute('aria-label', 'Přezdívka');
    nameIn.value = character?.name ?? '';
    const label = el('p', '', retry || 'Tuhle přezdívku uvidí ostatní hráči. Použij nejvýš 14 znaků.');
    const next = el('button', 'atc-menu-btn primary', retry ? 'Uložit postavu' : 'Vybrat vzhled');
    function submit(keepLook) {
      keep=keepLook;
      value = sanitizeName(nameIn.value);
      if (value) p.close();
      else { label.textContent = 'Vyplň viditelnou přezdívku.'; nameIn.focus(); }
    }
    next.onclick = () => submit(false);
    nameIn.onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) next.click(); };
    p.body.append(label, nameIn, next);
    if (!retry && character?.look) p.body.append(link('Uložit jen přezdívku', () => submit(true)));
    p.open();
    nameIn.focus();
  });
}

export async function chooseMultiplayer() {
  for (;;) {
    const pick = await lobby();
    if (!pick) return null;
    const { character, world, owner } = pick;
    try {
      const place = await chooseCity(null, null, null, world, pick.lastPlace);
      if (!place || account()?.uid !== owner || (world === 'relaxed' && !hasPremium())) continue;
      return { mode: 'server', world, uid: owner, start: place.id, resume: !!place.resume, version: character.version };
    } catch (e) {
      await confirmPanel({ title: 'Město se nepodařilo vybrat', text: e.message, yes: 'Zpět', no: 'Zavřít' });
    }
  }
}

async function whenPeople(...args) {
  const bank = await import('./characters/peopleload.js');
  return bank.whenPeople(...args);
}

async function loadRoster() {
  let cancel;
  const closed = new Promise(resolve => { cancel = resolve; });
  const p = makePanel({ title: 'Načítám postavy', onClose() { p.root.remove(); cancel(false); } });
  p.root.classList.add('atc-cities');
  const map=loading.characters(p);
  p.open();
  try {
    const ready = await Promise.race([closed, whenPeople(180000,map.progress)]);
    if (!ready && p.isOpen) throw Error('Nepodařilo se načíst modely postav. Obnov stránku.');
    return { ready };
  } finally { map.close(); p.close(); }
}

export async function updateHaircut(name, version, look) {
  const saved = account()?.character;
  if (!saved || saved.version !== version || !sameIdentity(look,saved.look))
    throw Error('Vzhled se změnil. Otevři kadeřnictví znovu.');
  const result = await request('character', { name, version, look });
  return result.character;
}

export async function admission(choice, report) {
  if (!account() || !Object.hasOwn(worlds, choice.world)) throw Error('Přihlas se znovu.');
  const uid = account().uid;
  if (choice.uid && choice.uid !== uid) throw Error('Účet se změnil.');
  // A return from another region may still be waiting for the profile check.
  if (choice.world === 'relaxed' && !premiumStatus().ready) await refreshPremium();
  const map=loading.characters();
  try {
    if (!await whenPeople(180000,(n,total)=>{map.progress(n,total);report?.(n,total);}))
      throw Error('Modely postav se nepodařilo načíst.');
  } finally { map.close(); }
  report?.(1, 1);
  if (account()?.uid !== uid) throw Error('Účet se změnil.');
  if (choice.world === 'relaxed' && !hasPremium())
    throw Object.assign(Error('Volný server vyžaduje Premium.'), { code:'premium_required' });
  const result = await request('join', { world: choice.world, version: choice.version,
    adminEnabled: adminPremiumEnabled(uid) === true });
  if (choice.resume && !canResume(result.position))
    throw Error('Poslední místo není dostupné. Vyber si město.');
  if (validLook(result.character.look) !== result.character.look)
    throw Error('Model postavy se nepodařilo načíst. Otevři úpravu postavy.');
  return { ...result, world: choice.world, dev: isDevMode() };
}
