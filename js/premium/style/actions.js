import { autosave, canDress, closet } from '../../career.js';
import { setOutfit } from '../../characters/clothes.js';
import { hasPremium, premiumStatus } from '../access.js';
import { styleSession } from './install.js';
import { commitStyle, styleChange } from './model.js';

export function wardrobeActions(player) {
  const owner = closet();
  const opened = styleSession(player);
  const current = () => closet() === owner && canDress() && (!opened || styleSession(player) === opened);
  const room = () => {
    const ctx = styleSession(player);
    return current() && ctx && !ctx.isBusy() ? ctx : null;
  };
  function apply(action) {
    if (!current()) return 'Šatník už není dostupný. Zkus ho otevřít znovu.';
    const active = hasPremium();
    const change = styleChange(owner, action, active && !!room());
    if (!change && active && !room()) return 'Nové výhody můžeš využít ve volné hře mimo mise a honičky.';
    if (!change) return 'Tato volba teď není dostupná.';
    const before = owner.worn;
    if (!commitStyle(owner, change, autosave)) return 'Šatník se nepodařilo uložit. Změny byly vráceny.';
    if (before !== owner.worn) {
      setOutfit(player.baseUid, owner.worn);
      player.reskin();
    }
    return '';
  }
  async function offer(source, anchor, status) {
    if (!room()) {
      status.textContent = 'Premium je dostupné ve volné hře mimo mise a honičky.';
      return;
    }
    const state = premiumStatus();
    if (state.active) return;
    if (!state.ready) {
      status.textContent = 'Předplatné se teď nedaří ověřit. Tvoje věci zůstávají dostupné.';
      return;
    }
    try {
      const { offerPremium } = await import('../offers.js');
      if (anchor.isConnected && room() && !hasPremium() && premiumStatus().ready)
        await offerPremium('style', { source, anchor });
    } catch { status.textContent = 'Podrobnosti o Premium se teď nepodařilo načíst.'; }
  }
  return { owner, current, apply, offer };
}
