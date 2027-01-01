// Use the speedometer's ground speed even when the Mazda is sliding.
// The police offence table is separate from Kuba's advice.
export const speedKmh = car => (car.vGround ?? Math.abs(car.speed)) * 3.6;
export const warningSpeed = limit => limit > 0 ? 2 * limit - 10 : Infinity;

// Share the rotation across retries and both rides, without changing saves.
// Prefer the most specific unused line, then the least recently heard
// one that still fits. Preloading a likely take never counts as hearing it.
const recent = [];
export function peekSpeedLine(limit, convoy) {
  const choices = [];
  if (convoy?.tail) choices.push('speedTail');
  if (convoy?.ahead) choices.push('speedAhead');
  if (limit === 50) choices.push('speedFifty');
  if (limit === 90) choices.push('speedNinety');
  choices.push(convoy ? 'speedMazda' : 'speedMeet', 'speedRace', 'speedTime', convoy ? 'wait' : 'speed');
  return choices.reduce((a,b) => recent.indexOf(a) <= recent.indexOf(b) ? a : b);
}

export function speedLine(limit, convoy) {
  const id = peekSpeedLine(limit,convoy);
  const index = recent.indexOf(id);
  if (index >= 0) recent.splice(index,1);
  recent.push(id);
  return id;
}
