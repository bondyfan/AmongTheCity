// The driver's car is simulated exactly once. Riders feed the same audio
// engine from the vehicle packet without acquiring the wheel or simulating
// another car. Only a preset number travels over the wire, never a URL.
import { STATIONS } from './carradio.js';

const percent = n => Number.isFinite(n) ? Math.min(100, Math.max(0, Math.round(n * 100))) : 0;
const fraction = n => Number.isInteger(n) && n >= 0 && n <= 100 ? n / 100 : 0;

export function carMix(car, radio) {
  const station = radio?.car === car ? radio.index + 1 : 0;
  return [percent(car.driveLoad), percent(car.slip01), percent(car.offroad),
    car._serviceBrake > 0 ? 2 : car._hbPrev ? 1 : 0, station, car.hotwire ? 1 : 0];
}

export function readCarMix(proxy, mix) {
  const m = Array.isArray(mix) ? mix : [];
  proxy.driveLoad = fraction(m[0]);
  proxy.slip01 = fraction(m[1]);
  proxy.offroad = fraction(m[2]);
  proxy.footBrake = m[3] === 2;
  proxy.handBrake = m[3] === 1;
  proxy.station = Number.isInteger(m[4]) && m[4] > 0 && m[4] <= STATIONS.length ? m[4] : 0;
  proxy.hotwire = m[5] === 1;
}

// A rider can leave with E, lose a seat race, get ejected or lose the
// connection. Transition on the seat itself to cover every exit path.
export function passengerAudio({ start, stop, drive, radio }) {
  let engine = null;
  return (dt, seat, city) => {
    const ride = seat?.proxy && !seat.gone && !(seat.quiet > 2) ? seat : null;
    const running = ride && !ride.hotwire ? ride : null;
    if (engine !== running) {
      if (engine) stop();
      if (running) start(running.kind);
      engine = running;
    }
    if (engine) {
      const brake = engine.footBrake ? -Math.sign(engine.speed) : 0;
      drive(dt, engine, engine.driveLoad, brake, engine.handBrake, city);
    }
    radio.follow(ride);
    return ride;
  };
}
