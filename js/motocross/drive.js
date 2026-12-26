import { climate } from '../climate.js';
import { SURF } from '../surfaces.js';
import { SnowContact, snowCover } from '../snow-contact.js';
import { bikeSurface } from '../roadsurface.js';
import { forestAt } from '../wildlife/habitat.js';
import { clearance, struckByCar } from '../bikedrive.js';
import { turnInput, steerBike, leanBike } from '../bike-steering.js';
import { YZ } from './spec.js';

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const sat = x => clamp(x, 0, 1);
const ease = (x, target, rate, dt) => x + (target - x) * (1 - Math.exp(-rate * dt));
const shiftSpeed = [10.8, 15.1, 20.2, 26, 34];
const pull = [10.2, 9.2, 7.9, 6.4, 5.3];

export function startMotor(b) {
  Object.assign(b, {
    rpm: 1950, throttle: 0, cut: 0, wheelSlip: 0, slip: 0, drift: 0, crank: 0, rearSpin: b.spin,
    loose: 0, snow: 0, patch: new SnowContact(), rear: {}, front: {},
    air: false, height: b.floor, rise: 0, lift: 0, squat: 0, dive: 0, impact: 0,
    spring: 0, springV: 0, slope: Math.atan(b.grade), roll: -.08, weight: 0,
    turn: 0, turnV: 0, rollV: 0,
  });
}

// Sample the rendered tread, including compressed snow. If the tile is
// still arriving use the mapped surface and never assume snow indoors.
function material(b, w, p, f) {
  const x = b.x - f * Math.sin(b.heading), z = b.z - f * Math.cos(b.heading);
  const outside = b.patch.read(p, w, b, x, z);
  if (outside && (p.id == null || p.id < 0)) {
    // A mapped track can accept tyres before its triangles have streamed.
    // Ask for a per-wheel road contact, independent of any car's deck.
    const track = p.track ??= {};
    const surface = w.surfaceY(x, z, b.floor, track);
    if (surface.road && track.loose > 0) p.id = track.loose < .45 ? SURF.gravel : SURF.dirt;
    // Orthophotos carry no material ID under the trees. The map still
    // knows which areas are woods, including the clearings cut into them.
    else if (!surface.road && p.id === -1 && w.city?.chunkIndex && forestAt(w,x,z)) p.id = SURF.forest;
  }
  p.depth = outside ? snowCover(climate.snow, x, z, p) : 0;
  if (p.id == null || p.id < 0) return bikeSurface(w, x, z, b.floor) === 'dirt' ? .85 : 0;
  if (p.id === SURF.forest) return 1;
  if (p.id === SURF.gravel || p.id === SURF.ballast) return .46;
  if (p.id === SURF.dirt) return .65;
  if (p.id < SURF.dirt) return .88;
  return p.id === SURF.cobble ? .16 : 0;
}

function contact(b, dt, w) {
  b.patch.prepare(w, b.x, b.z, dt);
  if ((b.sampleIn -= dt) > 0 || b.air) return;
  b.sampleIn = .065;
  const front = material(b, w, b.front, YZ.frontF * b.scale);
  const rear = material(b, w, b.rear, YZ.rearF * b.scale);
  b.loose = .4 * front + .6 * rear;
  b.snow = .4 * b.front.depth + .6 * b.rear.depth;
  b.surface = b.snow > .25 ? 'snow' : b.rear.id === SURF.forest ? 'forest' : b.loose > .25 ? 'dirt' : 'road';
  const rain = climate.wet * (1 - b.snow);
  b.gripF = 1 - .22 * front - .39 * b.front.depth - .15 * rain;
  b.gripR = 1 - .19 * rear - .38 * b.rear.depth - .17 * rain;
}

// Follow the rising contact plane until it drops away faster than gravity.
// Wheel travel absorbs small level changes before the frame goes ballistic.
function spring(b, dt, lastY, gas, brake, wheelie) {
  const g = 12.4, speed = b.v;
  const groundRate = clamp((b.floor - lastY) / dt, -8, 8);
  const slope = Math.atan(b.grade);
  if (!b.air) {
    b.height = b.floor;
    // The hubs crest a wheelbase apart. Keep the vertical momentum of
    // the climb through that interval, bounded by the approach angle.
    const takeoff = Math.max(b.rise - g * dt, speed * Math.sin(b.slope));
    if (speed > 5 && takeoff - groundRate > 1.26 && b.rise - groundRate > 1.12) {
      b.air = true;
      b.height = lastY;
      b.rise = Math.min(7, takeoff);
    } else {
      b.rise = Math.max(b.rise - g * dt, ease(b.rise, Math.min(groundRate, takeoff + .65), 24, dt));
      b.springV -= clamp(groundRate - b.rise, -3, 3) * dt * 13;
    }
  }
  if (b.air) {
    b.rise -= g * dt;
    b.height += b.rise * dt;
    b.slope = ease(b.slope, Math.atan2(b.rise, Math.max(4, speed)) + .14 * gas - .21 * brake, 3, dt);
    if (b.height <= b.floor) {
      b.air = false;
      b.impact = Math.max(b.impact, groundRate - b.rise);
      b.springV -= Math.min(4.4, b.impact * .66);
      b.height = b.floor;
      b.rise = groundRate;
      b.sampleIn = 0;
    }
  }
  if (!b.air) b.slope = ease(b.slope, slope, 21, dt);
  b.springV += (-395 * b.spring - 24 * b.springV) * dt;
  b.spring = clamp(b.spring + b.springV * dt, -.134, .079);
  const load = sat(speed / 4) * sat((24 - speed) / 10);
  b.lift = ease(b.lift, wheelie * gas * load * (.52 - .18 * b.snow), wheelie && gas ? 4.7 : 7, dt);
  const targetWeight = b.air ? 0 : sat(speed / 3) * (.054 * gas * load - .092 * brake);
  const weight = b.weight = ease(b.weight, targetWeight, 16, dt);
  const transfer = weight + clamp(b.slope - slope, -.115, .115);
  b.dive = clamp(-b.spring - transfer - (b.air || b.lift > .1 ? .085 : 0), -.097, .185);
  b.squat = clamp(-b.spring + transfer - (b.air ? .08 : 0), -.09, .18);
  b.pitch = clamp(b.slope + b.lift + weight, -.84, .93);
  b.y = b.height + b.scale * (b.spring - YZ.rearF * (Math.sin(b.pitch) - Math.sin(b.slope)));
}

function motor(b, gas, dt) {
  b.cut = Math.max(0, b.cut - dt);
  if (!b.air && !b.cut) {
    const prev = b.gear;
    if (b.gear < 4 && b.v > shiftSpeed[b.gear]) b.gear++;
    else if (b.gear && b.v < .78 * shiftSpeed[b.gear - 1]) b.gear--;
    if (prev !== b.gear) b.cut = b.gear > prev ? .084 : .048;
  }
  const coupled = 12300 * b.v * (1 + b.wheelSlip) / shiftSpeed[b.gear];
  const target = b.air ? 2600 + 10800 * gas : Math.max(1950 + 3000 * gas, coupled);
  b.rpm = ease(b.rpm, Math.min(13600, target), b.cut ? 26 : gas ? 12 : 8, dt);
}

// A constant lateral force made the turn radius grow with speed squared.
// Shape the turn rate directly, retaining fork lock for parking manoeuvres.
// The rider leans with the command, independently of the assisted yaw.
function corner(b, lock, dt) {
  const speed = b.v, wb = (YZ.frontF - YZ.rearF) * b.scale;
  const rate = 2.12 * b.gripF / Math.sqrt(1 + (speed / 10.7) ** 2);
  const steering = steerBike(b, wb, .665, rate * Math.max(1, speed), 1.55);
  const yaw = steering * (1 - 1.3 * b.lift) * (b.air ? .09 : lock ? 1.28 : 1);
  const bank = Math.min(1, 7.7 / Math.max(1, speed * rate));
  leanBike(b, yaw * bank, .41, dt, 13);
  return yaw;
}

export function driveMoto(b, dt, input, env) {
  const { keys } = input;
  const slide = !b.stopping && keys.has('Space');
  const brake = b.stopping ? 1 : Math.max(slide ? .46 : 0, input.moveZ);
  const gas = b.stopping || input.moveZ > 0 ? 0 : Math.max(0, -input.moveZ);
  const lever = !slide && (keys.has('ShiftLeft') || keys.has('ShiftRight'));
  const request = b.stopping ? 0 : input.moveX;
  b.impact = 0;
  struckByCar(b, env.world);
  if (b.struck || dt <= 0) return;
  contact(b, dt, env.world);
  const n = Math.ceil(Math.max(dt * 90, (b.v + 2) * dt / .23)), t = dt / n;
  for (let i = 0; i < n; i++) {
    const turn = turnInput(b, request, t, request === 0 ? 36 : 28 - 6 * sat(b.v / 22));
    b.throttle = ease(b.throttle, gas, gas ? 11 : 17, t);
    const drive = b.throttle * (b.cut ? .14 : 1);
    const force = drive * pull[b.gear] * (1 - sat(b.v / 35) ** 4);
    const drag = .36 + .64 * b.loose + 1.03 * b.snow + (1 - gas) * 1.36
      + (.0037 + .0025 * b.loose + .002 * b.snow) * b.v ** 2;
    const slope = b.v || gas ? 9.81 * Math.sin(Math.atan(b.grade)) : 0;
    const traction = b.gripR * (1 - .23 * Math.abs(turn) * sat(b.v / 8));
    const lock = slide && !b.air;
    const torque = Math.min(force, traction * 10.9);
    // Let the tyre hook up towards the top of each gear so the engine
    // does not sit on the limiter for half a snowy acceleration run.
    const spin = sat((force - torque) * .102 + drive * (b.loose * .06 + b.snow * .08))
      * sat(1.54 - 1.48 * b.v / shiftSpeed[b.gear]);
    b.wheelSlip = ease(b.wheelSlip, spin, 12, t);
    const stop = brake * (b.stopping ? 12 : 11.6) * (.32 + .68 * b.gripF);
    const accel = b.air ? -.18 : b.stopping ? -stop - drag - Math.max(0, slope)
      : (lock ? torque * .27 : torque) - slope - drag - stop;
    b.v = clamp(b.v + accel * t, 0, 36);
    motor(b, b.throttle, t);

    // Lateral grip caps corner speed. The rear can sweep wide under power
    // or a locked rear brake. The travel direction catches up on release.
    const speed = b.v;
    b.stand = ease(b.stand, speed < .6 && !b.air ? 1 : 0, 10, t);
    const yaw = corner(b, lock, t);
    const slideAngle = (lock ? .63 : b.wheelSlip * .44 + b.snow * .16) * turn * sat(speed / 6);
    b.drift = ease(b.drift, slideAngle, b.air ? .4 : lock ? 7 : b.gripR * 9, t);
    b.slip = sat(Math.abs(b.drift) + b.wheelSlip + (lock ? .7 : 0));
    const h = b.heading - yaw * t, path = h + b.drift;
    const ds = speed * t, d = ds * (b.air ? 1 : Math.cos(b.slope));
    const x = b.x - Math.sin(path) * d, z = b.z - Math.cos(path) * d;
    const floor = b.floor;
    if ((d || yaw) && !clearance(env, b, x, z, h)) {
      b.hit = speed;
      b.v = b.drift = 0;
      const back = Math.min(.2, speed * .065);
      const bx = b.x + back * Math.sin(b.heading), bz = b.z + back * Math.cos(b.heading);
      if (back > .03 && clearance(env, b, bx, bz, b.heading)) { b.x = bx; b.z = bz; }
      break;
    }
    b.x = x; b.z = z; b.heading = Math.atan2(Math.sin(h), Math.cos(h));
    spring(b, t, floor, gas, brake, lever ? 1 : 0);
    b.spin += ds / (YZ.wheelR * b.scale);
    if (!lock) b.rearSpin += ds * (1 + b.wheelSlip) / (YZ.rearR * b.scale);
    b.crank = ease(b.crank, b.air ? 1 : sat(speed / 7) * (.18 + .71 * b.loose + .16 * b.snow), 9, t);
  }
  b.brake = brake;
}
