import { DOG_BREEDS } from '../../pedprops.js';
import { makeDog, stepDog } from '../../dogwalk.js';
import { gaitStep, plantPaws } from '../../dog-gait.js';
import { dogRig } from '../../dog-rig.js';
import { createDogVisuals } from '../../dog-visuals.js';
import { surfaceCell } from '../../roadlevels.js';
import { nearestSeg } from '../../roadsegments.js';

const radius = .32;
const maxDistance = 24;
const search = [.5, -.5, .25, -.25, 0, .75, -.75, 1];

// Use the walker's actual floor, including upstairs flats. A rejected probe
// only moves our scratch point, never the player or the object in its way.
function floor(ctx, x, z, y, placing = false) {
  const { world, waterPlay } = ctx;
  if (world.terrain?.ready?.(x, z) === false) return null;
  const level = world.supportY(x, z, y + .34);
  if (!Number.isFinite(level) || Math.abs(level - y) > .34 || waterPlay?.waters?.entry(x, z, level)) return null;
  if (placing && world.city?.chunkIndex) {
    const near = {};
    for (const r of surfaceCell(world.city, x, z)?.roads ?? []) {
      if (!r.d || !r.p) continue;
      nearestSeg(r, x, z, (r.w ?? 5) / 2 + radius, near);
      if (Number.isFinite(near.d) && Math.abs(world.surfaceY(x, z, level).y - level) < .6) return null;
    }
  }
  const probe = { x, z };
  const hit = world.collide(probe, radius, {
    interior: true, aboveY: level + .3, yLo: level + .1, yHi: level + .85,
  });
  return hit || probe.x !== x || probe.z !== z ? null : level;
}

function beside(ctx, inRoom) {
  const { pos, heading, y } = ctx.player;
  for (const offset of search) {
    const angle = heading - Math.PI * offset;
    const dx = -.95 * Math.sin(angle), dz = -.95 * Math.cos(angle);
    const x = pos.x + dx, z = pos.z + dz;
    const level = floor(ctx, x, z, y, true);
    if (level == null || (inRoom && !inRoom({ pos: { x, z }, y: level }))) continue;
    if (floor(ctx, pos.x + dx * .5, pos.z + dz * .5, y) != null)
      return { x, z, gy: level, side: offset < 0 ? -1 : 1 };
  }
  return null;
}

// A private draw batch of capacity one. No entry in Dogs.visible, combat,
// navigation, police, hunting, collision hulls or multiplayer registries.
export function createBody(ctx, pet, inRoom) {
  const spot = beside(ctx, inRoom);
  if (!spot) return null;
  const breed = DOG_BREEDS.find(b => b.key === pet.breed);
  const rig = dogRig(breed);
  const owner = { side: spot.side, h: ctx.player.heading, mode: 'walk' };
  const dog = Object.assign(makeDog(pet.tint, breed, { ...ctx.player.pos, ...owner }), spot);
  const visuals = createDogVisuals(ctx.scene, 1);
  visuals.mesh.name = 'domaci-pes';
  let stuck = 0, check = 0, lastMode;

  function draw(dt) {
    plantPaws(dog, rig);
    visuals.begin(dt);
    visuals.draw(dog, dog.gy, pet.tint);
    visuals.end();
  }

  function rest(dt, p) {
    dog.mode = 'stay';
    dog.v = 0;
    dog.sit = Math.min(1, dog.sit + dt * 3);
    dog.head += (.22 - dog.head) * Math.min(1, dt * 5);
    dog.inside = true;
    dog.watchX = p.pos.x;
    dog.watchZ = p.pos.z;
    gaitStep(dog, dt, 0);
  }

  function follow(dt, p, distance) {
    const { x, z, gy } = dog;
    // The existing gait enforces a short lead. Walk a virtual hand ahead on
    // longer recalls so even a distant waiting dog has to cover the distance.
    const catching = distance > breed.lead;
    if (catching) {
      const k = breed.lead * .9 / distance;
      owner.x = x + (p.pos.x - x) * k;
      owner.z = z + (p.pos.z - z) * k;
      owner.h = Math.atan2(x - p.pos.x, z - p.pos.z);
      owner.speed = Math.max(3, Math.abs(p.speed));
      dog.t = 1;
      dog.mode = 'heel';
    } else {
      owner.h = p.heading;
      owner.x = p.pos.x + Math.cos(owner.h) * owner.side * .28;
      owner.z = p.pos.z - Math.sin(owner.h) * owner.side * .28;
      owner.speed = Math.abs(p.speed);
    }
    owner.hx = owner.x;
    owner.hz = owner.z;
    dog.inside = false;
    stepDog(dog, owner, dt);
    const dx = dog.x - x, dz = dog.z - z;
    const steps = Math.ceil(Math.hypot(dx, dz) / .32);
    if (!(steps <= 4)) return false;
    for (let i = 1; i <= steps; i++) {
      const level = floor(ctx, x + dx * i / steps, z + dz * i / steps, dog.gy);
      if (level == null) {
        dog.x = x;
        dog.z = z;
        dog.gy = gy;
        dog.v = 0;
        if (!stuck) owner.side *= -1;
        stuck += dt;
        return stuck < 1.6;
      }
      dog.gy = level;
    }
    if (steps) stuck = 0;
    return true;
  }

  function step(dt, mode) {
    const p = ctx.player;
    const distance = Math.hypot(p.pos.x - dog.x, p.pos.z - dog.z);
    if (distance > maxDistance || Math.abs(p.y - dog.gy) > 2.6) return false;
    // Even a waiting spot can become occupied or lose its supporting floor.
    check -= dt;
    if (check <= 0 || mode !== lastMode) {
      lastMode = mode;
      check = .45;
      const level = floor(ctx, dog.x, dog.z, dog.gy, mode === 'wait');
      if (level == null) return false;
      dog.gy = level;
    }
    if (mode === 'follow') {
      if (!follow(dt, p, distance)) return false;
    } else rest(dt, p);
    draw(dt);
    return true;
  }

  return {
    step,
    isInside: test => test({ pos: dog, y: dog.gy }),
    dispose: visuals.dispose,
  };
}
