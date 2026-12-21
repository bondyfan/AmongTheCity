import { pavingMask } from './plots.js';
import { Group } from 'three';
import { streetLayer } from './street.js';
import { fronts } from './fronts.js';
import { windowShadows } from './window-shadows.js';
import { createLayer as peopleLayer } from '../miru-ultra/people.js';
import { createLayer as lighting } from '../miru-ultra/light.js';

export function create(frame,region) {
  const group=new Group();
  group.name='world-ultra';
  group.matrixAutoUpdate=false;
  const windows=windowShadows(frame.renderer);
  const context={...frame,group,windows};
  const roads=streetLayer(frame.renderer), buildings=fronts(context,region);
  const walks=pavingMask(buildings.active);
  let people, light;
  frame.scene.add(group);
  return {
    world:frame.world, scene:frame.scene,
    update(f,bro,mir) {
      // Yield before either site binds its original sources, including
      // the frame its asynchronous factory resolves. One sun pass only.
      if (bro || mir) {
        light?.dispose();
        light=null;
      } else {
        // Keep the full sun map across squares and long streets. The
        // two surveyed sites alone use the tighter 68 m shadow box.
        // A little reflected light keeps the shaded sides legible.
        light ??= lighting(context,{focusShadows:false, bounceStrength:.25});
        light.update(f);
      }
      if (mir) {
        people?.dispose();
        people=null;
      } else {
        people ??= peopleLayer(context);
        people.update(f);
      }
      group.userData.surfaces=roads.update(f,bro,mir);
      buildings.update(f);
      windows.update(f,buildings.active,bro || mir);
      walks.update(bro ? null : f.grass);
      group.userData.buildings=buildings.active.size;
    },
    dispose() {
      people?.dispose();
      light?.dispose();
      roads.dispose();
      walks.dispose();
      buildings.dispose();
      windows.dispose();
      group.removeFromParent();
    },
  };
}
