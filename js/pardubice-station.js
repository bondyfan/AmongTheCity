import * as THREE from 'three';
import { stationKit } from './stationkit.js';
import { worldAt, inRect, HEADROOM } from './station-layout.js';
import { buildPaving, platformPlan } from './pardubice-paving.js';
import { buildUnderpass } from './pardubice-underpass.js';
import { buildPlatforms } from './pardubice-platforms.js';
import { buildBridge } from './pardubice-lavka.js';
import { forecourtY } from './pardubice-square.js';

// Pardubice hlavní nádraží, the permanent part: both underpasses below, the
// platforms' canopies and furniture and the footbridge above. Built once when the player first
// comes near (js/station-passages.js update) and kept for the session.
export function pardubiceStation(s, scene, world) {
  const {plan,surface} = platformPlan(s,world);
  // The stairs and belts are constructed from their actual landings.
  // Leave the underground rooms and the two hall doors at their old level.
  for (const f of s.flights) if (f.axis==='u') {
    f.top=surface(f.b,f.c) ?? f.top;
    s.tops.set(f.c,f.top);
  }
  for (const f of s.ramps) if (f.axis==='u') f.base=surface(f.a,f.c) ?? f.base;
  s.ceiling.value=Math.max(...s.flights.map(f=>f.top))+1.5;
  s.box.u0=Math.min(s.box.u0,...plan.map(row=>row.sections[0].u));
  s.box.u1=Math.max(s.box.u1,...plan.map(row=>row.sections.at(-1).u));
  const under = new THREE.Group();
  under.name = s.name + ' • podchody';
  under.position.set(s.x, s.bottom, s.z);
  under.rotation.y = -s.angle;
  const below = stationKit(under,s.rooms);
  buildUnderpass(s, below);
  below.finish();
  scene.add(under);

  const origin = worldAt(s, -30, 0),
    ground = world.heightAt(origin.x, origin.z, world.terrain.heightAt(origin.x, origin.z) + 1);
  const over = new THREE.Group();
  over.name = s.name + ' • nástupiště';
  over.position.set(s.x, ground, s.z);
  over.rotation.y = -s.angle;
  // what a prop at (u, v) stands on, from the group's own level; a deck that
  // passes overhead (the footbridge) is not it
  const Y = (u, v) => {
    const deck = surface(u,v);
    if (deck!==null) return deck-ground;
    const p = worldAt(s, u, v);
    return world.heightAt(p.x, p.z, ground + 1) - ground;
  };
  const above = stationKit(over);
  const roofs = buildPlatforms(s, above, Y);
  buildBridge(s, above, Y, ground);
  above.finish();
  for (const mesh of over.children) {
    if (!mesh.isInstancedMesh || mesh.material.transparent || mesh.material.isMeshBasicMaterial) continue;
    mesh.castShadow=mesh.receiveShadow=true;
  }
  buildPaving(over,plan);
  scene.add(over);
  s.platformsGroup = over;
  function walkSurface(u,v) {
    const y = surface(u,v);
    if (y !== null) return y;
    const p = worldAt(s,u,v);
    return forecourtY(world.terrain,p.x,p.z);
  }
  let shown = -1;
  s.dress = {
    surface: walkSurface,
    floor(u,v,limit) {
      if (limit<s.bottom+HEADROOM) return null;
      const y=walkSurface(u,v);
      return y!==null && y<=limit && limit<y+3 ? y : null;
    },
    update(night) {
      if (Math.abs(night - shown) < 0.02) return;
      shown = night;
      above.night(night);
      below.night(night);
    },
    // (somebody walking under the footbridge is under a roof too)
    cover: (u, v) => roofs.cover(u, v) || inRect(s.deck, u, v, 0.5),
    lid(u, v) {
      const y = roofs.lid(u, v);
      if (y !== null) return ground + y;
      return inRect(s.deck, u, v, 0.5) ? s.deck.y - 1.4 : null;
    },
  };
  return under;
}
