import { el } from '../../panel.js';
import { waymark } from '../../prologue-marker.js';
import { distance, STATION } from './route.js';

function write(el,text) {
  if (el.textContent!==text) el.textContent = text;
}

export function display(ctx) {
  const box = el('div','kb-trip');
  const hint = el('span',''), mission = el('b',''), pin = el('div','kb-pin');
  hint.setAttribute('aria-live','polite');
  box.append(mission,hint);
  document.body.append(box,pin);
  pin.hidden = true;
  const marker = waymark(ctx.scene,{
    pin(x,y,label,metres,angle) {
      pin.hidden = x==null || angle!=null;
      if (pin.hidden) return;
      pin.style.left = x*100+'%';
      pin.style.top = y*100+'%';
      write(pin,label+' · '+metres);
    },
  });
  const point = {};
  return {
    update(dest,text,body) {
      box.hidden = false;
      write(mission,ctx.state.kuba.picked ? 'Něco se tu chystá' : 'Hoď mě na nádraží');
      const metres = distance(dest,ctx.player.pos);
      // The trip HUD already shows the road distance to the next waypoint.
      write(hint,text);
      // At street scale distinguish the man from the roadside GPS pin.
      if (body?.inCar || metres>(dest===STATION ? 20 : 140)) return marker.set(null);
      const {x,z} = body?.pos ?? dest;
      point.x = x;
      point.z = z;
      point.y = body?.y ?? ctx.world.walkY(x,z);
      marker.set(point,dest===STATION?'Zastav tady':'Kuba');
    },
    hide() { box.hidden = true; marker.set(null); },
    frame(dt) {
      const p = ctx.player.pos;
      marker.frame(ctx.camera,dt,p.x,p.z);
    },
    dispose() { marker.dispose(); pin.remove(); box.remove(); },
  };
}
