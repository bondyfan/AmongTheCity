// One game per tab. Online rules come from the room confirmed by the server.
// A flight carries that choice, but a fresh visit to the menu starts unchecked.
export const FREE_BAG_KEY = 'atc-bag-free';
export let relaxed = false;

export function setPlayRules(choice) {
  relaxed = choice?.mode === 'server' ? choice.world === 'relaxed'
    : choice?.mode === 'single' && choice.freeroam === true && choice.realistic !== true;
}

// Keep posted prices and rewards intact. Invalid amounts still fail validation.
export function charge(price) {
  return relaxed && Number.isFinite(price) && price > 0 ? 0 : price;
}
