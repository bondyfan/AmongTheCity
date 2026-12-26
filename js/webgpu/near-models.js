// Only the first-person P12 uses a different mesh in the WebGPU draw list.
const comparison = typeof location !== 'undefined' &&
  new URLSearchParams(location.search).get('blenderAB') === '1';

class LazyModel {
  retryAt = 0;
  constructor(load) { this.load = load; }

  get() {
    if (!this.value && !this.loading && performance.now() >= this.retryAt) {
      this.loading = this.load().then(value => {
        // Never install a model from an async callback. At the next draw the
        // player may have changed equipment, renderer or preset.
        this.value = value;
      }).catch(() => {
        this.retryAt = performance.now() + 30000;
      }).finally(() => { this.loading = null; });
    }
    return this.value;
  }
}

export class NearModels {
  pistol = new LazyModel(async () => (await import('../first-person/p12.js')).loadP12Geometry());
  // Auto writes its current level to settings.preset just like a manual pick.
  prepare(settings) {
    this.enabled = !comparison && (settings.preset === 'high' || settings.preset === 'ultra');
  }

  geometry(object, base) {
    const part = object.userData.viewP12;
    return part ? this.pistol.get()?.get(part) ?? base : base;
  }
}
