// Additional departures use the town timetable, including its trip keys,
// driver AI and ownership. The ordinary slot cap never exceeds this base.
export const CENTRE_BASE = 64;
const civic = /(?:náměstí|nám\.|nábřeží|třída|bulvár|square|boulevard|avenue)/iu;

// Feed a long through street from its entrance. Counting every
// segment as a source would multiply the flow at each OSM split.
function frontage(e) {
  const name = e.road.n;
  if (!name || e.road.w < 7 || e.mw || e.a.deg <= 1 || e.b.deg <= 1 || e.cul) return 0;
  const square = e.road.ow && civic.test(name);
  if (!square && e.road.w < 8) return 0;
  if (e.a.inn.some(i => i !== e.twin && i.road.n === name)) return 0;
  const seen = new Set();
  let length = 0;
  while (e && !seen.has(e) && length < 640 && seen.size < 48) {
    length += e.len;
    seen.add(e);
    let next;
    for (const o of e.b.out) {
      if (o === e.twin || o.road.n !== name || o.mw) continue;
      if (next) { next = null; break; }
      next = o;
    }
    e = next;
  }
  // Prefer the entrance to a boulevard or square if two streets share
  // a cell. On ordinary two-way streets insist on a longer through route.
  return square && length > 220 ? 640 + length : length;
}

export function centreEntry(edges) {
  let best = 520, entry = null;
  for (const edge of edges) {
    const length = frontage(edge);
    if (length > best) { best = length; entry = edge; }
  }
  return entry;
}

export function centreDepartures(density, urban, entry) {
  // At peak a car about every two seconds over a 150 s generation.
  const rate = entry.road.ow && civic.test(entry.road.n) ? 76 : 14;
  return Math.round(Math.min(72, rate * Math.min(1.5, density)) * Math.max(0, (urban - .4) / .6));
}
