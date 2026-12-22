import { CLS } from './cyclenet.js';

// Let a neighbourhood without a marked path originate trips on quiet streets.
// Keep the regular generation clock, traffic sensing, park-side checks, shared
// seeds, visibility and body budget. No rider is injected next to the player.
export function rideOrigins(net, roads) {
  const starts = net.add(roads);
  for (const r of roads) {
    if (r.t !== 'residential' && r.t !== 'living_street') continue;
    if (r.br || r.tun || !(r.w >= 5.2) || r.v > 40 || !r.n) continue;
    const w = net.ways.get(r);
    if (!w || w.cls !== CLS.STREET || w.len < 80 || w.streetOrigin) continue;
    if (!net.rideable(w, 1) && !net.rideable(w, -1)) continue;
    w.streetOrigin = true;
    starts.push(w);
  }
  return starts;
}

// Only use street starts in cells without a cycle path. Use one fifth of
// the weight, capped at one 110 m path per cell before time/density scaling.
export function pickOrigins(cell, compare, reference) {
  const paths = cell.ways.filter((w) => !w.streetOrigin);
  const ways = paths.length ? paths : cell.ways.slice();
  cell.sorted = ways.sort(compare);
  let length = 0;
  for (const w of ways) length += w.len;
  cell.len = paths.length ? length : Math.min(reference, length * 0.2);
}
