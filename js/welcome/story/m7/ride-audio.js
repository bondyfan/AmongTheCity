import { audioGraph, passengerLevels, warmSounds } from '../../../audio.js';
import { carAudioState, carDrive, carStart, carStop, stopSceneMotors } from '../../../caraudio.js';
import { throttleFromMotion } from '../../../drivetrain.js';
import { SnowContact } from '../../../snow-contact.js';
import { bridge } from './route.js';

const motorId = car => car._id ?? car.uid ?? car;

// The route writes positions directly, without driver controls or tyre
// physics. Feed the ordinary car mixer without changing the car we lend out.
export function rideAudio(ctx, car, suvs, external) {
  const { player, world, storyCars } = ctx;
  const ids = new Set([car,...suvs].map(motorId));
  const motion = { speed:0, offroad:0 };
  const contact = {}, tread = {};
  let playing = false, loading = true, acceleration = 0, surface = 0, probe = 0, snow;
  warmSounds(['roll_asph_low','roll_asph_mid','roll_dirt_low','roll_dirt_high',
    'wind_car_low','wind_car_mid','car_wind']);

  function stop() {
    if (!playing) return;
    playing = false;
    stopSceneMotors(ids);
    if (!ctx.game.car) carStop();
    passengerLevels(false);
  }

  const ride = {
    car,
    snow:0,
    pause:stop,
    get external() { return external(); },
    frame(dt, depth = 0) {
      if (storyCars.rideAudio !== ride) return null;
      if (!ctx.active || player.inCar !== car || player.seat !== 1 || ctx.game.car ||
          car.gone || car.sinking || car.damage >= 1 || car.ignition !== 'running') {
        stop();
        return null;
      }
      if (!playing) {
        if (!audioGraph()) return null;
        playing = true;
        acceleration = 0;
        motion.speed = car.speed;
        // Drop the idle motor heard from the pavement during boarding.
        stopSceneMotors(ids);
        passengerLevels(true);
        carStart(car.kind);
      }
      const speed = car.speed;
      const change = dt > 0 ? (speed - motion.speed) / dt : 0;
      acceleration += (Math.max(-6, Math.min(4.4, change)) - acceleration) * Math.min(1, dt * 9);
      const load = throttleFromMotion(speed, acceleration);
      const brake = acceleration < -1 ? acceleration / 7 : 0;
      motion.x = car.x;
      motion.z = car.z;
      motion.speed = speed;
      if ((probe -= dt) <= 0) {
        probe = .09;
        const deck = world.surfaceY?.(car.x,car.z,car.y,contact);
        const crossing = Math.abs(car.x-bridge.x)<6.1 && Math.abs(car.z-bridge.z)<3.5;
        surface = crossing ? 0 : deck?.road === false ? 1 : contact.loose ?? 0;
        // Probe the visible snow just for the sound. Do not enrol the
        // scripted car in the player's skid mark or particle simulation.
        if (depth > .05 && !crossing) {
          snow ??= new SnowContact();
          snow.prepare(world,car.x,car.z,probe);
          snow.sample(tread,world,car,car.x,car.z,depth);
          ride.snow = tread.depth;
        } else ride.snow = 0;
      }
      motion.offroad += (surface - motion.offroad) * Math.min(1, dt * 6);
      carDrive(dt,motion,load,brake,false,world.city);
      return ride;
    },
    traffic(list) {
      // Like the cabin engine, wait for the pending worklet. Never start a
      // second, fallback pair of engines that can outlive that handover.
      if (!playing) return;
      if (loading) {
        if (carAudioState().stage === 'loading') return;
        loading = false;
      }
      // These cars are parked props to the traffic scheduler. Let the usual
      // voice budget, Doppler delay and bearing follow their actual pursuit.
      for (const suv of suvs) {
        if (suv.gone || suv.damage >= 1 || !suv.mesh.parent || suv.speed <= 0) continue;
        const id = motorId(suv);
        if (!list.some(c => c.id === id)) list.push({ id, kind:'suv', x:suv.x, z:suv.z,
          speed:suv.speed, load:throttleFromMotion(suv.speed,0) });
      }
    },
  };
  storyCars.rideAudio = ride;
  return () => {
    if (storyCars.rideAudio === ride) delete storyCars.rideAudio;
    stop();
  };
}
