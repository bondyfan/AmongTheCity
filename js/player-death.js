// The skinned body already knows how to fall from the last displayed pose.
// Keep the anchor at the pelvis for streaming, the camera and local rescue.
export function collapse(player, world, vehicle) {
  const c = player._cit, mesh = player.mesh, h = player.heading;
  const previous = player.ragdoll;
  const landed = previous?.phase === 'lie';
  const s = Math.sin(h), b = Math.cos(h);
  const speed = vehicle ? Math.max(-3, Math.min(3, vehicle.speed || 0)) : Math.min(5, player.speed);
  const velocity = {
    x: speed * (vehicle ? -s : player._dirX),
    y: player.vy,
    z: speed * (vehicle ? -b : player._dirZ),
  };
  // setInCar(null) places the feet on the right of the hull. Let the
  // shoulders go away from that door. On foot the stride carries through.
  const vx = vehicle ? b : .4*b - s;
  const vz = vehicle ? -s : -.4*s - b;
  const { x, z } = player.pos;
  const support = world.supportY(x, z, player.y + .32);
  const floor = Number.isFinite(support) ? support : player.y;
  const ground = (px,pz) => {
    const height = world.supportY(px,pz,floor + .4 + .32*Math.hypot(px-x,pz-z));
    return Number.isFinite(height) ? height : floor;
  };
  // The joint solver rejects a different storey. Keep contacts in its
  // local band and carry the rest of a long incline at the pelvis.
  const band = y => Math.max(floor-.4, Math.min(floor+.4, y));
  const footing = { heightAt: (px,pz) => band(ground(px,pz)) };
  if (!previous) mesh.position.set(x, player.y, z);
  const solve = c.beginFall?.(landed ? {} : {vx:1.55*vx, vz:1.55*vz},
    {footing, interiors:world.interiors, stores:world.stores}, floor, velocity);
  if (!solve) {
    if (landed) return;
    // Procedural avatars without a skin still have the ejection integrator.
    player.ragdoll = null;
    player.tumble(velocity.x + vx, velocity.z + vz, velocity.y);
    player.ragdoll.bounced = true;
    player.ragdoll.ap = -4.25;
    player.ragdoll.ar = 0;
    player.ragdoll.fatal = player.ragdoll.stay = true;
    return;
  }
  const state = player.ragdoll = Object.assign(previous ?? {}, {
    fatal:true, stay:true, phase:'fall', gy:floor,
    stepFall(dt) {
      if (state.phase === 'lie') return;
      const done = solve(dt);
      const p = mesh.position;
      const y = ground(p.x,p.z);
      p.y += y - band(y);
      player.pos.x = p.x;
      player.pos.z = p.z;
      state.gy = player.y = y;
      if (done) state.phase = 'lie';
    },
  });
  player.speed = player.vy = 0;
  player.grounded = true;
}
