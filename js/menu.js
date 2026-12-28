import { MOBILE, RECOVERY } from './mobile.js';
import { windows, desktopEntry } from './windows-desktop.js';
import { appMenuActions } from './webapp.js';
// ---- Main menu: the screen before Pardubice ----
// showMenu resolves before boot. Free play keeps both saved characters in
// one picker. Existing campaign and race links can still enter directly.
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
import { startHealthPoll } from './menuhealth.js';
import { anyPanelOpen } from './panel.js';
import { chooseFreeCharacter } from './free-character.js';
import { freeProfiles } from './free-profiles.js';
import { chooseRace } from './race/panels.js';
import { receiveDuels, validMatch } from './race/guest-invite.js';
import { welcomeStore, welcomeRoute, hasWelcomeRace, clearWelcomeRace } from './welcome/return.js';
import { MENU_CSS } from './menustyle.js';
import { startMenuScene } from './menubg.js';
import { startMenuFilm } from './menu-film.js';
import { account, accountNotice, onAccountChange } from './account.js';
import { SERVER_URL } from '../server-config.js';
import { chooseMultiplayer, openAccount } from './multiplayer.js';
import { region, regionHref, enterRegion } from './regions.js';

const premium = import.meta.env?.MODE ? import.meta.glob('./welcome/premium/index.js') : {};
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
// The stylesheet lives in js/menustyle.js and the painted town behind the
// menu in js/menubg.js; this file keeps the behaviour.

// The /health poller and its cost guard live in js/menuhealth.js.

const modeIcon = (paths) => '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' + paths + '</svg>';
function modeButton(kind, title, paths) {
  const button = el('button', 'atc-menu-btn atc-' + kind, modeIcon(paths));
  button.type = 'button';
  button.setAttribute('aria-label', title);
  button.setAttribute('aria-haspopup', 'dialog');
  const copy = el('span'), info = el('small');
  info.id = 'atc-' + kind + '-info';
  button.setAttribute('aria-describedby', info.id);
  copy.append(title, info);
  button.prepend(copy);
  return button;
}

/** The menu closes before the map loads. */
export function showMenu(onStart) {
  return new Promise((resolve) => {
    // idempotent: a second showMenu() must not stack a second <style> (and a
    // second copy of the shake keyframes) into <head>
    if (!document.getElementById('atc-menu-css')) {
      const st = el('style'); st.id = 'atc-menu-css'; st.textContent = MENU_CSS;
      document.head.appendChild(st);
    }

    const overlay = el('div'); overlay.id = 'atc-menu';
    const czech = region().czech;
    const scene = czech ? el('video', 'atc-menu-film') : el('canvas', 'atc-menu-scene');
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
    if (!czech) { tick(); overlay.append(chip); }
    const actions = appMenuActions();
    actions.setAttribute('role', 'group');
    actions.setAttribute('aria-label', 'Další možnosti');
    overlay.addEventListener('keydown', event => {
      // The game's Space handler would cancel native button activation.
      if (event.code === 'Space') event.stopPropagation();
    });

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
      ? 'Minulý start se přerušil při kroku „' + RECOVERY + '“. Nastavení zůstalo stejné.'
      : 'Páčka vlevo · Pohled tažením po scéně';
    if (!czech || MOBILE && RECOVERY) inner.appendChild(subtitle);
    const card = el('div', 'atc-menu-card');

    card.setAttribute('role', 'group');
    card.setAttribute('aria-label', 'Vyber způsob hry');
    const route = welcomeRoute();
    const play = modeButton('welcome', 'Hrát zdarma',
      '<path d="M7 4.8 19 12 7 19.2Z" fill="currentColor" stroke="none"/>');
    const info = play.querySelector('small');
    const multi = modeButton('multi', 'Multiplayer',
      '<circle cx="9" cy="8" r="3.5"/><path d="M2 20v-1a7 5 0 0 1 14 0v1M16 5a3 3 0 0 1 0 6M18 14a6 5 0 0 1 4 5v1"/>');
    const status = multi.querySelector('small');
    status.className = 'atc-mp-status';
    status.textContent = 'Hledám server…';
    multi.disabled = true;
    card.append(play, multi);
    if (czech) overlay.classList.add('pardubice');
    else {
      play.classList.add('primary');
      document.title = 'Among The City: ' + region().name;
    }

    function paintModes() {
      const saved = freeProfiles().profiles.some(p => p.resume);
      info.textContent = saved ? 'Pokračovat v uložené hře' : 'Vyber si postavu · Start v Pardubicích';
    }

    const user = el('button', 'atc-account', modeIcon(
      '<circle cx="12" cy="8" r="3.5"/><path d="M5 20v-1a7 5 0 0 1 14 0v1"/>'));
    user.type = 'button';
    user.setAttribute('aria-haspopup','dialog');
    const label = el('span'), detail = el('div', 'atc-menu-notice');
    detail.setAttribute('role', 'status');
    user.append(label);
    if (SERVER_URL) actions.prepend(user);
    function paintAccount() {
      const a = account();
      const loading = a === undefined && !!SERVER_URL;
      play.disabled = user.disabled = loading;
      user.classList.toggle('signed', !!a);
      label.textContent = loading ? 'Načítám…' : a ? a.character?.name || 'Můj účet' : 'Přihlásit se';
      user.title = loading ? 'Načítám účet…' : a ? 'Spravovat účet' : 'Přihlásit se přes Google';
      user.setAttribute('aria-label', a ? label.textContent + ' · ' + user.title : user.title);
      detail.textContent = accountNotice() || '';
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
    inner.append(card, detail);
    if (windows) inner.append(desktopEntry());
    overlay.append(inner, actions);

    const keys = [['WASD', 'pohyb'], ['E', 'nastoupit'], ['M', 'mapa'], ['C', 'změna pohledu'], ['H', 'klakson']];
    overlay.appendChild(el('div', 'atc-menu-foot',
      '<div class="atc-menu-keys">' + keys.map(([k, t]) => `<kbd>${k}</kbd>${t}`).join('<span class="sep">·</span>')
      + '<span class="sep">·</span>nastavení pod ⚙️ vpravo nahoře</div>'
      + '<div class="atc-menu-credit">Mapová data © přispěvatelé <a style="color:inherit" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> · <a style="color:inherit" href="data/regions/be-liege/credits.txt" target="_blank" rel="noopener">Liège · Copernicus a licence</a> · <a style="color:inherit" href="data/regions/us-cape/credits.txt" target="_blank" rel="noopener">Florida · USGS a ESA</a> · Ortofoto, DMR 5G a DMP © ČÚZK · Bazény ze ZABAGED® a ortofota © ČÚZK, 2026 (<a style="color:inherit" href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>) · <a style="color:inherit" href="https://mze.gov.cz/public/portal/mze/farmar/agrigis-mapovy-a-datovy-portal-mze/data-z-lpis-ke-stazeni" target="_blank" rel="noopener">Plodiny © MZe, LPIS 2026</a> · Mapzen, EU-DEM (Copernicus, EU) · Podlažnost © IPR Praha · Postavy © Microsoft (Rocketbox, licence MIT)</div>'));
    document.body.appendChild(overlay);
    let disposePremium;
    const loadPremium = premium['./welcome/premium/index.js'];
    if (czech && loadPremium) loadPremium().then(({ mountPremium }) => {
      if (!closed) disposePremium = mountPremium(actions);
    }).catch(err => console.warn('[premium]', err));
    const stopScene = czech ? startMenuFilm(overlay, scene) : startMenuScene(scene);
    const clock = czech ? null : setInterval(tick, 15000);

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
      begin:race=>pick('single',{mode:'single',name:race.name,
        start:'pardubice',freeroam:true,realistic:false,race}),
    });
    const stopPoll = startHealthPoll(multi, status);

    const pick = (mode, choice = null) => {
      if (closed || anyPanelOpen() || (choice?.race?.live && !validMatch(choice.race.live))) return false;
      closed = true;
      stopInvites();
      if (!choice?.race) clearWelcomeRace();
      try { disposePremium?.(); } catch (err) { console.warn('[premium]', err); }
      unsubscribe();
      stopPoll();
      clearInterval(clock);
      if (cover) cover.style.visibility = coverVis;   // spinner covers the boot
      overlay.classList.add('atc-menu-out');        // the town rushes towards you
      if (czech) stopScene();
      setTimeout(() => { if (!czech) stopScene(); overlay.remove(); }, 900);
      onStart?.(); // Start loading music within the click that unlocks playback.
      resolve(choice ?? { mode, name:loadName(), start:null, freeroam:false, campaign:true, realistic:false });
      return true;
    };
    function playWelcome() {
      if (!czech || play.disabled || closed || anyPanelOpen()) return;
      const slot = welcomeStore();
      pick('single', { mode:'single', name:loadName(), start:null, freeroam:true,
        realistic:true, campaign:false, welcome:true, welcomeOwner:slot.key });
    }
    play.addEventListener('click', async () => {
      if (closed || joining || play.disabled || anyPanelOpen()) return;
      const owner = account()?.uid;
      joining = overlay.inert = true;
      let error;
      try {
        const choice = await chooseFreeCharacter();
        if (closed || !choice || owner !== account()?.uid) return;
        if (choice.redirect) {
          const url = new URL(regionHref('cz',location.href,true));
          url.hash = 'hrat';
          location.assign(url);
          return;
        }
        choice.name = loadName();
        if (choice.resumeRegion && choice.resumeRegion !== region().id) {
          const pos = freeProfiles().profiles.find(p => p.resume && !p.local)?.state.pos;
          if (pos) enterRegion(choice.resumeRegion,pos,{resume:true,live:{choice,name:choice.name}});
          return;
        }
        pick('single',choice);
      } catch {
        error = 'Výběr postavy se nepodařilo otevřít. Zkus to znovu.';
      } finally {
        joining = false;
        if (!closed) {
          overlay.inert = false;
          paintModes();
          if (error) detail.textContent = error;
          play.focus();
        }
      }
    });
    // Race tickets return to the same character without a second selection.
    if (route === 'resume') playWelcome();
    if (czech && /^#dubina(\/|$)/.test(location.hash)) {
      const id = location.hash.slice('#dubina/'.length);
      history.replaceState(history.state,'',location.pathname+location.search);
      chooseRace(id, race => pick('single', {mode:'single',name:race.name,
        start:'pardubice',freeroam:true,realistic:false,race}));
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
    if (czech && ['#kampan','#hrat'].includes(location.hash)) {
      // A legacy #kampan link keeps its original save without a city override.
      const campaign = location.hash === '#kampan';
      history.replaceState(history.state, '', location.pathname + location.search);
      const start = () => campaign ? pick('single') : play.click();
      if (play.disabled) {
        const ready = onAccountChange(() => { ready(); if (!closed) start(); });
      } else start();
    }
    card.addEventListener('keydown', event => {
      if (!['ArrowDown','ArrowUp'].includes(event.key) || multi.disabled || play.disabled) return;
      event.preventDefault();
      event.stopPropagation();
      (event.target === play ? multi : play).focus();
    });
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
        if (online) pick('server', online);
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
