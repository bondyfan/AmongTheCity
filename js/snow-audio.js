// Two independent wheel beds. Compression travels through the chassis, while
// small clusters of brittle grains break at the trailing edge of the tread.
// Render once, without fetching a sample or scheduling nodes per impact.
const RATE = 24000;
const unit = x => Math.max(0, Math.min(1, x));

export function snowBand(crust) {
  const pcm = new Float32Array(crust ? 93437 : 123773);
  let seed = crust ? 1297 : 43;
  const rand = () => ((seed = Math.imul(1664525, seed) + 1013904223 | 0) >>> 0) / 4294967296;
  let lower = 0, upper = 0, pressure = 0, target = 0, fracture = 0, decay = 0, next = 0;
  let body = 0, grain = 0;
  let energy = 0;
  for (let i = 0; i < pcm.length; i++) {
    if (i === next) {
      // The grains give way in patches of uneven packing, not on a beat.
      next += Math.floor(RATE * (.012 + rand() * (crust ? .064 : .14)));
      target = .09 + .91 * rand() ** 2;
    }
    pressure += .009 * (target - pressure);
    if (rand() < (.001 + pressure * .016)) {
      fracture += (.12 + .88 * rand()) * pressure;
      decay = crust ? .968 + .025 * rand() : .989 + .009 * rand();
    }
    fracture *= decay;
    const noise = 2 * rand() - 1;
    upper += (crust ? .62 : .105) * (noise - upper);
    lower += (crust ? .145 : .019) * (upper - lower);
    // The compressed layer rounds the leading edges of individual snaps.
    // Keep a narrow, shifting midrange as each clump buckles under load.
    const granular = crust ? .07 + .15 * pressure + fracture : .28 + pressure + .21 * fracture;
    const input = (upper - lower) * granular;
    const centre = crust ? .25 + .16 * pressure : .046 + .025 * pressure;
    body += centre * (input - grain - .42*body);
    grain += centre * body;
    const edge = Math.min(1, i / 180, (pcm.length - 1 - i) / 180);
    const s = Math.tanh((.53 * input + .78 * grain) * (crust ? 1.4 : 2.4)) * edge;
    pcm[i] = s;
    energy += s*s;
  }
  const scale = Math.min(1, .14 * Math.sqrt(pcm.length / energy));
  for (let i = 0; i < pcm.length; i++) pcm[i] *= scale;
  return pcm;
}

function source(ctx, dest, buffer) {
  const player = ctx.createBufferSource(), gain = ctx.createGain();
  player.buffer = buffer;
  player.loop = true;
  gain.gain.value = 0;
  player.connect(gain); gain.connect(dest);
  player.start(ctx.currentTime, Math.random() * buffer.duration);
  return { player, gain: gain.gain };
}

export class SnowRoll {
  set(ctx, master, speed, cover, slip) {
    const v = Math.abs(speed);
    if (!cover || v <= .13) {
      if (!this.bands) return;
      if (this.stopAt == null) {
        this.stopAt = ctx.currentTime + .45;
        for (const b of this.bands) b.gain.setTargetAtTime(0, ctx.currentTime, .036);
      } else if (ctx.currentTime >= this.stopAt) this.stop(ctx);
      return;
    }
    if (!this.bands) {
      this.buffers ??= [false, true].map(crust => {
        const pcm = snowBand(crust), buffer = ctx.createBuffer(1, pcm.length, RATE);
        buffer.getChannelData(0).set(pcm);
        return buffer;
      });
      // Same master as the engine and tyres. The cabin's low-pass removes
      // the airborne fizz while retaining the body of the crunch.
      this.bands = this.buffers.map(buffer => source(ctx, master, buffer));
    } else if (this.stopAt == null && Math.abs(cover - this.cover) < .02 &&
        Math.abs(v - this.v) < .09 && Math.abs(slip - this.slip) < .015) return;
    this.stopAt = null;
    this.cover = cover; this.v = v; this.slip = slip;
    const [roll, crack] = this.bands;
    const fast = unit(v / 29), skid = unit(slip);
    const level = Math.sqrt(unit(cover) * unit((v - .13) / 2.4));
    const t = ctx.currentTime;
    roll.gain.setTargetAtTime(level * (.082 + .20 * fast + .05 * skid), t, .068);
    crack.gain.setTargetAtTime(level * (.092 + .074 * fast + .155 * skid), t, .045);
    roll.player.playbackRate.setTargetAtTime(.57 + fast * 1.02, t, .08);
    crack.player.playbackRate.setTargetAtTime(.49 + .93 * Math.sqrt(fast) + .29 * skid, t, .055);
  }

  stop(ctx) {
    if (!this.bands) return;
    for (const b of this.bands) {
      b.gain.setTargetAtTime(0, ctx.currentTime, .018);
      b.player.stop(ctx.currentTime + .11);
    }
    this.bands = null;
  }
}
