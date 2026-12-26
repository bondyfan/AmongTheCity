import { MX, YZ } from './motocross/spec.js';

// Only these track bikes have permanent motorcycle IDs shared by all clients.
export const trackBikes = [
  { id: 'mx:provodov', x: 140449.9, z: 96618.7, heading: -2.84 },
  { id: 'mx:provodov-trat', x: 140357.94, z: 96618.1, heading: 3.099 },
];

export const bikeKinds = ['bike', YZ.key];
export const spawnBikeType = kind => kind === YZ.key ? MX : kind === 'bike' ? 0 : null;
export const newBikeId = kind => 'sb:' + kind + ':' + crypto.getRandomValues(new Uint32Array(3)).join('-');

export function spawnedBike(id, type) {
  const m = typeof id === 'string' && /^sb:([a-z0-9]+):\d{1,10}-\d{1,10}-\d{1,10}$/.exec(id);
  return !!m && bikeKinds.includes(m[1]) && (type === undefined || type === spawnBikeType(m[1]));
}
