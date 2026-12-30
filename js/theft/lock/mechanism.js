// The dial is a fictional resonance puzzle. Each catch has its own peak and
// release window. The decoder samples a reflected pulse after tuning.
export const LIMIT = 72;
const clamp = (x, min, max) => Math.min(max, Math.max(min, x));
const unit = x => clamp(x, 0, 1);
const tierData = [
  // catches, tolerance (degrees), pressure window, full stroke (s)
  [2, 10, .33, 1.94],
  [3,  8, .28, 1.98],
  [4,  6, .23, 2.08],
  [5,  4.5, .19, 2.18],
  [6,  4, .18, 2.6],
];

function sequence(seed, count) {
  // Mix the high bits too. Adjacent vehicle seeds should feel unrelated.
  let s = seed >>> 0;
  function roll() {
    let v = s = (s + 0x9e3779b9) >>> 0;
    v = Math.imul(v ^ v >>> 16, 0x21f0aaad);
    v = Math.imul(v ^ v >>> 15, 0x735a2d97);
    return ((v ^ v >>> 15) >>> 0) / 4294967296;
  }
  let previous = 0;
  return Array.from({ length: count }, (_, i) => {
    // At least one real move per catch, even with the most forgiving pick.
    const options = [];
    for (let a = -59; a <= 59; a++) {
      if (Math.abs(a - previous) >= (i ? 38 : 23)) options.push(a);
    }
    const peak = previous = options[Math.floor(roll() * options.length)];
    return { peak, centre: .42 + roll() * .29, phase: roll() < .5 ? 0 : 1, speed: .92 + roll() * .16 };
  });
}

export class Lock {
  constructor({ tier, skill, tool, seed }, cue, mistake) {
    this.tier = clamp(Math.round(Number(tier)) || 1, 1, 5);
    this.digital = this.tier === 5;
    const skillLevel = unit(Number(skill) || 0);
    const pro = !this.digital && tool === 'pro' ? 1 : 0;
    this.pro = !!pro;
    const [count, radius, width, time] = tierData[this.tier - 1];
    this.steps = sequence(seed, count);
    this.radius = radius + 1.25 * pro + 3 * skillLevel;
    this.width = width + .035 * pro + .07 * skillLevel;
    this.stroke = time * (1 - .09 * skillLevel - .025 * pro);
    this.cue = cue;
    this.mistake = mistake;
    this.index = 0;
    this.angle = 0;
    this.clock = 0;
    this.cooldown = 0;
    this.notice = '';
    this.stable = 0;
    this.pressure = 0;
    this.strain = 0;
    this.held = false;
    this.haste = 0;
  }
  get done() { return this.index === this.steps.length; }
  get step() { return this.steps[this.index - (this.notice === 'set' || this.done ? 1 : 0)]; }
  get offset() { return this.step.peak - this.angle; }
  get aligned() { return Math.abs(this.offset) <= this.radius; }
  get signal() {
    const gap = Math.max(0, Math.abs(this.offset) - this.radius);
    return 1 / (1 + gap / 23);
  }
  get ready() { return this.stable >= .095; }
  get cursor() {
    if (!this.digital) return this.pressure;
    const { phase, speed } = this.step;
    return 1 - Math.abs(1 - ((phase + this.clock * speed / this.stroke) % 2));
  }
  get inZone() {
    return this.ready && Math.abs(this.cursor - this.step.centre) <= this.width / 2;
  }
  turn(degrees) {
    if (this.done || this.cooldown || !Number.isFinite(degrees)) return;
    const old = this.angle;
    this.angle = clamp(degrees, -LIMIT, LIMIT);
    if (!this.aligned) this.stable = this.clock = 0;
    if (Math.round(old / 6) !== Math.round(this.angle / 6)) this.cue('tick', this.signal);
  }
  press() {
    if (this.held || this.done || this.cooldown) return;
    if (this.digital) {
      if (this.inZone) this.advance();
      else this.slip(this.ready ? 'timing' : 'miss', this.ready ? .42 : .62);
      return;
    }
    this.held = true;
    this.cue('press');
  }
  release() {
    if (!this.held) return;
    this.held = false;
    if (this.inZone) this.advance();
    else if (this.pressure < .11 && this.haste < 1.55) {
      // A fumble can be retried. Repeated taps still heat the instrument.
      this.haste += 1;
      this.pressure = this.strain = 0;
      this.flash('short', .22);
    } else {
      this.slip(this.ready ? 'early' : 'miss', this.ready ? .32 : .55);
    }
  }
  interrupt() {
    // Cancellation must never be scored as a deliberate release.
    this.held = false;
    this.pressure = this.strain = this.haste = 0;
  }
  tick(dt) {
    if (this.cooldown) {
      this.cooldown = Math.max(0, this.cooldown - dt);
      if (!this.cooldown) {
        this.notice = '';
        this.pressure = this.strain = this.clock = 0;
      }
      return;
    }
    if (this.done) return;
    const ready = this.ready;
    const zone = this.inZone;
    // Always give a whole first pass. A player tuning into a pulse already
    // leaving the stripe would get the tap cue for just a frame or two.
    if (this.digital && ready) this.clock += dt;
    this.haste = Math.max(0, this.haste - dt);
    if (this.aligned) this.stable += dt;
    if (!ready && this.ready) this.cue('peak');
    if (this.digital && !zone && this.inZone) this.cue('zone');
    if (!this.held) return;
    // Off-centre load binds the dial. Tiny corrections under tension are
    // possible, but sweeping the range with the lever down trips the catch.
    this.strain = Math.max(0, this.strain + (this.aligned ? -2 : 1) * dt);
    this.pressure += dt / this.stroke;
    if (this.strain >= .36) this.slip('miss', .48 + .34 * (1 - this.signal));
    else if (this.pressure > this.step.centre + this.width / 2) this.slip('late', .84);
    else if (!zone && this.inZone) this.cue('zone');
  }
  flash(notice, time) {
    this.notice = notice;
    this.cooldown = time;
  }
  slip(reason, severity) {
    this.held = false;
    this.flash(reason, .55);
    this.cue('slip');
    this.mistake({ severity });
  }
  advance() {
    this.index++;
    this.stable = this.haste = 0;
    this.flash('set', this.done ? .4 : .31);
    this.cue(this.done ? 'open' : 'set');
  }
}
