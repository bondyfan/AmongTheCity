import { drawMark } from '../mapmarks.js';
import { clothingPlaces } from '../stores/clothing.js';
import { showPlaces } from '../stores/showplaces.js';
import { nearbyPlaces, placeNames } from './places.js';

// World map only. Below city scale the towns, roads, player and objectives
// take priority. Fire stations are common even in very small villages.
const policy = {
  fuel:['fuel',.035], cemetery:['cemetery',.055],
  station:['public',.055], hospital:['public',.045],
  fire_station:['public',.18], police:['public',.12],
  barber:['stores',.08], butcher:['stores',.06], club:['stores',.045],
  showroom:['stores',.045], clothing:['stores',.08], prism:['stores',.1],
};

export class PlacePins {
  pins = [];
  candidates = [];
  count = 0;

  // At street scale reserve the symbols before neighbourhood names. Paint
  // the text last, so a long shop name never hides the next shop's icon.
  layout(m,W,H,k) {
    const d = this.dpr = m._dpr, zoom = k/d;
    this.count = this.candidates.length = 0;
    if (zoom < .035) return;
    const w = W/(2*k), h = H/(2*k);
    if (zoom >= .1 && m.layers.stores) m.traders?.mapMarks(this.candidates,m.cx,m.cz,w,h);
    const ready = nearbyPlaces(this.candidates,m.cx,m.cz,w,h);
    for (const p of m.markers ?? []) {
      if (p.kind==='club' || (!ready && p.kind==='fuel')) this.candidates.push(p);
    }
    this.collect(m,this.candidates,W,H,k,zoom);
    if (m.layers.stores && zoom>=.045) {
      this.collect(m,showPlaces().places,W,H,k,zoom);
      if (zoom>=.08) this.collect(m,clothingPlaces(),W,H,k,zoom);
    }
  }

  collect(m,places,W,H,k,zoom) {
    const d = this.dpr, pad = (zoom<.1 ? 15 : 11)*d;
    for (const p of places) {
      const x = W/2+(p.x-m.cx)*k, y = H/2+(p.z-m.cz)*k;
      if (x<pad || y<pad || x>W-pad || y>H-pad) continue;
      const [layer,min] = policy[p.kind];
      if (!m.layers[layer] || zoom<min) continue;
      if (p.kind==='cemetery' && this.samePlotGroup(p,k)) continue;
      if (!m._claim(x,y,pad,pad)) continue;
      const pin = this.pins[this.count++] ??= {};
      pin.x=x; pin.y=y; pin.place=p;
    }
  }

  // A road or fence can split one burial site into multiple survey polygons.
  // Separate them again at street level. Different rites keep their own pin.
  samePlotGroup(p,k) {
    const spacing = Math.min(125,50*this.dpr/k);
    for (let i=0; i<this.count; i++) {
      const a = this.pins[i].place;
      if (a.kind===p.kind && a.label===p.label && Math.hypot(a.x-p.x,a.z-p.z)<spacing) return true;
    }
    return false;
  }

  draw(m,g,k) {
    const d = this.dpr, size = (k>=.16*d ? 8 : 7)*d;
    for (let i=0; i<this.count; i++) {
      const {x,y,place} = this.pins[i];
      drawMark(g,place.kind,x,y,size);
      if (k>=.21*d && place.label) m._markLabel(g,place,x+14*d,y);
    }
  }

  hit(x,y) {
    let best = 13*this.dpr, result;
    for (let i=0; i<this.count; i++) {
      const pin = this.pins[i], dist = Math.hypot(x-pin.x,y-pin.y);
      if (dist<best) { best=dist; result=pin.place; }
    }
    return result;
  }

  detail(x,y) {
    const p = this.hit(x,y);
    if (!p) return '';
    const type = placeNames[p.kind];
    return [type && !p.label?.includes(type) ? type : '',p.label,p.town].filter(Boolean).join(' · ');
  }
}
