// One ignition at the outlet. The head of the pressure wave is followed
// by rarefaction, reflections in the pipe and a few much smaller pockets
// of burning mixture. The crank and its random stream stay independent.
export class Tailpipe {
  constructor(rate, rotary, seed = 1) {
    this.sr = rate;
    this.rotary = !!rotary;
    this.seed = (seed ^ (rotary ? 0x7d463a : 0x15591b)) >>> 0;
    this.pipe = new Float32Array(Math.ceil(.032 * rate));
    this.left = 0;
    this.edge = 1 - Math.exp(-2 * Math.PI * (rotary ? 8100 : 6100) / rate);
    this.fluxDecay = Math.exp(-1 / (.0053 * rate));
    this.cool = Math.exp(-1 / (.011 * rate));
    this.loss = 1 - Math.exp(-2 * Math.PI * 2200 / rate);
    this.release = Math.max(1, Math.round(.011 * rate));
  }

  random() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }

  // The firing time and strength come from the game. A clutch interruption
  // releases less gas than a hard lift at the same speed.
  fire(strength, cause, rpm01) {
    const sr = this.sr, rotary = this.rotary;
    const shift = cause === 'shift', lift = cause === 'lift';
    const force = Math.min(1.2, strength) * (.79 + .21 * Math.min(1, rpm01));
    this.charge = force * (shift ? .68 : lift ? 1.42 : 1.06);
    this.left = Math.round(sr * ((shift ? .067 : lift ? .123 : .093) + .012 * this.random()));
    this.grains = shift ? 2 : (lift ? 4 : 3) + Math.floor(2 * this.random());
    this.gap = shift ? .008 : lift ? .013 : .01;
    this.next = this.fleck = 0;
    this.depth = (rotary ? .00127 : .0021) * (.85 + .31 * this.random());
    this.near = Math.round(sr * this.depth);
    this.far = Math.round(sr * (rotary ? .0073 : .0099) * (.9 + .2 * this.random()));
    this.echo = Math.round(sr * (.018 + .012 * this.random()));
    const freq = (rotary ? 127 : 85) * (.87 + .22 * this.random());
    this.base = 2 * Math.PI * freq / sr;
    this.drop = this.base * (.49 + .45 * force);
    this.damping = (shift ? .54 : .4) + .075 * this.random();
    this.fast = Math.exp(-1 / (sr * this.depth * .093));
    this.slow = Math.exp(-1 / (sr * this.depth * .39));
    this.pipe.fill(0);
    this.w = this.front = this.vacuum = this.flow = this.jitter = 0;
    this.body = this.velocity = this.low = this.returning = this.air = 0;
  }

  // Called only during a discharge. No allocation or per-sample trig.
  sample() {
    if (!this.left) return 0;
    if (this.next-- === 0) {
      const kick = this.charge;
      this.front += kick;
      this.vacuum += .27 * kick;
      this.velocity += .97 * kick;
      this.flow += 1.36 * kick;
      this.next = this.grains-- > 0
        ? Math.round(this.sr * this.gap * (.43 + 1.04 * this.random())) : -1;
      this.charge *= .52 + .29 * this.random();
      this.gap *= 1.24;
    }
    // Break the pressure front into tiny, uneven snaps instead of a
    // continuous layer of noise. Each also goes through the pipe.
    if (this.fleck-- === 0) {
      const spit = this.flow * (this.random() - .49);
      this.front += spit;
      this.vacuum += .27 * spit;
      this.fleck = Math.round(this.sr * (.00045 + .00175 * this.random()));
    }
    // Damped gas column. As the gas expands the resonant frequency drops.
    const f = this.base + this.drop;
    this.drop *= this.cool;
    this.velocity -= f * (this.body + this.damping * this.velocity - 4 * this.flow * this.jitter);
    this.body += f * this.velocity;
    // Turbulence follows the short gas flow, never a free-running hiss.
    this.jitter += this.edge * (2 * this.random() - 1 - this.jitter);
    const pressure = 3.65 * (this.front - this.vacuum) + this.jitter * this.flow;
    this.front *= this.fast;
    this.vacuum *= this.slow;
    this.flow *= this.fluxDecay;
    this.low += this.edge * (pressure - this.low);
    const p = this.pipe, w = this.w;
    const near = p[w < this.near ? w + p.length - this.near : w - this.near];
    const far = p[w < this.far ? w + p.length - this.far : w - this.far];
    const echo = p[w < this.echo ? w + p.length - this.echo : w - this.echo];
    this.returning += this.loss * (.33 * far - .29 * near + .18 * echo - this.returning);
    p[w] = this.low + this.returning;
    this.w = w + 1 === p.length ? 0 : w + 1;
    const release = Math.min(1, this.left-- / this.release);
    this.air += this.loss * (p[w] - this.air);
    return (.63 * this.air + .37 * p[w] + this.body) * release;
  }
}
