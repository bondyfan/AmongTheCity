import { AutoQuality, ESTIMATE_VERSION, usableEstimate } from './auto-quality.js';
import { AUTO_SCALE } from './gamedisplay.js';

const names = { low: 'Nízká', medium: 'Střední', high: 'Vysoká', ultra: 'Ultra' };
export const QUALITY_OPTIONS = [
  ['auto', 'Auto (doporučeno)'], ...Object.entries(names), ['custom', 'Vlastní'],
];

// The engine always sees a concrete preset. Only the player's choice
// belongs in the settings blob, including during a tentative upgrade.
export class QualityControl {
  constructor(settings, presets, mobile, key) {
    this.s = settings;
    this.presets = presets;
    this.mobile = mobile;
    // Mobile estimates collected with four samples do not describe the new pass.
    this.key = key + (mobile ? '-quality-estimate-1x' : '-quality-estimate');
    this.keys = Object.keys(presets.medium);
  }

  get choice() { return this.auto ? 'auto' : this.s.preset; }
  get ratio() { return this.s.resScale === AUTO_SCALE ? this.auto?.ratio : undefined; }

  get pixels() {
    const scale = this.s.resScale === 2 ? Math.min(globalThis.devicePixelRatio || 1, 2) : this.s.resScale || 1;
    return Math.round(globalThis.innerWidth * globalThis.innerHeight * scale * scale);
  }

  get description() {
    if (!this.auto) return this.ratioNote();
    const lit = this.auto.level === 1 ? ' se stíny' : '';
    const scale = this.ratio ? ' (' + (this.ratio * 100).toLocaleString('cs-CZ') + ' %)' : '';
    const fixed = this.ratio ? '' : ' Rozlišení zůstává podle tvé volby.';
    return 'Auto teď používá profil ' + names[this.s.preset] + lit + scale + '.' + fixed;
  }

  ratioNote() {
    return this.s.resScale === AUTO_SCALE
      ? 'Kvalita je pevná. Automaticky se mění jen rozlišení obrazu (' + (this.mobile ? 50 : 75) + ' až 100 %).'
      : 'Kvalita i rozlišení zůstanou podle tvé volby.';
  }

  store(blob) {
    blob.preset = this.choice;
    if (this.auto) for (const key of this.keys) delete blob[key];
    return blob;
  }

  start(reset = false) {
    let hint;
    try {
      if (reset) localStorage.removeItem(this.key);
      else hint = JSON.parse(localStorage.getItem(this.key));
    } catch { /* blocked or invalid storage */ }
    const { resScale, globalIllumination } = this.s;
    this.auto = new AutoQuality(this.mobile, resScale === AUTO_SCALE,
      usableEstimate(hint, this.pixels, resScale, globalIllumination, this.mobile) ? hint : null);
    this.applyLevel();
  }

  applyLevel() {
    const { preset, level } = this.auto;
    delete this.s.customBase;
    Object.assign(this.s, this.presets[preset], { preset });
    if (level === 1) Object.assign(this.s, { shadows: true, ao: true });
    // Both flags change the chunk recipe. Keep the start profile's recipe
    // throughout Auto so a step never tears down the street under a car.
    const base = this.mobile ? this.presets.low : this.presets.medium;
    this.s.ortho = base.ortho;
    this.s.tramMasts = base.tramMasts;
  }

  pick(name) {
    if (name === 'auto') return this.start();
    this.auto = null;
    if (name === 'custom') {
      if (this.s.preset !== 'custom') this.s.customBase = this.s.preset;
    } else {
      delete this.s.customBase;
      Object.assign(this.s, this.presets[name]);
    }
    this.s.preset = name;
  }

  // Keep the current level while remeasuring a changed viewport or budget.
  recheck() {
    if (!this.auto) return;
    this.auto = new AutoQuality(this.mobile, this.s.resScale === AUTO_SCALE, this.auto);
  }

  frame(stamp) {
    const result = this.auto?.sample(stamp);
    if (!result) return;
    if (result === 'stable') {
      const { level, ratio } = this.auto;
      const hint = { v: ESTIMATE_VERSION, level, ratio, pixels: this.pixels, scale: this.s.resScale, gi: this.s.globalIllumination };
      try { localStorage.setItem(this.key, JSON.stringify(hint)); } catch { /* private mode */ }
      return;
    }
    if (result === 'level') this.applyLevel();
    this.onChange(result === 'level' ? 'autoQuality' : 'resScale');
  }
}
