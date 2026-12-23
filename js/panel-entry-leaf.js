// All offsets are relative to the existing moving leaf. The same transform
// drives both sides of each pull, the glass hit box and first-person reach.
const seal = 0x172423, aluminium = 0xc5c8c0;
const lacquer = {
  slab: [0x24584a, 0x305653, 0x1f5141, 0x3c5a50],
  tower: [0x365568, 0x354854, 0x29495e, 0x38596b],
  point: [0x793f2d, 0x733e34, 0x694234, 0x77382e],
  narrow: [0x465942, 0x455b53, 0x3c5445, 0x4e5e47],
};

export function entranceLeaf(piece, leaf, side, width, h, block, door) {
  const outer = !!door.entry;
  // The inner screen looks into the corridor. Only the outside leaf
  // samples the street field. Keep indoor glazing in the lobby glass batch.
  if (!outer) leaf.style = 'glass';
  const index = outer ? block.entrances.indexOf(door.entry) : 0;
  const variant = (block.seed + 11 * index) & 3;
  const frame = lacquer[block.type]?.[variant] ?? block.ink;
  const metal = (x, y, z, w, height, d, colour = frame) => piece(x, y, z, w, height, d, colour, 'entryMetal');
  const stile = outer ? .076 : .065, kick = outer ? .234 : .171;
  const clear = width - stile * 2;
  for (const s of [-1, 1]) {
    metal(s * (width - stile) / 2, h / 2, 0, stile, h, .096);
    piece(s * (clear / 2 - .006), h / 2, 0, .014, h - .11, .081, seal);
  }
  for (const [y, height] of [[h - .046, .092], [kick / 2, kick], [.855, .073]]) {
    metal(0, y, 0, clear + .001, height, .094);
    piece(0, y, 0, clear, height + .022, .081, seal);
  }
  const lock = -side * (width / 2 - .033);
  piece(-side * (width / 2 - .004), h / 2, 0, .008, h, .101, seal);
  for (const face of [-1, 1]) {
    metal(0, .036, .051 * face, width - .019, .025, .009, aluminium);
    const x = -side * (width / 2 - .116);
    const span = outer ? .52 + .034 * (variant % 3) : .444;
    for (const sign of [-1, 1]) {
      const y = 1.083 + sign * (span / 2 - .033);
      metal(lock, y, face * .059, .037, .059, .026, 0x808481);
      metal((lock + x) / 2, y, face * .076, Math.abs(x - lock) + .022, .026, .025, aluminium);
      metal(x, y, face * .094, .026, .027, .048, aluminium);
    }
    const pull = piece(x, 1.083, face * .123, .038, span, .038, 0xdbe0dc, 'entryPull');
    if (face > 0) leaf.grip = pull;
    else leaf.reverseGrip = pull;
    if (side > 0) {
      metal(lock, 1.057, face * .052, .037, .087, .016, aluminium);
      piece(lock, 1.056, face * .061, .006, .016, .004, seal);
    }
  }
  for (const y of [.223, h * .53, h - .226]) {
    piece(side * (width / 2 - .041), y, .056, .025, .112, .025, 0x979c96, 'entryPull');
  }
}
