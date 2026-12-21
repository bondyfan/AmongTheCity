import { Group } from 'three';
import { regionId } from './regions.js';
import { streetQuality } from './street-quality.js';

// Each module owns one group and any temporary changes it makes to the city.
// Load only on approach. Keeping the imports explicit also supports native ESM.
const layers = {
  light: () => import('./miru-ultra/light.js'),
  materials: () => import('./miru-ultra/materials.js'),
  architecture: () => import('./miru-ultra/architecture.js'),
  trees: () => import('./miru-ultra/trees.js'),
  people: () => import('./miru-ultra/people.js'),
  life: () => import('./miru-ultra/life.js'),
};

// Distance to the avenue segment in metres, including its ends. Height is
// relative to the local street, so an aircraft above town skips these assets.
export function avenueWeight({ x, y, z }) {
  const t = Math.max(0, Math.min(1, ((x - 1225) - .408 * (z + 556.02)) / (213 * (1 + .408 ** 2))));
  const d = Math.hypot(x - 1225 - 213 * t, z + 556.02 + 213 * .408 * t, y - 220);
  const f = Math.max(0, Math.min(1, (d - 42) / 78));
  return 1 - f * f * (3 - 2 * f);
}

function release(slot) {
  try { slot.instance?.dispose(); }
  catch (error) { console.error(slot.label + ' cleanup', slot.name, error); }
  slot.ctx.group.removeFromParent();
  slot.instance = null;
}

export class LocalUltra {
  constructor(loaders, weightAt, prefix, label) {
    this.loaders = loaders;
    this.weightAt = weightAt;
    this.prefix = prefix;
    this.label = label;
    this.slots = null;
  }

  dispose() {
    if (!this.slots) return;
    for (const slot of this.slots.reverse()) release(slot);
    this.slots = null;
  }

  update(frame) {
    const weight = streetQuality(frame.settings) && regionId() === 'cz'
      ? this.weightAt(frame.camera.position) : 0;
    if (!weight) { this.dispose(); return; }
    const previous = this.slots?.[0]?.ctx;
    if (previous && (previous.scene !== frame.scene || previous.world !== frame.world)) this.dispose();
    if (!this.slots) {
      // Enter a few metres inside the release radius. A camera swinging
      // around a stationary player at the edge should not churn GPU assets.
      if (weight < .04) return;
      this.slots = Object.entries(this.loaders).map(([name, load]) => {
        const group = new Group();
        group.name = this.prefix + ':' + name;
        group.matrixAutoUpdate = false;
        // The promenade keeps its walkers in world coordinates under this identity group.
        if (name === 'life') group.userData.worldSpaceContacts = true;
        const slot = { name, label: this.label, ctx: { group, ...frame, weight }, create: null, instance: null };
        // Imports may finish after a teleport or preset change. Only the next
        // visible frame may attach anything, and only for a still-current slot.
        load().then(module => { slot.create = module.createLayer; })
          .catch(error => console.error(slot.label + ' import', name, error));
        return slot;
      });
    }
    for (const slot of this.slots) {
      const { ctx } = slot;
      Object.assign(ctx, frame);
      ctx.weight = weight;
      try {
        if (slot.create) {
          const create = slot.create;
          slot.create = null;
          frame.scene.add(ctx.group);
          slot.instance = create(ctx);
          if (!slot.instance) ctx.group.removeFromParent();
        }
        slot.instance?.update(ctx);
      } catch (error) {
        // A broken optional detail must not take down the game loop.
        console.error(slot.label, slot.name, error);
        release(slot);
      }
    }
  }
}

export class MiruUltra extends LocalUltra {
  constructor(loaders = layers) {
    super(loaders, avenueWeight, 'miru-ultra', 'Míru Ultra');
  }
}
