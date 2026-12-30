import { catalog } from '../../characters/cast.js';
import { decodeLook, encodeLook, validLook } from '../../characters/appearance.js';
import { LOAN_CAR } from '../../freecar.js';
import { unlock } from '../../carlocks.js';
import { levelOf, tankOf } from '../../fuel.js';
import { restoreParts } from '../../shot-car.js';

// Use the same actor for both visits. Don't enter the creator or commit
// this costume to either of the player's appearance slots.
export function fatherLook(presentLook) {
  const current = decodeLook(presentLook)?.body;
  const men = catalog().filter(a => a.kind === 'adult' && a.sex === 'm' && a.id !== current);
  for (const id of ['hg_radim', 'hg_petr', ...men.map(a => a.id)]) {
    if (!men.some(a => a.id === id)) continue;
    const code = validLook(encodeLook({ body:id }));
    if (code) return code;
  }
  return '';
}

export function restoreLoan(loan, saved) {
  if (saved === null) return true; // bought or parked in the fleet
  if (!saved || ![saved.x, saved.z, saved.heading, saved.fuel].every(Number.isFinite) ||
      Math.abs(saved.x) > 200000 || Math.abs(saved.z) > 200000) return false;
  const car = loan.vehicles.add(LOAN_CAR.kind, saved.x, saved.z, saved.heading, LOAN_CAR.color,
    Number.isInteger(saved.look) ? saved.look & 255 : undefined);
  if (!car) return false;
  car.parkOrigin = 'loan';
  if (Number.isFinite(saved.y)) { car.y = saved.y; car._grounded = false; }
  unlock(car);
  levelOf(car);
  car._fuel = Math.max(0, Math.min(tankOf(car.kind), saved.fuel));
  restoreParts(car, saved);
  if (Number.isFinite(saved.damage)) car.damage = Math.max(0, Math.min(1.2, saved.damage));
  loan.parked.push(car);
  loan.car = car;
  return true;
}
