import { hasPremium, premiumStatus } from '../access.js';
import { offerPremium } from '../offers.js';
import { requestTrip } from '../travel/journey.js';
import { canBoard, canExit, distance, resolveCall, transitDestination } from './network.js';
import { onFoot } from './service.js';

const keyFor = ctx => {
  const profile = ctx.profileKey(), region = ctx.regionId();
  return profile && region ? 'atc:transit:v1:'+JSON.stringify([region,profile]) : null;
};
const same = (pair,a,b) => pair[0] === a && pair[1] === b;

function read(key) {
  if (!key) return null;
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return [];
    const list = JSON.parse(raw);
    if (Array.isArray(list) && list.every(pair => Array.isArray(pair) && pair.length === 2 &&
        pair.every(id => typeof id === 'string' && id.length<=100))) return list;
  } catch { /* Leave unavailable or unreadable data untouched. */ }
  return null;
}

export function favourites(ctx) {
  if (!hasPremium() || ctx.signal.aborted) return [];
  return read(keyFor(ctx)) ?? [];
}

function toggle(ctx,a,b) {
  const key = keyFor(ctx), list = read(key);
  if (!list) return 'Oblíbené spoje se nepodařilo načíst.';
  const i = list.findIndex(pair=>same(pair,a,b));
  if (i<0) list.unshift([a,b]);
  else list.splice(i,1);
  try { localStorage.setItem(key,JSON.stringify(list)); }
  catch { return 'V telefonu není místo pro uložení spoje.'; }
  return i<0 ? 'Spoj je v oblíbených.' : 'Spoj je odebraný z oblíbených.';
}

export function connection(ctx,a,b) {
  const from = resolveCall(ctx,a), to = resolveCall(ctx,b);
  if (!from || !to || from.line !== to.line || from.i>=to.i ||
      !canBoard(from.line,from.i) || !canExit(to.line,to.i)) return null;
  return { line:from.line, at:from.i, dest:to.i, d:distance(ctx.player.pos,from), stand:from.stand };
}

export function phoneActions(ctx) {
  let pending = false;
  const owner = keyFor(ctx);
  return async function act(source,id,anchor,origin) {
    if (pending || !owner || ctx.signal.aborted || owner !== keyFor(ctx) ||
        ctx.isBusy() || ctx.wanted?.searching?.() || ctx.vitals?.hungry?.())
      return 'Tuhle volbu teď nelze použít.';
    const target = source === 'trip' ? transitDestination(ctx,id) : resolveCall(ctx,id);
    if (!target) return 'Zastávka už není v okolí. Obnov seznam spojů.';
    if (source === 'favorite' && !connection(ctx,origin,id)) return 'Vyber výstup za nástupní zastávkou.';
    if (source === 'navigate' && !ctx.worldMap?.setWaypoint) return 'Mapa ještě není připravená.';
    if (source === 'trip') {
      if (ctx.net || ctx.career.multiplayerKey()) return 'Rychlá cesta je jen pro jednoho hráče.';
      if (!onFoot(ctx) || !ctx.career.isFreePlay() || ctx.missionActive?.())
        return 'Rychlá cesta vyžaduje volnou hru a postavu pěšky.';
      if (distance(ctx.player.pos,target)<3) return 'Už jsi u zastávky.';
    }
    pending = true;
    try {
      if (!hasPremium()) {
        if (!premiumStatus().ready) return 'Premium teď nelze ověřit. Běžná jízda je zdarma.';
        await offerPremium('transit',{ source,anchor });
        return '';
      }
      if (source === 'favorite') return toggle(ctx,origin,id);
      if (source === 'navigate') {
        ctx.worldMap.setWaypoint(target.x,target.z);
        ctx.phone.close();
        ctx.hint('Navigace · '+target.name);
        return '';
      }
      if (source === 'trip') return await requestTrip(target) ? '' : 'Rychlá cesta se neuskutečnila.';
      return '';
    } catch { return 'Volbu se nepodařilo dokončit.'; }
    finally { pending = false; }
  };
}
