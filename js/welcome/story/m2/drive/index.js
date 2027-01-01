import { MOBILE } from '../../../../mobile.js';
import { kindOf } from '../../../../vehicles.js';
import { releaseCar } from '../../car-release.js';
import { passenger } from '../../../kuba/passenger.js';
import { lines as kubaLines } from '../../../kuba/dialogue.js';
import { canInteract, phoneBusy } from '../../../activity.js';
import { stopped } from '../../../../ignition.js';
import { lines as vanLines } from '../../m4/dialogue.js';
import { stationMeet } from '../../../next/meet.js';
import { distance, STATION } from '../../../kuba/route.js';
import { STATION_HOST } from '../../../station-meet.js';
import { offset } from './site.js';
import { prepareCars } from './parked.js';
import { convoy } from './convoy.js';
import { firstArrival } from './arrival.js';

export { start } from './site.js';

const action=MOBILE?'Akce':'E';

function dialogue(ctx,mission) {
  let current;
  return {
    get busy(){return !!current;},
    say(id, take = id) {
      const line=current={age:0};
      const done=()=>{ if (line===current) current=null; };
      // The alternate speed takes share M1's recordings and captions.
      if (take!==id) line.clip=ctx.speakClip('dubina/mise/'+take,kubaLines[take],{transient:true,done});
      else if (id==='go') line.clip=ctx.speakClip('dubina/m4/go',[[0,'Ty',vanLines.go]],{transient:true,done});
      else line.clip=mission.say(id,done);
    },
    tick(dt) {
      // Other activities can interrupt the shared channel without a done
      // callback. A missing clip already has the host's subtitle fallback.
      if (current && (current.age+=dt)>14) this.stop();
    },
    stop() {
      const last=current;
      current=null;
      last?.clip?.stop();
    },
  };
}

export function mount(ctx,mission,companion,parked=prepareCars(ctx)) {
  const {player,game,storyCars}=ctx;
  const voice=dialogue(ctx,mission);
  let car,lead,kuba,keys,second,trip,meet,early;
  let phase='keys', age=0, taken=false, gone=0, retry=0, board=0;
  let ended=false, disposed=false, cut=false;
  let mask, intro=true;
  function maskEntry(on) {
    if (on && !mask) {
      const style=globalThis.document?.getElementById?.('action-hint')?.style;
      if (!style) return;
      mask={style,previous:style.visibility};
      style.visibility='hidden';
    } else if (!on && mask) {
      if (mask.style.visibility==='hidden') mask.style.visibility=mask.previous;
      mask=null;
    }
  }
  function enter(next) { phase=next; age=0; }
  function fail(reason) {
    ended=true;
    mission.fail(reason);
  }
  function wheel() { return offset(car,-car.wid*.5,kindOf(car.kind).axle); }
  function nearKeys() {
    return distance(player.pos,wheel())<2.1 && Math.abs(player.y-car.y)<1.5;
  }
  function walk() {
    return !game.car && !player.inCar && !player.boarding && !player.exiting &&
      !player.bike && !ctx.trains?.riding && !game.heli && !game.jet;
  }
  function direct() {
    const needKeys=phase==='keys';
    mission.target(needKeys?wheel():car,needKeys?'Klíčky · levé přední kolo':'Modrá Mazda RX-7');
    if (!walk()) return mission.hint('Vystup a dojdi k modré Mazdě');
    if (needKeys) return mission.hint(nearKeys()?'Vezmi klíčky z kola · '+action:
      'Najdi klíčky na levém předním kole modré Mazdy');
    mission.hint('Nasedni do modré Mazdy RX-7 · '+action);
  }
  function use() {
    if (!canInteract(ctx) || ended || disposed || player.boarding || player.exiting) return false;
    if (early?.posing) {
      early.stand();
      return true;
    }
    if ((phase==='greet' || phase==='reply') && voice.busy) return true;
    if (phase==='keys' && !taken && walk() && nearKeys()) {
      taken=true;
      mission.target(null);
      mission.hint('Prohlédni si klíčky');
      return true;
    }
    if (phase==='drive' && game.car===car) return trip.use();
    return false;
  }
  function collect() {
    if (phase==='keys') {
      if (!taken) return direct();
      if (voice.busy) return;
      enter('tag');
      cut=true;
      mission.hint('Žlutý štítek · 032');
      voice.say('tag');
      return;
    }
    if (phase==='tag' && !voice.busy && age>=2) {
      enter('service');
      voice.say('service');
      second.dispose();
    }
    if (phase!=='service') return;
    if (cut && age>=1) {
      cut=false;
      keys.dispose();
      storyCars.camReset();
    }
    if (!voice.busy && !cut) {
      delete car.storyWaiting;
      car.unlocked=true;
      car.ignition='running';
      storyCars.offer(car);
      enter('board');
      direct();
    }
  }
  function driver(dt) {
    const body=kuba.body;
    if (!['service','board'].includes(phase) || body.inCar) return;
    board+=dt;
    retry-=dt;
    if (!body.boarding && retry<=0) {
      body.boardVehicle(lead,0);
      retry=1;
    }
    if (board>9 && !companion) {
      // Another door or a pedestrian may repeatedly block the walk-up.
      body.cancelBoarding();
      body.setInCar(lead);
    }
  }
  function update(dt) {
    if (ended || disposed) return;
    if (!ctx.active) return maskEntry(false);
    if (ctx.vitals?.down?.()) return fail('Odvoz se nepodařil.');
    for (const c of [car,lead]) {
      if (!c.mesh.parent || c.damage>=1 || c.gone || c.sinking) {
        return fail(c===car?'Mazda je mimo provoz.':'Kubův Nissan je mimo provoz.');
      }
    }
    const driving=game.car===car;
    let together=false;
    voice.tick(dt);
    maskEntry(cut || ((phase==='greet' || phase==='reply') && voice.busy) || early?.posing || (phase==='keys' && walk() && nearKeys()) ||
      (phase==='drive' && driving && trip.offering));
    meet.update(dt,distance(player.pos,STATION_HOST));
    age+=dt;
    if (companion && phase==='keys' && !taken) {
      if (walk() && !phoneBusy(ctx)) companion.follow(dt,wheel());
    } else if (companion && !kuba.body.boarding && !kuba.body.inCar &&
        (phase==='keys' || phase==='tag' || phase==='service' || phase==='board') &&
        distance(kuba.body.pos,lead)>3) {
      // Only part company once the player has picked up the Mazda keys.
      // Approach along the driver's side before claiming the Nissan seat.
      companion.move(dt,offset(lead,-1.7,-1.35));
    } else if (early && phase==='exit') {
      together=early.join(dt);
    } else {
      driver(dt);
      const approaching=(phase==='exit' || (phase==='greet' && !early) || phase==='reply') &&
        !kuba.body.exiting && !kuba.body.doorAnim;
      kuba.update(dt,approaching);
    }
    if (phase==='keys' || phase==='tag' || phase==='service') return collect();
    if (phase==='board') {
      if (!driving) return direct();
      if (kuba.body.inCar!==lead || kuba.body.doorAnim) return mission.hint('Počkej na Kubu');
      delete lead.storyWaiting;
      lead.ai={};
      lead.ignition='running';
      lead._litT=Infinity;
      trip=convoy(ctx,mission,voice,lead,car,action);
      storyCars.camReset();
      enter('drive');
    }
    if (phase==='drive') {
      if (!driving && !(walk() && distance(car,STATION)<24 && distance(player.pos,car)<12)) {
        early?.release();
        gone+=dt;
        if (gone>75 || distance(player.pos,car)>140) return fail('Nechal jsi Mazdu na cestě.');
        return direct();
      }
      gone=0;
      const error=trip.step(dt);
      if (error) return fail(error);
      if (trip.first) {
        early??=firstArrival(ctx,car,lead,kuba,action);
        early.step(dt,mission);
      } else if (early) {
        early.release();
        early=null;
      }
      if (!trip.ready || (early && !walk())) return;
      enter('exit');
      lead.ignition='off';
      lead._litT=0;
      lead.ai=null;
      // The shared walk around the car remembers its hull in leave().
      // If the far side is blocked, the driver's real exit still has room.
      if (!kuba.leave()) kuba.body.beginExit();
      mission.target(early?car:STATION_HOST,early?'Kuba u Mazdy':'Pořadatel');
      if (early) return;
    }
    if (phase==='exit' || phase==='greet' || phase==='reply') {
      if (distance(car,trip.bay)>5 || !stopped(car) || car.airborne || !stopped(lead))
        return fail('Odjel jsi s Mazdou z parkoviště.');
      if (!canInteract(ctx)) return;
    }
    if (phase==='exit') {
      if (early) {
        early.step(dt,mission);
        if (!walk()) return mission.hint('Vystup a dojdi ke Kubovi');
        if (!together) {
          if (age>5 && distance(kuba.body.pos,player.pos)>3.5) {
            mission.target(kuba.body.pos,'Kuba u Mazdy');
            return mission.hint('Vrať se ke Kubovi u Mazdy');
          }
          return mission.hint('Počkej na Kubu u Mazdy');
        }
        mission.target(STATION_HOST,'Pořadatel');
      } else {
        if (!walk()) return mission.hint('Vystup z Mazdy · '+action);
        if (distance(player.pos,STATION_HOST)>11) return mission.hint('Dojdi ke Kubovi a pořadateli');
        if (kuba.body.exiting || (age<6 && distance(kuba.body.pos,STATION_HOST)>3))
          return mission.hint('Počkej na Kubu u pořadatele');
      }
      enter('greet');
      mission.hint('Kuba tě představuje pořadateli');
      kuba.body._cit.talk?.(1.9);
      voice.say('introduce');
      return;
    }
    if (phase==='greet' && early && !voice.busy) {
      enter('reply');
      player._cit.talk?.(.8);
      voice.say('go');
      return;
    }
    if ((phase==='greet' || phase==='reply') && !voice.busy) {
      if (!walk() || distance(player.pos,STATION_HOST)>12) return mission.hint('Dojdi ke Kubovi a pořadateli');
      ended=true;
      mission.complete();
    }
  }
  function afterCamera() {
    if (ended || disposed || !ctx.active) return;
    if (cut) return keys.closeup(ctx.camera,phase==='tag'?age:3);
    if (early?.posing) return early.frame();
    if ((phase==='greet' || phase==='reply') && voice.busy && canInteract(ctx) && player.speed<.15) {
      // When the player leads, the Nissan parks behind the Mazda. Show
      // both drivers across the aisle, with the organizer between the flags.
      const mid=(lead.x+car.x)*.5, span=Math.abs(STATION_HOST.x-mid);
      const x=mid+.16*(STATION_HOST.x-mid);
      ctx.camera.position.set(mid+.5+Math.min(age,3)*.3,car.y+4.4,-85.65-Math.max(0,span-8)*.55);
      ctx.camera.lookAt(x,car.y+.9,STATION.z+1);
      ctx.camera.updateMatrixWorld(true);
      maskEntry(true);
      return;
    }
    if (!intro || phase!=='keys') return;
    if (age>2.2 || taken || !walk() || player.speed>.35 || distance(player.pos,car)<4) {
      intro=false;
      return;
    }
    const eye=offset(car,7.1,-5+age*.35), centre=offset(car,0,2.7);
    ctx.camera.position.set(eye.x,car.y+3.45,eye.z);
    ctx.camera.lookAt(centre.x,car.y+.81,centre.z);
    ctx.camera.updateMatrixWorld(true);
    maskEntry(true);
  }
  function dispose() {
    if (disposed) return;
    disposed=true;
    maskEntry(false);
    voice.stop();
    early?.release();
    meet?.dispose();
    trip?.dispose();
    if (cut || phase==='greet' || phase==='reply') storyCars.camReset();
    keys?.dispose();
    second?.dispose();
    if (!companion) kuba?.dispose();
    releaseCar(ctx,mission,lead);
    releaseCar(ctx,mission,car);
  }
  try {
    const pair=parked.take();
    if (!pair) fail('Před nádražím není místo pro obě auta.');
    else {
      ({car,lead,keys,second}=pair);
      kuba=companion?.passenger ?? passenger(ctx,offset(lead,-1.7,-1.35));
      if (!companion) kuba.body.heading=Math.atan2(kuba.body.pos.x-player.pos.x,kuba.body.pos.z-player.pos.z);
      // The welcome flow suspends the organizer's interactive scene during
      // a mission. Bring back only its cast, flags and reserved parking.
      meet=stationMeet(ctx);
      voice.say('keys');
      direct();
    }
  } catch (error) {
    dispose();
    throw error;
  }
  return {update,use,afterCamera,dispose};
}
