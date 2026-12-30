import { HALL } from '../m4/site.js';
import { passenger } from '../../kuba/passenger.js';
import { storyRecording, playRecording } from '../../../audio.js';
import { detachCabin } from '../../../vehicles.js';
import { shutDoors } from '../../../cardoor.js';
import { fill } from '../../../fuel.js';
import { devTimeMode, overrideTod, tod } from '../../../worldclock.js';
import { scenery } from '../../../prologue-kit.js';
import { Group } from 'three';
import { CAR, LOOKOUT, at, tags, dist } from './layout.js';
import { HIDEOUT } from './site.js';
import { bay } from './bay.js';
import { file } from './file.js';
import { nightShift } from './shift.js';

export const start = HALL;

function night(free) {
  // The world keeps ticking underneath. Never reset a shared clock, an
  // existing story override or someone's paused dev preview on teardown.
  const own=devTimeMode()==='auto';
  let last;
  free.push(()=>{ if (own && tod()===last) overrideTod(null); });
  return time=>{
    if (own && (last===undefined || tod()===last)) {
      last=23.35/24+Math.min(time,1800)/86400;
      overrideTod(last);
    }
  };
}

function redBMW(ctx,free) {
  const {player,storyCars}=ctx;
  const car=storyCars.addCar('bmw',CAR.x,CAR.z,CAR.h,0xc51219);
  free.push(()=>storyCars.removeCar(car));
  free.push(()=>detachCabin(car));
  free.push(()=>shutDoors(car));
  free.push(()=>{
    if (player.boarding?.veh===car) player.cancelBoarding();
    if (player.exiting?.veh===car) {
      const {tx,ty,tz}=player.exiting;
      player.exiting=null;
      player.pos.x=tx;
      player.pos.z=tz;
      player.y=ty;
      player.mesh.position.set(tx,ty,tz);
    }
    if (player.doorAnim?.veh===car) player.doorAnim=null;
  });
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

function createView(ctx,free) {
  const clock=night(free);
  const car=redBMW(ctx,free);
  const plate=car.mesh.userData.registration;
  const keyTags=tags(plate);
  const room=bay(ctx,keyTags,free);
  const notes=file(plate,free);
  const kuba=passenger(ctx,LOOKOUT);
  free.push(()=>kuba.dispose());
  const body=kuba.body;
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
      clock(time);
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
    const blocked=[...ctx.vehicles.cars].some(c=>dist(c,CAR)<(c.len ?? 5)*.5+2.7);
    if (blocked) {
      mission.fail('U vrat není místo pro BMW. Přeparkuj k bráně.');
      return {update(){},use:()=>false,dispose};
    }
    const scene=nightShift(ctx,mission,createView(ctx,free));
    free.push(scene.dispose);
    return {...scene,dispose};
  } catch (error) {
    dispose();
    throw error;
  }
}
