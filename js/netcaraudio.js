// The driver's car is simulated exactly once. Riders feed the same audio
// engine from the vehicle packet without acquiring the wheel or simulating
// another car. Only a preset number travels over the wire, never a URL.
import { STATIONS } from './carradio.js';
import { setHeadlights } from './car-lights.js';

const percent = n => Number.isFinite(n) ? Math.min(100, Math.max(0, Math.round(n * 100))) : 0;
const fraction = n => Number.isInteger(n) && n >= 0 && n <= 100 ? n / 100 : 0;

export function carMix(car, radio) {
  const station = radio?.car === car ? radio.index + 1 : 0;
  // Keep the old silent-engine bit for peers without the starter extension.
  const ignition = car.ignition === 'cranking' ? Math.max(1, Math.round(car.fireAt - performance.now()))
    : car.ignition === 'off' ? -1 : 0;
  const mix = [percent(car.driveLoad), percent(car.slip01), percent(car.offroad),
    car._serviceBrake > 0 ? 2 : car._hbPrev ? 1 : 0, station, car.hotwire || ignition ? 1 : 0,
    ignition, percent(car.flare)];
  if (car.headlights != null) mix.push(+car.headlights);
  return mix;
}

export function readCarMix(proxy, mix) {
  const m = Array.isArray(mix) ? mix : [];
  proxy.driveLoad = fraction(m[0]);
  proxy.slip01 = fraction(m[1]);
  proxy.offroad = fraction(m[2]);
  proxy.footBrake = m[3] === 2;
  proxy.handBrake = m[3] === 1;
  proxy.station = Number.isInteger(m[4]) && m[4] > 0 && m[4] <= STATIONS.length ? m[4] : 0;
  proxy.crankLeft = Number.isInteger(m[6]) && m[6] > 0 && m[6] <= 1500 ? m[6] : 0;
  proxy.hotwire = m[5] === 1 && !proxy.crankLeft && m[6] !== -1;
  proxy.ignition = proxy.crankLeft ? 'cranking' : m[5] === 1 ? 'off' : 'running';
  proxy.flare = fraction(m[7]);
  // Absent on older peers and on cars still using automatic lighting.
  setHeadlights(proxy, m[8] === 1 ? true : m[8] === 0 ? false : undefined);
}

// A rider can leave with E, lose a seat race, get ejected or lose the
// connection. Transition on the seat itself to cover every exit path.
export function passengerAudio({ start, stop, coast = stop, crank, drive, radio }) {
  let previous = null, phase = null;
  return (dt, seat, city) => {
    const ride = seat?.proxy && seat.rotorSpeed === undefined && !seat.gone && !(seat.quiet > 2) ? seat : null;
    if (previous !== ride) {
      if (previous) stop();
      previous = ride;
      phase = null;
    }
    if (ride) {
      const next = ride.crankLeft ? 'cranking' : ride.hotwire || ride.ignition === 'off' ? 'off' : 'running';
      if (phase !== next) {
        if (phase === 'running' || (phase === 'cranking' && next === 'off')) coast();
        if (next === 'running') start(ride.kind);
        if (next === 'cranking') crank?.(ride.kind, ride.crankLeft);
        phase = next;
      }
      const brake = ride.footBrake ? -Math.sign(ride.speed) : 0;
      drive(dt, ride, phase === 'running' ? ride.driveLoad : 0, brake, ride.handBrake, city);
    }
    radio.follow(ride);
    return ride;
  };
}
