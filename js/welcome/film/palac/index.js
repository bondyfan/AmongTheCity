import { afi } from '../flights/paths.js';
import { gates, worldAt } from '../../../palac/plan.js';
import { plazaFrame } from './camera.js';
import { forecourt } from './forecourt.js';
import { glaze } from './glass.js';

const door = gates[0];

export function createShot({ctx,root,mobile,reduced,ground,extended}) {
  const mall = ctx.world?.interiors?.palac;
  if (!mall || mall.k.root.parent!==ctx.scene) return;
  root.userData.door = worldAt(door.u,door.v);
  // Warm the actual gallery at its outer streaming tier. The player remains
  // at the station, outside the range for visitors and moving escalators.
  if (!mall.ready) {
    mall.stream(root.userData.door,200,mall.detail);
    for (const {group} of mall.sections) group.visible=false;
  }
  const shown = new Set();
  let restore, disposed=false;
  // The world streams around the player at the station and can hide
  // these groups again during the flight. Keep only the entrance open.
  function reveal() {
    if (disposed || mall.k.root.parent!==ctx.scene || !mall.k.root.visible ||
        ctx.world?.interiors?.palac!==mall) return false;
    for (const {level,group} of mall.sections) {
      if (level!==0 || group.visible || (group.name.startsWith('Pasáž ') && group.name!=='Pasáž 1')) continue;
      shown.add(group);
      group.visible=true;
    }
    return true;
  }
  const cast = forecourt({root,solid:mall.solid,camera:ctx.camera,ground,mobile,reduced,reveal});
  return {
    sample(t) {
      if (!reveal()) return;
      restore ??= glaze(mall.k);
      t=Math.max(0,Math.min(3.15,t));
      if (extended && !reduced) {
        const door = plazaFrame(0,ctx.camera?.aspect || (mobile ? 9/16 : 16/9),false);
        cast.sample(t - 3.15);
        return afi(.43 + .57*t/3.15,door,door,false);
      }
      cast.sample(t);
      return plazaFrame(t,ctx.camera?.aspect || (mobile ? 9/16 : 16/9),reduced);
    },
    dispose() {
      if (disposed) return;
      disposed=true;
      try { restore?.(); }
      finally {
        for (const section of shown) section.visible=false;
        shown.clear();
        cast.dispose();
      }
    },
  };
}
