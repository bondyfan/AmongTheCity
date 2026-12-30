import { HobbyShop } from '../hobby/shop.js';
import { inRing } from '../site.js';

const distance=(p,x,z)=>Math.hypot(p.x-x,p.z-z);

// The same reservation, payment and cancellation as a hardware store.
// Only the location of the till differs. It also serves the old snack menu.
export class FuelShop extends HobbyShop {
  foodAt(x,z) {
    if (!this.inside || this.order || !this.valid() || !inRing(this.rec.f.o,x,z)) return null;
    const {room,desk}=this.layout;
    const [a,b]=room.from(x,z);
    if (a<desk-2.1 || a>desk-.4 || b<0 || b>room.W) return null;
    return {name:this.rec.chain.label+' · občerstvení',type:'fuel',menu:'shop'};
  }
  hint(x,z) {
    const base=super.hint(x,z);
    if (!base || base.includes('<kbd>')) return base;
    if (this.foodAt(x,z)) return '<kbd>E</kbd> jídlo a pití';
    const {shelf,till,left}=this.layout;
    const metres=Math.ceil(distance(this.order ? till : shelf,x,z));
    const label=this.order ? 'Pokladna' : 'Autodoplňky · popruhy '+(left ? 'vlevo' : 'vpravo')+' od vstupu';
    return label+' · '+metres+' m';
  }
  use(x,z,env) {
    return !!env?.onFoot && this.rec.open && super.use(x,z);
  }
}
