// Stable save and wire IDs. Order is independent of the number keys.
// Time in game seconds, distances in city metres. Group keys cycle owned guns.
export const ARMS = [
  null,
  { name:'Pistole', label:'P12', key:2, price:1400, mag:12, stock:72, reload:1.24, interval:.22, damage:34, range:75, kick:.029 },
  { name:'Samopal', label:'S30', key:3, price:3600, mag:30, stock:150, reload:1.83, interval:.096, damage:25, range:105, kick:.017, auto:true },
  { name:'Odstřelovačka', label:'AWP', key:6, price:9200, mag:10, stock:30, reload:3.1, interval:1.38, damage:108, range:390, kick:.078, scope:[4,8], bolt:true },
  { name:'Lehká puška', label:'Scout', key:6, price:5100, mag:10, stock:50, reload:2.24, interval:.91, damage:76, range:320, kick:.048, scope:[3,6], bolt:true },
  { name:'Útočná puška', label:'AK-47', key:4, price:5800, mag:30, stock:90, reload:2.38, interval:.105, damage:38, range:180, kick:.032, auto:true },
  { name:'Karabina', label:'M4A1', key:4, price:6100, mag:30, stock:90, reload:2.21, interval:.092, damage:31, range:168, kick:.02, auto:true },
  { name:'Puška', label:'AUG', key:4, price:6750, mag:30, stock:90, reload:2.53, interval:.099, damage:32, range:195, kick:.023, auto:true, scope:[2] },
  { name:'Karabina', label:'SG 552', key:4, price:6550, mag:30, stock:90, reload:2.48, interval:.107, damage:34, range:190, kick:.024, auto:true, scope:[2] },
  { name:'Brokovnice', label:'M3', key:5, price:3800, mag:8, stock:32, reload:3.42, interval:.89, damage:16, range:46, kick:.061, pellets:8, pump:true },
  { name:'Brokovnice', label:'XM1014', key:5, price:4950, mag:7, stock:35, reload:3.09, interval:.32, damage:14, range:40, kick:.047, pellets:7 },
  { name:'Pistole', label:'Desert Eagle', key:2, price:2950, mag:7, stock:35, reload:1.66, interval:.34, damage:57, range:115, kick:.056 },
  { name:'Pistole', label:'Glock 18', key:2, price:1550, mag:20, stock:80, reload:1.46, interval:.157, damage:22, range:62, kick:.016 },
  { name:'Pistole', label:'Five-seveN', key:2, price:2250, mag:20, stock:60, reload:1.54, interval:.185, damage:28, range:90, kick:.019 },
  { name:'Samopal', label:'MAC-10', key:3, price:3150, mag:30, stock:120, reload:1.98, interval:.068, damage:19, range:72, kick:.024, auto:true },
  { name:'Samopal', label:'UMP45', key:3, price:3900, mag:25, stock:100, reload:2.09, interval:.122, damage:32, range:116, kick:.022, auto:true },
  { name:'Samopal', label:'P90', key:3, price:4600, mag:50, stock:100, reload:2.58, interval:.073, damage:21, range:98, kick:.014, auto:true },
  { name:'Odstřelovačka', label:'G3SG1', key:6, price:8600, mag:20, stock:60, reload:3.3, interval:.29, damage:58, range:275, kick:.041, auto:true, scope:[3,6] },
  { name:'Kulomet', label:'M249', key:7, price:9700, mag:100, stock:200, reload:4.7, interval:.083, damage:30, range:160, kick:.029, auto:true },
  { name:'Bazuka', label:'R-1', key:8, price:12500, mag:1, stock:5, reload:2.9, interval:1, range:390, kick:.08, rocket:true },
];

export const validGun = slot => Number.isInteger(slot) && slot>0 && slot<ARMS.length;
export const soundId = gun => gun.label.toLowerCase().replace(/[^a-z0-9]/g,'');

// Strict slot ids and bounded ammo, including an empty magazine. A missing
// field (old save) means no purchases, never the developer's full loadout.
export function readPurchases(rows) {
  const clean = [];
  if (Array.isArray(rows)) for (const [slot, gun] of ARMS.entries()) {
    if (!gun) continue;
    const row = rows.find(r => r?.slot === slot);
    if (row && Number.isInteger(row.rounds) && row.rounds >= 0 && row.rounds <= gun.mag
        && Number.isInteger(row.reserve) && row.reserve >= 0 && row.reserve <= gun.stock)
      clean.push({ slot, rounds: row.rounds, reserve: row.reserve });
  }
  return clean;
}

export class Armory {
  constructor(onMechanism, sandbox = true) {
    this.onMechanism = onMechanism;
    this.sandbox = sandbox;
    this.restore([]);
  }

  get gun() { return ARMS[this.slot]; }
  selectGroup(key) {
    if (key===1) return 0;
    const slots = ARMS.flatMap((g,i) => g?.key===key && this.owns(i) ? [i] : []);
    if (slots.length) return slots[(slots.indexOf(this.slot)+1)%slots.length];
  }

  get scoped() { return !!this.gun?.scope && !this.reload && !this.draw && this.zoom > .66; }
  get magnification() { return this.gun?.scope?.[this.lens] ?? 1; }
  get fov() {
    const target = this.gun?.scope ? 360/Math.PI*Math.atan(Math.tan(57*Math.PI/360)/this.magnification) : 42;
    return 57 + (target-57)*this.zoom;
  }
  get sensitivity() { return this.gun?.scope ? this.fov/57 : 1-.38*this.zoom; }
  switchZoom(delta) {
    if (!this.scoped || !delta || this.gun.scope.length<2) return;
    this.lens = delta<0 ? 1 : 0;
  }
  get ammo() { return this.inventory[this.slot]; }
  get reloadPhase() { return this.reload > 0 ? 1-this.reload/this.gun.reload : 0; }

  owns(slot) { return Number.isInteger(slot) && !!this.inventory[slot]; }

  restore(rows) {
    this.slot = 0;
    this.cancel();
    this.purchased = new Set();
    this.inventory = ARMS.map(() => null);
    if (this.sandbox) {
      // Toggling solo free-play rules reuses the same career save.
      // Keep paid purchases untouched while the loaned guns are active.
      this.stored = readPurchases(rows);
      ARMS.forEach((g, i) => { if (g) this.refillSlot(i); });
      return;
    }
    for (const { slot, rounds, reserve } of readPurchases(rows)) {
      this.inventory[slot] = { rounds, reserve };
      this.purchased.add(slot);
    }
  }

  snapshot() {
    if (this.sandbox) return readPurchases(this.stored);
    return Array.from(this.purchased, slot => ({ slot, ...this.inventory[slot] }));
  }

  purchase(slot, pay) {
    if (!Number.isInteger(slot) || !ARMS[slot] || this.owns(slot) || this.paying) return false;
    this.paying = true;
    try {
      if (!pay()) return false;
      this.refillSlot(slot);
      this.purchased.add(slot);
      return true;
    } finally { this.paying = false; }
  }

  refill() {
    // Hospital care replaces ammunition only for weapons already owned.
    this.inventory.forEach((ammo, slot) => { if (ammo) this.refillSlot(slot); });
  }

  refillSlot(slot) {
    if (!Number.isInteger(slot) || !ARMS[slot]) return false;
    const gun = ARMS[slot];
    this.inventory[slot] = { rounds: gun.mag, reserve: gun.stock };
    if (this.slot === slot) this.cancel();
    return true;
  }

  cancel(held = false) {
    this.onMechanism?.('cancel');
    this.reload = this.draw = this.cooldown = this.kick = this.bloom = this.zoom = 0;
    this.pending = this.lens = 0;
    this.waitRelease = held;
    this.previous = held;
  }

  equip(slot, held) {
    if (slot !== 0 && !this.owns(slot)) return;
    this.cancel(held);
    this.slot = slot;
    this.draw = slot ? .24 : 0;
  }

  startReload() {
    if (!this.gun || this.reload || !this.ammo.reserve || this.ammo.rounds === this.gun.mag) return false;
    this.reload = this.gun.reload;
    this.onMechanism?.('out', this.gun);
    this.pending = 0;
    return true;
  }

  step(dt, { aim, held, pressed, blocked, coverShot }) {
    if (blocked || !this.slot) { this.cancel(held); return; }
    this.draw = Math.max(0, this.draw-dt);
    this.zoom += ((aim && !(this.gun.scope && (this.reload || this.draw)) ? 1 : 0)-this.zoom) * (1-Math.exp(-14*dt));
    this.kick *= Math.exp(-13*dt);
    this.bloom *= Math.exp(-4*dt);
    const cycle = this.gun.interval*.69;
    if ((this.gun.bolt || this.gun.pump) && !this.reload && this.cooldown>cycle && this.cooldown-dt<=cycle)
      this.onMechanism?.('cycle',this.gun);
    this.cooldown = Math.max(-dt, this.cooldown-dt);
    if (!held) this.waitRelease = false;
    const edge = !this.waitRelease && (pressed || (held && !this.previous));
    this.previous = held;
    if (this.reload > 0) {
      // Follow animation time, including slow frames. No wall-clock timers
      // survive a weapon change, holster, dev refill or blocked input.
      const was = this.reloadPhase;
      this.reload = Math.max(0,this.reload-dt);
      const phase = this.reload ? this.reloadPhase : 1;
      if (was < .50 && phase >= .50) this.onMechanism?.('in', this.gun);
      if (was < .74 && phase >= .74) this.onMechanism?.('ready', this.gun);
      if (this.reload) return;
      const n = Math.min(this.ammo.reserve, this.gun.mag-this.ammo.rounds);
      this.ammo.rounds += n;
      this.ammo.reserve -= n;
      return 'loaded';
    }
    // A tap can finish before the walker reaches cover and raises the gun.
    this.pending = edge ? Math.max(this.draw+.05,coverShot ? .48 : .14) : this.pending-dt;
    if (this.draw || this.cooldown > 0 || this.waitRelease) return;
    if (!(this.pending > 0 || (held && this.gun.auto))) return;
    if (this.ammo.rounds && coverShot && !coverShot()) return;
    this.pending = 0;
    if (!this.ammo.rounds) {
      this.waitRelease = true;
      return this.startReload() ? 'loading' : 'empty';
    }
    this.ammo.rounds--;
    this.cooldown = this.gun.interval + (held && !edge ? this.cooldown : 0);
    this.kick += this.gun.kick * (1-.34*this.zoom);
    this.bloom = Math.min(1,this.bloom+.37);
    return 'shot';
  }
}
