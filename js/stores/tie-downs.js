// One reusable kit for one load. The caller owns a removed kit until
// returnStrap succeeds. A full bag must leave the kit on the load.
import { charge } from '../playrules.js';
import { TIE_DOWN_KIT } from './catalog.js';

export const STRAP_ID = TIE_DOWN_KIT.id;
export const strapPrice = () => charge(TIE_DOWN_KIT.price);
export const strapCount = bag => bag?.items?.get(STRAP_ID) ?? 0;

export function buyStrap(bag, wallet) {
  const price = strapPrice();
  if (!bag?.changeEquipment || typeof wallet?.pay !== 'function') return false;
  try { if (wallet.canPay && !wallet.canPay(price)) return false; }
  catch { return false; }
  return bag.changeEquipment(STRAP_ID, 1, () => bag.payEquipment
    ? bag.payEquipment(bag, price, TIE_DOWN_KIT.name)
    : wallet.pay(price, TIE_DOWN_KIT.name));
}

export function takeStrap(bag) {
  return bag?.changeEquipment?.(STRAP_ID, -1) ?? false;
}

export function returnStrap(bag) {
  return bag?.changeEquipment?.(STRAP_ID, 1) ?? false;
}
