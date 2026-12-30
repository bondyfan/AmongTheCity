const radians = Math.PI / 180;
export const clamp = (x, min, max) => Math.max(min, Math.min(max, x));

export function cameraBlock(ctx) {
  if (ctx.net || ctx.career?.multiplayerKey?.()) return 'Kamera je jen pro jednoho hráče. Album můžeš používat i tady.';
  if (ctx.graphicsApi !== 'webgpu' || !ctx.gpuCanvas?.isConnected) return 'Kamera vyžaduje aktivní WebGPU.';
  const { player: p, game } = ctx;
  if (!p || ctx.signal?.aborted || !ctx.profileKey() || game.mode !== 'play' || ctx.isBusy({ except: 'studio' }) ||
      ctx.worldMap?.open || ctx.placement?.view || ctx.trains?.riding || ctx.waterPlay?.active ||
      game.heli || game.jet || p.ragdoll || p.boarding || p.exiting || p.doorAnim || p.held != null ||
      p.vault || p.cover || p.bike || p.transitRide || p.aimLock || ctx.footCombat?.armed ||
      ctx.inInterior?.() || ctx.hunting?.held ||
      !Number.isFinite(p.pos?.x + p.pos?.z + p.y + p.heading))
    return 'Kameru otevři v klidné chvíli ve volné hře.';
  if (p.inCar || game.car) {
    if (p.inCar !== game.car || !(Math.abs(game.car.speed) < .15))
      return 'Nejdřív zaparkuj, nebo vystup.';
  } else if (!p.grounded || Math.abs(p.speed) > .3 || !p.mesh?.visible ||
      (p.mesh.layers && !p.mesh.layers.test(ctx.camera.layers))) {
    return 'Zastav se a přepni na pohled ze třetí osoby.';
  }
  return '';
}

export function defaults(car) {
  return { yaw: car ? 38 : 15, distance: car ? 6.5 : 3.2, height: car ? 1.4 : 1.5,
    target: car ? .7 : 1, fov: 42, roll: 0 };
}

// Interpolate the requested arc, including an intentional complete revolution.
export function interpolate(start, end, ratio) {
  const t = clamp(ratio, 0, 1);
  const k = t * t * (3 - 2 * t);
  const out = {};
  for (const key of Object.keys(start)) out[key] = start[key] + k * (end[key] - start[key]);
  return out;
}

const poses = [['wave', 'Pozdrav'], ['talk', 'Rozhovor'], ['fightJab', 'Boxerský postoj'], ['fidget', 'Rozhlédnutí']];
export function poseChoices(player) {
  const choices = [['', 'Přirozeně']];
  if (!player.inCar && player._cit?.state && player._cit.act) {
    for (const [role, label] of poses) {
      if (player._cit.actDur?.(role) > 0) choices.push([role, label]);
    }
  }
  return choices;
}

export function createDirector(ctx) {
  const camera = ctx.camera.clone(false);
  const target = camera.position.clone(), offset = target.clone();
  const lastTarget = target.clone(), lastOffset = offset.clone();
  let expires = 0, reach, damage;
  const action = {};
  const car = ctx.game.car;
  return (frame, lens, role, phase) => {
    const p = ctx.player, cit = p._cit;
    const heading = car?.heading ?? p.heading;
    const angle = heading + radians * lens.yaw;
    target.set(p.pos.x, p.y + lens.target, p.pos.z);
    const distance = Math.max(car ? 3.5 : .85, lens.distance);
    offset.set(-Math.sin(angle) * distance, lens.height - lens.target, -Math.cos(angle) * distance);
    // At a fixed angle the ray rarely changes. Avoid scanning the nearby
    // interiors continuously when the user is just choosing a filter.
    const now = performance.now(), interiors = ctx.world.interiors;
    if (now >= expires || damage !== interiors?.damageVersion ||
        !target.equals(lastTarget) || !offset.equals(lastOffset)) {
      lastTarget.copy(target);
      lastOffset.copy(offset);
      const length = offset.length();
      const wall = interiors?.traceImpact?.(target, offset.normalize(), length + .2);
      reach = wall ? clamp(wall.distance - .18, .18, length) / length : 1;
      damage = interiors?.damageVersion;
      expires = now + 250;
    }
    camera.position.copy(target).addScaledVector(lastOffset, reach);
    const ground = ctx.world.terrain?.heightAt?.(camera.position.x, camera.position.z);
    if (Number.isFinite(ground) && ground < p.y + .5)
      camera.position.y = Math.max(camera.position.y, ground + .14);
    camera.lookAt(target);
    camera.rotateZ(lens.roll * radians);
    camera.fov = lens.fov;
    camera.near = .06;
    camera.far = frame.camera.far;
    camera.zoom = 1;
    camera.aspect = frame.camera.aspect;
    camera.updateProjectionMatrix();

    // HG resolves this one-off clip inside its render pass. Never replace a
    // gameplay action or keep a pose in the next simulation or network tick.
    const state = !car && role && cit?.state;
    const prev = state?.act, on = state?.actOn;
    const restore = () => {
      if (state && state.act === action) {
        state.act = prev;
        state.actOn = on;
      }
    };
    if (state) {
      const duration = cit.actDur(role);
      if (duration > 0) {
        state.act = action;
        try { cit.act(role, duration * phase, 1, 'full', .04, false); }
        catch (error) { restore(); throw error; }
      }
    }
    return { frame: { ...frame, camera, blur: 0 }, restore };
  };
}
