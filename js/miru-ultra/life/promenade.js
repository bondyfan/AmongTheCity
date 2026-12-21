import { PLAYER_SCALE } from '../../config.js';
import { avatar, peopleReady } from '../../characters/avatars.js';
import { makeHuman } from '../../characters/human.js';
import { BikeFleet } from '../../bikefleet.js';
import { BIKES } from '../../bikemodel.js';
import { makeRidePose } from '../../poses.js';
import { makePedal } from '../../gait.js';
import { cast, crowdSize, along, across, xAt, zAt, toward, clamp } from './walks.js';
import { clear, move, observe } from './passing.js';

function mount(c, group) {
  c.setLod('near');
  c.sitPose(1, 1);
  // Rocketbox's public handL is an attachment socket. Fit against the
  // actual wrist on the driver skeleton, as for the procedural bodies.
  const parts = c.parts;
  const ride = makeRidePose({ ...parts, handL: parts.elbowL.children[0] });
  const pedal = makePedal(parts);
  const fleet = new BikeFleet(group, 1);
  const scale = (PLAYER_SCALE * -parts.kneeL.position.y) / 0.415;
  const bike = { type: 0, scale, paint: 0xc96027, lit: true, spin: 0, crank: 0.8, roll: 0, steer: 0 };
  const b = BIKES[0];
  let stand = 0;
  return {
    draw(a, frame, dt) {
      const dx = -Math.sin(a.heading),
        dz = -Math.cos(a.heading);
      const floor = (f) => frame.world.walkY(a.x + dx * f * scale, a.z + dz * f * scale);
      const yf = floor(b.frontF),
        yr = floor(b.rearF);
      const slope = (yf - yr) / (b.frontF - b.rearF);
      bike.y = yr - b.rearF * slope;
      bike.x = a.x;
      bike.z = a.z;
      bike.heading = a.heading;
      bike.pitch = Math.atan(slope / scale);
      bike.spin = a.stride / (scale * b.wheelR);
      if (a.speed > 0.48) bike.crank += (a.speed * dt) / (0.8 * PLAYER_SCALE);
      stand = toward(stand, a.speed < 0.22 ? 1 : 0, 3.8 * dt);
      bike.roll = toward(bike.roll, Math.atan((a.speed * a.speed * a.curve) / 9.81) - 0.13 * stand, 1.3 * dt);
      bike.steer = toward(bike.steer, Math.atan(a.curve * 1.1 * scale) - 0.18 * stand, 2.4 * dt);
      c.group.position.set(a.x, bike.y, a.z);
      c.group.rotation.set(bike.pitch, a.heading, -bike.roll, 'YXZ');
      ride(b.fit, bike.steer, stand);
      pedal(b.fit, bike.crank, stand, bike.roll);
      c.fist(0.75);
      bike.camD = c.group.position.distanceTo(frame.camera.position);
      bike.far = bike.camD > 62;
      fleet.begin(frame.sky.nightK);
      fleet.put(bike);
      fleet.end();
    },
    dispose() {
      fleet.dispose();
    },
  };
}

function walk(a, partner, frame, time) {
  const c = a.cit;
  c.group.position.set(a.x, frame.world.walkY(a.x, a.z), a.z);
  c.group.rotation.y = a.heading;
  c.walk(a.stride * 1.6, Math.min(1.3, a.speed / 1.4), 0, a.speed);
  if (!c.state.far && partner?.active && Math.abs(a.u - partner.u) < 1.9 && a.dir === partner.dir) {
    const beat = (time + Math.min(a.id, partner.id) + a.side * 0.61) % 9.8;
    const listen = Math.max(0, Math.sin((Math.PI * beat) / 3.5)) * (beat < 3.5 ? 1 : 0);
    c.parts.head.rotation.y += a.dir * a.side * 0.36 * listen;
    c.parts.head.rotation.x += 0.064 * Math.sin(beat * 4.8) * listen;
    if (listen > 0.26) c.mouth(0.2 + 0.17 * Math.sin(time * 16));
  }
}

function inZone({ x, y, z }) {
  const u = along(x, z);
  return Math.hypot(u - clamp(u, 32, 151), across(x, z), y - 220) < 122;
}

function restricted(area) {
  if (!area) return false;
  const u = along(area.x, area.z);
  return Math.hypot(u - clamp(u, 32, 151), across(area.x, area.z)) < area.r + 10;
}

function leave(a) {
  a.ride?.dispose();
  a.cit?.dispose();
  a.cit = a.ride = null;
  a.active = false;
}

const alternatives = ['m13', 'm20', 'm10', 'm11', 'm03', 'bm01', 'bm02', 'f04', 'f13', 'f12', 'f15', 'bf03'];
function enter(a, people, frame, winter) {
  // Reserve the near cast, including the two real bench seats, before
  // selecting an alternative. No visual visitor ever takes a bench slot.
  const used = new Set([frame.player?._cit?.avatar?.id, 'm04', 'f05', 'f03', 'm08']);
  for (const p of frame.peds?.peds ?? []) {
    if (Math.hypot(xAt(a.u, a.v) - p.x, zAt(a.u, a.v) - p.z) < 32 || p.pose === 2)
      used.add(p.cit?.avatar?.id);
  }
  for (const p of people) used.add(p.cit?.avatar?.id);
  const id = [a.avatar, ...alternatives].find((id) => !used.has(id) && avatar(id));
  if (!id) return;
  const seed = (0.37 + a.id * 0.618) % 1;
  // Coat and long trousers on this local mesh only. The player's
  // inventory and the common NPC costume selection stay untouched.
  const worn = winter ? (a.id % 2 ? 128 : 256) | (a.id % 3 ? 8 : 32) : 0;
  const c = makeHuman(avatar(id), { worn }, { seed });
  a.cit = c;
  a.active = true;
  c.group.name = 'Míru ' + a.id + ' ' + (a.bike ? 'kolo ' : a.shop ? 'výloha ' : 'chůze ') + id;
  c.group.scale.setScalar(PLAYER_SCALE);
  frame.group.add(c.group);
  if (a.bike) a.ride = mount(c, frame.group);
  else if (
    Math.hypot(xAt(a.u, a.v) - frame.camera.position.x, zAt(a.u, a.v) - frame.camera.position.z) < 53
  ) {
    c.setLod('near');
    c.setLod(null);
  }
}

export function promenade() {
  let people,
    time = 0,
    previousHour,
    cold;
  function dispose() {
    for (const a of people ?? []) leave(a);
    people = null;
  }
  function update(frame, hour) {
    const { camera, peds, climate, world, settings } = frame;
    const density = settings.peds ?? peds?.max ?? 34;
    if (
      !density ||
      !peopleReady() ||
      !world.walkY ||
      !inZone(camera.position) ||
      restricted(peds?.keepOut) ||
      restricted(world.interiors?.keepOut)
    ) {
      if (people) dispose();
      return;
    }
    const dt = frame.dt;
    if (!(dt > 0)) return;
    const winter = climate.bare || settings.season === 'winter';
    const wet = climate.rain > 0.18 || climate.snow > 0.08;
    const count = crowdSize(hour, density, winter, wet);
    const objects = observe(frame);
    const changeOutfits = !!people && winter !== cold;
    const jump = Math.abs(previousHour - hour);
    const reset = !people || changeOutfits || Math.min(jump, 24 - jump) > 1;
    cold = winter;
    previousHour = hour;
    people ??= cast();
    time += dt;
    for (const a of people) {
      const wanted = a.id < count && !(a.bike && (winter || wet));
      if (a.active === wanted && !changeOutfits) continue;
      // Ordinary weather and daylight changes take effect behind the eye
      // or at a distance. Scrubbing the clock keeps continuing walkers.
      const dx = xAt(a.u, a.v) - camera.position.x,
        dz = zAt(a.u, a.v) - camera.position.z;
      const e = camera.matrixWorld.elements;
      const hidden = dx * dx + dz * dz > 62 * 62 || dx * e[8] + dz * e[10] > 3;
      if (a.active && (changeOutfits || (!wanted && (reset || hidden)))) leave(a);
      if (
        !a.active &&
        wanted &&
        (reset || hidden) &&
        clear(a, objects) &&
        clear(
          a,
          people.filter((b) => b.active),
        )
      )
        enter(a, people, frame, winter);
    }
    move(people, objects, time, dt);
    for (const a of people) {
      if (!a.active) continue;
      if (a.bike) a.ride.draw(a, frame, dt);
      else walk(a, people[a.partner], frame, time);
    }
  }
  return { update, dispose };
}
