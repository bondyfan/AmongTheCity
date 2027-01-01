// Extrapolate just the visible transforms. Running even a tiny physics
// step here can settle a bet, hit a pedestrian or trigger an arrest.
// Undo each offset before simulation, streaming or a transfer touches it.
export function driftingStreet({vehicles,player,peds}) {
  const poses = [];
  function track(actor) {
    const pos = actor.mesh?.position;
    if (!pos || !actor.mesh.visible || !actor.speed || !Number.isFinite(actor.heading) ||
        Math.hypot(pos.x-player.pos.x,pos.z-player.pos.z)>130) return;
    const h = actor.heading, speed = Math.max(-28,Math.min(28,actor.speed));
    poses.push({pos,vx:-Math.sin(h)*speed,vz:-Math.cos(h)*speed});
  }
  for (const car of vehicles?.cars ?? []) track(car);
  for (const person of peds?.peds ?? []) track(person);
  if (!player.inCar && !player.ragdoll) track(player);
  let applied = false;
  return {
    restore() {
      if (!applied) return;
      for (const p of poses) { p.pos.x = p.x; p.pos.z = p.z; }
      applied = false;
    },
    show(dt) {
      for (const p of poses) {
        p.x = p.pos.x;
        p.z = p.pos.z;
        p.pos.x += p.vx*dt;
        p.pos.z += p.vz*dt;
      }
      applied = true;
    },
  };
}
