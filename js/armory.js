// Times in game seconds. Only purchases follow the career between sessions.
export const ARMS = [
  null,
  { name: 'Pistole', label: 'P12', mag: 12, stock: 72, reload: 1.24, interval: .22, damage: 34, range: 75, kick: .029 },
  { name: 'Samopal', label: 'S30', mag: 30, stock: 150, reload: 1.83, interval: .096, damage: 25, range: 105, kick: .017, auto: true },
];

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
    this.pending = 0;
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

  step(dt, { aim, held, pressed, blocked }) {
    if (blocked || !this.slot) { this.cancel(held); return; }
    this.draw = Math.max(0, this.draw-dt);
    this.zoom += ((aim ? 1 : 0)-this.zoom) * (1-Math.exp(-14*dt));
    this.kick *= Math.exp(-13*dt);
    this.bloom *= Math.exp(-4*dt);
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
    this.pending = edge ? Math.max(this.draw+.05,.14) : this.pending-dt;
    if (this.draw || this.cooldown > 0 || this.waitRelease) return;
    if (!(this.pending > 0 || (held && this.gun.auto))) return;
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
