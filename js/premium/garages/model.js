import { PRICE } from '../../prices.js';

const allowed = new Set([...Object.keys(PRICE.showroom), ...PRICE.cars.map(car => car.kind)]);
const cap = 10;
const uint = (value, max) => Number.isInteger(value) && value >= 0 && value <= max;
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export function atDoor(ctx, home, reach = 5) {
  const { player, world } = ctx;
  if (!home || home.region !== ctx.regionId() || !(distance(player.pos, home) <= reach)) return false;
  const model = world.interiors?.models?.get(home.buildingId);
  if (model?.damaged || world.interiors?.modelAt?.(player.pos.x, player.pos.z)) return false;
  const y = home.y ?? model?.plan?.floors?.[0]?.y ?? world.surfaceY?.(home.x, home.z)?.y;
  return Number.isFinite(y) && Math.abs(y - player.y) < 1.8;
}

export function available(ctx) {
  const { game, player: p } = ctx;
  return ctx.graphicsApi === 'webgpu' && game.mode === 'play' && !ctx.signal.aborted && !!ctx.profileKey() && !ctx.isBusy() &&
    !p.transitRide && !ctx.hunting?.handsBusy && !ctx.waterPlay?.active &&
    !game.car && !game.heli && !game.jet && !ctx.trains?.riding && !ctx.vitals?.down() &&
    !ctx.wanted?.stars() && p.grounded && p.held == null && !p.ragdoll && !p.inCar && !p.bike &&
    !p.vault && !p.doorAnim && !p.exiting && !p.boarding && !p.cover && !ctx.theftActivity?.busy;
}

function displayable(c) {
  return c && allowed.has(c.kind) && uint(c.color, 0xffffff) && uint(c.look ?? 0, 255);
}

// IDs stay local. The active flag is advisory only, never a second bay.
export function fleetRows(fleet) {
  const active = fleet.activeCarId(), seen = new Set(), rows = [];
  for (const car of fleet.listCars()) {
    if (!displayable(car) || !car.id || car.archived || seen.has(car.id) ||
        (car.active && car.id !== active)) continue;
    seen.add(car.id);
    rows.push({ ...car, active: car.id === active });
    if (rows.length === cap) break;
  }
  return rows;
}

// Strict projection in both directions. No fleet IDs, parking or profile data,
// financial information, player names, or keys from arbitrary remote objects.
function visual(car, appearance) {
  const { plate, paint, rims, wrap, tint, seat } = appearance;
  return {
    kind: car.kind, color: car.color, look: car.look ?? 0,
    brokenLamps: (car.brokenLamps | 0) & 31, flatTyres: (car.flatTyres | 0) & 15,
    appearance: { plate, paint, rims, wrap, tint, seat },
  };
}

export function publicCars(rows, normalize) {
  const snapshot = { v: 1, cars: rows.map(car => visual(car, normalize(car.appearance))) };
  return new TextEncoder().encode(JSON.stringify(snapshot)).length <= 10240 ? snapshot : null;
}

export function guestRows(raw, normalize) {
  if (raw?.v !== 1 || !Array.isArray(raw.cars) || raw.cars.length > cap) return null;
  const rows = [];
  for (const car of raw.cars) {
    if (!displayable(car) || !uint(car.brokenLamps ?? 0, 31) || !uint(car.flatTyres ?? 0, 15)) return null;
    rows.push(visual(car, normalize(car.appearance)));
  }
  return rows;
}

// Recheck the live host and the precise car the player saw, including after
// loading. Only fleet may change ownership or replace a real parked vehicle.
export async function selectDisplayed(session, row) {
  if (session.guest || !row?.id || !session.authorized() || session.pending) return false;
  const { fleet } = session;
  const current = fleetRows(fleet).find(car => car.id === row.id);
  if (!current || current.active || current.kind !== row.kind || current.color !== row.color ||
      current.look !== row.look || !session.near(row)) return false;
  session.pending = true;
  try {
    return await fleet.selectCar(current.id) === true && fleet.activeCarId() === current.id;
  } finally { session.pending = false; }
}
