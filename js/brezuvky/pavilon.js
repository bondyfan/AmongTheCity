import { makeBatch } from './pavilon/batch.js';
import { rooms, floorY } from './pavilon/layout.js';
import { makeRoom } from './pavilon/rooms.js';
import { makeHall, makeSuite } from './pavilon/hall.js';

// Coordinates are fixed to the reception threshold. The facade dimensions
// supplied by the site refer to the main building, not this separate wing.
export function makePavilon({ THREE, group }) {
  const root = new THREE.Group();
  root.name = 'Moulin Rouge | Východní pavilon';
  group.add(root);
  const batch = makeBatch(THREE, root);
  makeHall(batch);
  for (const room of rooms) makeRoom(batch, room);
  makeSuite(batch);
  const { lights, switches, solids, dusk, dispose } = batch;

  function switchAt(p) {
    return switches.find(s => Math.abs((p.y ?? 0) - s.y) < .8 &&
      Math.abs(p.z - s.z) < .82 && Math.hypot(p.x - s.x, p.z - s.z) < 1.17);
  }
  function prompt(p) {
    const s = switchAt(p);
    if (!s) return '';
    const action = lights[s.id] ? 'Zhasnout' : 'Rozsvítit';
    return action + (s.id === 10 ? ' v apartmá' : ' v pokoji ' + (200+s.id));
  }
  function interact(p) {
    const s = switchAt(p);
    if (!s) return false;
    lights[s.id] = 1 - lights[s.id];
    return true;
  }
  function update(dt, localPlayer, nightK = 0) {
    dusk.value = nightK;
  }
  return { solids, update, floorY, prompt, interact, dispose };
}
