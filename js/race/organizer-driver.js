import { START, FINISH } from '../../server-city/races/course.js';
import { driveStep } from '../vehicles.js';
import { setDriver } from '../cardoor.js';
import { avatar } from '../characters/avatars.js';
import { organizerRoad } from './organizer-road.js';
import { racePilot, drawDriver } from './organizer-pilot.js';

// First intersection of the actual centres' swept segment and the same
// green circle for either entrant. Preserve fractions for a photo finish.
export function organizerFinishMs(from,to,startMs,endMs) {
  const x=from.x-FINISH.x, z=from.z-FINISH.z;
  const c=x*x+z*z-FINISH.radius**2;
  if (c<=0) return startMs;
  const dx=to.x-from.x, dz=to.z-from.z;
  const b=x*dx+z*dz, a=dx*dx+dz*dz;
  const d=b*b-a*c;
  if (b>=0 || d<0) return null;
  const u=c/(Math.sqrt(d)-b);
  return u<=1 ? startMs+(endMs-startMs)*u : null;
}

// The race traffic adapter can expose the underlying Traffic as flow.
// Register with the city's Vehicles (wheels, springs, shadows, lamps), but
// never put a racer in Traffic.cars: its trip scheduler would recycle it.
export function createOrganizerDriver({world,traffic}) {
  const flow=traffic.flow ?? traffic;
  const fleet=flow.vehicles;
  const road=organizerRoad(world.city);
  const before={}, contacts=new Set();
  let car=null, finishMs=null, pilot, actors, previousActors, time;

  function dispose() {
    if (!car) return;
    if (flow.actors===actors) flow.actors=previousActors;
    fleet.remove(car);
    contacts.clear();
    car=pilot=actors=previousActors=null;
  }
  function reset(playerCar) {
    dispose();
    const {x,z,heading:h}=START;
    // The second paved lane on náměstí Jana Pernera. Same distance
    // forward as the Octavia, opposite the two officials on its right.
    car=fleet.add('bmw',x-5.55*Math.cos(h),z+5.55*Math.sin(h),h,0x00a494);
    try {
      car.mesh.name='dubina-organizer-car';
      car.ignition='running';
      car._litT=Infinity;
      const face=avatar('m10');
      setDriver(car,{jacket:0x22262c,cit:face && {human:true,avatar:face}});
      previousActors=flow.actors;
      actors=[playerCar,car];
      flow.actors=actors;
      pilot=racePilot(road,drawDriver());
      before.x=car.x;
      before.z=car.z;
      time=0;
      finishMs=null;
    } catch (error) {
      dispose();
      throw error;
    }
  }
  function step(dt,elapsedMs,playerCar) {
    if (!car || finishMs!==null || !(dt>0)) return;
    contacts.clear();
    contacts.add(playerCar);
    for (const other of flow.cars) contacts.add(other);
    for (const other of flow.parkedHulls ?? []) contacts.add(other);
    for (const other of world.carHulls?.(car) ?? []) contacts.add(other);
    // Same steering limits, tyre forces, drivetrain, contact impulses and
    // world collisions even kilometres off camera. driveStep caps dt at 50 ms.
    const steps=Math.ceil(dt*20);
    const frameStart=time;
    for (let i=1;i<=steps;i++) {
      const controls=pilot(car,contacts,dt/steps);
      driveStep(car,controls,dt/steps,world,contacts);
      const end=frameStart+(elapsedMs-frameStart)*i/steps;
      // Include displacement by the player's earlier collision pass.
      finishMs=organizerFinishMs(before,car,time,end);
      before.x=car.x;
      before.z=car.z;
      time=end;
      if (finishMs!==null) break;
    }
    // Vehicles.update already ran before race traffic in this frame.
    car.mesh.position.set(car.x,car.y,car.z);
    car.mesh.rotation.set(car._gp ?? 0,car.heading,car._gr ?? 0,'YXZ');
  }
  return {reset,step,dispose,get car(){return car;},get finishMs(){return finishMs;}};
}
