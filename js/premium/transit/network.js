import { CALL_ENTRY_ONLY, CALL_EXIT_ONLY, CALL_OFF_PATH, MODE_TRAM } from '../../tiledata.js';
import { standInfo } from '../../stop-shelters/platforms.js';

// Work only with lines the current world has actually streamed. A line number
// is a display label shared by directions, branches and even different towns.
export const lineKey = line => (line.mode === MODE_TRAM ? 't' : line.real ? 'b' : 'd') + ':' + line.id;
export const modeName = line => line.mode === MODE_TRAM ? 'Tramvaj' : line.trolley ? 'Trolejbus' : 'Autobus';
export const distance = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);
const point = p => Number.isFinite(p?.x) && Number.isFinite(p.z);
const valid = s => point(s) && !(s.f & CALL_OFF_PATH);
export const canBoard = (line,i) => i >= 0 && i < line.stops.length-1 &&
  valid(line.stops[i]) && !(line.stops[i].f & CALL_EXIT_ONLY);
export const canExit = (line,i) => valid(line.stops[i]) && !(line.stops[i].f & CALL_ENTRY_ONLY);
export const stopName = (line,i) => line.stops[i]?.n || (i === 0 && line.from) ||
  (i === line.stops.length-1 && line.dest) || 'Zastávka ' + (i+1);
export const direction = line => line.dest || stopName(line,line.stops.length-1);

export function nextExit(line,i,limit = line.stops.length) {
  for (let j=i+1; j<limit; j++) if (canExit(line,j)) return j;
  return -1;
}

export function* lines(ctx) {
  const { buses, trams } = ctx.cityLife ?? {};
  for (const group of [buses?.real?.lines, buses?.lines]) {
    for (const line of group ?? []) if (!line.shadow && line.stops?.length > 1) yield line;
  }
  if (trams && trams.enabled !== false) {
    for (const { line } of trams.routes.values()) if (line?.stops?.length > 1) yield line;
  }
}

export function stopId(line,i) {
  const s = line.stops[i];
  return [lineKey(line), i, Math.round(s.x*10), Math.round(s.z*10)].join(':');
}

// A tram stop position can be on the tracks. Prefer the actual waiting
// place from TramWait, then a mapped platform or the right of the rail.
export function platform(ctx,line,i) {
  const s = line.stops[i];
  if (line.mode !== MODE_TRAM) return { x:s.x, z:s.z, stand:standInfo([s.x,s.z])?.[0] };
  const p = ctx.cityLife.tramWait?.plat?.get(s.wk);
  if (p?.site && point(p)) return { x:p.x, z:p.z };
  if ((s.k & 2) && Number.isFinite(s.px) && Number.isFinite(s.pz) &&
      Math.hypot(s.x-s.px,s.z-s.pz) < 12) return { x:s.px, z:s.pz };
  if (Number.isFinite(p?.hd)) return { x:s.x-Math.cos(p.hd)*2.4, z:s.z+Math.sin(p.hd)*2.4 };
  return { x:s.x, z:s.z };
}

export function resolveCall(ctx,id) {
  if (typeof id !== 'string' || id.length > 100) return null;
  const [type,raw,index] = id.split(':'), i = Number(index);
  if (!Number.isSafeInteger(i) || i < 0) return null;
  const key = type + ':' + raw;
  for (const line of lines(ctx)) {
    if (lineKey(line) !== key || !valid(line.stops[i]) || stopId(line,i) !== id) continue;
    return { line, i, name:stopName(line,i), ...platform(ctx,line,i) };
  }
  return null;
}

// Shared with travel/journey.js. Never take coordinates from a stored favourite
// or an earlier phone screen. Travel checks the actual walking surface on arrival.
export function transitDestination(ctx,id) {
  const region = ctx.regionId?.();
  if (!region || ctx.signal?.aborted) return null;
  const call = resolveCall(ctx,id);
  if (!call || !canExit(call.line,call.i)) return null;
  const { name, x, z } = call;
  return { kind:'transit', id, name, x, z, region };
}

const fold = text => String(text ?? '').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();

// Retain one boarding point for each direction. Searching a destination
// also preselects the stop, while keeping the boarding place in view.
export function connections(ctx,query = '') {
  const pos = ctx.player.pos, search = fold(query.trim()), results = [];
  for (const line of lines(ctx)) {
    const byName = !search || fold(line.ref).includes(search) || fold(modeName(line)).includes(search);
    let at = -1, match = -1, best = Infinity;
    for (let i=0; i<line.stops.length; i++) {
      const s = line.stops[i];
      if (!valid(s)) continue;
      if (!byName && match < 0 && fold(stopName(line,i)).includes(search)) match = i;
      if (!canBoard(line,i)) continue;
      const d = (s.x-pos.x)**2 + (s.z-pos.z)**2;
      if (d < best) { at = i; best = d; }
    }
    if (at < 0 || (!byName && match < 0)) continue;
    const dest = match < 0 ? nextExit(line,at) : match;
    if (dest < 0) continue;
    const from = platform(ctx,line,at);
    results.push({ line, at, dest, d:distance(pos,from), stand:from.stand });
  }
  return results.sort((a,b) => a.d-b.d || lineKey(a.line).localeCompare(lineKey(b.line)));
}
