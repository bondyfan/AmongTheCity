// Metres from the camera. The two budgets are local to the renderer, so a
// co-op room can keep its own traffic settings and simulation distances.
export const NAME_RANGES = [120, 400, 900, 2000];
export const TREE_RANGES = [28, 54, 96, 150, 220];
export const STREET_RANGES = [210, 270, 385, 480, 600];

export function rangeOptions(values) {
  return values.map((m, i) => [m, m + (i === values.length - 1 ? ' m (max.)' : ' m')]);
}

// Before these controls existed, only buildingR identified the tree budget
// of a saved custom profile. Use that hint once, never on a live change.
export function treeRange(s) {
  if (TREE_RANGES.includes(s?.treeDetailR)) return s.treeDetailR;
  const building = s?.buildingR ?? 160;
  return building <= 100 ? 28 : building >= 280 ? 96 : 54;
}

export function streetRange(s) {
  if (STREET_RANGES.includes(s?.streetDetailR)) return s.streetDetailR;
  const base = s?.preset === 'custom' ? s.customBase : s?.preset;
  return base === 'low' ? 210 : base === 'high' || base === 'ultra' ? 385 : 270;
}
