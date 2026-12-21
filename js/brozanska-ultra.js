import { LocalUltra } from './miru-ultra.js';

// Along the block through K Labišti. Keep the whole block active as the
// chase camera swings past the junction, including the bend to the west.
export function brozanskaWeight({ x, y, z }) {
  const dx = x - 1618.75, dz = z + 3755.06;
  const along = .98006 * dx + .1987 * dz;
  const across = .98006 * dz - .1987 * dx;
  const d = Math.hypot(along - Math.max(-71, Math.min(59, along)), across, y - 222);
  const t = Math.max(0, Math.min(1, (d - 32) / 67));
  return 1 - t * t * (3 - 2 * t);
}

const layers = {
  street: () => import('./brozanska-ultra/street.js'),
  houses: () => import('./brozanska-ultra/houses.js'),
  gardens: async () => {
    const [gardens, { withContacts }] = await Promise.all([
      import('./brozanska-ultra/gardens.js'), import('./brozanska-ultra/contacts.js'),
    ]);
    return { createLayer: ctx => withContacts(ctx, gardens.createLayer) };
  },
};

export class BrozanskaUltra extends LocalUltra {
  constructor(loaders = layers) {
    super(loaders, brozanskaWeight, 'brozanska-ultra', 'Brozanská Ultra');
  }
}
