// One game per tab. Online rules come from the room confirmed by the server.
// Flights preserve the choice. A fresh solo free game starts with rules on.
export const FREE_BAG_KEY = 'atc-bag-free';
export const DEFAULT_FREE_REALISTIC = true;
export let relaxed = false;
export let ordinaryFreePlay = false;
let soloWorld = false;
export let soloPoliceOff = false;

// Changing police activity must never change prices, fuel or the save slot.
export function setSoloPoliceOff(off) {
  const next = soloWorld && off === true;
  if (next === soloPoliceOff) return false;
  soloPoliceOff = next;
  return true;
}

export function setPlayRules(choice) {
  soloWorld = choice?.mode === 'single' && !choice.race;
  soloPoliceOff = false;
  const soloFree = choice?.mode === 'single' && choice.freeroam === true;
  ordinaryFreePlay = soloFree && !choice.welcome && !choice.race && !choice.campaign;
  relaxed = choice?.mode === 'server' ? choice.world === 'relaxed'
    : soloFree && !(choice.realistic ?? DEFAULT_FREE_REALISTIC);
}

// Keep posted prices and rewards intact. Invalid amounts still fail validation.
export function charge(price) {
  return relaxed && Number.isFinite(price) && price > 0 ? 0 : price;
}
