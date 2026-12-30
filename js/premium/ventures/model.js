// One stand and its assigned berth per solo save and play rule.
// Never persist the active hull, its coordinates or an entitlement.
export const prices = Object.freeze({ stand: 900, boat: 1250, order: 90, cup: 55 });
export const paints = Object.freeze([
  { name: 'Máta', color: '#09695f' },
  { name: 'Skořice', color: '#a43e2d' },
  { name: 'Borůvka', color: '#344882' },
]);
export const drinks = ['Espresso', 'Latte', 'Cappuccino'];
export const defaultName = 'U Vesla';
export const portions = 3;

export function signName(raw) {
  if (typeof raw !== 'string' || raw.length > 64) return '';
  const name = raw.normalize('NFC').trim().replace(/ +/g, ' ');
  return /^[\p{L}\p{N}][\p{L}\p{N} '&.\-]{1,19}$/u.test(name) ? name : '';
}

// undefined is a new save. null is unreadable, so never overwrite it with
// a second purchase. An unknown record remains in the career for recovery.
export function readStand(raw) {
  if (raw === undefined) return undefined;
  if (!raw || raw.v !== 1 || !Number.isSafeInteger(raw.rev) || raw.rev < 1 ||
      !signName(raw.name) || !Number.isInteger(raw.paint) || !paints[raw.paint] ||
      ![null, 'sport'].includes(raw.boat) || typeof raw.dirty !== 'boolean' ||
      typeof raw.ordered !== 'boolean' || !Number.isInteger(raw.stock) ||
      raw.stock < 0 || raw.stock > portions || (raw.dirty && raw.stock) ||
      (raw.ordered && (raw.dirty || raw.stock || !raw.boat)) ||
      !Number.isSafeInteger(raw.sold) || raw.sold < 0) return null;
  const { rev, name, paint, boat, dirty, ordered, stock, sold } = raw;
  return { v: 1, rev, name: signName(name), paint, boat, dirty, ordered, stock, sold };
}

export const request = stand => drinks[(stand.sold * 2 + Math.floor(stand.sold / portions)) % drinks.length];

export function trade(stand, action, input = {}) {
  const change = (patch, label, cost = 0) => ({
    next: { ...stand, ...patch, rev: (stand?.rev ?? 0) + 1 }, label, cost,
  });
  const invalid = { error: 'Tahle možnost už není dostupná.' };
  if (stand === null || (stand?.rev ?? 0) >= Number.MAX_SAFE_INTEGER) return invalid;
  if (action === 'stand' || action === 'style') {
    if ((action === 'stand') === !!stand) return invalid;
    const name = signName(input.name), paint = input.paint;
    if (!name) return { error: 'Název musí začínat písmenem nebo číslem a mít 2 až 20 znaků.' };
    if (!Number.isInteger(paint) || !paints[paint]) return invalid;
    return stand ? change({ name, paint }, 'Nová cedule')
      : change({ v: 1, name, paint, boat: null, stock: portions, sold: 0, dirty: false,
        ordered: false }, 'Stánek s kávou', prices.stand);
  }
  if (!stand) return invalid;
  if (action === 'boat' && !stand.boat) return change({ boat: 'sport' }, 'Člun Vydra', prices.boat);
  if (action === 'serve' && stand.stock && stand.sold < Number.MAX_SAFE_INTEGER) {
    if (input.drink !== request(stand)) return { error: 'Host si objednal jinou kávu. Zkus to znovu.' };
    return change({ stock: stand.stock - 1, sold: stand.sold + 1, dirty: stand.stock === 1 },
      'Prodej kávy', -prices.cup);
  }
  if (action === 'clean' && stand.dirty) return change({ dirty: false }, 'Vyčištěný kávovar');
  if (action === 'order' && !stand.stock && !stand.dirty && !stand.ordered && stand.boat)
    return change({ ordered: true }, 'Zásoby kávy', prices.order);
  if (action === 'unload' && stand.ordered && input.delivered === true)
    return change({ ordered: false, stock: portions }, 'Vyložené zásoby');
  return invalid;
}
