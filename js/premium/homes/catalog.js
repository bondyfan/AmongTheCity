// CZ tile 0_-1, main entrance plus 1.78 m along the outward normal.
// Stable deed IDs also key furniture. Never derive them from the tile order.
// Address points in data/raw-osm/pardubicky.osm.pbf, in listing order:
// 296457660, 296715302, 583490547, unnumbered cabin, 1159609693, 3699552265.
export const catalog = Object.freeze([
  { id: 'stavarov-96-3', kind: 'studio', name: 'Garsonka na Stavařově',
    address: 'Stavařov 96, Pardubice', buildingId: 141564227, plate: 96,
    x: 834.712, z: -1643.256, floor: 1, flat: 'D1.4', number: 3, price: 0 },
  { id: 'trnovska-252-3', kind: 'apartment', name: 'Byt v Trnovské',
    address: 'Trnovská 252, Pardubice', buildingId: 141562329, plate: 252,
    x: 261.445, z: -3337.394, floor: 1, flat: 'D1.3', number: 3, price: 32000 },
  { id: 'dubove-750-5', kind: 'apartment', name: 'Velký byt na Dubině',
    address: 'Dubové návrší 750, Pardubice', buildingId: 141558098, plate: 750,
    x: 4118.407, z: -1705.958, floor: 1, flat: 'D1.5', number: 5, price: 57000 },
  { id: 'pod-zamkem', kind: 'cottage', name: 'Chata pod zámkem',
    address: 'U cesty Pod Zámkem, Pardubice', buildingId: 141566735,
    x: 1588.632, z: -1135.107, floor: 0, price: 18000 },
  { id: 'ohrazenicka-55', kind: 'house', name: 'Rodinný dům',
    address: 'Ohrazenická 55, Staré Hradiště', buildingId: 141558833,
    x: 1277.844, z: -3684.820, floor: 0, price: 85000 },
  { id: 'k-parku-421', kind: 'villa', name: 'Patrová vila',
    address: 'K Parku 421, Staré Hradiště', buildingId: 141566229,
    x: 1086.324, z: -3815.944, floor: 0, price: 195000 },
].map(home => Object.freeze({ ...home, region: 'cz' })));

export const homeById = id => catalog.find(home => home.id === id) ?? null;

export function matchesEntrance(home, entry) {
  return !!entry && Math.hypot(entry.x + entry.nx * 1.78 - home.x,
    entry.z + entry.nz * 1.78 - home.z) < .02;
}

// Keep the enamel number and the phone address in agreement, even on a
// guest's client. No dependency on profile, ownership or installation order.
export function streetNumber(entry) {
  return catalog.find(home => home.plate && matchesEntrance(home, entry))?.plate;
}
