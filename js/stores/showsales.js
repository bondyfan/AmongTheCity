import * as THREE from 'three';
import { chainById, isOpen, hoursText } from './chains.js';
import { showPlaces } from './showplaces.js';
import { SHOW_NAME, storeKey } from './showtags.js';
import { showPanel } from './showpanel.js';
import { handoverSpot } from './showdelivery.js';
import { sameLevel } from '../levelsep.js';

const chain = chainById('autosalon');
const distance = (a,b) => Math.hypot(a.x-b.x, a.z-b.z);

// Mixed-use buildings and lots have a freestanding sales sign at the actual
// map marker. All signs share one texture. Never replace a residential block.
function counterMaterial() {
  const canvas = document.createElement('canvas');
  canvas.width = 512; canvas.height = 192;
  const g = canvas.getContext('2d');
  g.fillStyle = '#17252f'; g.fillRect(0,0,512,192);
  g.fillStyle = '#54dbc9'; g.fillRect(0,180,512,12);
  g.textAlign = 'center'; g.fillStyle = 'white'; g.font = 'bold 80px Arial';
  g.fillText(SHOW_NAME,256,98);
  g.font = '32px Arial'; g.fillText(hoursText(chain),256,151);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.SpriteMaterial({ map, toneMapped:false });
}

export class ShowSales {
  constructor(host, garage, wallet, ready, sold) {
    this.h = host;
    this.garage = garage;
    this.wallet = wallet;
    this.ready = ready;
    this.sold = sold;
    this.near = [];
    this.signs = new Map();
    this.stores = host.world.stores;
  }

  scan(x,z) {
    this.near = showPlaces().places.filter(p=>Math.abs(p.x-x)<120 && Math.abs(p.z-z)<120);
    for (const [p,sign] of this.signs) if (!this.near.includes(p)) {
      sign.removeFromParent();
      this.signs.delete(p);
    }
    for (const p of this.near) {
      if (p.front != null || !this.h.world.terrain.ready(p.x,p.z)) continue;
      let sign = this.signs.get(p);
      if (!sign) {
        this.material ??= counterMaterial();
        this.post ??= new THREE.Mesh(new THREE.BoxGeometry(.13,2.1,.13),new THREE.MeshStandardMaterial({color:0x273440}));
        sign = new THREE.Group();
        const face = new THREE.Sprite(this.material), post = this.post.clone();
        face.scale.set(3.2,1.2,1);
        face.position.y = 2.65;
        post.position.y = 1;
        sign.add(post,face);
        this.h.scene.add(sign);
        this.signs.set(p,sign);
      }
      sign.position.set(p.x,this.h.world.walkY(p.x,p.z),p.z);
    }
  }

  current() {
    const { game, player:p, trains } = this.h;
    if ((!this.near.length && !this.stores.shows) || !this.ready() || game.car || game.jet || game.heli || p.inCar || p.boarding ||
        p.bike || p.ragdoll || trains?.riding) return null;
    const { x,z } = p.pos;
    const rec = this.stores.at(x,z);
    if (rec?.chain.kind === 'showroom' && sameLevel(p.y,rec.base+rec.site.floor))
      return showPlaces().buildings.get(rec.key);
    if (this.signs.size) {
      const office = this.h.world.interiors?.modelAt(x,z);
      if (office?.f?._counter && office.plan.use === 'office' && sameLevel(p.y,office.plan.y0)) {
        const place = showPlaces().buildings.get(storeKey(office.f));
        if (place) return place;
      }
    }
    let at = null, best = 4;
    for (const place of this.near) {
      const d = distance(p.pos,place);
      if (d < best && sameLevel(p.y,this.h.world.walkY(place.x,place.z))) {
        at = place; best = d;
      }
    }
    return at;
  }

  hint() {
    const at = this.current();
    if (this.panel?.isOpen && at !== this.active) this.panel.close();
    if (!at) return '';
    this.panel?.refresh();
    if (!isOpen(chain,this.stores.d.hour())) return SHOW_NAME + ' · Zavřeno · ' + hoursText(chain);
    const { x,z } = this.h.player.pos;
    const spec = this.stores.here?.full?.shop.specName?.(x,z);
    if (spec) return SHOW_NAME + ' · E nabídka vozů · ' + spec;
    const car = this.garage.carAt(x,z);
    const seat = car && distance(car,this.h.player.pos)<3.4 && (car.owned || car._show)
      ? ' · E nasednout' : '';
    return SHOW_NAME + ' · <kbd>B</kbd> nabídka vozů' + seat;
  }

  open(initial) {
    const place = this.current();
    if (!place) return false;
    if (!isOpen(chain,this.stores.d.hour())) return true;
    const { x,z } = this.h.player.pos;
    const car = this.garage.carAt(x,z);
    this.active = place;
    this.panel = showPanel({
      garage:this.garage, wallet:this.wallet, initial:initial ?? (car?._show ? car.kind : undefined),
      closed: () => { this.panel = this.active = null; },
      purchase: (kind,color,look,quote) => {
        if (this.current() !== place || !isOpen(chain,this.stores.d.hour())) return 'Prodej už není dostupný.';
        const spot = handoverSpot(this.h,place);
        if (!spot) return 'Před prodejnou není volné místo. Zkus to za chvíli.';
        const bought = this.garage.order(kind,color,look,spot,quote);
        if (!bought) return 'Nákup se nezdařil. Zkontroluj zůstatek a cenu.';
        this.sold(bought);
        return '';
      },
    });
    return true;
  }

  dispose() {
    this.panel?.close();
    for (const sign of this.signs.values()) sign.removeFromParent();
    this.signs.clear();
    this.post?.geometry.dispose();
    this.post?.material.dispose();
    this.material?.map.dispose();
    this.material?.dispose();
  }
}
