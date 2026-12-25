import { MX, YZ } from './motocross/spec.js';

export const bikeKinds = ['bike', YZ.key];
export const spawnBikeType = kind => kind === YZ.key ? MX : kind === 'bike' ? 0 : null;
export const newBikeId = kind => 'sb:' + kind + ':' + crypto.getRandomValues(new Uint32Array(3)).join('-');

export function spawnedBike(id, type) {
  const m = typeof id === 'string' && /^sb:([a-z0-9]+):\d{1,10}-\d{1,10}-\d{1,10}$/.exec(id);
  return !!m && bikeKinds.includes(m[1]) && (type === undefined || type === spawnBikeType(m[1]));
}
