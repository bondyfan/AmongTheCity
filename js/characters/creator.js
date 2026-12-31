// ---- creator.js: choose who you are ----------------------------------------------
//
// Campaign, settings and the signed-in multiplayer picker. The free-play
// screen embeds the same draft controls and the same WebGPU portrait.
//
// The editor offers HG only. Older saved codes still work outside the picker.
//
// As a step before the game (from the menu) it has one way out, forward. As a
// dialog over the running game it follows the house rules for dialogs: Escape
// closes it, and so does a click whose press AND release both land outside
// the card.

import { MENU_CSS } from '../menustyle.js';
import { creatorFields } from './creator-fields.js';
import { el, makePanel } from '../panel.js';
import { peopleReady } from './avatars.js';
import { creatorLook, validLook, newPlayerLook, loadMyLook, saveMyLook, setLookFor, missingModel } from './appearance.js';
import { baseId } from '../identity.js';
import { account, onAccountChange } from '../account.js';
import { hasPremium } from '../premium/access.js';
import { allowedChoice, starterLook } from '../premium/creator/model.js';

function css(id, text) {
  if (document.getElementById(id)) return;
  const st = el('style'); st.id = id; st.textContent = text;
  document.head.appendChild(st);
}

/** The code the local player wears right now (their choice, or the default for their uid). */
export function myLook() {
  // The registry keeps the original code for the next autosave. lookOf()
  // supplies the temporary model if this download was incomplete.
  const stored = loadMyLook();
  return missingModel(stored) ? stored : validLook(stored) ?? (starterLook(baseId(),hasPremium()) || newPlayerLook(baseId()));
}

/** Keep a choice: storage, and the registry every body is built from. */
export function commitLook(code) {
  const c = creatorLook(code);
  if (!c || !allowedChoice(c,loadMyLook(),hasPremium())) return '';
  saveMyLook(c);
  setLookFor(baseId(), c);
  return c;
}

// A partially loaded roster can still render an old save. Keep the picker
// closed until at least one approved player model is actually available.
function retryModels() {
  return new Promise(resolve => {
    let ready = false;
    const panel = makePanel({title:'Postavy se nenačetly',narrow:true,onClose() {
      panel.root.remove();
      resolve(ready);
    }});
    const retry = el('button','atc-btn','Zkusit znovu');
    retry.type = 'button';
    retry.onclick = async () => {
      retry.disabled = true;
      retry.textContent = 'Načítám postavy…';
      const { loading }=await import('../loading/screen.js');
      if (!panel.isOpen) return;
      const map=loading.characters(panel);
      try {
        const {loadPeople, PEOPLE_BASE} = await import('./peopleload.js');
        if (panel.isOpen) await loadPeople(PEOPLE_BASE,true);
      } catch { /* Leave the retry available. */ } finally { map.close(); }
      if (!panel.isOpen) return;
      ready = !!starterLook(baseId(),hasPremium());
      if (ready) return panel.close();
      retry.disabled = false;
      retry.textContent = 'Zkusit znovu';
    };
    panel.body.append(el('p','atc-pn-note','Uložený vzhled zůstává beze změny.'),retry);
    panel.open();
    retry.focus();
  });
}

/**
 * showCreator({ code, modal, start }) -> Promise<string | null>
 *   code   the look to open on (default: the player's current one)
 *   modal  true over a running game: can be cancelled (resolves null)
 *   start  the label of the confirming button
 * With commit:false the account caller gets an isolated draft.
 */
export async function showCreator({ code = loadMyLook(), modal = false, commit = true,
  source = modal ? 'creator/settings' : 'creator/campaign', start = modal ? 'Uložit vzhled' : '▶ Hrát' } = {}) {
  if (!peopleReady() || typeof document === 'undefined' || (!modal && missingModel(code))) return null;
  const owner = account()?.uid;
  const currentLook = () => commit ? loadMyLook() : account()?.character?.look;
  const original = currentLook();
  const isCurrent = () => account()?.uid === owner && currentLook() === original;
  const saved = creatorLook(original);
  const initial = allowedChoice(code,saved,hasPremium()) ? code : saved || starterLook(baseId(),hasPremium());
  if (!initial && !await retryModels()) return null;
  const { makeStage } = await import('./creatorstage.js');
  if (!isCurrent()) return null;
  css('atc-menu-css', MENU_CSS);

  return new Promise((resolve) => {
    const root = el('div'); root.id = 'atc-creator';
    root.setAttribute('role', 'dialog'); root.setAttribute('aria-label', 'Tvůrce postavy');
    root.setAttribute('aria-modal','true');
    if (modal) root.classList.add('atc-cr-modal');
    const stageBox = el('div', 'atc-cr-stage');
    const canvas = el('canvas');
    canvas.setAttribute('aria-label','Náhled postavy');
    const view = el('button','atc-cr-view');
    view.type = 'button';
    stageBox.append(canvas,view,el('div', 'atc-cr-hint', 'Tažením otočíš postavu'));
    const side = el('div', 'atc-cr-side'), card = el('div', 'atc-cr-card');
    card.append(el('div', 'atc-cr-kicker', modal ? 'Vzhled postavy' : 'Poslední vlak · než vyrazíš'),
      el('h2', 'atc-cr-title', 'Tvoje postava'),
      el('p', 'atc-cr-sub', original && !saved ? 'Dosavadní vzhled se změní až po uložení.' : 'Vyber si, jak budeš ve městě vypadat.'));
    // the choices scroll if they must; the buttons under them never leave the screen
    const list = el('div', 'atc-cr-list');
    card.appendChild(list);
    const foot = el('div', 'atc-cr-foot');
    const go = el('button', 'atc-menu-btn primary', start); go.type = 'button';
    const back = el('button', 'atc-menu-btn atc-cr-quiet', 'Zpět'); back.type = 'button';
    foot.append(back,go);
    card.appendChild(foot);
    side.appendChild(card);
    root.append(stageBox, side);
    document.body.appendChild(root);
    const stage = makeStage(canvas);
    requestAnimationFrame(() => root.classList.add('atc-cr-in'));

    let zoom = false, detail = 'face';
    function focus(closeup = zoom) {
      zoom = closeup;
      view.textContent = zoom ? 'Celá postava' : detail==='torso' ? 'Detail těla' : 'Detail tváře';
      stage.focus(zoom ? detail : 'body');
    }
    const fields = creatorFields(list,initial || starterLook(baseId(),hasPremium()),stage,(next,closeup) => {
      stage.setLook(next);
      focus(closeup);
    }, {go,back,saved,source,cancel:modal ? () => close(null) : null,
      onStep:step => {
        view.hidden=step===0;
        detail=step===2 ? 'torso' : 'face';
      },
      finish:choice => {
        if (!isCurrent()) return close(null);
        if (allowedChoice(choice,saved,hasPremium())) close((commit ? commitLook : creatorLook)(choice) || null);
      }});
    view.onclick = () => focus(!zoom);

    let done = false;
    const unsubscribe = onAccountChange(() => { if (!isCurrent()) close(null); });
    // a click outside counts only when its press began outside too
    let outside = null, released = false;
    const reset = () => { outside = null; released = false; };
    const backdrop = t => t === root || t === side;
    const onDown = e => { reset(); if (backdrop(e.target)) outside = e.pointerId; };
    const onUp = e => {
      released = outside !== null && e.pointerId === outside && backdrop(e.target)
        && backdrop(document.elementFromPoint(e.clientX, e.clientY));
    };
    const onClick = e => {
      if (modal && released && backdrop(e.target)) close(null);
      reset();
    };
    const onKey = (e) => {
      if (document.querySelector('dialog.atc-offer[open],dialog.atc-premium[open]')) return;
      if (e.key === 'Escape' && modal) { e.stopPropagation(); close(null); }
      else if (e.key === 'Tab') {
        const all = [...root.querySelectorAll('button:enabled,input:enabled')].filter(el=>!el.closest('[hidden]'));
        const first=all[0], last=all.at(-1);
        if (!root.contains(e.target) || e.target===(e.shiftKey ? first : last)) {
          e.preventDefault();
          (e.shiftKey ? last : first)?.focus();
        }
      }
      else if (e.key === 'Enter' && !go.hasAttribute('aria-haspopup') && !e.target.closest?.('button,input,select')) {
        e.preventDefault();
        go.click();
      }
    };
    function close(result) {
      if (done) return;
      done = true;
      unsubscribe();
      fields.dispose();
      window.removeEventListener('keydown', onKey, true);
      root.removeEventListener('pointerup', onUp); root.removeEventListener('pointercancel', reset);
      root.removeEventListener('pointerdown', onDown); root.removeEventListener('click', onClick);
      if (modal) delete document.body.dataset.panelOpen;
      root.classList.remove('atc-cr-in');
      stage.dispose();
      root.remove();
      resolve(result);
    }
    window.addEventListener('keydown', onKey, true);
    root.addEventListener('pointerup', onUp); root.addEventListener('pointercancel', reset);
    root.addEventListener('pointerdown', onDown); root.addEventListener('click', onClick);
    if (modal) { document.exitPointerLock?.(); document.body.dataset.panelOpen = '1'; }
    go.focus({ preventScroll: true });
    list.scrollTop = 0;
    // for the dev harness and the tests of the flow
    root.__creator = { get state() { return fields.state; }, code:fields.code, stage, close };
  });
}
