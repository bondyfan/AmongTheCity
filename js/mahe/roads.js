// The island tiles share the mainland importer's class defaults. Replace
// those guesses before graph construction, leaving surveyed widths alone.
const defaults = { primary:9, secondary:8, tertiary:7, residential:5.5,
  unclassified:5.5, primary_link:5, secondary_link:5, tertiary_link:4.5 };
const widths = { primary:6.25, secondary:5.8, tertiary:5.45, residential:4.65,
  unclassified:4.8, primary_link:4, secondary_link:3.85, tertiary_link:3.65 };

export function islandWidth(r) {
  if (!r.d || defaults[r.t] !== r.w) return r.w;
  const lanes = r.ln || (r.lf && r.lb ? r.lf + r.lb : 0);
  if (r.rb) return lanes >= 2 ? 6.7 : 4.65;
  if (lanes >= 3) return Math.max(r.w, 2.95 * lanes);
  if (r.ow) return lanes === 2 || (!lanes && r.t === 'primary') ? 6.6 : 3.65;
  if (lanes === 1) return 3.7;
  if (r.n === 'Sans Souci Road') return 5.55;
  return widths[r.t];
}

// Three very short ways surround Lorloz. The straight north-south link
// in the data goes through the plinth. Retain the three junction nodes,
// bow the links around the monument and use the clockwise circulation.
export function clockRing(r) {
  if (!r.d || r.p.length !== 2) return;
  const [a,b] = r.p;
  const node = ([x,z]) => x === 256.8 && z === -99655 ? 'N'
    : x === 257 && z === -99646.8 ? 'S' : x === 251.4 && z === -99650.2 ? 'W' : '';
  const link = node(a) + node(b);
  if (link === 'NS') r.p = [a,[259.9,-99654.04],[261.4,-99652.7],[261.4,-99650.2],[259.8,-99647.7],b];
  else if (link === 'SW') r.p = [a,[254.4,-99647.2],[252.5,-99648.6],b];
  else if (link === 'WN') r.p = [a,[252.5,-99653.2],[254.5,-99654.6],b];
  else return;
  r._clockRing = true;
  r.rb = r.ow = r.ln = 1;
  r.w = 4.05;
  r.v = 20;
}

export function islandOffset(r, width = 1.8) {
  // A single lane on a one-way street is already centred. The ring
  // especially has no opposing lane to dodge.
  if (r.ow && (r.rb || (r.ln || 1) < 2 && r.w < 6)) return 0;
  const target = r.ln === 3 && !r.ow ? r.w / 3 : r.w * .25;
  return Math.max(0, Math.min(target, (r.w - width) / 2 - .23));
}

// Traffic already circulating takes priority. At an otherwise equal
// crossing use the vehicle on the right, independent of lane placement.
export function islandYield(mine, other, lateral) {
  return !!mine.rb !== !!other.rb ? !!other.rb : lateral > 0;
}
