import { BufferGeometry } from 'three';

// The general rig mirrors a shared palm, while the P12 support hand has
// its own winding, UVs and occlusion per pose. Resolve both before upload.
const palms = new WeakMap();

function blend(dst, base, targets, weights) {
  const values = dst.array;
  values.set(base);
  for (let k = 0; k < weights.length; ++k) {
    const weight = weights[k];
    if (!weight) continue;
    const target = targets[k].array;
    for (let i = 0; i < values.length; i++) values[i] += weight * (target[i] - base[i]);
  }
  dst.needsUpdate = true;
}

export function driverHand(mesh) {
  const src = mesh.geometry, weights = mesh.morphTargetInfluences;
  const mirrored = mesh.matrixWorld.determinant() < 0;
  let hand = palms.get(mesh);
  if (!hand || hand.src !== src || hand.mirrored !== mirrored) {
    const geo = new BufferGeometry();
    for (const [name, attribute] of Object.entries(src.attributes))
      geo.setAttribute(name, src.morphAttributes[name] ? attribute.clone() : attribute);
    geo.setIndex(mirrored ? src.index.clone() : src.index);
    if (mirrored) {
      const ix = geo.index.array;
      for (let i = 0; i < ix.length; i += 3) {
        const tmp = ix[i];
        ix[i] = ix[i+1];
        ix[i+1] = tmp;
      }
    }
    hand = { src, geo, mirrored, keys: Object.keys(src.morphAttributes), weights: [] };
    palms.set(mesh, hand);
  }
  for (let i = 0; i < weights.length; ++i) {
    if (hand.weights[i] === weights[i]) continue;
    for (const key of hand.keys) {
      blend(hand.geo.attributes[key], src.attributes[key].array, src.morphAttributes[key], weights);
    }
    for (let j = 0; j < weights.length; ++j) hand.weights[j] = weights[j];
    break;
  }
  return hand.geo;
}
