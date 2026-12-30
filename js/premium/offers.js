import { offerCopy } from './offers/catalog.js';
import { beginOffer } from './offers/session.js';

/** Passive label for a locked control. Never presents a dialog or checks out. */
export function premiumHint(feature, { source } = {}) {
  const copy = offerCopy(feature, source);
  return copy ? copy.title + ' · Premium' : '';
}

/**
 * Call only from the player's explicit choice of a locked action. Keep the
 * source panel mounted. Completion is never permission to perform the action.
 */
export async function offerPremium(feature, { source, anchor } = {}) {
  const copy = offerCopy(feature, source);
  // makePanel keeps its buttons connected even after Escape hides the panel.
  const unavailable = () => anchor?.isConnected === false || anchor?.checkVisibility?.() === false ||
    document.querySelector('dialog.atc-premium[open]');
  if (!copy || !globalThis.document?.body || unavailable()) return;
  const session = beginOffer(feature, copy);
  if (!session) return;
  const previous = document.activeElement;
  let shown = false;
  try {
    const { explain } = await import('./offers/dialog.js');
    if (!session.check() || unavailable()) return;
    const openPricing = await explain(copy, session.signal);
    shown = true;
    if (openPricing && session.check() && !unavailable()) {
      await openPricing({ feature, source, signal: session.signal });
    }
  } catch (error) {
    if (!session.signal.aborted) console.warn('[premium] Nabídku se nepodařilo otevřít.', error);
  } finally {
    const restore = shown && !session.signal.aborted;
    session.finish(shown);
    if (restore) {
      const target = anchor?.isConnected && !anchor.disabled ? anchor : previous;
      if (target?.isConnected) target.focus?.({ preventScroll: true });
    }
  }
}
