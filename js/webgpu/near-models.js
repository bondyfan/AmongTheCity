// Only the WebGPU draw list sees these replacements. Game meshes remain the
// source for hit tests, damage, door movement, seat coordinates and animation.
const comparison = typeof location !== 'undefined' &&
  new URLSearchParams(location.search).get('blenderAB') === '1';

class LazyModel {
  retryAt = 0;
  constructor(load) { this.load = load; }

  get() {
    if (!this.value && !this.loading && performance.now() >= this.retryAt) {
      this.loading = this.load().then(value => {
        // Never install a model from an async callback. At the next draw the
        // player may have changed seats, equipment, renderer or preset.
        this.value = value;
      }).catch(() => {
        this.retryAt = performance.now() + 30000;
      }).finally(() => { this.loading = null; });
    }
    return this.value;
  }
}

function eligible(car, player, scene, camera) {
  if (car?.kind !== 'octavia' || player.seat !== 0 || car.seats?.[0] !== player ||
      car.ai || car.armourModel || car.proxy || car.ghost || player.boarding || player.exiting ||
      car.damage || car.panes || car.glassMarks || car.flatTyres || car.brokenLamps ||
      car.mesh?.parent !== scene || !car.mesh.visible) return false;
  const { carState, lod, cabin, members } = car.mesh.userData;
  if (!carState || carState.door || cabin || !lod?.near.visible || lod.far_ ||
      !members || !carState.body?.geometry || carState.body.userData.owned || car.wheels?.length !== 4 ||
      camera.position.distanceToSquared(car.mesh.position) > 24 * 24) return false;
  return car.wheels.every(w => !w.userData.owned && members.some(m => m.node === w));
}

export class NearModels {
  octavia = new LazyModel(async () => (await import('../octavia-blender.js')).loadOctavia());
  pistol = new LazyModel(async () => (await import('../first-person/p12.js')).loadP12Geometry());
  overrides = new Map();
  wheelSpecs = new WeakMap();

  // Auto writes its current level to settings.preset just like a manual pick.
  prepare(settings, player, scene, renderer, camera, reflections) {
    this.enabled = !comparison && (settings.preset === 'high' || settings.preset === 'ultra');
    this.overrides.clear();
    const car = player?.inCar;
    const model = this.enabled && eligible(car, player, scene, camera) && this.octavia.get();
    if (!model) return scene.onBeforeRender(renderer, scene, camera, null, reflections);

    const { carState, members } = car.mesh.userData;
    this.overrides.set(carState.body, model.body);
    // Pooled wheels are copied into two private batches. Solo wheels (e.g.
    // mud) go through geometry() below. Traffic retains its own pool keys.
    let specs = this.wheelSpecs.get(car);
    if (!specs) {
      specs = car.wheels.map((wheel, i) => {
        const member = members.find(m => m.node === wheel);
        const base = member.spec;
        const detail = { ...base, key: 'wheel|octavia-blender|' + (i & 1), geo: model.wheels[i & 1] };
        return { member, base, detail };
      });
      this.wheelSpecs.set(car, specs);
    }
    try {
      for (const { member, detail } of specs) {
        this.overrides.set(member.node, detail.geo);
        member.spec = detail;
      }
      scene.onBeforeRender(renderer, scene, camera, null, reflections);
    } finally {
      for (const { member, base } of specs) member.spec = base;
    }
  }

  geometry(object, base) {
    const part = object.userData.viewP12;
    if (part) return this.pistol.get()?.get(part) ?? base;
    return this.overrides.size ? this.overrides.get(object) ?? base : base;
  }
}
