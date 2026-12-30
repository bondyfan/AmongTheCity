import '../../premium/pricing/keys.js';
import { el, anyPanelOpen } from '../../panel.js';
import { crest, icon } from './icons.js';

// Keep previews and billing controls off the initial load path. A slow import
// must never prevent starting the game or cover a newly opened picker.
export function mountPremium(modes, notice) {
  const entry = el('button', 'atc-premium-entry');
  entry.type = 'button';
  entry.setAttribute('aria-haspopup', 'dialog');
  entry.innerHTML = crest + 'Premium <small>Výhody a cena</small>' + icon('more');
  modes.after(entry);
  const menu = entry.closest('#atc-menu');
  const controller = new AbortController();
  const busy = () => controller.signal.aborted || menu.inert || anyPanelOpen() || document.body.dataset.panelOpen;
  let opening = false;
  entry.onclick = async () => {
    if (opening || busy()) return;
    opening = true;
    try {
      const { openPricing } = await import('../../premium/pricing/open.js');
      if (busy() || !entry.isConnected) return;
      if (!await openPricing({ source: 'menu', signal: controller.signal })) throw Error('Dialog unavailable');
    } catch {
      if (entry.isConnected) notice.textContent = 'Přehled Premium se nepodařilo otevřít. Zkus to znovu.';
    } finally {
      opening = false;
      if (entry.isConnected && !busy()) entry.focus({ preventScroll: true });
    }
  };
  return () => {
    controller.abort();
    entry.remove();
  };
}
