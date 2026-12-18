// The loadout belongs to this play session. Times in game seconds.
export const ARMS = [
  null,
  { name: 'Pistole', label: 'P12', mag: 12, stock: 72, reload: 1.24, interval: .22, damage: 34, range: 75, kick: .029 },
  { name: 'Samopal', label: 'S30', mag: 30, stock: 150, reload: 1.83, interval: .096, damage: 25, range: 105, kick: .017, auto: true },
];

export class Armory {
  constructor(onMechanism) {
    this.onMechanism = onMechanism;
    this.slot = 0;
    this.refill();
    this.cancel();
  }

  get gun() { return ARMS[this.slot]; }
  get ammo() { return this.inventory[this.slot]; }
  get reloadPhase() { return this.reload > 0 ? 1-this.reload/this.gun.reload : 0; }

  refill() {
    this.inventory = ARMS.map(g => g && ({ rounds: g.mag, reserve: g.stock }));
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
    if (slot !== 0 && !ARMS[slot]) return;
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
