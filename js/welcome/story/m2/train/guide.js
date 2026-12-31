import { Vector3 } from 'three';
import { MOBILE } from '../../../../mobile.js';
import { distance } from '../../../kuba/route.js';
import { canInteract } from '../../../activity.js';

// A marker in the actual doorway or aisle. A road GPS alone can't show
// which side of a stairwell or which of two adjacent doors is open.
export function guide(ctx,mission,skip) {
  const pin = document.createElement('span');
  pin.className = 'kb-pin';
  pin.style.cssText = 'pointer-events:none;position:fixed;white-space:nowrap;z-index:23;padding:4px 8px;border-radius:12px;background:#102030e8;color:#ffe1a1;font:600 12px system-ui;transform:translate(-50%,-100%)';
  pin.hidden = true;
  document.body.append(pin);
  let button;
  if (MOBILE) {
    button = document.createElement('button');
    button.type = 'button';
    button.className = 'atc-btn';
    button.textContent = 'Zrychlit jízdu';
    button.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);top:calc(var(--edge-t,0px) + 82px);min-height:44px;z-index:24';
    button.hidden = true;
    button.addEventListener('click',skip);
    document.body.append(button);
  }
  let at,label,canSkip = false, mapped = false;
  const spot = new Vector3();
  function show(text,target,name,fast = false) {
    mission.hint(text);
    at = target;
    label = name;
    canSkip = fast;
    // Never ask the road router to chase a moving train.
    if (at && !ctx.trains.riding) {
      mission.target(at,label);
      mapped = true;
    } else if (mapped) {
      mission.target(null);
      mapped = false;
    }
  }
  function frame() {
    const visible = canInteract(ctx) && !ctx.express.skipping;
    if (button) button.hidden = !canSkip || !visible;
    pin.hidden = !visible || !at;
    if (pin.hidden) return;
    const {x,z} = at, p = ctx.player.pos;
    const metres = distance(at,p);
    const y = at.y ?? (metres < 6 ? ctx.player.y : ctx.world.stationPassages?.floor(x,z,ctx.player.y+.65) ?? ctx.world.walkY(x,z));
    spot.set(x,y+1.25,z).project(ctx.camera);
    const behind = spot.z > 1, side = spot.x*(behind ? -1 : 1);
    const edge = behind || Math.abs(side)>.84;
    const dir = side<0 ? -1 : 1;
    const left = edge ? 50+dir*40 : 50+side*50;
    const top = edge ? 48 : Math.max(27,Math.min(68,50-spot.y*50));
    pin.style.left = 'clamp(85px,'+left+'%,calc(100% - 85px))';
    pin.style.top = top+'%';
    const caption = label + (metres>2 ? ' · '+Math.round(metres)+' m' : '');
    const next = !edge ? caption : side<0 ? '◀ '+caption : caption+' ▶';
    if (pin.textContent !== next) pin.textContent = next;
  }
  return { show,frame,dispose() { pin.remove(); button?.remove(); } };
}
