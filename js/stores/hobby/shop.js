import { isOpen } from '../chains.js';
import { TIE_DOWN_KIT } from '../catalog.js';
import { strapPrice, strapCount, buyStrap } from '../tie-downs.js';
import { kc } from '../../prices.js';
import { inRing } from '../site.js';

const distance = (p, x, z) => Math.hypot(p.x - x, p.z - z);
const label = price => price ? kc(price) : 'zdarma';

// The item on hold never leaves this shop and is not part of a grocery cart.
// Ownership starts with a single successful transaction at the counter.
export class HobbyShop {
  constructor(rec, layout, d) {
    this.rec = rec;
    this.layout = layout;
    this.d = d;
    this.order = null;
    this.inside = false;
  }
  update(dt, x, z, inside, env) {
    this.inside = inside && (!env || (env.onFoot && this.onFloor(env.player)));
    if (this.order && (!this.inside || !this.valid())) this.cancel();
  }
  onFloor(player) {
    return !player || Math.abs(player.y - this.rec.base - this.rec.site.floor - .03) < 1.5;
  }
  valid() {
    const { bag, world, hour } = this.d;
    return bag && (!world || world.stores?.bag === bag) && isOpen(this.rec.chain, hour()) &&
      (!this.order || (this.order.bag === bag && this.order.key === bag.key && this.order.price === strapPrice()));
  }
  cancel() {
    this.order = null;
    this.d.toast('Popruhy vráceny do regálu', { icon: '🪢', sub: 'Nákup byl zrušen.' });
  }
  hint(x, z) {
    if (!this.inside || this.d.panel?.isOpen || !this.valid()) return '';
    const { shelf, till } = this.layout;
    if (distance(till, x, z) < 1.65 && this.order)
      return '<kbd>E</kbd> ' + (this.order.price ? 'zaplatit ' + kc(this.order.price) : 'převzít zdarma') + ' · upínací popruhy';
    if (!this.order && distance(shelf, x, z) < 1.72)
      return '<kbd>E</kbd> vzít k pokladně · ' + TIE_DOWN_KIT.name + ' · ' + label(strapPrice());
    const p = this.order ? till : shelf;
    return (this.order ? 'Pokladna u východu' : '01 · Upínací popruhy') + ' · ' + Math.ceil(distance(p, x, z)) + ' m';
  }
  use(x, z) {
    if (!this.inside || this.d.panel?.isOpen || !this.onFloor(this.d.player?.()) || !inRing(this.rec.f.o, x, z)) return false;
    if (!this.valid()) { if (this.order) this.cancel(); return false; }
    const { bag, wallet, toast } = this.d;
    if (!this.order) {
      if (distance(this.layout.shelf, x, z) >= 1.72) return false;
      this.order = { bag, key: bag.key, price: strapPrice() };
      this.d.onPick?.();
      toast(TIE_DOWN_KIT.name, { icon: '🪢', sub: 'Dojdi k pokladně a stiskni E · ' + label(this.order.price) });
      return true;
    }
    if (distance(this.layout.till, x, z) >= 1.65) return false;
    const { price } = this.order;
    if (bag.full(TIE_DOWN_KIT.id)) {
      toast('Taška je plná', { icon: '🪢', kind: 'warn', sub: 'Další sada popruhů už se nevejde.' });
      return true;
    }
    if (!buyStrap(bag, wallet)) {
      const short = wallet.money() < price && price > 0;
      toast(short ? 'Nemáš dost peněz' : 'Popruhy se nepodařilo uložit', { icon: '🪢', kind: 'warn',
        sub: short ? 'Sada stojí ' + kc(price) : 'Zkontroluj místo v tašce a uložení hry.' });
      return true;
    }
    this.order = null;
    toast(price ? 'Zaplaceno ' + kc(price) : 'Sada zdarma', { icon: '🪢', kind: 'good',
      sub: 'Upínací popruhy v tašce (I) · ' + strapCount(bag) + '×. Náklad upevníš u auta.' });
    this.d.onPaid?.(price, 1);
    return true;
  }
  dispose() { this.order = null; this.inside = false; }
}
