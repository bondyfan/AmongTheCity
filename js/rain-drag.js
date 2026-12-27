import { basin, filmDepth } from './puddles.js';
import { drawdown, poolDepth } from './rain-pools.js';
import { snowCover } from './snow-contact.js';
import { wheelPoint } from './ground-contact.js';
import { climate } from './climate.js';

function wheelDrag(speed,depth,film=0) {
  return Math.min(26,(.0028*film + 4.6*depth*depth)*speed*speed);
}

function slow(car,dt,mass,speed,resistance) {
  if (!resistance) return;
  // Analytic quadratic drag cannot reverse the vehicle or hold it at rest.
  const rate=.25*resistance*Math.sqrt(1.45/Math.max(.7,mass))/speed;
  const scale=1/(1+rate*dt);
  const vx=car.speed, vz=car._lat ?? 0;
  car.speed=vx*scale;
  car._lat=vz*scale;
  car._aLong=(car._aLong ?? 0)-(vx-car.speed)/dt;
  car._aLat=(car._aLat ?? 0)-(vz-car._lat)/dt;
}

// Sweep each grounded tyre. Small pools displace a thin film, while a
// flooded axle pushes a bow wave. Resistance follows speed squared until
// the tread sheds water. Cap the force per wheel, before combining them.
export function rainDrag(car, world, dt, weather, mass) {
  const {wet,snow}=weather, loss=drawdown(weather);
  const speed=Math.hypot(car.speed,car._lat ?? 0);
  if (speed<.1 || dt<=0 || car.air) return;
  let resistance=0;
  for (const w of car._ride.wheels) {
    if (!w.grounded || w.id==null || w.onWater || w.track.span!=null) continue;
    const steps=Math.min(12, Math.max(1,Math.ceil(Math.hypot(w.dx,w.dz)/.32)));
    const cover=snowCover(snow,w.x,w.z,w);
    for (let j=0;j<steps;j++) {
      const t=(j+.5)/steps;
      const x=w.x-t*w.dx, z=w.z-t*w.dz;
      const depth=poolDepth(world,x,z,w.y,loss);
      const film=w.id>=4 ? filmDepth(basin(x,z,wet),w,wet,cover) : 0;
      resistance+=wheelDrag(speed,depth,film)/steps;
    }
  }
  slow(car,dt,mass,speed,resistance);
}

// Nearby traffic has a lane body but no tyre telemetry. Sample only
// already surveyed pools, leaving distant timetables and network poses alone.
const point={};
export function trafficRainDrag(body,world,y,dt,mass) {
  if (climate.wet<.44 || body.speed<.1 || dt<=0 || !world?.built) return;
  const loss=drawdown(climate);
  if (loss>=.30) return;
  const rx=Math.cos(body.heading), rz=-Math.sin(body.heading);
  let resistance=0;
  for (let i=0;i<4;i++) {
    wheelPoint(point,body,i,rx,rz);
    resistance+=wheelDrag(body.speed,poolDepth(world,point.x,point.z,y,loss,false));
  }
  slow(body,dt,mass,body.speed,resistance);
}
