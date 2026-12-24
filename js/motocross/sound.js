import { SnowRoll } from '../snow-audio.js';

const sat = x => Math.max(0, Math.min(1, x));
const layers = ['idle', 'low', 'pull', 'open', 'race', 'coast', 'overrun', 'release',
  'roll_dirt_low', 'roll_asph_mid', 'wind_car_low', 'jump_land'];

// Edited ElevenLabs Sound Effects takes. Centre each loop on the measured
// firing rate of the single (one pulse per two turns). The recorded sweeps
// have been levelled so only the simulated engine can change gear.
const fade = (rpm, from, to) => sat((rpm - from) / (to - from));
export function engineMix(b) {
  const rpm = b.rpm ?? 1950, load = b.throttle ?? 0;
  const rev = fade(rpm, 1950, 12950);
  const low = fade(rpm, 2100, 3300), pull = fade(rpm, 3220, 5120);
  const open = fade(rpm, 5200, 7600), race = fade(rpm, 7400, 10200);
  const overrun = fade(rpm, 6500, 11500);
  const v = sat(b.v / 25), ground = b.air ? 0 : sat(b.v / 3) * (1 - b.snow);
  const cut = b.cut > 0;
  const power = (.12 + .51 * load + .09 * rev) * (cut ? .24 : 1);
  const closed = (.35 + .14 * rev) * (cut ? .63 : 1 - load);
  return {
    idle: [.35 * Math.sqrt(1 - low), rpm / 1710],
    low: [(.35 + .25 * load) * Math.sqrt(low * (1 - pull)), rpm / 3310],
    pull: [power * Math.sqrt(pull * (1 - open)), rpm / 5460],
    open: [power * Math.sqrt(open * (1 - race)), rpm / 8280],
    race: [power * Math.sqrt(race), rpm / 10560],
    coast: [(closed + .35 * power) * Math.sqrt(pull * (1 - .32 * overrun)), rpm / 5690],
    overrun: [(.74 * closed + .11 * power) * Math.sqrt(overrun), rpm / 14280],
    roll_dirt_low: [ground * b.loose * (.33 + v * .58 + b.slip * .25), .7 + v],
    roll_asph_mid: [ground * (1 - b.loose) * (.11 + v * .2), .6 + v],
    wind_car_low: [.32 * v * v, .54 + v],
  };
}

export class MotoSound {
  constructor(graph) {
    this.graph = graph;
    this.samples = new Map();
  }

  mount() {
    const graph = this.graph?.(true);
    if (!graph || this.bus) return;
    const { ctx, master } = graph;
    this.ctx = ctx;
    this.loaded = false;
    this.lastRelease = -1;
    this.snow = new SnowRoll();
    const bus = this.bus = ctx.createGain();
    bus.connect(master);
    this.voices = {};
    for (const name of layers) {
      const file = name.includes('_') ? name + '.mp3' : 'yz250f-' + name + '.wav';
      if (!this.samples.has(file)) {
        this.samples.set(file, fetch('assets/sounds/' + file).then(r => r.arrayBuffer())
          .then(data => ctx.decodeAudioData(data)).catch(() => null));
      }
      this.samples.get(file).then(buffer => {
        if (!buffer || this.bus !== bus) return;
        if (name === 'jump_land' || name === 'release') { this[name] = buffer; return; }
        const src = ctx.createBufferSource(), level = ctx.createGain();
        src.buffer = buffer;
        src.loop = true;
        level.gain.value = 0;
        src.connect(level).connect(bus);
        src.start();
        this.voices[name] = { src, gain: level.gain };
      });
    }
  }

  once(buffer, volume, rate = 1) {
    if (!buffer) return;
    const src = this.ctx.createBufferSource(), level = this.ctx.createGain();
    src.buffer = buffer;
    src.playbackRate.value = rate;
    level.gain.value = volume;
    src.connect(level).connect(this.bus);
    src.start(this.ctx.currentTime);
  }

  update(b) {
    if (!this.bus) this.mount();
    if (!this.bus) return;
    const ctx = this.ctx, t = ctx.currentTime, mix = engineMix(b);
    for (const [name, { src, gain }] of Object.entries(this.voices)) {
      const [vol, rate] = mix[name];
      gain.setTargetAtTime(vol, t, b.cut ? .012 : .022);
      src.playbackRate.setTargetAtTime(Math.min(2.4, rate), t, .02);
    }
    this.snow.set(ctx, this.bus, b.v, b.air ? 0 : b.snow, b.slip);
    if (b.impact > 1.5) this.once(this.jump_land, .4 * sat(b.impact / 6));
    // Let the exhaust burble once when the rider shuts a loaded throttle.
    // Shift cuts and small corrections on an analogue trigger don't fire it.
    if (b.throttle > .7 && b.rpm > 5700) this.loaded = true;
    if (this.loaded && b.throttle < .3) {
      this.loaded = false;
      if (t - this.lastRelease > .55 && b.rpm > 4700) {
        this.lastRelease = t;
        const rev = fade(b.rpm, 4700, 13000);
        this.once(this.release, .10 + .18 * rev, .84 + .47 * rev);
      }
    }
  }

  stop() {
    if (!this.bus) return;
    const t = this.ctx.currentTime;
    this.bus.gain.setTargetAtTime(0, t, .019);
    this.snow.stop(this.ctx);
    for (const { src } of Object.values(this.voices)) src.stop(t + .12);
    this.voices = this.bus = null;
  }
}
