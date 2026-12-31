import { forecourt } from './showlot.js';
import { tilesReady } from '../startplace.js';
import * as THREE from 'three';
import { chainById, isOpen, hoursText } from './chains.js';
import { showPlaces } from './showplaces.js';
import { SHOW_NAME } from './showtags.js';
import { showActions } from './showpanel.js';
import { handoverSpot } from './showdelivery.js';
import { nearbyDisplay, changeFloor } from './showdisplay.js';
import { sameLevel } from '../levelsep.js';
import { MOBILE } from '../mobile.js';

const chain = chainById('autosalon');
const distance = (a,b) => Math.hypot(a.x-b.x, a.z-b.z);

function floorLabel(shop) {
  return (shop.layout ? 'Podlaží ' : 'Řada ')+(shop.floor+1)+'/'+shop.floors+' · '+shop.cars.length+' z '+shop.stock.length+' vozů';
}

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
  return new THREE.MeshBasicMaterial({ map, toneMapped:false });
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
    this.lots = new Map();
    this.stores = host.world.stores;
  }

  scan(x,z) {
    this.near = showPlaces().places.filter(p=>Math.abs(p.x-x)<120 && Math.abs(p.z-z)<120);
    for (const [p,sign] of this.signs) if (!this.near.includes(p)) {
      sign.removeFromParent();
      this.signs.delete(p);
    }
    for (const [p,lot] of this.lots) if (!this.near.includes(p)) {
      lot.dispose();
      this.lots.delete(p);
    }
    for (const p of this.near) {
      if (this.lots.get(p)?.awaitingHall && this.stores.list.some(r=>r.key===p.key)) {
        this.lots.get(p).dispose();
        this.lots.delete(p);
      }
      if (!this.lots.has(p) && this.h.world.terrain.ready(p.x,p.z) &&
          tilesReady(this.h.world.city,p.x,p.z,52)) this.lots.set(p,forecourt(this.h,p));
      if (p.front != null || !this.h.world.terrain.ready(p.x,p.z)) continue;
      let sign = this.signs.get(p);
      if (!sign) {
        this.material ??= counterMaterial();
        this.post ??= new THREE.Mesh(new THREE.BoxGeometry(.23,3.8,.23),new THREE.MeshStandardMaterial({color:0x273440}));
        this.board ??= new THREE.BoxGeometry(3.2,1.2,.23);
        sign = new THREE.Group();
        const post = this.post.clone(), edge=post.material;
        const face = new THREE.Mesh(this.board,[edge,edge,edge,edge,this.material,this.material]);
        face.position.y = 4.12;
        post.position.y = 1.77;
        sign.rotation.y = p.lot[0]/10000;
        sign.add(post,face);
        this.h.scene.add(sign);
        this.signs.set(p,sign);
      }
      sign.position.set(p.x,this.h.world.walkY(p.x,p.z),p.z);
    }
  }

  // One readable sign above the branch's physical floor control. It only
  // needs a new texture when the player enters a branch or changes floor.
  directoryAt(shop,desk,y) {
    if (!this.directory) {
      const canvas=document.createElement('canvas');
      canvas.width=640; canvas.height=144;
      const map=new THREE.CanvasTexture(canvas);
      map.colorSpace=THREE.SRGBColorSpace;
      const sprite=new THREE.Sprite(new THREE.SpriteMaterial({map,toneMapped:false}));
      sprite.scale.set(2.64,.594,1);
      this.h.scene.add(sprite);
      this.directory=sprite;
    }
    const sign=this.directory;
    sign.visible=true;
    sign.position.set(desk.x,y+2.35,desk.z);
    const label=floorLabel(shop);
    if (sign.name===label) return;
    sign.name=label;
    const map=sign.material.map,g=map.image.getContext('2d');
    g.fillStyle='#13242d';
    g.fillRect(0,0,640,144);
    g.textAlign='center';
    g.fillStyle='white'; g.font='bold 40px Arial';
    g.fillText(label,320,58,602);
    g.fillStyle='#83edda'; g.font='bold 37px Arial';
    g.fillText(shop.layout ? 'Další podlaží' : 'Další vozy',320,117);
    map.needsUpdate=true;
  }

  updateDirectory() {
    if (this.directory) this.directory.visible=false;
    const {pos,y,inCar}=this.h.player;
    if (inCar || (!this.near.length && !this.stores.shows)) return;
    const rec=this.stores.at(pos.x,pos.z);
    if (rec) {
      const shop=rec.full?.shop;
      if (shop?.floors>1 && sameLevel(y,rec.base+rec.site.floor)) {
        this.directoryAt(shop,shop.layout.staff[0] ?? rec.site.door,rec.base+rec.site.floor);
      }
      return;
    }
    for (const [place,{shop}] of this.lots) {
      if (shop.floors>1 && distance(place,pos)<32) {
        this.directoryAt(shop,place,this.h.world.walkY(place.x,place.z));
        return;
      }
    }
  }

  target() {
    const { game, player:p, trains } = this.h;
    if ((!this.near.length && !this.stores.shows) || !this.ready() || game.car || game.jet || game.heli || p.inCar || p.boarding ||
        p.bike || p.ragdoll || trains?.riding) return null;
    const {x,z}=p.pos;
    const rec = this.stores.at(x,z);
    if (rec) {
      if (rec.chain.kind!=='showroom' || !rec.full || !sameLevel(p.y,rec.base+rec.site.floor)) return null;
      const place = showPlaces().buildings.get(rec.key) ?? this.near.find(place=>place.key===rec.key);
      if (!place) return null;
      const shop=rec.full.shop;
      const desk=shop.layout.staff[0] ?? place;
      if (shop.floors>1 && desk!==place) {
        const [a,b]=shop.layout.room.from(x,z);
        // Keep the control stable in front of reception even when the new
        // floor puts a longer car in the neighbouring bay.
        if (Math.abs(b-desk.b)<1 && a>desk.a-2.55 && a<desk.a-1.25) return {place,shop,desk};
      }
      const near=nearbyDisplay(shop,p.pos);
      if (near) return {place,shop,...near};
      if (shop.floors>1 && distance(desk,p.pos)<2.65) return {place,shop,desk};
      return null;
    }
    let at = null, best = Infinity;
    for (const [place,{shop}] of this.lots) {
      const near=nearbyDisplay(shop,p.pos);
      if (near && near.d<best && sameLevel(p.y,this.h.world.walkY(near.entry.st.x,near.entry.st.z))) {
        at={place,shop,...near}; best=near.d;
      } else if (!at && shop.floors>1 && distance(place,p.pos)<2.4 &&
          sameLevel(p.y,this.h.world.walkY(place.x,place.z))) at={place,shop,desk:place};
    }
    return at;
  }

  current() {
    const at=this.target();
    return at?.entry ? at.place : null;
  }

  hint() {
    this.updateDirectory();
    const at=this.target();
    if (this.panel?.isOpen && (at?.entry!==this.active || !isOpen(chain,this.stores.d.hour()))) this.panel.close();
    if (!at) return '';
    this.panel?.refresh();
    if (!isOpen(chain,this.stores.d.hour())) return SHOW_NAME + ' · Zavřeno · ' + hoursText(chain);
    if (at.desk) return '<kbd>E</kbd> '+(at.shop.layout ? 'další podlaží' : 'další vozy');
    const action = at.spec ? 'E' : 'B';
    const menu=MOBILE && !at.spec ? 'Další → ' : '';
    return at.entry.st.name+' · '+menu+'<kbd>'+action+'</kbd> koupit nebo vyzkoušet'+(at.spec ? '' : ' · <kbd>E</kbd> nasednout');
  }

  useControl() {
    if (this.panel?.isOpen || !this.target()?.desk) return false;
    return this.open();
  }

  open(expected) {
    if (this.panel?.isOpen) return true;
    const at=this.target();
    if (!at || (expected && at.entry!==expected)) return false;
    if (!isOpen(chain,this.stores.d.hour())) return true;
    const {place,shop,entry}=at;
    if (at.desk) {
      if (!changeFloor(this.h,shop)) this.stores.d.toast?.('Stání je obsazené', {
        icon:'🚗',sub:'Přistup blíž k pultu nebo počkej, až se uvolní místo u aut.'
      });
      return true;
    }
    const {kind}=entry.car;
    this.active=entry;
    const canPurchase=()=>this.active===entry && this.target()?.entry===entry && isOpen(chain,this.stores.d.hour());
    this.panel=showActions({
      garage:this.garage,wallet:this.wallet,canPurchase,car:entry.car,
      tryCar:this.h.tryCar,
      closed: () => { this.panel = this.active = null; },
      purchase: (color,look,quote) => {
        if (!canPurchase()) return 'Prodej už není dostupný.';
        let spot = handoverSpot(this.h,place);
        const row = this.lots.get(place)?.shop;
        const replace = !spot && row?.replaceable();
        if (replace) spot = handoverSpot(this.h,place,replace);
        if (!spot) return 'Před prodejnou není volné místo. Zkus to za chvíli.';
        const bought = this.garage.order(kind,color,look,spot,quote);
        if (!bought) return 'Nákup se nezdařil. Zkontroluj cenu, zůstatek a jestli je tvoje auto zaparkované a prázdné.';
        if (replace) row.release(replace);
        this.sold(bought);
        return '';
      },
    });
    return true;
  }

  dispose() {
    this.panel?.close();
    this.directory?.removeFromParent();
    this.directory?.material.map.dispose();
    this.directory?.material.dispose();
    for (const sign of this.signs.values()) sign.removeFromParent();
    this.signs.clear();
    for (const lot of this.lots.values()) lot.dispose();
    this.lots.clear();
    this.board?.dispose();
    this.post?.geometry.dispose();
    this.post?.material.dispose();
    this.material?.map.dispose();
    this.material?.dispose();
  }
}
