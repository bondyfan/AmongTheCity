// Vite only includes the layers present in this checkout. Load each one
// independently so a broken or unfinished layer cannot stop the simulation.
const files = import.meta.env?.MODE ? import.meta.glob([
  './fire-service.js', './police-scene.js', './medical.js', './flames.js', './smoke.js',
]) : {};

const LIMIT = 6, PER_HOUSE = 2;
const IGNITION = 1.8, EMBERS = 22, STEAM = 12, OUT = 3;

class Fire {
  age = 0;
  wetness = 0;
  phase = 'ignite';
  #ignited = 0;
  #fade;
  #end;

  constructor(id, site) {
    this.id = id;
    this.buildingId = site.buildingId;
    this.x = site.x;
    this.y = site.y;
    this.z = site.z;
    this.groundY = site.groundY;
    this.radius = site.radius;
    this.intensity = .72;
    this.rekindle();
  }

  rekindle() {
    this.#ignited = this.age;
    this.phase = 'ignite';
    this.intensity = Math.max(this.intensity, .72 - .35 * this.wetness);
    // Repeated damage buys time, but the same fire cannot live forever.
    this.#fade = Math.min(180, this.age + 96 + 9 * this.radius);
    this.#end = this.#fade + EMBERS;
  }

  suppress(amount) {
    if (this.phase === 'out' || !Number.isFinite(amount) || amount <= 0) return;
    this.wetness = Math.min(1, this.wetness + amount * 1.15);
    this.intensity = Math.max(0, this.intensity - amount);
    if (!this.intensity) {
      this.wetness = 1;
      this.phase = 'smoulder';
      this.#end = Math.min(this.#end, this.age + STEAM);
    }
  }

  advance(dt) {
    const before = this.age;
    this.age += dt;
    this.wetness = Math.max(0, this.wetness - dt / 50);
    if (this.age >= this.#end) {
      this.phase = 'out';
      this.intensity = 0;
      return this.age < this.#end + OUT;
    }
    if (this.phase === 'ignite') {
      const left = this.#ignited + IGNITION - before;
      if (!this.wetness) this.intensity = Math.min(1, this.intensity + .28 * Math.min(dt, left) / IGNITION);
      if (dt >= left) this.phase = 'burn';
    }
    if (this.age >= this.#fade) {
      this.phase = 'smoulder';
      this.intensity *= (this.#end - this.age) / (this.#end - Math.max(before, this.#fade));
    }
    return true;
  }
}

export function createIncidents(ctx, loaders = files) {
  const active = [], layers = new Map();
  let pending = new WeakSet(), sequence = 0, disposed = false;

  function removeLayer(file) {
    const layer = layers.get(file);
    layers.delete(file);
    try { layer?.dispose(); } catch (error) { console.warn('[incidents] dispose', file, error); }
  }

  const ready = Promise.all(Object.entries(loaders).map(async ([file, load]) => {
    try {
      const module = await load();
      if (disposed) return;
      const layer = module.createLayer(ctx);
      if (!['update', 'reset', 'dispose'].every(key => typeof layer?.[key] === 'function')) {
        layer?.dispose?.();
        throw new Error('Invalid incident layer');
      }
      layers.set(file, layer);
    } catch (error) { console.warn('[incidents] load', file, error); }
  }));
  // Always apply this frame's water before the visuals, regardless of load order.
  const order = Object.keys(loaders).sort((a,b) =>
    Number(a !== './fire-service.js') - Number(b !== './fire-service.js'));

  function remove(i) {
    const [fire] = active.splice(i, 1);
    fire.phase = 'out';
    fire.intensity = 0;
  }

  function ignite(site) {
    if (disposed) return;
    const house = active.filter(f => f.buildingId === site.buildingId);
    const close = house.find(f => Math.hypot(f.x-site.x, f.y-site.y, f.z-site.z) <= 1.5 * Math.max(f.radius, site.radius));
    if (close && close.phase !== 'out' && close.age < 180) return close.rekindle();
    if (close) remove(active.indexOf(close));
    else if (house.length >= PER_HOUSE) remove(active.indexOf(house[0]));
    else if (active.length >= LIMIT) {
      const cold = active.findIndex(f => f.phase === 'out' || !f.intensity);
      remove(Math.max(0, cold));
    }
    active.push(new Fire(++sequence, site));
  }

  function repair(buildingId) {
    for (let i=active.length-1; i>=0; i--) if (active[i].buildingId === buildingId) remove(i);
  }

  function update(dt) {
    if (disposed || !Number.isFinite(dt) || dt < 0) return;
    for (let i=active.length-1; i>=0; i--) if (!active[i].advance(dt)) remove(i);
    for (const file of order) {
      try { layers.get(file)?.update(dt, active); }
      catch (error) { console.warn('[incidents] update', file, error); removeLayer(file); }
    }
  }

  function clear() {
    pending = new WeakSet();
    while (active.length) remove(active.length-1);
  }

  function reset() {
    clear();
    for (const [file, layer] of layers) {
      try { layer.reset(); }
      catch (error) { console.warn('[incidents] reset', file, error); removeLayer(file); }
    }
  }

  function dispose() {
    disposed = true;
    clear();
    for (const file of layers.keys()) removeLayer(file);
    if (ctx.world?.incidents === api) ctx.world.incidents = null;
  }

  // Identity stays local: a queued live rocket can wait for its tile, but
  // serialising the demolition log or restarting never replays an ignition.
  const api = {
    active, ready, get layers() { return [...layers.keys()]; },
    arm(hit) { if (!disposed) pending.add(hit); },
    take(hit) {
      return pending.delete(hit) && (hit.born == null || ctx.world.repairs.clock() - hit.born < 10000);
    },
    ignite, repair, update, reset, dispose,
  };
  return api;
}
