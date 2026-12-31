import { makeCitizen } from '../../../citizen.js';
import { setDriver } from '../../../cardoor.js';
import { seatAnchor } from '../../../vehicles.js';
import { SIT_DROP, seatX } from '../../../seating.js';
import { contactFloor } from '../../../characters/ground-probe.js';
import { AUCTION } from './site.js';
import { distance } from './road.js';
import { props } from './props.js';
import { releaseCar } from '../car-release.js';

export function filmSet(ctx) {
  const {world, scene, storyCars, parkingLots} = ctx;
  const cars = new Map(), actors = new Set();
  let guide, bait, thief, gate, release, old, taken=false;
  const floor = (x,z) => contactFloor(world,x,z,world.walkY(x,z));
  function reserve(stall) {
    return !!old?.(stall) || (stall.x>144 && stall.x<182 && Math.abs(stall.z+72)<6) ||
      Math.hypot(stall.x+80126,stall.z+8611)<34;
  }
  function actor(desc) {
    const person = makeCitizen(desc);
    actors.add(person);
    scene.add(person.group);
    return person;
  }
  function remove(person) {
    if (!actors.delete(person)) return;
    person.group.removeFromParent();
    person.dispose();
  }
  function seat(car,person) {
    cars.get(car).person=person;
    person.sitPose(1,1);
    const p = seatAnchor(car,0);
    car.mesh.add(person.group);
    person.group.position.set(seatX(p.x),p.y-SIT_DROP,p.z);
    person.group.rotation.y=0;
    car.seats=[person];
    car.ai={};
    setDriver(car,{jacket:0x333942,cit:person});
  }
  function vehicle(kind,at,color) {
    const car=storyCars.addCar(kind,at.x,at.z,at.h,color);
    const item={};
    cars.set(car,item);
    // addCar also offers its driver seat for E. These four are scenery,
    // never loan cars. They remain in the physical vehicles collection.
    const index=ctx.parked.indexOf(car);
    if (index!==-1) ctx.parked.splice(index,1);
    car.story=true;
    car._lockDraw=1;
    car.y=car.mesh.position.y=floor(car.x,car.z);
    car._grounded=true;
    item.prop=props(car.mesh);
    if (kind==='truck') item.hook=item.prop.keys(at.number);
    else item.prop.glass();
    return car;
  }
  function drop(car,mission) {
    const item=cars.get(car);
    if (!item) return;
    cars.delete(car);
    item.prop?.dispose();
    if (item.person) {
      setDriver(car,null);
      car.seats=null;
      remove(item.person);
    }
    if (mission) releaseCar(ctx,mission,car);
    else storyCars.removeCar(car);
  }
  function clearMeet() {
    remove(guide);
    if (!taken) remove(thief);
    guide=thief=null;
  }
  return {
    prepare() {
      old=parkingLots?.reservedBays;
      release=parkingLots?.reserveBays?.(reserve);
    },
    get guideSpot() { return guide?.group.position; },
    meet() {
      if (bait) return bait;
      const at = [157,151,161,178].map(x=>({x,z:-70.8,h:1.55})).find(a=>
        distance(a,ctx.player.pos)>2.6 && ![...ctx.vehicles.cars].some(c=>
          Math.abs(a.x-c.x)<2.4+c.len*.5 && Math.abs(a.z-c.z)<1.25+
            (Math.abs(Math.cos(c.heading))*c.len+Math.abs(Math.sin(c.heading))*c.wid)*.5));
      if (!at) return null;
      bait = vehicle('fabia',at,0xce241a);
      guide=actor({uid:'vasek',archetype:'man',jacket:0x525f4d});
      guide.group.position.set(at.x-2.45,floor(at.x-2.45,at.z+1.6),at.z+1.6);
      guide.standPose();
      return bait;
    },
    brief(t,cue) {
      const {x,z}=guide.group.position;
      const p=ctx.player.pos;
      guide.group.rotation.y=Math.atan2(x-p.x,z-p.z);
      guide.standPose();
      const speaking=['plates','yellow','lot'].includes(cue);
      guide.mouth?.(speaking ? Math.abs(Math.sin(t*12))*.65 : 0);
      if (speaking) {
        guide.parts.armR.rotation.x=.43+.19*Math.sin(t*3);
        guide.parts.elbowR.rotation.x=cue==='yellow' ? .85 : .49;
      }
    },
    steal(car,t) {
      if (taken) return true;
      if (!thief) thief=actor({avatar:'m12',seed:784,jacket:0x333942});
      const x=car.x+Math.max(0,4.4-t*2.15), z=car.z+1.33;
      thief.group.position.set(x,floor(x,z),z);
      thief.group.rotation.y=t<2?Math.PI/2:0;
      thief.walk(t*1.7,t<2?1:0,0,1.8);
      if (t>2.42) { seat(car,thief); taken=true; }
      return taken;
    },
    clearMeet,
    truck: bay=>vehicle('truck',bay,0xcfd1d6),
    depart(car) {
      cars.get(car).hook.visible=false;
      seat(car,actor({avatar:'m20',seed:497,jacket:0x333942}));
    },
    move(car,{x,z,h,speed,steer}) {
      car.x=x;
      car.z=z;
      car.heading=h;
      car.speed=speed;
      car.steer=steer;
      car.y=world.surfaceY(x,z,car.y).y;
      car.mesh.position.set(x,car.y,z);
      car.mesh.rotation.y=h;
    },
    limit(car) {
      // Respect slower traffic queued in the same lane. The player's
      // deliberate overtake is handled by the tailing rules.
      const f=-Math.sin(car.heading), g=-Math.cos(car.heading);
      let limit=Infinity;
      for (const other of ctx.vehicles.cars) {
        if (other===car || !other.mesh.visible || Math.abs(car.y-other.y)>3) continue;
        const x=other.x-car.x, z=other.z-car.z;
        if (Math.abs(x)>62 || Math.abs(z)>62 || Math.abs(x*g-z*f)>2.15) continue;
        const ahead=x*f+z*g;
        if (ahead<=0) continue;
        const gap=ahead-(car.len+other.len)*.5;
        limit=Math.min(limit,Math.max(0,(gap-2)*.7+Math.max(0,other.speed*Math.cos(other.heading-car.heading))));
      }
      return limit;
    },
    garage() {
      if (gate) return;
      gate=props(scene);
      gate.gate(world.walkY(AUCTION.x,AUCTION.z));
    },
    drop,
    dispose(mission) {
      for (const car of cars.keys()) drop(car,mission);
      for (const person of actors) remove(person);
      gate?.dispose();
      if (release && parkingLots.reservedBays===reserve) {
        release();
        parkingLots.reservedBays=old;
      }
    },
  };
}
