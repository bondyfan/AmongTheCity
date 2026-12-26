import { CHUNK, HOSPITALS, INTERIOR, WALK } from '../config.js';
import { HOSPITAL_EXIT } from './site.js';
import { nx, nz, pitch, point, rowDepth, rows } from './plan.js';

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

// Only the chosen hospital can start this shot. A roadside service station
// and a medic reviving someone in place have their own destinations.
export function hospitalWalk(hospital, player, input, route = HOSPITAL_EXIT) {
  if (hospital !== HOSPITALS[0] || player.inCar || player.ragdoll || player.held != null) return null;
  const { door, outside } = route;
  const length = distance(door, outside);
  if (!Number.isFinite(length) || length < pace * ramp) return null;
  const heading = Math.atan2(door.x - outside.x, door.z - outside.z);
  const duration = length / pace + ramp;
  const cell = Math.floor(door.x / CHUNK) + ',' + Math.floor(door.z / CHUNK);
  const reduced = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const stick = { keys: new Set(), moveX: 0, moveZ: 0 };
  const previous = { ...outside };
  // Search along the ordinary bays across the crossing. FreeCar starts a
  // car width away from its anchor and checks for occupied or unsafe spots.
  const row = rows[0];
  const [x, z] = point(row.start + 2 + pitch * (row.count - 2), rowDepth);
  let time = 0, wait = 0, started = false, held = moving(input);

  return {
    outside, heading,
    parking: { x, z, heading: heading + Math.PI / 2 },
    get facingDoor() { return time < duration * .36; },
    get waiting() { return !started; },
    step(dt, world, visible = true) {
      // Another owner of the body (including an unrelated teleport) wins
      // immediately. Never snap a new injury or vehicle back to the apron.
      if (time >= duration || player.inCar || player.boarding || player.exiting || player.ragdoll || player.held != null ||
          player.vault || distance(player.pos, previous) > .1) return false;
      const ready = started || (world.built.has(cell) && world.terrain.ready(door.x, door.z));
      const skip = reduced || (!held && moving(input)) || input.keys.has('Space') || input.touch.jump;
      held = moving(input);
      if (skip || (!ready && visible && (wait += dt) >= 1.5)) {
        input.keys.delete('Space');
        input.touch.jump = false;
        stand(player, world, clear(world, outside) ? outside : hospital);
        return false;
      }

      // The city can catch up a whole second on a timer while the GPU is
      // loading the campus. Keep those substeps out of the visible walk.
      if (!visible && started) return true;
      if (!started) {
        // The local tile may still be streaming after a distant death.
        if (ready && (!clear(world, door) || !clear(world, outside))) {
          stand(player, world, clear(world, outside) ? outside : hospital);
          return false;
        }
        stand(player, world, door);
        started = ready && visible;
      }
      const next = started ? Math.min(duration, time + dt) : time;
      const before = metres(time, duration, length);
      const after = metres(next, duration, length);
      stick.moveZ = -(after - before) / (dt * WALK.walk);
      player.update(dt, { input: stick, camYaw: heading, world });
      time = next;
      previous.x = mix(door.x, outside.x, after / length);
      previous.z = mix(door.z, outside.z, after / length);
      // A newly parked car can cut across the path after the first step.
      if (distance(player.pos, previous) > .06) {
        player.speed = 0;
        return false;
      }
      if (time >= duration) player.speed = 0;
      return true;
    },
    frame(camera) {
      // The usual follow camera continues underneath. Bring the lens around
      // the shoulder into that exact boom, including the player's own zoom.
      const t = time / duration;
      const sweep = ease(t);
      const yaw = heading + 2.93 * (1 - sweep);
      const { x, z } = player.pos;
      const eye = camera.position;
      const back = ease(Math.max(0, (t - .62) / .38));
      const approach = ease(Math.min(1, t * 2.05));
      const radius = mix(10.2, 2.78, approach);
      eye.set(mix(x + Math.sin(yaw) * radius, eye.x, back),
        mix(player.y + mix(2.64, 1.64, approach), eye.y, back),
        mix(z + Math.cos(yaw) * radius, eye.z, back));
      camera.lookAt(x, player.y + mix(mix(2, 1.06, approach), 1.5, back), z);
    },
  };
}
