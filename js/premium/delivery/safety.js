export const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

// All checks run again on the click. The city keeps moving while the phone is open.
export function unavailable(ctx, profile, placement, room) {
  const { player, game, career, wanted } = ctx;
  const live = placement?.ctx;
  if (!profile || ctx.signal.aborted || ctx.profileKey() !== profile ||
      ctx.graphicsApi !== 'webgpu' || !live || ctx.placement !== placement ||
      live.world !== ctx.world || live.game !== game || live.player !== player ||
      live.vehicles !== ctx.vehicles || live.parked !== ctx.parked ||
      !career.welcomeReady()) return 'Počkej na načtení hry.';
  if (ctx.net || room || live.net || live.roomCars || career.multiplayerKey() ||
      career.debug?.garage?.solo === false)
    return 'Přistavení funguje jen ve hře pro jednoho.';
  if (wanted.stars() || wanted.searching()) return 'Nejdřív setřes policii.';
  if (ctx.isBusy() || ctx.missionActive?.() || ctx.inInterior?.() || ctx.vitals.down() || game.mode !== 'play' ||
      placement.view || placement.pending || ctx.theftActivity?.busy)
    return 'Přistavení je dostupné až po skončení akce.';
  if (game.car || game.jet || game.heli || player.inCar || player.bike ||
      player.boarding || player.exiting || player.doorAnim || player.ragdoll ||
      player.held != null || player.huntLoad || ctx.hunting?.handsBusy || player.vault || player.swimming ||
      player.transitRide || ctx.trains?.riding || ctx.waterPlay?.active || !player.grounded ||
      ![player.pos?.x, player.pos?.z, player.y].every(Number.isFinite))
    return 'Přistavení vyřídíš pěšky na zemi.';
  return '';
}

export function occupied(ctx, v) {
  const { player, game } = ctx;
  return player.inCar === v || player.boarding?.veh === v || player.exiting?.veh === v ||
    player.doorAnim?.veh === v || game.car === v || game.heli === v || game.jet === v || v.seats?.some(Boolean) ||
    v.rightSeat || v.driverExit || v.driver || v.passengers?.some?.(Boolean);
}

export function stationary(v) {
  // Match the parked state in driverless.js. A coasting vehicle can also be
  // in the parked list while its driver is already out.
  return !v.air && !v.airborne && !v._pivot && !v._parkKick && !v.remoteCoast &&
    !v.sinking && !v.rotorSpeed && !v.gone &&
    [v.speed, v._lat, v.yaw, v.vx, v.vy, v.vz].every(n => n == null || Math.abs(n) < .001);
}
