// A small mechanical instrument. Schedule the pawls and chain rollers on the
// audio clock, not the render clock. A freehub can tick 100 times a second.
// The three field layers use the existing ElevenLabs takes (gen-sounds.mjs).
import { BIKES } from './bikemodel.js';

const TAU = 2 * Math.PI;
const sat = x => Math.max(0, Math.min(1, x));
const noise = () => Math.random() * 2 - 1;
const textures = ['roll_asph_mid', 'roll_dirt_low', 'wind_car_low'];

export function bikeMix(b) {
  const v = b.v, speed = sat(v / 12), turn = b.cadence / TAU;
  const wheel = v / (TAU * BIKES[b.type].wheelR * b.scale);
  const road = sat(v / 2.8) * (0.32 + 0.68 * speed);
  return {
    chain: b.pedal ? turn * 38 : 0,
    pawl: !b.pedal && !b.brake && v > 0.18 ? wheel * 16 : 0,
    setts: b.surface === 'sett' ? v / 0.17 : 0,
    tread: road * (b.surface === 'road' ? 0.32 : 0.18),
    grit: b.surface === 'dirt' ? road * 1.68 : 0,
    air: 0.36 * sat((v - 2) / 12) ** 1.7,
    shoe: b.brake * sat(v / 1.2) * (0.62 + 0.38 * speed),
  };
}

// A short attack of grit excites several damped modes of the metal.
// Each strike has its own pitch, decay and a faint second contact.
function strike(ctx, seconds, modes, grit, decay) {
  const buf = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * seconds), ctx.sampleRate);
  const a = buf.getChannelData(0);
  let prev = 0;
  for (let i = 0; i < a.length; i++) {
    const t = i / ctx.sampleRate, n = noise();
    let v = (n - prev * 0.7) * grit * Math.exp(-t / decay);
    prev = n;
    for (const [hz, gain, life] of modes) v += Math.sin(TAU * hz * t) * gain * Math.exp(-t / life);
    a[i] = v * Math.min(1, i / 5, (a.length - i) / 60);
  }
  return buf;
}

function kit(ctx) {
  const pawl = strike(ctx, 0.026, [[2150, .48, .0014], [4760, .27, .0016], [892, .39, .0018]], .32, .0008);
  const link = strike(ctx, .032, [[1080, .31, .0035], [3380, .18, .002], [5900, .1, .003]], .42, .0024);
  const latch = strike(ctx, .13, [[480, .31, .009], [1960, .24, .008], [3580, .15, .019]], .47, .006);
  const knock = strike(ctx, .16, [[103, .4, .024], [174, .31, .017], [420, .19, .013]], .29, .008);
  const bell = strike(ctx, 1.6, [[1250, .29, .314], [1261, .14, .23], [3072, .17, .41], [4872, .09, .18]], .38, .002);
  const rim = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate), a = rim.getChannelData(0);
  let phase = 0, lp = 0;
  for (let i = 0; i < a.length; i++) {
    const t = TAU * i / a.length, n = noise();
    phase += TAU * (1120 + 34 * Math.sin(t * 4) + 60 * n) / a.length;
    lp += 0.27 * (n - lp);
    a[i] = (lp * .63 + .09 * (n - lp) + .13 * Math.sin(phase) * Math.max(0, Math.sin(t * 5 + Math.sin(t))))
      * (.86 + .14 * Math.sin(t * 13)) * Math.min(1, i / 120, (a.length - i) / 120);
  }
  return { pawl, link, latch, knock, bell, rim };
}

export class BikeSound {
  constructor(graph) {
    this.graph = graph;
    this.samples = new Map();
    this.voices = null;
  }

  mount() {
    const graph = this.graph?.(true);
    if (!graph || this.voices) return;
    const { ctx, master } = graph;
    this.ctx = ctx;
    this.master = master;
    this.kit ??= kit(ctx);
    const bus = this.bus = ctx.createGain();
    bus.connect(master);
    this.voices = {};
    this.clock = {};
    this.lastHit = this.lastBell = -1;
    this.loop('rim', this.kit.rim, 460);
    for (const name of textures) {
      if (!this.samples.has(name)) this.samples.set(name, fetch('assets/sounds/' + name + '.mp3')
        .then(r => r.arrayBuffer()).then(buf => ctx.decodeAudioData(buf)).catch(() => null));
      this.samples.get(name).then(buf => {
        if (buf && bus === this.bus) this.loop(name, buf, name === textures[0] ? 310 : 95);
      });
    }
    const t = ctx.currentTime;
    this.hit('knock', .26, .85, t);
    this.hit('latch', .19, .8, t + .073);
  }

  loop(name, buf, cut) {
    const ctx = this.ctx, src = ctx.createBufferSource(), gain = ctx.createGain();
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass'; hp.frequency.value = cut;
    src.buffer = buf; src.loop = true; gain.gain.value = 0;
    src.connect(hp).connect(gain).connect(this.bus);
    src.start();
    this.voices[name] = { src, gain };
  }

  hit(name, level, rate, at, dest = this.bus) {
    const src = this.ctx.createBufferSource(), gain = this.ctx.createGain();
    src.buffer = this.kit[name]; src.playbackRate.value = rate;
    gain.gain.value = level;
    src.connect(gain).connect(dest);
    src.start(at);
  }

  ring() {
    if (!this.voices || this.ctx.currentTime - this.lastBell < .48) return;
    const t = this.lastBell = this.ctx.currentTime;
    this.hit('bell', .29, 1, t);
    this.hit('bell', .23, 1.012, t + .12);
  }

  pulse(name, hz, gain, rate, now) {
    let line = this.clock[name];
    if (!hz) {
      if (line) {
        line.out.gain.setTargetAtTime(0, now, .003);
        delete this.clock[name];
      }
      return;
    }
    if (!line) {
      const out = this.ctx.createGain();
      out.connect(this.bus);
      line = this.clock[name] = { next: now, out };
    }
    line.next = Math.max(now, line.next);
    const interval = 1 / hz;
    // When accelerating from walking pace the next tooth arrives sooner.
    line.next = Math.min(line.next, now + interval);
    while (line.next < now + .085) {
      this.hit(name, gain * (1 + noise() * .23), rate * (1 + noise() * .083), line.next, line.out);
      line.next += interval * (1 + noise() * .04);
    }
  }

  update(b) {
    if (!this.voices) this.mount();
    if (!this.voices || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime, m = bikeMix(b), speed = sat(b.v / 13);
    const set = (key, level, rate) => {
      const v = this.voices[key];
      if (!v) return;
      v.gain.gain.setTargetAtTime(level, t, key === 'rim' ? .018 : .066);
      v.src.playbackRate.setTargetAtTime(rate, t, .062);
    };
    set(textures[0], m.tread, .69 + .72 * speed);
    set(textures[1], m.grit, .72 + .65 * speed);
    set(textures[2], m.air, .61 + .55 * speed);
    set('rim', m.shoe * .31, .68 + .27 * speed + .02 * Math.sin(b.spin));
    this.pulse('link', m.chain, .122 + .036 * Math.sin(b.crank * 2), .85 + .15 * speed, t);
    this.pulse('pawl', m.pawl, .235 + .045 * Math.sin(b.spin), .91 + .1 * speed, t);
    this.pulse('knock', m.setts, .085, 1.8, t);
    // A heavier contact twice a revolution as each shoe takes the load.
    const stroke = Math.floor(b.crank / Math.PI);
    if (b.pedal && stroke !== this.stroke) this.hit('latch', .085, .53 + noise() * .04, t);
    this.stroke = stroke;
    if (b.shift) {
      this.hit('latch', .26, 1.18, t);
      this.hit('link', .26, .62, t + .043);
      this.hit('knock', .14, 1.64, t + .073);
    }
    if (b.hit > 1.3 && t - this.lastHit > .28) {
      this.lastHit = t;
      this.hit('knock', .31 + .34 * sat(b.hit / 10), .82, t, this.master);
      this.hit('latch', .28, .71, t + .026, this.master);
      this.hit('link', .23, .51, t + .093, this.master);
    }
  }

  stop() {
    if (!this.voices) return;
    const t = this.ctx.currentTime;
    this.bus.gain.setTargetAtTime(0, t, .018);
    for (const v of Object.values(this.voices)) v.src.stop(t + .12);
    this.voices = this.bus = this.clock = null;
  }
}
