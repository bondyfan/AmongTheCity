import { gardenTrees } from './areal/trees.js';
import { builder } from './areal/batch.js';
import { tennis } from './areal/court.js';
import { landscape } from './areal/landscape.js';
import { bankY, pond } from './areal/pond.js';
import { stable, stableY } from './areal/stable.js';
import { COURT, inCourt } from './areal/stamps.js';

// Local metres from the hotel entrance, y relative to the sill.
export function makeAreal({ THREE, group, ground = () => -.08 }) {
  const grounds = new THREE.Group();
  grounds.name = 'Březůvky | Jezírko, stáje a kurt';
  const k = builder(THREE, grounds, ground);
  tennis(k);
  pond(THREE,k);
  stable(k);
  landscape(k);
  const updateTrees = gardenTrees(THREE, grounds, k);
  const { solids, clock } = k.finish();
  group.add(grounds);
  return {
    solids,
    floorY({x,z}) {
      if (z < -68 && inCourt(x,z)) return COURT;
      return x>105 ? stableY(x,z) : bankY(x,z);
    },
    update(dt, localPlayer, nightK) {
      updateTrees(localPlayer);
      clock.value.x = (clock.value.x + dt) % (20*Math.PI);
      clock.value.y = nightK;
    },
    dispose() {
      grounds.removeFromParent();
      for (const mesh of grounds.children) {
        mesh.dispose?.();
        mesh.customDepthMaterial?.dispose();
        mesh.geometry.dispose();
        mesh.material.map?.dispose();
        mesh.material.dispose();
      }
      grounds.clear();
    },
  };
}
