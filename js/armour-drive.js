// The donor car keeps its identity for the fleet. Only the replacement
// body supplies these driving, camera and boarding dimensions.
export const armour = {
  tactical: { name:'Zásahový speciál', engine:'van', height:2.55, accel:4.7, vmax:40, grip:6.7, brakeK:.85, driveRear:.52, cgH:.86 },
  army: { name:'Vojenský transportér', engine:'truck', height:2.48, accel:3.4, vmax:34, grip:5.9, brakeK:.76, driveRear:.56, cgH:.94 },
  tank: { name:'Tank', engine:'semi', height:2.55, accel:2.95, vmax:20, driveRear:.5 },
};

export function armourRange(c,x,y,z) {
  if (!c.armourKind || c.damage >= 1 || c.rocketWreck || c.sinking || c.air || c.seats?.[0] ||
      c.proxy || c.ai || !c.mesh?.parent || Math.hypot(c.speed,c._lat ?? 0) >= 3 || Math.abs(c.y-y)>1.65)
    return Infinity;
  // Measure from the side plates. The centre of a tank is already
  // several metres away from someone standing beside the rear track.
  const dx=x-c.x, dz=z-c.z, co=Math.cos(c.heading), si=Math.sin(c.heading);
  const gap = Math.hypot(Math.max(0, Math.abs(dx*co-dz*si)-c.wid/2),
    Math.max(0, Math.abs(dx*si+dz*co)-c.len/2));
  return gap<1.95 ? gap+1.1 : Infinity;
}

export function armourRig(c, zoom, speed, aspect) {
  const tank = c.armourKind === 'tank';
  return {
    distance: zoom + (tank ? 3.8 : 2.45) + speed + 2.8*Math.max(0,1/Math.max(.4,aspect)-.85),
    lift: tank ? 1.18 : .86, aim:tank ? 2.85 : 2.23,
    pitchScale:tank ? .48 : .65, fov: c.armourZoom ? 34 : (tank ? 51 : 55) + speed*6,
  };
}

const approach = (v, target, step) => v + Math.max(-step,Math.min(step,target-v));

// Differential steering. Positive yaw advances the right track faster.
// Hull impacts can still impart spin or sideways speed. Limit the rate
// at which the tracks can remove either, particularly on wet ground.
export function trackStep(car, gas, steer, brake, dt, grade, grip) {
  if (!(dt>0)) return;
  const v=car.speed, speed=Math.abs(v), lat=car._lat ?? 0;
  const running=car.ignition==='running' && !(car.damage>=1);
  const pivot=running && !brake ? steer : 0;
  const traction=grip*(1-.23*(car._ride?.mud ?? 0));
  const yawTarget=-pivot*Math.min(.92,5.6*traction/Math.max(1,speed));
  const yaw=approach(car.yaw ?? 0,yawTarget,dt*traction*(pivot ? 1.95 : 3.6));
  const limit=gas < 0 ? 6.3 : armour.tank.vmax;
  const thrust=gas*armour.tank.accel*Math.max(0,1-(speed/limit)**2)*traction;
  const drag=(gas ? .1 : .68)+speed*(.012+.085*Math.abs(yaw))+brake*6.6*traction;
  const next=approach(v+(thrust+grade)*dt,0,drag*dt);
  car.steer=0;
  car.driveLoad=Math.max(Math.abs(gas),Math.abs(yaw)*.65);
  car._aLong=(next-v)/dt;
  car._aLat=-next*yaw;
  car.speed=next;
  car.yaw=yaw;
  car._lat=approach(lat,0,dt*7.8*traction);
  car.heading+=yaw*dt;
  const co=Math.cos(car.heading), si=Math.sin(car.heading);
  car.x+=(co*car._lat-si*next)*dt;
  car.z-=(si*car._lat+co*next)*dt;
}
