import { MOBILE, RECOVERY } from './mobile.js';
import { appMenuActions } from './webapp.js';
// ---- Main menu: the screen before Pardubice ----
// Fully self-contained like js/settings.js: every bit of DOM and CSS is
// injected from here, index.html and style.css stay untouched. main.js calls
// showMenu() BEFORE boot() and awaits the promise, the player picks single
// player (campaign or free play) or the shared dedicated server,
// and only then does the city start streaming.
//
// The multiplayer button gates on the server actually being up: the same
// /health polling pattern as the Woods serverstatus module, enabled only
// while GET {SERVER_URL}/health answers { ready: true }, with the player/room
// count as the status line, re-checked every 10 s while the menu is open and
// visible (js/menuhealth.js, which also stops asking once the page has been
// left alone for 10 minutes). No WebSocket is touched here; the transport
// (netcity.js) connects only after the click.
//
// Layering: the menu sits at z-index 15, above the HUD (10) but BELOW the
// settings gear (20) and panel (40), so "Nastavení" stays reachable from the
// menu (main.js brings initSettings up before showMenu for exactly this).
// The #enter-overlay boot cover lives at z-40 and would blanket the menu, so
// it is stashed (visibility) while the menu is up and restored on the pick:
// the familiar "Přijíždíte do Pardubic…" spinner then covers the boot
// (main.js renames it "…do Prahy…" when the game begins in Prague).
//
// Multiplayer collects a nickname with the authenticated character.
import { saveMyLook, LOOK_KEY, FREE_LOOK_KEY } from './characters/appearance.js';
import { startHealthPoll } from './menuhealth.js';
import { fmtPlayed, FREE_SAVE_KEY } from './savegame.js';
import { confirmPanel, anyPanelOpen } from './panel.js';
import { kc } from './prices.js';
import { FREE_BAG_KEY } from './playrules.js';
import { chooseCity } from './freecities.js';
import { chooseRace } from './race/panels.js';
import { receiveDuels, validMatch } from './race/guest-invite.js';
import { welcomeStore, welcomeRoute, hasWelcomeRace, clearWelcomeRace } from './welcome/return.js';
import { MENU_CSS } from './menustyle.js';
import { startMenuScene } from './menubg.js';
import { account, accountNotice, onAccountChange } from './account.js';
import { soloStore, soloKey } from './account-saves.js';
import { SERVER_URL } from '../server-config.js';
import { chooseMultiplayer, openAccount } from './multiplayer.js';
import { region, regionHref, regionKey } from './regions.js';
import { placeOf, placeById } from './startplace.js';

const premium = import.meta.env?.MODE ? import.meta.glob('./welcome/premium/index.js') : {};
const ENTRY_CSS = `
#atc-menu.pardubice { overflow-y:auto; touch-action:pan-y }
.pardubice .atc-menu-inner { height:auto; min-height:calc(100% - 85px); padding:55px 14px 18px }
.pardubice .atc-menu-foot { position:relative; bottom:auto; padding-bottom:12px }
.pardubice .atc-menu-sub { margin-bottom:22px }
#atc-menu .atc-welcome {
  display:flex; align-items:center; gap:15px; padding:15px 18px; margin:0 0 12px;
  letter-spacing:0; text-align:left; font-size:25px; line-height:1.15; font-weight:800;
  background:linear-gradient(112deg,#ffdf81,#ffad54 68%,#ff8650); border:1px solid #fff6;
  color:#29190f; box-shadow:0 6px 24px #e9712333;
}
#atc-menu .atc-welcome:hover:not(:disabled) { background:linear-gradient(112deg,#ffecaa,#ffb464) }
.atc-welcome svg { flex:none; width:44px; height:44px; border-radius:50%; color:#ffca72; background:#271d21 }
.atc-welcome small { font-size:13px; font-weight:600; letter-spacing:0; line-height:1.3 }
.pardubice .atc-menu-new.restart { margin:-5px 0 9px }
/* While the call owns E, don't also advertise a door or the driver's seat. */
body:has(> .kb-banner:not(.kb-missed)) #action-hint { visibility:hidden }
@media (max-width:480px), (max-height:840px) {
  #atc-menu .atc-welcome { padding:11px 13px; font-size:22px; gap:10px }
  .atc-welcome svg { width:36px; height:36px }
  .pardubice .atc-menu-sub { margin:9px 0 15px }
  .pardubice .atc-modes .atc-mode svg { margin-bottom:6px }
}
@media (max-height:780px) {
  .pardubice .atc-menu-title { font-size:clamp(28px,7vw,72px) }
  .pardubice .atc-menu-kicker { margin-bottom:7px }
  .pardubice .atc-menu-sub { margin:6px 0 11px }
  .pardubice .atc-menu-card { padding:12px }
  .pardubice .atc-modes .atc-mode { padding:10px 12px }
  .pardubice .atc-modes .atc-mode::after { top:16px }
}
@media (max-height:500px) {
  .pardubice .atc-menu-title { font-size:32px }
  .pardubice .atc-menu-kicker, .pardubice .atc-menu-sub { display:none }
  .pardubice .atc-menu-card { margin-top:12px }
}
`;

const el = (tag, cls, html) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html !== undefined) e.innerHTML = html;
  return e;
};

import { sanitizeName } from './nickname.js';
export { sanitizeName };

export const NAME_KEY = 'atc-name';

// localStorage throws in some privacy modes, the menu must still open
function loadName() {
  try { return sanitizeName(localStorage.getItem(NAME_KEY) || ''); } catch { return ''; }
}
// Keep the last free-play city independent of the campaign.
export const START_KEY = 'atc-start';
function loadStart() {
  try { return placeById(localStorage.getItem(START_KEY))?.id ?? null; } catch { return null; }
}
function saveStart(id) {
  try { localStorage.setItem(START_KEY, id); } catch {}
}

// The stylesheet lives in js/menustyle.js and the painted town behind the
// menu in js/menubg.js; this file keeps the behaviour.

// The /health poller and its cost guard live in js/menuhealth.js.

const modeIcon = (paths) => '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' + paths + '</svg>';
function modeButton(kind, title, paths) {
  const b = el('button', 'atc-menu-btn atc-mode ' + kind, modeIcon(paths));
  b.type = 'button';
  b.setAttribute('aria-label', title);
  const titleEl = el('span', '', title);
  const sub = el('small');
  sub.id = 'atc-' + kind + '-info';
  b.setAttribute('aria-describedby', sub.id);
  b.append(titleEl, sub);
  return b;
}

/** The campaign starts directly, free play asks for a city. The menu closes before the map loads. */
export function showMenu(onStart) {
  return new Promise((resolve) => {
    // idempotent: a second showMenu() must not stack a second <style> (and a
    // second copy of the shake keyframes) into <head>
    if (!document.getElementById('atc-menu-css')) {
      const st = el('style'); st.id = 'atc-menu-css'; st.textContent = MENU_CSS + ENTRY_CSS;
      document.head.appendChild(st);
    }

    const overlay = el('div'); overlay.id = 'atc-menu';
    const scene = el('canvas', 'atc-menu-scene');
    overlay.append(scene, el('div', 'atc-menu-shade'));
    // where and when: the real hour in Pardubice, so the menu feels like a
    // window onto the town rather than a title card
    const chip = el('div', 'atc-menu-chip');
    chip.append(el('i'), el('span'));
    const tick = () => {
      let hm = '';
      try { hm = new Date().toLocaleTimeString('cs-CZ', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Prague' }); } catch {}
      chip.lastChild.textContent = region().name + (hm ? ' · ' + hm : '');
    };
    tick();
    overlay.append(chip, appMenuActions());

    const inner = el('div', 'atc-menu-inner');
    inner.appendChild(el('div', 'atc-menu-kicker', region().czech ? 'Otevřený svět · skutečné ulice' : region().name));
    // one span per letter: each rises on its own beat and the sheen runs
    // through the word letter by letter (js/menustyle.js)
    const title = el('h1', 'atc-menu-title');
    title.setAttribute('aria-label', 'Among The City');
    let li = 0;
    for (const word of ['AMONG', 'THE', 'CITY']) {
      const w = el('span', 'w');
      w.setAttribute('aria-hidden', 'true');
      for (const ch of word) {
        const l = el('span', 'l', ch);
        l.style.setProperty('--i', String(li++));
        w.appendChild(l);
      }
      title.appendChild(w);
    }
    inner.appendChild(title);
    const subtitle = el('div', 'atc-menu-sub', region().name);
    if (MOBILE) subtitle.textContent = RECOVERY
      ? 'Minulý start se přerušil. Zkusíme kratší dohled.'
      : 'Páčka vlevo · Pohled tažením po scéně';
    inner.appendChild(subtitle);
    const card = el('div', 'atc-menu-card');

    const czech = region().czech;
    const route = welcomeRoute();
    const play = el('button', 'atc-menu-btn atc-welcome', modeIcon(
      '<path d="M9 6.8 17.5 12 9 17.2Z" fill="currentColor" stroke="none"/>'));
    const entry = el('span', '', 'Hrát zdarma'), info = el('small');
    entry.append(info);
    play.append(entry);
    play.setAttribute('aria-label', 'Hrát zdarma');
    info.id = 'atc-welcome-info';
    play.setAttribute('aria-describedby', info.id);
    const restart = el('button', 'atc-menu-new restart', 'Začít Pardubice znovu');
    play.type = restart.type = 'button';
    if (czech) {
      overlay.classList.add('pardubice');
      card.append(play, restart);
    }
    let store, freeStore;
    const savedCity = (sum) => sum?.pos && (sum.pos.rg ?? 'cz') === 'cz'
      ? placeOf(sum.pos.x, sum.pos.z).id : null;


    const single = modeButton('primary', 'Kampaň',
      '<path d="M3 9h18v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM3 9l-.8-4 17.6-3.5.8 4zM7 4l3 3.5M13 2.8l3 3.5"/><path d="m10 12 5 3-5 3z" fill="currentColor" stroke="none"/>');
    const free = modeButton('free', 'Volná hra',
      '<circle cx="12" cy="12" r="9.5"/><path d="m16.6 7.4-2.8 6.4-6.4 2.8 2.8-6.4z"/><path d="m10.2 10.2 3.6 3.6"/>');
    const modes = el('div', 'atc-modes');
    modes.append(single, free);

    free.setAttribute('aria-haspopup', 'dialog');
    if (!czech) document.title = 'Among The City: ' + region().name;

    const resets = el('div', 'atc-resets');
    const fresh = el('button', 'atc-menu-new', 'Nová kampaň');
    const freshFree = el('button', 'atc-menu-new', 'Nová volná hra');
    resets.append(fresh, freshFree);
    function paintModes() {
      store = soloStore();
      freeStore = soloStore(regionKey(FREE_SAVE_KEY));
      const story = store.summary(), roam = freeStore.summary();
      const progress = (sum) => 'Pokračovat · ' + fmtPlayed(sum.played) + ' · ' + kc(sum.money);
      if (czech) {
        const { state, reason } = welcomeStore().load();
        const blocked = reason !== 'empty' && !state.welcome;
        play.disabled = single.disabled || blocked;
        restart.hidden = !state.welcome;
        restart.disabled = single.disabled;
        info.textContent = blocked ? 'Pozici nelze načíst. Původní data zůstávají uložená.'
          : state.welcome ? progress(state) + ' · v tomto prohlížeči'
          : 'Vítej v Pardubicích · Ukládání v tomto prohlížeči';
      }
      single.lastChild.textContent = story?.prologue === 'done' ? progress(story)
        : story?.prologue ? 'Poslední vlak od začátku' : 'Poslední vlak z Kolína';
      free.lastChild.textContent = roam ? progress(roam) : czech ? 'Bez povinných misí' : region().name;
      fresh.hidden = !story;
      freshFree.hidden = !roam;
    }
    fresh.type = freshFree.type = 'button';
    fresh.addEventListener('click', async () => {
      if (closed || anyPanelOpen()) return;
      const owner = account()?.uid;
      const yes = await confirmPanel({ title: 'Nová kampaň',
        text: 'Smazat postup kampaně včetně peněz, auta a statistik? Volná hra zůstane uložená.',
        yes: 'Smazat a začít znovu', no: 'Zpět', danger: true });
      if (!yes || closed || owner !== account()?.uid) { fresh.focus(); return; }
      store.clear();
      saveMyLook('', soloKey(LOOK_KEY));
      single.click();
    });
    const multi = el('button', 'atc-menu-btn atc-multi',
      'Multiplayer<small class="atc-mp-status">Hledám server…</small>');
    multi.disabled = true;
    const race = el('button','atc-menu-btn db-entry',
      '<span>⚑ Na Dubinu!</span><small>Nádraží → Lidl · Žebříček</small>');
    race.type = 'button';
    race.setAttribute('aria-haspopup','dialog');
    card.append(modes, resets, race, multi);
    const user = el('button', 'atc-account', modeIcon(
      '<circle cx="12" cy="8" r="3.5"/><path d="M5 20v-1a7 5 0 0 1 14 0v1"/>'));
    user.type = 'button';
    user.setAttribute('aria-haspopup','dialog');
    const label = el('strong'), detail = el('small');
    const copy = el('span');
    copy.append(label, detail);
    user.append(copy, el('i', '', modeIcon('<path d="m9 6 6 6-6 6"/>')));
    if (SERVER_URL) card.append(user);
    function paintAccount() {
      const a = account();
      const loading = a === undefined && !!SERVER_URL;
      single.disabled = free.disabled = fresh.disabled = freshFree.disabled = user.disabled = loading;
      user.classList.toggle('signed', !!a);
      label.textContent = loading ? 'Načítám účet…' : a ? a.character?.name || 'Přihlášeno přes Google' : 'Přihlásit přes Google';
      detail.textContent = accountNotice() || (loading ? '' : a
        ? (a.devModeMs ? 'Dev Mode · ' : '') + 'Ukládání na účet · Spravovat'
        : 'Volitelné. Doporučujeme pro ukládání hry na účet.');
      paintModes();
    }
    const unsubscribe = onAccountChange(paintAccount);
    paintAccount();
    user.onclick = async () => {
      if (closed || joining || anyPanelOpen()) return;
      joining = true;
      overlay.inert = true;
      try { await openAccount(); }
      finally {
        overlay.inert = false;
        joining = false;
        if (!closed) { paintAccount(); user.focus(); }
      }
    };
    inner.appendChild(card);
    overlay.appendChild(inner);

    const keys = [['WASD', 'pohyb'], ['E', 'nastoupit'], ['M', 'mapa'], ['C', 'změna pohledu'], ['H', 'klakson']];
    overlay.appendChild(el('div', 'atc-menu-foot',
      '<div class="atc-menu-keys">' + keys.map(([k, t]) => `<kbd>${k}</kbd>${t}`).join('<span class="sep">·</span>')
      + '<span class="sep">·</span>nastavení pod ⚙️ vpravo nahoře</div>'
      + '<div class="atc-menu-credit">Mapová data © přispěvatelé <a style="color:inherit" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> · <a style="color:inherit" href="data/regions/be-liege/credits.txt" target="_blank" rel="noopener">Liège · Copernicus a licence</a> · <a style="color:inherit" href="data/regions/us-cape/credits.txt" target="_blank" rel="noopener">Florida · USGS a ESA</a> · Ortofoto, DMR 5G a DMP © ČÚZK · Bazény ze ZABAGED® a ortofota © ČÚZK, 2026 (<a style="color:inherit" href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>) · Mapzen, EU-DEM (Copernicus, EU) · Podlažnost © IPR Praha · Postavy © Microsoft (Rocketbox, licence MIT)</div>'));
    document.body.appendChild(overlay);
    let disposePremium;
    const loadPremium = premium['./welcome/premium/index.js'];
    if (czech && loadPremium) loadPremium().then(({ mountPremium }) => {
      if (!closed) disposePremium = mountPremium(card);
    }).catch(err => console.warn('[premium]', err));
    const stopScene = startMenuScene(scene);
    const clock = setInterval(tick, 15000);

    // the boot cover (z-40) would blanket the menu, stash it, restore on pick
    const cover = document.getElementById('enter-overlay');
    const coverVis = cover ? cover.style.visibility : '';
    if (cover) cover.style.visibility = 'hidden';

    // health poll while the menu is open; also re-enables if the server comes
    // UP after the menu appeared (typical local flow: start game, then server)
    let closed = false, joining = false;
    const stopInvites=receiveDuels({
      enabled:()=>czech && !closed && !joining,
      notice:text=>{ detail.textContent=text; },
      begin:race=>pick('single',null,{mode:'single',name:race.name,
        start:'pardubice',freeroam:true,realistic:false,race}),
    });
    const stopPoll = startHealthPoll(multi, multi.querySelector('.atc-mp-status'));

    const pick = (mode, freeChoice = null, online = null) => {
      const freeroam = !!freeChoice;
      if (closed || anyPanelOpen() || (online?.race?.live && !validMatch(online.race.live))) return false;
      const campaign = mode === 'single' && !freeroam;
      if (campaign && !czech) {
        const url = new URL(regionHref('cz', location.href));
        url.searchParams.delete('tp');
        url.hash = 'kampan';
        location.assign(url);
        return;
      }
      // A campaign save may be anywhere, including Prague. No city override
      // means startPoint keeps that position and the campaign stays available.
      const start = freeChoice?.id ?? null;
      closed = true;
      stopInvites();
      if (!online?.race) clearWelcomeRace();
      try { disposePremium?.(); } catch (err) { console.warn('[premium]', err); }
      unsubscribe();
      stopPoll();
      clearInterval(clock);
      if (cover) cover.style.visibility = coverVis;   // spinner covers the boot
      overlay.classList.add('atc-menu-out');        // the town rushes towards you
      setTimeout(() => { stopScene(); overlay.remove(); }, 900);
      onStart?.(); // Start loading music within the click that unlocks playback.
      resolve(online ?? { mode, name: loadName(), start, freeroam, campaign, realistic: freeChoice?.realistic ?? false });
      return true;
    };
    single.addEventListener('click', () => pick('single'));
    function playWelcome() {
      if (!czech || play.disabled || closed || anyPanelOpen()) return;
      const slot = welcomeStore();
      pick('single', {}, { mode:'single', name:loadName(), start:null, freeroam:true,
        realistic:true, campaign:false, welcome:true, welcomeOwner:slot.key });
    }
    play.addEventListener('click', playWelcome);
    restart.addEventListener('click', async () => {
      if (closed || anyPanelOpen()) return;
      const slot = welcomeStore(), revision = slot.load().state.welcome?.revision;
      if (!revision) return paintModes();
      const yes = await confirmPanel({ title: 'Vítej v Pardubicích',
        text: 'Smazat postup v Pardubicích a začít znovu u nádraží? Kampaň i běžná Volná hra zůstanou uložené.',
        yes: 'Smazat a začít znovu', no: 'Zpět', danger: true });
      if (closed || !yes || slot.key !== welcomeStore().key ||
          revision !== slot.load().state.welcome?.revision) { paintModes(); restart.focus(); return; }
      slot.clear();
      if (slot.load().reason !== 'empty') return paintModes();
      try { localStorage.removeItem(slot.key + '-bag'); } catch {}
      saveMyLook('', slot.key + ':' + FREE_LOOK_KEY);
      playWelcome();
    });
    if (route === 'resume') playWelcome();
    function openRace(id) {
      if (closed || anyPanelOpen()) return;
      if (!czech) {
        const url = new URL(regionHref('cz',location.href,true));
        url.hash = 'dubina';
        location.assign(url);
        return;
      }
      chooseRace(id, race => pick('single', null, {mode:'single',name:race.name,
        start:'pardubice',freeroam:true,realistic:false,race}));
    }
    race.addEventListener('click', () => openRace());
    if (czech && /^#dubina(\/|$)/.test(location.hash)) {
      const id = location.hash.slice('#dubina/'.length);
      history.replaceState(history.state,'',location.pathname+location.search);
      openRace(id);
      if (route === 'race') {
        // chooseRace closes its panel synchronously before calling pick().
        // Only a dismissal leaves this menu alive at the next microtask.
        const panel = document.querySelector('.db-card')?.parentElement;
        const watch = new MutationObserver(() => {
          if (panel?.isConnected) return;
          watch.disconnect();
          if (!closed && hasWelcomeRace()) playWelcome();
          if (!closed) clearWelcomeRace();
        });
        watch.observe(document.body, { childList:true });
      }
    }
    async function playFree(reset) {
      if (closed || anyPanelOpen()) return;
      const owner = account()?.uid;
      const trigger = reset ? freshFree : free;
      const saved = reset ? null : savedCity(freeStore.summary());
      const choice = await chooseCity(saved, loadStart(), czech ? null : region());
      if (closed || !choice || owner !== account()?.uid) { trigger.focus(); return; }
      // Never discard a save when dismissing either step.
      if (reset) {
        const yes = await confirmPanel({ title: 'Nová volná hra',
          text: 'Smazat postup volné hry včetně peněz, auta a statistik? Kampaň zůstane uložená.',
          yes: 'Smazat a začít znovu', no: 'Zpět', danger: true });
        if (!yes || closed || owner !== account()?.uid) { trigger.focus(); return; }
        freeStore.clear();
        saveMyLook('', soloKey(FREE_LOOK_KEY));
        try { localStorage.removeItem(regionKey(soloKey(FREE_BAG_KEY))); } catch {}
      }
      if (choice.id) saveStart(choice.id);
      pick('single', choice);
    }
    free.addEventListener('click', () => playFree(false));
    freshFree.addEventListener('click', () => playFree(true));
    if (czech && location.hash === '#kampan') {
      history.replaceState(history.state, '', location.pathname + location.search);
      if (single.disabled) {
        const ready = onAccountChange(() => { ready(); if (!closed) single.click(); });
      } else single.click();
    }
    multi.addEventListener('click', async () => {
      if (closed || joining || anyPanelOpen()) return;
      if (!czech) {
        const url = new URL(regionHref('cz', location.href));
        url.searchParams.delete('tp');
        url.hash = 'multiplayer';
        location.assign(url);
        return;
      }
      joining = true;
      overlay.inert = true;
      try {
        const online = await chooseMultiplayer();
        if (online) pick('server', null, online);
      } finally {
        overlay.inert = false;
        joining = false;
        if (!closed) multi.focus();
      }
    });
    if (czech && location.hash === '#multiplayer') {
      history.replaceState(history.state, '', location.pathname + location.search);
      multi.dispatchEvent(new Event('click'));
    }
  });
}
