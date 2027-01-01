import { colorFamily } from '../carlook.js';

const models = new Set([
  'bmw', 'mercedes', 'octavia', 'octaviaCombi', 'fabia', 'golf4', 'picasso', 'tesla', 'roadster',
  'van', 'truck', 'semi', 'bus', 'trolleybus', 'miniHatch', 'compactSUV', 'short4x4',
]);

// Patrols share the same model, paint and sometimes even the same plate
// with civilian cars. The ambulance keeps its service after the crew leaves.
const patrol = { clip:'patrolOctavia', name:'policejní Škoda Octavia', stolen:'stolenPatrol' };
const otherPatrol = { clip:'patrolCar', name:'policejní vůz' };
const ambulance = { clip:'ambulance', name:'sanitka záchranné služby', stolen:'stolenAmbulance' };
const tactical = { clip:'tactical', name:'vůz zásahové jednotky' };

export function serviceVehicle(car) {
  if (car.armourKind === 'tactical') return tactical;
  if (car.armourKind === 'army') return { clip:'army', name:'vojenský transportér' };
  if (car.armourKind === 'tank') return { clip:'tank', name:'tank' };
  if (car.service === 'ambulance') return ambulance;
  if (car.service === 'funeral') return { clip:'funeral', name:'vůz pohřební služby' };
  if (car.police) return car.kind === 'octavia' || car.kind === 'octaviaCombi' ? patrol : otherPatrol;
  return null;
}

export function theftDescription(vehicle) {
  return vehicle.stolen ? [[vehicle.stolen, 0]] : [['theft', 0], [vehicle.clip, 120]];
}

// Use the fleet's own names first. Resolve the mixed 'bright' pool, island
// vehicles and custom paint from the actual sRGB body colour.
export function paintName(hex) {
  if (!Number.isInteger(hex) || hex < 0 || hex > 0xffffff) return null;
  const family = colorFamily(hex);
  if (family !== 'other' && family !== 'bright') return family;
  const r = hex >> 16, g = (hex >> 8) & 255, b = hex & 255;
  const max = Math.max(r,g,b), range = max - Math.min(r,g,b);
  if (max < 43) return 'black';
  if (range / max < .15 || range < 18)
    return max >= 216 ? 'white' : max >= 161 ? 'silver' : 'grey';
  const hue = 60 * ((6 + (max === r ? (g-b)/range : max === g ? 2+(b-r)/range : 4+(r-g)/range)) % 6);
  if (hue < 12 || hue >= 346) return 'red';
  if (hue < 55 && max < 145) return 'brown';
  if (hue < 42) return 'orange';
  if (hue < 69) return 'yellow';
  if (hue < 163) return 'green';
  if (hue < 189) return 'teal';
  if (hue < 256) return 'blue';
  return hue < 308 ? 'purple' : 'pink';
}

// A transmission is [clip id, pause before this clip in ms]. Only speak the
// two formats drawn by vehicles.js. Never guess a digit, use a player's
// custom label or substitute the last vehicle's number.
export function registration(text) {
  if (typeof text !== 'string' || !/^(?:5E[1-9] [0-9]{4}|S [0-9]{4,5})$/.test(text))
    return [['noPlate', 85]];
  const [prefix, digits] = text.split(' ');
  const parts = [['plate', 65]];
  for (const c of prefix) parts.push([c, parts.length === 1 ? 80 : 5]);
  for (let i=0; i<digits.length; i++) {
    const last = i === digits.length - 1;
    const falling = last || (i > 0 && digits[i] === digits[i-1] && i !== digits.length - 2);
    parts.push([falling ? 'final' + digits[i] : digits[i], i === 0 ? 160 : i === digits.length-2 ? 85 : 5]);
  }
  return parts;
}

export function vehiclePlate(car) {
  // The replacement body hides the donor Octavia, including its number.
  return registration(car.armourKind ? null : car.mesh?.userData?.registration);
}

export function description(car, lead, island, plate = vehiclePlate(car)) {
  const service = serviceVehicle(car);
  if (service) return [[lead, 0], [service.clip, 100]].concat(plate);
  const model = island && car.kind === 'bus' ? 'islandBus' : models.has(car.kind) ? car.kind : 'noModel';
  const paint = paintName(car.color);
  const parts = [[lead, 0], [model, 100]];
  if (paint) parts.push([paint, 60]);
  return parts.concat(plate);
}
