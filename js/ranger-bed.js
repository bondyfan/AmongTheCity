// Double Cab EcoBlue, metres in the car frame (+Z aft). The floor is
// 1544 x 1584 mm, narrowing to 1224 between the two wheel tubs.
export const RANGER_BED = Object.freeze({
  front: 1.055, back: 2.599, floor: .824, top: 1.353, halfWidth: .792,
});
export const RANGER_TUB_HALF_GAP = .612;
export const RANGER_GATE_END = RANGER_BED.back + RANGER_BED.top - RANGER_BED.floor;
// Pairs of rings on the inside of the tubs and behind them.
export const RANGER_HOOKS = [
  { x: RANGER_TUB_HALF_GAP-.026, y: RANGER_BED.floor+.139, z: 1.49 },
  { x: RANGER_BED.halfWidth-.03, y: RANGER_BED.floor+.121, z: 2.192 },
];

// The pivot sits on the inboard edge of the sill. Positive X rotation
// lowers the panel outwards until the liner is level with the load floor.
export function setRangerTailgate(car, k) {
  const pivot = car?.mesh?.userData?.rangerTailgate;
  if (!pivot) return;
  const t = Math.max(0, Math.min(1, k));
  pivot.rotation.x = Math.PI * .5 * t * t * (3 - 2 * t);
}
