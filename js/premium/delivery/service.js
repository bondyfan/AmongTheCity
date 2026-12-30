import { carProblem, carSpot, moveCar } from './parking.js';
import { aircraftSpot, createHangar, nearestAirport, TYPES } from './hangar.js';
import { unavailable } from './safety.js';

const fail = message => ({ ok:false, message });

export function createDelivery(ctx, { access, fleet, currentRoom }) {
  const profile = ctx.profileKey(), placement = ctx.placement;
  const hangar = createHangar(ctx, profile, placement.ctx);
  const current = () => !ctx.signal.aborted && profile === ctx.profileKey() && ctx.placement === placement;
  const blocked = () => unavailable(ctx, profile, placement, currentRoom());
  let live = false, checkIn = 0, expiresAt = 0, last;

  function request(kind, expectedId) {
    const reason = blocked();
    if (reason) return fail(reason);
    const car = kind === 'car';
    const field = nearestAirport(ctx);
    if (!car && (!Object.hasOwn(TYPES,kind) || !field || field.code !== expectedId))
      return fail('Vyber výdejní místo na českém letišti.');
    if (ctx.career.debug?.garage?.current?.() === false)
      return fail('Uložená hra se změnila. Načti ji znovu.');
    const check = () => car ? carProblem(ctx,fleet,expectedId) : hangar.problem(kind,field);
    const problem = check();
    if (problem) return fail(problem);
    if (!access.premiumStatus().ready) return fail('Premium teď nelze ověřit.');
    if (!access.hasPremium()) return { ...fail('Pro tuto možnost potřebuješ Premium.'), locked:true };

    const original = car ? fleet.activeCar() : null;
    if (car && last?.id === expectedId && last.x === original.x && last.z === original.z &&
        Math.hypot(last.fromX - ctx.player.pos.x, last.fromZ - ctx.player.pos.z) < 5)
      return fail('Auto už čeká na místě. Najdeš ho na mapě.');
    const spot = car ? carSpot(ctx,original) : aircraftSpot(ctx,kind,field);
    if (!spot) return fail(car
      ? 'Nenašli jsme volné místo. Zkus jinou ulici nebo parkoviště.'
      : 'Plocha není volná. Ustup k výdejnímu místu nebo zkus druhé letiště.');
    const changed = blocked() || check();
    if (changed) return fail(changed);
    if (!access.hasPremium() || (car && fleet.activeCar() !== original))
      return fail('Volba už není aktuální. Zkus to znovu.');
    if (car) {
      moveCar(original,spot);
      last = { id:expectedId, x:spot.x, z:spot.z, fromX:ctx.player.pos.x, fromZ:ctx.player.pos.z };
      return { ok:true, vehicle:original };
    }
    const vehicle = hangar.pickup(kind,field,spot);
    if (!vehicle) return fail('Stroj nelze uložit. Zkontroluj místo v úložišti.');
    expiresAt = access.premiumStatus().expiresAt;
    live = true;
    return { ok:true, vehicle };
  }

  // Only watch a checked-out machine. Suspended tabs can skip the expiry
  // notification, so also read the current status while waiting for landing.
  function step(dt) {
    if (!live || (checkIn -= dt) > 0) return;
    checkIn = 1;
    const status = access.premiumStatus();
    if (ctx.profileKey() === profile && !currentRoom() && !ctx.net) {
      if (status.active) { expiresAt = status.expiresAt; return; }
      if (!status.ready && expiresAt && Date.now() < expiresAt) return;
    }
    live = !hangar.storeParked();
  }

  return {
    request, blocked, step,
    car: () => current() ? fleet.activeCar() : null,
    status: access.premiumStatus,
    aircraft: kind => current() ? hangar.status(kind) : null,
    dispose() { hangar.storeParked(); },
  };
}
