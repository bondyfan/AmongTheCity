import { ARMS } from './armory.js';
import { sfx, sfxAt } from './audio.js';
import { JobBeacon } from './jobworld.js';
import { money, canPay, pay } from './wallet.js';
import { distance, findMeeting, walkClear } from './dealer-place.js';
import { dealerVan } from './dealer-van.js';
import { contacts, trunkPanel } from './dealer-ui.js';

const PRICE = ARMS.map(g=>g?.price);
const smooth = x => x<=0 ? 0 : x>=1 ? 1 : x*x*(3-2*x);

// The meeting is an ephemeral public scene, like a passenger. Its owner
// alone runs the phone, proximity checks and transaction. A late join gets
// the current angle. Dropping the owner also drops the van.
export function readVan(state, eye) {
  const v = state?.van;
  if (!Array.isArray(v) || v.length!==5 || !v.every(Number.isFinite)) return;
  const [x,y,z,h,lift] = v, p = {x,y,z,h,lift};
  if (Math.abs(h)>10 || Math.abs(y)>5000 || lift<0 || lift>1 ||
      !(distance(p,state)<500) || !(distance(p,eye)<260)) return;
  return p;
}

export class Dealer {
  constructor({scene, world, player, foot, map, phone, tickets, cars, blocked, walking, input}) {
    Object.assign(this,{scene,world,player,foot,map,phone,cars,blocked,walking,input});
    this.arms = foot.arms;
    this.screen = contacts(this,phone,tickets);
    this.shop = trunkPanel(this);
    this.beacon = new JobBeacon(scene);
    this.remote = new Map();
    this.lift = this.elapsed = 0;
  }
  get open() { return this.shop.panel.isOpen; }
  get ready() { return this.open && this.elapsed>=1.55; }
  get balance() { return money(); }
  get packet() {
    const p = this.place;
    if (p && distance(p,this.player.pos)<495) return [p.x,p.y,p.z,p.h,smooth(this.lift)];
  }
  get near() {
    const p = this.place;
    return !!p && Math.abs(this.player.y-p.y)<.85 && distance(this.player.pos,p.door)<1.85;
  }

  arrange(origin) {
    if (this.blocked()) return 'Teď nemůžu. Zkus mi zavolat později.';
    if (this.place) return;
    const obstacles = this.cars();
    const p = findMeeting(this.world,origin,obstacles,this.last);
    if (!p) return 'Tady nemám kde zastavit. Vyjdi na volné místo u silnice a zavolej mi znovu.';
    this.van = dealerVan(this.scene,p);
    this.place = p;
    this.beacon.set(p.door);
    this.pin();
  }
  pin() {
    if (!this.place || !this.map) return;
    if (this.map.waypoint!==this.pinRef) {
      this.previous = this.map.waypoint;
      this.follow = this.map.followUid;
      this.followName = this.map.followName;
    }
    const p = this.place.door;
    this.map.setWaypoint(p.x,p.z);
    this.pinRef = this.map.waypoint;
  }
  cancel() {
    this.shop.panel.close();
    if (this.pinRef && this.map.waypoint===this.pinRef) {
      this.map.setWaypoint(this.previous?.x ?? null,this.previous?.z);
      if (this.follow) {
        this.map.followUid=this.follow;
        this.map.followName=this.followName;
      }
    }
    this.pinRef = null;
    this.beacon.set(null);
    this.van?.dispose();
    this.last = this.place;
    this.place = this.van = null;
    this.lift = 0;
  }
  valid() {
    return this.near && !this.blocked() && this.walking() &&
      walkClear(this.world,this.player.pos,this.place.door);
  }
  use() {
    if (this.open || !this.valid()) return false;
    this.input.cancelCombat();
    this.selection = ARMS.findIndex((g,i)=>g && !this.arms.owns(i));
    if(this.selection<1) this.selection=1;
    this.elapsed = 0;
    this.shop.open();
    sfx('door_open',.7);
    return true;
  }
  offer(slot) {
    const owned = this.arms.owns(slot);
    const gun = ARMS[slot], ammo = this.arms.inventory[slot];
    return {owned,price:PRICE[slot],can:owned || canPay(PRICE[slot]),
      rounds:ammo?.rounds ?? gun.mag, reserve:ammo?.reserve ?? gun.stock};
  }
  take() {
    if (!this.ready || !this.valid()) return false;
    const slot = this.selection;
    if (!Number.isInteger(slot) || !PRICE[slot]) return false;
    if (!this.arms.owns(slot) && !this.arms.purchase(slot,() => pay(PRICE[slot],ARMS[slot].name))) {
      this.shop.refresh();
      return false;
    }
    this.foot.pendingWeapon = slot;
    this.shop.panel.close();
    return true;
  }
  close() {
    this.elapsed = 0;
    this.input.cancelCombat();
  }
  frame(camera) {
    if (!this.open) return;
    const zoom = smooth((this.elapsed-.83)/.72);
    this.van.frame(camera,zoom);
    const fit = 2*Math.atan(.91/(1.56*camera.aspect))*180/Math.PI;
    return Math.max(fit,59-13*zoom);
  }
  hulls(push) {
    if (this.van) push(this.van.hull);
    for (const van of this.remote.values()) push(van.hull);
  }
  peers(remotes) {
    if (!remotes) return;
    for (const [id,r] of remotes) {
      const p = readVan(r.state,this.player.pos);
      let van = this.remote.get(id);
      if (van && (!p || distance(p,van.p)>.05 || p.h!==van.p.h || p.y!==van.p.y)) {
        van.dispose();
        this.remote.delete(id);
        van = null;
      }
      if (!p) continue;
      if (!van) this.remote.set(id,van=dealerVan(this.scene,p));
      if (van.lift===0 && p.lift>0) sfxAt('door_open',.6,p.x,p.z,24);
      if (van.lift>0 && p.lift===0) sfxAt('door_close',.6,p.x,p.z,24);
      van.pose(p.lift,0);
      van.lift = p.lift;
    }
    for (const [id,van] of this.remote) if (!remotes.has(id)) {
      van.dispose();
      this.remote.delete(id);
    }
  }
  step(dt,night,remotes) {
    this.peers(remotes);
    if (this.blocked()) {
      if (this.phone.isOpen && this.phone.screen===this.screen) this.phone.close();
      if (this.place) this.cancel();
      return;
    }
    if (!this.place) return;
    if (this.open && (!this.near || !this.walking())) this.shop.panel.close();
    if (this.open) {
      this.elapsed += dt;
      this.lift = Math.min(1,this.lift+dt/.95);
      this.shop.refresh();
    } else if (this.lift) {
      this.lift = Math.max(0,this.lift-dt/.73);
      if (!this.lift) sfx('door_close',.6);
    }
    this.van.pose(smooth(this.lift),this.open ? this.selection : 0);
    this.beacon.group.visible = distance(this.player.pos,this.place.door)>10;
    this.beacon.update(dt,this.world,night);
  }
}
