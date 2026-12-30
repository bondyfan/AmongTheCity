import { local } from '../../panel-plan.js';
import { readHome, visual } from './model.js';
import { initialLayout, makeSpace, reconcile } from './space.js';
import { mountDecor } from './render.js';
import { editor } from './editor.js';

export function roomSession(ctx,home,profile,guest,authorized) {
  const store=guest ? null : readHome(profile,home.id);
  let room,ui;
  const model=()=>ctx.world.interiors.models.get(home.buildingId);
  function floorIndex(m) {
    if(home.flat) return home.floor;
    const {y0,sH,storeys}=m.plan;
    return Math.max(0,Math.min(storeys-1,Math.round((ctx.player.y-y0)/sH)));
  }
  function dispose() {
    ui?.dispose();
    ui=null;
    room?.renderer.dispose();
    room=null;
  }
  function check() {
    const m=model();
    if(!m || m.damaged || m.roomsHidden) return false;
    const fi=floorIndex(m);
    if(room?.space.fi===fi && room.space.model===m) {
      ui?.check();
      return true;
    }
    dispose();
    // A snapshot represents one floor. Other floors retain the standard
    // fixtures, never the visitor's private data.
    if(guest && !m.plan.floors[guest.fi]) return false;
    if(guest && guest.fi!==fi) return !home.flat;
    const space=makeSpace(m,home,fi);
    if(!space) return false;
    const position=()=>local(space.plan.fr,ctx.player.pos.x,ctx.player.pos.z);
    const layout=reconcile(space,guest ?? store?.get(fi) ?? initialLayout(space),guest && position());
    const renderer=mountDecor(ctx,space,layout,!!guest);
    const current=room={space,layout,renderer,
      position,
      canEdit:()=>!!store && room===current && model()===m && floorIndex(m)===fi && authorized() &&
        !ctx.isBusy({except:'decor'}) && !ctx.inInterior?.() && !ctx.player.ragdoll && !ctx.player.held,
      save(next) {
        if(!current.canEdit() || !store.save(fi,next)) return false;
        current.layout=next;
        renderer.show(next);
        return true;
      },
    };
    if(!guest) {
      if(store) ui=editor(ctx,home,current);
      else ctx.hint('Vybavení nelze načíst. Původní uložení zůstává beze změny.');
    }
    return true;
  }
  try {
    if(!check()) return null;
  } catch(error) { dispose(); throw error; }
  return {
    check,dispose,editing:()=>!!ui?.isOpen(),
    snapshot:()=>guest || !room ? null : visual(home,room.space.fi,room.layout),
    refreshPhotos:()=>room?.renderer.refreshPhotos(),
  };
}
