// Use the speedometer's ground speed even when the Mazda is sliding.
// The police offence table is separate from Kuba's advice.
export const speedKmh = car => (car.vGround ?? Math.abs(car.speed)) * 3.6;
export const warningSpeed = limit => limit > 0 ? 2 * limit - 10 : Infinity;
