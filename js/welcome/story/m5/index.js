import { HALL } from '../m4/site.js';
import { passenger } from '../../kuba/passenger.js';
import { storyRecording, playRecording } from '../../../audio.js';
import { releaseCar } from '../car-release.js';
import { waitingCar } from '../waiting.js';
import { fill } from '../../../fuel.js';
import { missionClock } from '../../../worldclock.js';
import { scenery } from '../../../prologue-kit.js';
import { Group } from 'three';
import { CAR, LOOKOUT, at, tags, dist } from './layout.js';
import { HIDEOUT } from './site.js';
import { bay } from './bay.js';
import { file } from './file.js';
import { nightShift } from './shift.js';

export const start = HALL;

const blocked = ctx => [...ctx.vehicles.cars].some(c=>dist(c,CAR)<(c.len ?? 5)*.5+2.7);
const park = ctx => ctx.storyCars.addCar('bmw',CAR.x,CAR.z,CAR.h,0xc51219);

export function stage(ctx) {
  if (blocked(ctx) || dist(ctx.player.pos,CAR)<2.7) return;
  const car=park(ctx);
  try {
    const kuba=passenger(ctx,LOOKOUT);
    return waitingCar(ctx,{car,kuba},()=>kuba.dispose());
  } catch (error) {
    ctx.storyCars.removeCar(car);
    throw error;
  }
}

function redBMW(ctx,free,mission,car) {
  free.push(()=>releaseCar(ctx,mission,car));
  car.story=true;
  car._lockTried=true;
  fill(car,18);
  // Same mark on Tereza's boot as on the tow truck in mission four.
  const group=new Group();
  car.mesh.add(group);
  const mark=scenery(group);
  free.push(()=>mark.dispose());
  mark.box(.39,.809,2.344,.34,.016,.018,0xc8bbb2,-.09);
  mark.box(.58,.792,2.344,.14,.012,.02,0x5c4645,.13);
  mark.finish();
  return car;
}

function report(wanted,free) {
  if (!wanted || wanted.heat()>0) return;
  if (!wanted.add('vniknuti')) return;
  const search=wanted.searchId(), heat=wanted.heat(), crime=wanted.lastCrime();
  // Cancelling in the phone must not erase a later, unrelated offence.
  free.push(()=>{
    if (wanted.searchId()===search && wanted.heat()===heat && wanted.lastCrime()===crime)
      wanted.clear();
  });
}

function createView(ctx,free,mission) {
  const waiting=mission.waiting?.take();
  if (waiting) free.push(()=>waiting.kuba.dispose());
  const car=redBMW(ctx,free,mission,waiting?.car ?? park(ctx));
  const plate=car.mesh.userData.registration;
  const keyTags=tags(plate);
  const room=bay(ctx,keyTags,free);
  const notes=file(plate,free);
  const kuba=waiting?.kuba ?? passenger(ctx,LOOKOUT);
  if (!waiting) free.push(()=>kuba.dispose());
  const body=kuba.body;
  const clock=missionClock(23.35/24,1800);
  if (clock) free.push(clock.dispose);
  let siren, retry=0, sound, locked=false;
  free.push(()=>siren?.stop(),()=>sound?.stop());
  function foley(id) {
    sound?.stop();
    sound=storyRecording(id,{level:.48});
  }
  function board(time) {
    if (body.inCar || body.boarding || time<retry || Math.abs(car.speed)>.25) return;
    retry=time+.7;
    kuba.board(car);
  }
  return {
    kubaPosition:kuba.position,
    car,plate,tags:keyTags,foley,
    paper:notes.show,
    camera(pos,shot,age) {
      if (shot==='inside' || shot==='yard') return room.camera(ctx.camera,pos,shot==='yard');
      const {camera}=ctx;
      const last=shot==='last', s=Math.sin(HIDEOUT.h), c=Math.cos(HIDEOUT.h);
      const side=5.9+Math.min(age,10)*.18;
      const eye=last ? {x:car.x-side*c-s*3,z:car.z+side*s-c*3} : at(-18.9+.2*age,2.1);
      const focus=last ? car : at(-13.65,4.2);
      camera.position.set(eye.x,car.y+(last ? 2.15+.24*age : 1.8),eye.z);
      camera.lookAt(focus.x,car.y+.96,focus.z);
      ctx.storyCars.aim?.(Math.atan2(eye.x-focus.x,eye.z-focus.z));
    },
    alarm() {
      siren=storyRecording('villa-alarm',{level:.39,loop:true});
      report(ctx.wanted,free);
    },
    lock() {
      if (!kuba.leave()) return false;
      car.ignition='off';
      car.unlocked=false;
      car._lockTried=true;
      locked=true;
      return true;
    },
    outside:()=>!body.inCar && !body.exiting,
    aboard:()=>body.inCar===car && car.seats?.[1]===body,
    pause(value) {
      notes.pause(value);
      if (value) siren?.set(0);
    },
    frame({dt,time,beam,seen,open,alarm,overhead,d,stage}) {
      clock?.tick(dt);
      notes.tick(dt);
      room.update(dt,time,beam,seen,open,alarm,overhead,d<140);
      if (siren) {
        if (d>=85) { siren.stop(); siren=null; }
        else siren.set(.39*Math.min(1,(85-d)/68));
      }
      if (stage==='flee') board(time);
      if (!body.inCar && !body.boarding && !body.exiting) {
        const pos=ctx.player.pos;
        body.heading=Math.atan2(body.pos.x-pos.x,body.pos.z-pos.z);
      }
      kuba.update(dt,false);
      if (locked && !body.inCar && !body.exiting && !body.doorAnim) {
        sound?.stop();
        sound=playRecording('car_lock',{level:.66});
        locked=false;
      }
    },
  };
}

export function mount(ctx,mission) {
  const free=[];
  function dispose() {
    while (free.length) {
      try { free.pop()(); }
      catch (err) { console.warn('[Noční směna] Úklid',err); }
    }
  }
  try {
    if (!mission.waiting && blocked(ctx)) {
      mission.fail('U vrat není místo pro BMW. Přeparkuj k bráně.');
      return {update(){},use:()=>false,dispose};
    }
    const view=createView(ctx,free,mission);
    const scene=nightShift(ctx,mission,view);
    free.push(scene.dispose);
    return {...scene,kubaPosition:view.kubaPosition,dispose};
  } catch (error) {
    dispose();
    throw error;
  }
}
