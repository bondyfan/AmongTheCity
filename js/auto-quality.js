// Index 1 keeps contact shading, daylight bounce and a small shadow map
// after dropping distant detail and the live window reflections.
export const LEVELS = ['low', 'low', 'medium', 'high', 'ultra'];
const RATIOS = [.75, .875, 1];
const WINDOW = 1000;
const UNDER_30 = 6, BELOW_TARGET = 10, RECOVER = 15; // consecutive one-second windows

// A local hint, never a setting. No adapter name or hardware identifier.
export function usableEstimate(hint, pixels, scale, gi) {
  return hint?.v === 1 && Number.isInteger(hint.level) && !!LEVELS[hint.level]
    && RATIOS.includes(hint.ratio) && scale === hint.scale && gi === hint.gi
    && pixels > 0 && hint.pixels >= pixels * .8 && hint.pixels <= pixels * 1.25;
}

export class AutoQuality {
  constructor(mobile, adaptiveScale, hint) {
    this.level = hint?.level ?? (mobile ? 0 : 2);
    this.ratio = hint?.ratio ?? (mobile ? .75 : 1);
    this.adaptiveScale = adaptiveScale;
    this.target = 0;
    this.calibrating = true;
    this.blockUp = 0;
    this.pause();
  }

  get preset() { return LEVELS[this.level]; }

  pause() {
    this.last = null;
    this.settle = 1800;
    this.elapsed = this.good = this.bad = this.under30 = this.steady = 0;
    this.frames = [];
    this.recent = [];
  }

  // Only consecutive, presented world frames. Discard gaps, then trim the
  // worst 4% so an isolated upload cannot count as sustained pressure.
  sample(stamp) {
    if (!Number.isFinite(stamp)) {
      if (this.last !== null) this.pause();
      return;
    }
    const ms = stamp - this.last;
    if (this.last === null || ms <= 0 || ms > 500) {
      if (this.last !== null) this.pause();
      this.last = stamp;
      return;
    }
    this.last = stamp;
    if (this.settle > 0) { this.settle -= ms; return; }
    this.frames.push(ms);
    this.elapsed += Math.min(ms, 125);
    if (this.elapsed < WINDOW || this.frames.length < 8) return;
    const times = this.frames.sort((a,b) => a-b);
    const n = Math.floor(times.length * .96);
    let total = 0;
    for (let i=0; i<n; i++) total += times[i];
    this.frames = [];
    this.elapsed = 0;
    return this.evaluate(1000 * n / total, times[Math.floor(times.length * .1)],
      times[Math.floor(times.length * .9)]);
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

  evaluate(fps, p10, p90) {
    // At a flat refresh ceiling headroom is unobservable. Try one rung
    // and require it to sustain the previous cadence. A fall from an
    // already observed 60 to 30 is pressure, not a new display limit.
    const below30 = fps < 29.95; // allow fractional 29.97 Hz refresh
    const flat = !below30 && p90 < p10 * 1.075;
    if (!this.target) this.target = flat ? Math.min(60, fps) : 60;
    if (fps >= 56) this.target = 60;
    const goal = this.target;
    const slow = below30 || fps < goal * .81 || (fps < goal * .88 && p90 > 1650 / goal);
    const fast = !slow && fps >= goal * .94 && p90 < 1280 / goal;
    this.under30 = below30 ? this.under30 + 1 : 0;
    if (this.blockUp) this.blockUp--;

    // Compare several settled seconds on either side of a change. A quick
    // burst after a resize (or a single slow upload) is not evidence.
    const recent = this.recent;
    recent.push(fps);
    if (recent.length > 3) recent.shift();
    const rate = recent.reduce((a,b) => a+b, 0) / recent.length;
    // A CPU bound scene does not benefit from periodically blurring it.
    // Retry only when the load changes for several consecutive samples.
    if (this.blockScale && recent.length === 3 &&
        recent.every(f => Math.abs(f-this.blockScale) > this.blockScale * .2)) this.blockScale = 0;

    if (this.trial) {
      const { level, ratio, before, down } = this.trial;
      if (down) {
        if (recent.length < 3) return;
        if (down === 'scale' && rate < before * 1.08) {
          this.blockScale = before;
          if (flat && rate >= 29.95 && Math.abs(rate-before) < 1) this.target = rate;
          return this.move(level, ratio);
        }
        // If stripping light and reflections didn't help, keep the better
        // picture at a sustainable 30 instead of dropping another tier.
        if (down === 'detail' && rate >= 30 && rate < before * 1.05) {
          this.target = 30;
          return this.move(level, ratio);
        }
      }
      if (!down && (slow || fps < Math.min(before,60) * .9)) {
        if (++this.bad < UNDER_30) return;
        this.blockUp = 60;
        this.calibrating = false;
        return this.move(level, ratio);
      }
      this.trial = null;
      this.bad = 0;
    }

    this.bad = slow ? this.bad + 1 : 0;
    this.good = fast ? this.good + 1 : 0;
    this.steady = slow ? 0 : this.steady + 1;
    const { level, ratio } = this;
    if (this.under30 >= UNDER_30 || this.bad >= BELOW_TARGET) {
      if (level > 2 || (level === 2 && below30)) return this.lower(rate);
      if (this.adaptiveScale && ratio > .75 && !this.blockScale) {
        this.calibrating = false;
        return this.move(level, fps < 38 || ratio === .875 ? .75 : .875,
          { level, ratio, before: rate, down: 'scale' });
      }
      if (level > 0) return this.lower(rate);
      // Even the lowest tier cannot reach the first target. Seek a stable
      // 30 and allow detail back if there is room at that budget.
      this.target = 30;
      this.calibrating = false;
      if (this.bad === BELOW_TARGET || this.under30 === UNDER_30) return 'stable';
      return;
    }
    if (this.good >= (this.calibrating ? 4 : RECOVER) && !this.blockUp) {
      const trial = { level, ratio, before: rate };
      if (this.adaptiveScale && ratio < 1)
        return this.move(level, RATIOS[RATIOS.indexOf(ratio)+1], trial);
      if (level < LEVELS.length - 1) return this.move(level+1, ratio, trial);
    }
    if (this.steady === 4) {
      this.calibrating = false;
      return 'stable';
    }
  }

  lower(before) {
    const { level, ratio } = this;
    this.calibrating = false;
    this.blockUp = RECOVER;
    if (before < 30) this.target = 30;
    const trial = level <= 2 && before >= 30 ? { level, ratio, before, down: 'detail' } : null;
    return this.move(level-1, ratio, trial);
  }
}
