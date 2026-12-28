// ---- creator.js: choose who you are ----------------------------------------------
//
// Campaign, settings and the signed-in multiplayer picker. The free-play
// screen embeds the same draft controls and the same WebGPU portrait.
//
// What it offers is whatever the loaded catalogue has: the lists are computed,
// never written down here. With no people bank loaded there is nothing to
// choose from and showCreator() resolves at once with the code it was given.
//
// As a step before the game (from the menu) it has one way out, forward. As a
// dialog over the running game it follows the house rules for dialogs: Escape
// closes it, and so does a click whose press AND release both land outside
// the card.

import { MENU_CSS } from '../menustyle.js';
import { creatorFields } from './creator-fields.js';
import { el } from '../panel.js';
import { peopleReady } from './avatars.js';
import { creatorOptions, validLook, newPlayerLook, loadMyLook, saveMyLook, setLookFor, missingModel } from './appearance.js';
import { baseId } from '../identity.js';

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
  return missingModel(stored) ? stored : validLook(stored) ?? newPlayerLook(baseId());
}

/** Keep a choice: storage, and the registry every body is built from. */
export function commitLook(code) {
  const c = validLook(code);
  if (!c) return '';
  saveMyLook(c);
  setLookFor(baseId(), c);
  return c;
}

/**
 * showCreator({ code, modal, start }) -> Promise<string | null>
 *   code   the look to open on (default: the player's current one)
 *   modal  true over a running game: can be cancelled (resolves null)
 *   start  the label of the confirming button
 * Resolves with the chosen code, already committed.
 */
export async function showCreator({ code = myLook(), modal = false, commit = true, start = modal ? 'Uložit vzhled' : '▶ Hrát' } = {}) {
  if (!peopleReady() || typeof document === 'undefined') return validLook(code) ?? null;
  if (!creatorOptions().all.length || (!modal && missingModel(code))) return null;
  const { makeStage } = await import('./creatorstage.js');
  css('atc-menu-css', MENU_CSS);

  return new Promise((resolve) => {
    const root = el('div'); root.id = 'atc-creator';
    root.setAttribute('role', 'dialog'); root.setAttribute('aria-label', 'Tvůrce postavy');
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
      el('p', 'atc-cr-sub', missingModel(code) ? 'Původní model se nenačetl. Uložením vzhled nahradíš.' : 'Vyber si, jak budeš ve městě vypadat.'));
    // the choices scroll if they must; the buttons under them never leave the screen
    const list = el('div', 'atc-cr-list');
    card.appendChild(list);
    const foot = el('div', 'atc-cr-foot');
    const dice = el('button', 'atc-menu-btn atc-cr-quiet atc-cr-random', '🎲 Náhodně'); dice.type = 'button';
    const go = el('button', 'atc-menu-btn primary', start); go.type = 'button';
    foot.append(dice, go);
    if (modal) { const back = el('button', 'atc-menu-btn atc-cr-quiet', 'Zpět'); back.type = 'button'; back.addEventListener('click', () => close(null)); foot.prepend(back); }
    card.appendChild(foot);
    side.appendChild(card);
    root.append(stageBox, side);
    document.body.appendChild(root);
    const stage = makeStage(canvas);
    requestAnimationFrame(() => root.classList.add('atc-cr-in'));

    let zoom = false;
    function focus(closeup) {
      zoom = closeup;
      view.textContent = zoom ? 'Celá postava' : 'Detail tváře';
      stage.focus(zoom ? 'face' : 'body');
    }
    const fields = creatorFields(list,validLook(code) ?? newPlayerLook(baseId()),stage,(next,closeup) => {
      stage.setLook(next);
      focus(closeup);
    });
    view.onclick = () => focus(!zoom);
    dice.addEventListener('click',fields.random);

    let done = false;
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
      if (e.key === 'Escape' && modal) { e.stopPropagation(); close(null); }
      else if (e.key === 'Enter' && !e.target.closest?.('button,input,select')) { e.preventDefault(); go.click(); }
    };
    function close(result) {
      if (done) return;
      done = true;
      window.removeEventListener('keydown', onKey, true);
      root.removeEventListener('pointerup', onUp); root.removeEventListener('pointercancel', reset);
      root.removeEventListener('pointerdown', onDown); root.removeEventListener('click', onClick);
      if (modal) delete document.body.dataset.panelOpen;
      root.classList.remove('atc-cr-in');
      stage.dispose();
      root.remove();
      resolve(result);
    }
    go.addEventListener('click', () => close((commit ? commitLook : validLook)(fields.code()) || null));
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
