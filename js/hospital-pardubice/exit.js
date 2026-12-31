import { CHUNK, HOSPITALS, INTERIOR, WALK } from '../config.js';
import { region } from '../regions.js';
import { HospitalLoad } from './preload.js';
import { HOSPITAL_EXIT } from './site.js';
import { nx, nz, pitch, point, rowDepth, rows } from './plan.js';
import { enterEyes, facingEntrance, orbit, returnCamera, returnDuration } from './return-camera.js';

const pace = 1.74; // metres per second between the first and last steps
const ramp = .38;
const ease = t => t * t * (3 - 2 * t);
const mix = (a, b, t) => a + (b - a) * t;
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const moving = input => Math.hypot(input.moveX, input.moveZ) > .25;

// The canopy over the open doors has no interior camera collider. Keep the
// ordinary walking camera under the lintel after handover and on a skip too.
// Only adjust the rendered eye, leaving zoom, pitch and follow state intact.
export function underHospitalCanopy(eye, player) {
  const { door } = HOSPITAL_EXIT;
  const dx = eye.x - door.x, dz = eye.z - door.z;
  if (Math.abs(dx) > 10 || Math.abs(dz) > 10) return;
  const side = Math.abs(dx * nz - dz * nx), depth = dx * nx + dz * nz;
  if (side > 7 || depth > 7) return;
  const feet = (player.pos.x - door.x) * nx + (player.pos.z - door.z) * nz;
  if (feet < 0 || feet > 15) return;
  const fade = ease(Math.min(1, (7 - Math.max(side, depth)) / 1.5));
  const limit = Math.min(.6, feet - 1.6);
  if (depth < limit) {
    const t = fade * (limit - depth) / (feet - depth);
    eye.x = mix(eye.x, player.pos.x, t);
    eye.z = mix(eye.z, player.pos.z, t);
  }
  eye.y = mix(eye.y, Math.min(eye.y, player.y + 2.64), fade);
}

// Integral of a trapezoidal speed profile. Player.update performs the actual
// walk, including ground contact, vehicle hulls, gait and the network pose.
function metres(t, duration, length) {
  if (t < ramp) return pace * t * t / (2 * ramp);
  if (t > duration - ramp) return length - pace * (duration - t) ** 2 / (2 * ramp);
  return pace * (t - ramp / 2);
}

function stand(player, world, point) {
  player.pos.x = point.x;
  player.pos.z = point.z;
  player.y = world.walkY(point.x, point.z);
  player.speed = player.vy = 0;
  player.grounded = true;
  player.jumped = false;
  player.landT = -1;
}

function clear(world, point) {
  const y = world.walkY(point.x, point.z);
  return Number.isFinite(y) && !world.collide({ ...point }, WALK.radius, {
    interior: true, aboveY: y + .3, yLo: y + INTERIOR.stepUp - .06, yHi: y + INTERIOR.headroom,
  });
}

// Only Pardubice has a modelled, walkable threshold. At other hospitals
// face out from the mapped facade, keeping the exact local revival point.
export function hospitalReturn(hospital, player, input, firstPerson = false) {
  if (hospital === HOSPITALS[0]) return exit(hospital, player, input, HOSPITAL_EXIT, true, firstPerson);
  let heading;
  if (hospital === HOSPITALS[1]) heading = Math.atan2(4.3,5.1);
  else if (region().hospitals?.includes(hospital)) {
    switch (region().id) {
      case 'mahe': heading = hospital === region().hospitals[0] ? Math.atan2(-14,-8) : Math.atan2(2,10); break;
      case 'be-liege': heading = Math.atan2(7.2,-5.3); break;
      default: return null;
    }
  } else return null;
  return exit(hospital,player,input,{outside:hospital,heading},true,firstPerson);
}

export function hospitalWalk(hospital, player, input, route = HOSPITAL_EXIT) {
  if (hospital !== HOSPITALS[0]) return null;
  return exit(hospital, player, input, route, false, false);
}

function exit(hospital, player, input, route, film, firstPerson) {
  if (player.inCar || player.ragdoll || player.held != null) return null;
  const { outside, door = outside } = route;
  const length = distance(door, outside);
  if (!Number.isFinite(length) || (route.door && length < pace * ramp)) return null;
  const heading = route.heading ?? Math.atan2(door.x - outside.x, door.z - outside.z);
  const walkTime = length ? length / pace + ramp : 0;
  const duration = film ? returnDuration(firstPerson) : walkTime;
  const cell = Math.floor(door.x / CHUNK) + ',' + Math.floor(door.z / CHUNK);
  const reduced = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const stick = { keys: new Set(), moveX: 0, moveZ: 0 };
  const previous = { ...outside };
  // Search along the ordinary bays across the crossing. FreeCar starts a
  // car width away from its anchor and checks for occupied or unsafe spots.
  const row = rows[0];
  const [x, z] = point(row.start + 2 + pitch * (row.count - 2), rowDepth);
  const jumping = () => input.keys.has('Space') || input.touch.jump;
  let time = 0, wait = 0, started = false, held = moving(input), jumpHeld = jumping();
  const load = film ? new HospitalLoad() : null;
  let skip = reduced;
  function skipWalk() {
    if (!skip && load && !load.revealed) load.picture.frame = null;
    skip = true;
  }

  return {
    outside, heading, load,
    skip: skipWalk,
    parking: length ? { x, z, heading: heading + Math.PI / 2 } : null,
    get facingDoor() { return film ? facingEntrance(time) : time < duration * .36; },
    get firstPerson() { return firstPerson && (skip ? 1 : enterEyes(time)); },
    get waiting() { return load ? !load.ready : !started; },
    step(dt, world, visible = true) {
      // Another owner of the body (including an unrelated teleport) wins
      // immediately. Never snap a new injury or vehicle back to the apron.
      if (time >= duration || player.inCar || player.boarding || player.exiting || player.ragdoll || player.held != null ||
          player.vault || distance(player.pos, previous) > .1) return false;
      if ((!held && moving(input)) || (!jumpHeld && jumping())) skipWalk();
      held = moving(input);
      jumpHeld = jumping();
      if (load && !load.revealed) {
        // Even a skip needs a finished picture, this time from the normal
        // walking camera at the safe end of the route. Freeze both clocks.
        if (!load.update(world, outside, visible)) return true;
        const safe = clear(world, outside);
        if (!safe || !clear(world, door)) skipWalk();
        stand(player, world, skip ? (safe ? outside : hospital) : door);
        player.update(dt, { input: stick, camYaw: heading, world });
        previous.x = player.pos.x;
        previous.z = player.pos.z;
        return true;
      }
      const ready = film || started || (world.built.has(cell) && world.terrain.ready(door.x, door.z));
      if (visible && !started) wait += dt;
      if (skip || (!ready && wait >= 1.5)) {
        input.keys.delete('Space');
        input.touch.jump = false;
        stand(player, world, clear(world, outside) ? outside : hospital);
        return false;
      }

      // The city can catch up a whole second on a timer while the GPU is
      // loading the campus. Keep those substeps out of the visible walk.
      if (!visible && (film || started)) return true;
      if (!started) {
        // The local tile may still be streaming after a distant death.
        if (ready && (!clear(world, door) || !clear(world, outside))) {
          stand(player, world, clear(world, outside) ? outside : hospital);
          return false;
        }
        stand(player, world, door);
        started = ready && visible;
      }
      const next = started ? (duration - time <= dt + 1e-9 ? duration : time + dt) : time;
      const before = metres(Math.min(walkTime,time), walkTime, length);
      const after = metres(Math.min(walkTime,next), walkTime, length);
      stick.moveZ = time < walkTime ? -(after - before) / (dt * WALK.walk) : 0;
      player.update(dt, { input: stick, camYaw: heading, world });
      time = next;
      previous.x = mix(door.x, outside.x, length ? after / length : 1);
      previous.z = mix(door.z, outside.z, length ? after / length : 1);
      // A newly parked car can cut across the path after the first step.
      if (distance(player.pos, previous) > .06) {
        player.speed = 0;
        return false;
      }
      if (time >= walkTime) player.speed = 0;
      return true;
    },
    frame(camera) {
      if (skip) return;
      if (film) returnCamera(camera, player, outside, heading, time, false);
      else orbit(camera, player, heading, time/duration);
    },
  };
}
