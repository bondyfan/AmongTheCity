import { policeWarning } from '../../../police-siren.js';
import { setDriver, setPassenger, shutDoors } from '../../../cardoor.js';
import { detachCabin } from '../../../vehicles.js';
import { clamp, distance, offset } from './route.js';

const approach = (v, goal, step) => v+Math.max(-step,Math.min(goal-v,step));

// Traffic supplies a marked Octavia with its own bar, outside its schedules.
// No unit, crime, ambient vehicle or wanted level belongs to this chase.
export function pursuit(ctx, road) {
  const siren = policeWarning(145);
  const blind = road.project({x:3861.8,z:-2592.2}).progress;
  let car, at=0, speed=0, parked=false;

  function pose(p,h,v) {
    car.x=p.x;
    car.z=p.z;
    car.y=ctx.world.surfaceY(p.x,p.z,car.y).y;
    car.heading=h;
    car.speed=v;
    car.mesh.position.set(p.x,car.y,p.z);
    car.mesh.rotation.y=h;
  }

  function follow(progress,dt) {
    if (!car) {
      at=Math.min(blind, Math.max(0,progress-47));
      const p=road.at(at);
      car=ctx.traffic.spawnPatrol(p.x,p.z,p.h);
      car.story=true;
      car.ignition='running';
      car._litT=10;
      ctx.traffic.setSiren(car,true);
    }
    const goal=Math.min(blind,progress-23);
    const gap=Math.max(0,goal-at);
    const corner=Math.abs(road.turn-at);
    const cap=Math.min(36, 8+corner*.26, Math.sqrt(18*gap));
    speed=approach(speed,cap,(speed>cap?12:7)*dt);
    at+=Math.min(gap,speed*dt);
    const p=road.at(at), ahead=road.at(at+3.4);
    const heading=Math.atan2(p.x-ahead.x,p.z-ahead.z);
    pose(offset(p,clamp((road.turn-at)/12)*1.22,0),heading,gap ? speed : 0);
    siren.update(car);
  }

  // The driver loses a few seconds searching the previous bend. Accelerate
  // through the straight and brake to a stop just behind the actual BMW.
  function arrive(bmw,dt) {
    if (parked) return true;
    const goal=offset(bmw,0,9);
    const end=road.project(goal).progress;
    const left=Math.max(0,end-at);
    const cap=Math.min(24,Math.sqrt(16*left));
    speed=approach(speed,cap,(speed>cap?10:6)*dt);
    at+=Math.min(left,speed*dt);
    const p=road.at(at), k=clamp(1-left/24);
    const direction=Math.atan2(Math.sin(bmw.heading-p.h),Math.cos(bmw.heading-p.h));
    const lane=road.at(end);
    p.x+=k*(goal.x-lane.x);
    p.z+=k*(goal.z-lane.z);
    if (left<.12 || distance(car,goal)<.12) {
      pose(goal,bmw.heading,0);
      parked=true;
      siren.stop();
    } else {
      pose(p,p.h+k*direction,speed);
      if (left>65) siren.update(car);
      else siren.stop();
    }
    return parked;
  }

  function dispose() {
    siren.stop();
    if (!car) return;
    ctx.traffic.setSiren(car,false);
    shutDoors(car);
    setDriver(car,null);
    setPassenger(car,null);
    detachCabin(car);
    ctx.storyCars.dropPatrol(car);
    car=null;
  }
  return {follow,arrive,dispose,get car(){ return car; }};
}
