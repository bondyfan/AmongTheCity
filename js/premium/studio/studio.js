import { makePanel } from '../../panel.js';
import { hasPremium, onPremiumChange, premiumStatus } from '../access.js';
import { offerPremium } from '../offers.js';
import { gallery } from './gallery.js';
import { cameraBlock } from './director.js';
import { cameraScreen } from './camera.js';
import './studio.css';

function resetInput(input) {
  input.keys.clear();
  input.cancelCombat();
  input.touch.active = input.touch.jump = false;
  input.takeDrag();
  input.takeWheel();
  input.takeZoomHome?.();
}

export function showStudio(ctx, owner, onClosed) {
  let page, filming = false, unsubscribe, nextCheck = 0;
  const events = new AbortController();
  const panel = makePanel({ title: 'Studio', onClose() {
    events.abort();
    unsubscribe?.();
    try { page?.dispose(); }
    finally {
      panel.root.remove();
      resetInput(ctx.input);
      onClosed();
      ctx.renderer.domElement.focus?.({ preventScroll: true });
    }
  } });
  const { card, body, root, close } = panel;
  const valid = () => panel.isOpen && !ctx.signal.aborted && owner === ctx.profileKey();
  function gate() {
    const { ready, active } = premiumStatus();
    return { premium: active, blocked: cameraBlock(ctx) ||
      (!ready ? 'Přístup ke kameře teď nelze ověřit. Album je dál dostupné.' : '') };
  }
  function album() {
    filming = false;
    page?.dispose();
    page = null;
    root.classList.remove('st-shoot');
    panel.sub.textContent = '';
    body.scrollTop = 0;
    page = gallery(ctx, owner, body, valid, launch, gate);
  }
  function launch(event) {
    if (!valid()) return close();
    if (gate().blocked) return page.refresh();
    if (!hasPremium()) {
      void offerPremium('studio', { source: 'studio', anchor: event.currentTarget });
      return;
    }
    page.dispose();
    page = null;
    filming = true;
    root.classList.add('st-shoot');
    try {
      page = cameraScreen({ ctx, owner, panel, valid, album });
    } catch {
      close();
      ctx.hint('Kamera není dostupná. Zkus se vrátit do Studia později.');
    }
  }
  function check() {
    if (!valid() || ctx.game.mode !== 'play' || ctx.vitals?.down?.()) return close();
    if (filming && cameraBlock(ctx)) close();
    else if (!filming && performance.now() >= nextCheck) {
      nextCheck = performance.now() + 400;
      page?.refresh();
    }
  }
  try {
    root.classList.add('atc-studio');
    root.lang = 'cs';
    card.tabIndex = -1;
    card.setAttribute('aria-label', 'Studio');
    // Tapping a non-focusable preview can leave the keyboard on the body.
    document.addEventListener('keydown', event => {
      if (event.target !== document.body && event.target !== ctx.renderer.domElement) return;
      event.stopPropagation();
      if (event.key === 'Tab') {
        event.preventDefault();
        card.querySelector('button:enabled')?.focus();
      }
    }, { capture: true, signal: events.signal });
    card.addEventListener('keydown', event => {
      event.stopPropagation();
      if (event.key !== 'Tab') return;
      const controls = [...card.querySelectorAll('button:enabled,input:enabled,select:enabled,a[href],video[controls]')]
        .filter(node => node.getClientRects().length);
      const first = controls[0], last = controls.at(-1);
      if (event.shiftKey ? event.target === first || event.target === card : event.target === last) {
        event.preventDefault();
        (event.shiftKey ? last : first)?.focus();
      }
    });
    window.addEventListener('pagehide', close, { signal: events.signal });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && filming) close();
    }, { signal: events.signal });
    resetInput(ctx.input);
    panel.open();
    album();
    unsubscribe = onPremiumChange(() => page?.refresh());
    return { close, filming: () => filming, check };
  } catch (error) {
    close();
    root.remove();
    throw error;
  }
}
