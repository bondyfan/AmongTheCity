import { atmSite } from './atm/site.js';
import { terminal } from './atm/terminal.js';

// Fascia and trim. Keep the same colour family on terminals of one network.
const FINISHES = [
  [0x104982, 0x55ccfa], [0x006f74, 0x8cdfcd], [0x292f3a, 0xf44b57],
  [0x352665, 0xca95fa], [0x243338, 0xa2d93b], [0x183359, 0xffc42b],
];

function finish(meta, rnd) {
  const bank = meta?.operator || meta?.name || '';
  if (/spořitelna|čsob/i.test(bank)) return FINISHES[0];
  if (/fio/i.test(bank)) return FINISHES[1];
  if (/komerční|^kb\b|unicredit/i.test(bank)) return FINISHES[2];
  if (/moneta/i.test(bank)) return FINISHES[3];
  if (/air bank/i.test(bank)) return FINISHES[4];
  if (/raiffeisen|euronet/i.test(bank)) return FINISHES[5];
  return FINISHES[Math.floor((rnd?.(71) ?? 0) * FINISHES.length)] ?? FINISHES[0];
}

export function draw(sink, x, y, z, h, col, deco, rnd, plaza, f, cell, terrain) {
  const site = atmSite(x, y, z, h, f, cell, terrain);
  if (site) terminal(sink, site, col, finish(f?.meta, rnd), deco);
}
