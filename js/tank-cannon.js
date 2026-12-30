import { Vector3 } from 'three';
import { bore, kickGun } from './police-gear.js';
import { trace, pointAt } from './foot-trace.js';

const RANGE=320, SPEED=245, RELOAD=4.8;

export function aimGun(car,yaw,elevation) {
  const aim=car.gunAim ??= {};
  aim.yaw=yaw;
  aim.pitch=Math.max(-.14,Math.min(.28,(.16-elevation)*.48));
}

export function tankHint(mobile,ignition) {
  if (mobile) return ignition || 'Tažením miř · Kanón vystřelí';
  const controls='<kbd>WASD</kbd> jízda · pravým táhni pro míření · <kbd>C</kbd> přiblížit · <kbd>V</kbd> nebo klik pro výstřel · <kbd>E</kbd> ven';
  return ignition ? controls+'<br>'+ignition : controls;
}

function operational(c) {
  return c?.armourKind==='tank' && c.gunAim && !c.pursuit && !c.rocketWreck && !c.sinking &&
    c.ignition==='running' && !(c.damage>=1);
}

// The sight and the projectile use the same world ray. Trace each new
// segment against the live scene so a moving car can enter or leave it.
// The shell outlives its driver and never consumes the aircraft magazine.
export class TankCannon {
  constructor({weapons,gunfire,combat,player,peds,cars}) {
    this.weapons=weapons;
    this.gunfire=gunfire;
    this.combat=combat;
    this.player=player;
    this.peds=peds;
    this.cars=cars;
    this.live=[];
    this.refresh=0;
  }

  cast(from,dir,length,cars) {
    return trace(this.weapons.world,from,dir,length,cars,this.combat.targets);
  }

  status(car) {
    if (!operational(car)) return 'Kanón mimo provoz';
    if (car.cannonReload>0) return 'Nabíjím '+car.cannonReload.toFixed(1).replace('.',',')+' s';
    if (this.owner===car && this.blocked) return 'Překážka u hlavně';
    return bore(car)?.ready ? 'Kanón nabit' : 'Zaměřuji';
  }

  sight(car,dt) {
    const m=bore(car);
    if (!m || !operational(car)) return null;
    if (this.owner!==car || (this.refresh-=dt)<=0) {
      this.owner=car;
      this.refresh=.1;
      const cars=this.cars().filter(c=>c!==car);
      const length=m.breech.distanceTo(m);
      const hit=this.cast(m.breech,m.direction,RANGE+length,cars);
      this.blocked=hit && hit.distance<length;
      this.distance=hit ? hit.distance-length : RANGE;
      this.far=!hit;
    }
    return {...pointAt(m,m.direction,this.distance),far:this.far};
  }

  fire(car) {
    const m=bore(car);
    if (!operational(car) || !m || !m.direction.lengthSq() || car.cannonReload>0 ||
        car.seats?.[0]!==this.player || this.player.inCar!==car) return false;
    const cars=this.cars().filter(c=>c!==car);
    // A long barrel may stick into a building or a vehicle beside us.
    if (this.cast(m.breech,m.direction,m.breech.distanceTo(m),cars)) {
      this.blocked=true;
      return false;
    }
    const dir=m.direction.clone(), origin=new Vector3().copy(m);
    const round={car,dir,origin,travel:0,end:RANGE};
    this.live.push(round);
    this.gunfire.sounds.cannon(m.x,m.y,m.z);
    this.gunfire.fx?.fire(origin,dir,RANGE,null,null,false,true,()=>m,round);
    kickGun(car,this.weapons.fx.dust);
    this.weapons.shake=Math.max(this.weapons.shake,.42);
    // Resolve the impulse in the hull frame even when firing broadside.
    const si=Math.sin(car.heading), co=Math.cos(car.heading);
    car.speed+=.47*(si*dir.x+co*dir.z);
    car._lat-=.47*(co*dir.x-si*dir.z);
    car.cannonReload=RELOAD;
    return true;
  }

  step(dt) {
    for (let i=this.live.length-1;i>=0;i--) {
      const r=this.live[i], cars=this.cars().filter(c=>c!==r.car);
      const length=Math.min(RANGE-r.travel,SPEED*dt);
      const hit=this.cast(pointAt(r.origin,r.dir,r.travel),r.dir,length,cars);
      r.travel+=hit ? hit.distance : length;
      if (!hit && r.travel<RANGE) continue;
      r.end=r.travel;
      this.live.splice(i,1);
      if (!hit) continue;
      const {x,y,z}=hit.point;
      const injury=(hit.kind==='body' || hit.kind==='head') && hit.source?.hurt &&
        this.combat.bullet(hit,150,this.player);
      const vehicle=hit.kind==='car' ? hit.object : null;
      this.weapons.detonate(x,y,z,hit.kind==='wall' ? hit.object : null,
        {cars,peds:this.peds},{owner:r.car,vehicle,origin:injury ? null : r.origin});
      this.refresh=0;
    }
  }
}
