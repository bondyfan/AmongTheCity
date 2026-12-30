import { el } from '../../panel.js';
import { waymark } from '../../prologue-marker.js';
import { distance, STATION } from './route.js';

function write(el,text) {
  if (el.textContent!==text) el.textContent = text;
}

// The passenger keeps speaking after the mission strip goes away. Reserve
// the centre speedometer and the route readout for as long as they are up.
function drivingCaptions() {
  if (document.querySelector('style.kb-driving')) return;
  document.head.append(el('style','kb-driving',`
    @media (orientation:landscape) {
      .mobile body:has(#speedo:not(.hidden)) > .kb-subtitle {
        bottom:max(15%,calc(var(--edge-b) + 99px));
        max-width:min(55vw,calc(100vw - 2 * (var(--edge-l) + var(--stick) + 24px)));
      }
      .mobile body:has(> .kb-trip):has(#car-damage:not(.hidden)) > .kb-subtitle {
        max-width:clamp(245px,calc(100vw - 2 * (var(--edge-l) + var(--stick) + 118px)),55vw);
      }
      html:not(.mobile) body:has(#nav-hud:not(.hidden)) > .kb-subtitle {
        bottom:max(15%,94px);
      }
    }
    @media (orientation:landscape) and (max-width:750px) {
      .mobile body:has(> .kb-trip):has(#car-damage:not(.hidden)) > .kb-subtitle {
        bottom:calc(var(--edge-b) + 62px + clamp(72px,21vmin,90px));
        max-width:55vw;
      }
    }
  `));
}

export function display(ctx) {
  drivingCaptions();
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
    update(dest,text,body,waiting=false) {
      box.hidden = false;
      box.classList.toggle('kb-waiting',waiting);
      write(mission,waiting?'Kuba čeká v autě':'Hoď mě na nádraží');
      const metres = distance(dest,ctx.player.pos);
      // The trip HUD already shows the road distance to the next waypoint.
      write(hint,text);
      // At street scale distinguish the man from the roadside GPS pin.
      if (body?.inCar || !waiting && metres>(dest===STATION ? 20 : 140)) return marker.set(null);
      const {x,z} = body?.pos ?? dest;
      point.x = x;
      point.z = z;
      point.y = body?.y ?? dest.y ?? ctx.world.walkY(x,z);
      marker.set(point,waiting?'Auto s Kubou':dest===STATION?'Zastav tady':'Kuba');
    },
    hide() { box.hidden = true; marker.set(null); },
    frame(dt) {
      const p = ctx.player.pos;
      marker.frame(ctx.camera,dt,p.x,p.z);
    },
    dispose() { marker.dispose(); pin.remove(); box.remove(); },
  };
}
