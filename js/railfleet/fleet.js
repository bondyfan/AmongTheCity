// Metres. Local x increases towards car 0. The origin is at mid-length,
// not necessarily over the midpoint of the bogies (notably 681 and 682).
// Reference formations and modelling compromises in REFERENCES.md.
const sets = {
  comfortjet: [
    ['Afmpz', 'cab', 27.1], ['Ampz', 'first'], ['BRmpz', 'bistro'], ['Bbmpz', 'family'],
    ...Array(4).fill(['Bmpz']), ['Bdmpz', 'bike'], ['384', 'loco', 18.98],
  ],
  railjet: [
    ['Afmpz 890', 'cab', 26.85], ['ARbmpz 892', 'bistro'],
    ...Array(4).fill(['Bmpz 891']), ['Bmpz 893', 'bike'], ['1216', 'loco', 19.58],
  ],
  pendolino: [
    ['681', 'cab', 27.9], ['081', 'first'], ['683', 'bistro'], ['084'],
    ['684'], ['082'], ['682', 'cab', 27.9],
  ],
  rychlik: [
    ['362', 'loco', 16.8], ['Bee 273'], ['Aee 145', 'first'], ['BDs 449', 'bike'],
    ['Bee 238'], ['Bpee 237'], ['Bpee 237'], ['Bee 273'],
  ],
  regiojet: [
    ['193', 'loco', 18.98], ['Bmz'], ['Bmpz'], ['ABmz', 'first'], ['Amz', 'first'], ['Amz', 'first'],
  ],
};

function car(family, [type, role = 'saloon', length], index, set) {
  const pend = family === 'pendolino', classic = family === 'rychlik' || family === 'regiojet';
  const passenger = role !== 'loco', cab = role === 'cab', end = index === 0 ? 1 : -1;
  const pitch = length ?? (pend ? 25.9 : classic ? 26.4 : family === 'railjet' ? 26.5 : 26.17);
  const mid = cab ? -end * (pend ? 1 : 0.45) : 0;
  const front = pitch / 2, back = -front;
  const bogie = passenger ? 9.5 : type === '362' ? 4.15 : type === '1216' ? 4.95 : 4.75;
  const width = passenger ? (pend ? 2.8 : classic ? 2.88 : 2.85) : 3.02;
  const wall = cab ? (pend ? 6.4 : 3.7) : 0.39;
  const cabF = !index || set[index - 1][1] === 'loco' ? front - wall : null;
  const cabB = index === set.length - 1 || set[index + 1][1] === 'loco' ? back + wall : null;
  const left = back + 1.99, right = front - 1.99;
  const doors = !passenger ? [] : cab ? [end > 0 ? left : right]
    : classic || pend || role === 'family' ? [left, right] : [right];
  const lo = !passenger ? 0 : cab && end < 0 ? cabB + 0.3 : back + 3.4;
  const hi = !passenger ? 0 : cab && end > 0 ? cabF - 0.3 : front - 3.4;
  const bays = [], seats = [], riders = [];
  if (passenger) {
    const n = Math.floor((hi - lo) / (role === 'first' || cab && !pend ? 2.46 : 2.32));
    const step = (hi - lo) / n;
    for (let i = 0; i < n; i++) {
      const centre = lo + step * (i + 0.5);
      const space = (role === 'bistro' && i < 3) || ((role === 'bike' || role === 'family') && i < 2);
      bays.push(Object.freeze({ centre, step, space }));
      if (space) continue;
      seats.push(centre + 0.84);
      if (i % 2 === 0) {
        const facing = i % 4 ? 1 : -1;
        riders.push(Object.freeze({ x: centre + facing * 0.84, y: -0.26,
          z: (i % 4 ? -1 : 1) * 1.07, yaw: facing * Math.PI / 2 }));
      }
    }
  }
  return Object.freeze({ family, index, count: set.length, type, role, passenger,
    pitch, front, back, mid, bogie, rise: 0.6, width, cabF, cabB, lo, hi,
    doors: Object.freeze(doors), seats: Object.freeze(seats),
    riders: Object.freeze(riders), bays: Object.freeze(bays) });
}
const catalog = new Map(Object.entries(sets).map(([family, set]) =>
  [family, Object.freeze(set.map((entry, i) => car(family, entry, i, set)))]));

export function consist(family) {
  return catalog.get(family) ?? [];
}
