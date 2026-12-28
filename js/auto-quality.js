// Index 1 keeps contact shading, daylight bounce and a small shadow map
// after dropping distant detail and the live window reflections.
export const LEVELS = ['low', 'low', 'medium', 'high', 'ultra'];
const RATIOS = [.75, .875, 1];
const MOBILE_RATIOS = [.5, .625, ...RATIOS];
export const MOBILE_GAP = 1600;
const FLOOR = 35, UNDER = 6, RECOVER = 15; // consecutive seconds
const EPS = 1e-7; // rounding of rAF timestamp differences at exactly 35 Hz
export const ESTIMATE_VERSION = 2;

function median(samples) {
  const sorted = [...samples].sort((a,b) => a-b);
  const i = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[i] : (sorted[i-1] + sorted[i]) / 2;
}

// A local hint, never a setting. Discard estimates learned under the old floor.
export function usableEstimate(hint, pixels, scale, gi, mobile = false) {
  return hint?.v === ESTIMATE_VERSION && Number.isInteger(hint.level) && !!LEVELS[hint.level]
    && (mobile ? MOBILE_RATIOS : RATIOS).includes(hint.ratio) && scale === hint.scale && gi === hint.gi
    && pixels > 0 && hint.pixels >= pixels * .8 && hint.pixels <= pixels * 1.25;
}

export class AutoQuality {
  constructor(mobile, adaptiveScale, hint, adaptiveDetail = true) {
    this.mobile = mobile;
    this.ratios = mobile ? MOBILE_RATIOS : RATIOS;
    this.level = hint?.level ?? (mobile ? 0 : 2);
    this.ratio = adaptiveScale ? hint?.ratio ?? (mobile ? .625 : 1) : 1;
    this.adaptiveScale = adaptiveScale;
    this.adaptiveDetail = adaptiveDetail;
    this.calibrating = true;
    this.settle = 0;
    this.pause();
  }

  static resolutionOnly(mobile = false) { return new AutoQuality(mobile, true, null, false); }

  get preset() { return LEVELS[this.level]; }

  pause() {
    this.last = null;
    this.crawlMs = this.crawlFrames = 0;
    this.elapsed = this.frames = this.paced = this.pressure = 0;
    this.good = this.bad = this.steady = 0;
    this.recent = [];
  }

  // Only consecutive, presented world frames. Split a straddling interval
  // proportionally so six windows take six seconds even at fractional rates.
  sample(stamp) {
    if (!Number.isFinite(stamp)) {
      if (this.last !== null) this.pause();
      return;
    }
    const ms = stamp - this.last;
    if (this.last === null || ms <= 0 || ms >= (this.mobile ? MOBILE_GAP : 250)) {
      if (this.last !== null) this.pause();
      this.last = stamp;
      return;
    }
    this.last = stamp;
    if (this.settle > 0) { this.settle -= ms; return; }

    // A phone at 2 fps delivers a valid frame every 500 ms. A lone
    // stall, a hidden page or time spent in the menu is not evidence.
    if (this.mobile) {
      if (ms >= 1000 / 12) {
        this.crawlMs += ms;
        this.crawlFrames++;
        if (this.crawlMs >= 1500 && this.crawlFrames >= 3 &&
            ((this.adaptiveDetail && this.level > 0) || (this.adaptiveScale && this.ratio > this.ratios[0]))) {
          this.blocked = null;
          this.calibrating = false;
          return this.move(this.adaptiveDetail ? 0 : this.level,
            this.adaptiveScale ? this.ratios[0] : this.ratio);
        }
      } else this.crawlMs = this.crawlFrames = 0;
    }

    // A real recovery inside a slow second breaks the run. A single
    // short interval in a variable frame cadence does not.
    this.paced = ms <= 1000 / FLOOR + EPS ? this.paced + ms : 0;
    this.pressure = this.paced >= 100 - EPS ? 0 : this.pressure + ms;
    this.elapsed += ms;
    this.frames++;
    if (this.elapsed < 1000 - EPS) return;
    this.elapsed = Math.max(0, this.elapsed - 1000);
    const fps = this.frames - this.elapsed / ms;
    this.frames = this.elapsed / ms;
    return this.evaluate(fps);
  }

  move(level, ratio, trial = null) {
    const changed = level !== this.level ? 'level' : 'ratio';
    this.trial = trial;
    this.level = level;
    this.ratio = ratio;
    this.pause();
    this.settle = changed === 'level' ? 1800 : 900;
    return changed;
  }

  evaluate(fps) {
    const slow = fps < FLOOR - EPS;
    this.bad = slow ? this.bad + 1 : 0;
    this.steady = slow ? 0 : this.steady + 1;
    // On recovery count from the first confirmed fast sample. The first
    // window can still contain the end of the preceding slow scene.
    this.good = fps >= 50 - EPS ? this.good + 1 : 0;
    const recent = this.recent;
    recent.push(fps);
    if (recent.length > UNDER) recent.shift();
    if (recent.length < 3) return;

    // Neither a fixed refresh ceiling nor a CPU limit warrants repeating
    // a fruitless experiment. Require a sustained change in load to retry.
    if (this.blocked) {
      const { before } = this.blocked;
      const last = recent.slice(-3);
      if (last.every(f => f < before * .8) || last.every(f => f > before * 1.2)) {
        this.bad = Math.min(this.bad, last.length);
        this.blocked = null;
      }
    }
    // A recovery can begin just before the sixth boundary. Do not spend
    // those final on-time frames as evidence of continued pressure.
    const sustained = this.bad >= UNDER && this.pressure - this.paced >= UNDER * 1000 - EPS;
    let confirmed = false;
    if (this.trial) {
      const { level, ratio, before, down } = this.trial;
      if (down) {
        // Compare with the whole preceding run. Reject a miss after three
        // seconds. A gain below the floor must last the full trial before
        // another step, even if the first few seconds looked promising.
        const rate = median(recent);
        if (rate < before * 1.08 && rate < FLOOR - EPS) {
          this.blocked = this.trial;
          return this.move(level, ratio);
        }
        if (recent.length < UNDER && this.steady < 3) return;
      } else {
        // A promotion may consume headroom. Undo it only on the same
        // sustained pressure as any other downgrade, never on a dip to 45.
        if (sustained) {
          this.calibrating = false;
          this.blocked = this.trial;
          return this.move(level, ratio);
        }
        if (this.steady < UNDER) return;
        confirmed = true;
      }
      this.trial = null;
    }

    const { level, ratio } = this;
    const step = this.ratios.indexOf(ratio);
    if (sustained && !this.blocked?.down) {
      this.calibrating = false;
      const trial = { level, ratio, before: median(recent), down: true };
      // Ultra can trim distant facades without changing the near scene.
      // Else try one buffer step before losing lighting or street details.
      if (this.adaptiveScale && step > 0 && (!this.adaptiveDetail || level < LEVELS.length - 1))
        return this.move(level, this.ratios[step-1], trial);
      if (this.adaptiveDetail && level > 0) return this.move(level-1, ratio, trial);
    }
    if (this.good >= (this.calibrating && !this.mobile ? 4 : RECOVER + 1) && this.blocked?.down !== false) {
      const trial = { level, ratio, before: median(recent), down: false };
      if (this.adaptiveScale && ratio < 1) return this.move(level, this.ratios[step+1], trial);
      if (this.adaptiveDetail && level < LEVELS.length - 1) return this.move(level+1, ratio, trial);
    }
    if (this.steady === 4 || confirmed) {
      this.calibrating = false;
      return 'stable';
    }
  }
}
