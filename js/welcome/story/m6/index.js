import { HIDEOUT } from '../m5/site.js';
import { fill } from '../../../fuel.js';
import { climate, sunHeight } from '../../../climate.js';
import { devTimeMode, overrideTod, tod } from '../../../worldclock.js';
import { doorOpen, shutDoors } from '../../../cardoor.js';
import { detachCabin } from '../../../vehicles.js';
import { SERVICE } from './site.js';
import { BEND, FOREST, TURN, course, distance, outOfSight, parking } from './route.js';
import { dialogue } from './lines.js';
import { pursuit } from './patrol.js';
import { inspection } from './search.js';
import { atBoot, luggage } from './trunk.js';

export const start = HIDEOUT;

const still = car => !car.air && Math.hypot(car.speed, car._lat ?? 0)<.24;
const arrived = car => distance(car,SERVICE)<6.8 && still(car);
const hurry = 'Vystup a hned se pohni ke kufru, ať dveře zůstanou otevřené.';

// Pick civil dawn from the current season. Never replace a room clock,
// someone else's cinematic light or a paused developer preview.
function morning() {
  if (devTimeMode()!=='auto') return null;
  let hour=4.5;
  if (climate.solar) {
    hour=2;
    while (hour<9 && sunHeight(climate.solar,hour)<-.09) hour+=1/60;
  }
  const first=hour/24;
  let current=first;
  overrideTod(current);
  return {
    tick(dt) {
      if (tod()!==current) return;
      current=Math.min(first+1/100,current+dt/86400);
      overrideTod(current);
    },
    dispose() { if (tod()===current) overrideTod(null); },
  };
}

export function mount(ctx, mission) {
  const {player,game,storyCars}=ctx;
  const road=course(), tail=pursuit(ctx,road), speech=dialogue(mission);
  let bmw, trunk, search, phase='meet', marker, disposed=false, ended=false;
  let alarm=false, warned=false, turned=false, plan=false, chased=false;
  let countdown=0, shutter=0, leftAt, parkingPoint, away=0, dawn;

  function target(p,label) {
    if (marker===p) return;
    marker=p;
    mission.target(p,label);
  }
  function fail(why) {
    if (ended) return;
    ended=true;
    mission.fail(why);
  }
  function dispose() {
    if (disposed) return;
    disposed=true;
    dawn?.dispose();
    speech.stop();
    search?.dispose();
    trunk?.dispose();
    tail.dispose();
    if (!bmw) return;
    // The phone can cancel mid-animation. Release only this car's handoff.
    if (player.boarding?.veh===bmw) player.cancelBoarding();
    if (player.exiting?.veh===bmw) {
      const {tx,ty,tz}=player.exiting;
      player.exiting=null;
      player.pos.x=tx;
      player.pos.z=tz;
      player.y=ty;
      player.mesh.position.set(tx,ty,tz);
    }
    if (player.doorAnim?.veh===bmw) player.doorAnim=null;
    shutDoors(bmw);
    detachCabin(bmw);
    storyCars.removeCar(bmw);
  }

  function begin() {
    const bay=parking(ctx);
    if (!bay) return fail('U BMW není místo. Přeparkuj kousek od značky.');
    dawn=morning();
    bmw=storyCars.addCar('bmw',bay.x,bay.z,bay.h,0xc51219);
    bmw.story=bmw.unlocked=true;
    fill(bmw,18);
    trunk=luggage(ctx,bmw);
    target(bmw,'Terezino BMW');
    mission.hint(game.car?'Přesedni do červeného BMW.':'Nasedni do červeného BMW.');
    speech.play('favour','sister','scared','call');
  }

  function drive(dt) {
    // The host can complete a voluntary exit between two mission frames.
    // Accept the same stop if the driver pressed E just as the car settled.
    const alreadyOut=!game.car && !player.inCar && alarm && turned &&
      distance(bmw,FOREST)<8.5 && still(bmw) && doorOpen(bmw)>.9 &&
      Math.cos(bmw.heading-FOREST.h)>.75 && outOfSight(tail.car,bmw);
    if (alreadyOut) {
      parkingPoint={x:bmw.x,z:bmw.z};
      phase='stop';
      target(null);
      return cover(dt);
    }
    if (game.car!==bmw) {
      target(bmw,'Terezino BMW');
      mission.hint(game.car?'Přesedni do červeného BMW.':'Nasedni za volant červeného BMW.');
      return;
    }
    phase='drive';
    const {progress,away:off}=road.project(bmw);
    if (bmw.ignition==='off' && !(turned && alarm && distance(bmw,FOREST)<8.5)) {
      mission.hint('Nastartuj BMW · podrž F nebo tlačítko motoru.');
      return;
    }
    if (!alarm && off<28 && progress>55 && (speech.idle || progress>155)) {
      alarm=true;
      speech.play('stolen','tail','stop');
    }
    if (alarm) {
      tail.follow(progress,dt);
      if (off>115 || progress<10) {
        away+=dt;
        if (away>12) return fail('Hlídka ti odřízla cestu. Drž se trasy kolem garáží.');
      } else away=0;
    }
    if (!turned && progress>road.turn+20 && off<25) turned=true;
    const goal=turned ? FOREST : BEND;
    target(goal,turned?'Úkryt před mostkem':'Odbočka u garáží');
    if (!alarm) {
      mission.hint('Vyjeď po Hůrce ke garážím.');
      return;
    }
    if (!turned) {
      if (!warned && road.turn-progress<128) {
        warned=true;
        speech.next('garages');
      }
      mission.hint(distance(bmw,TURN)<105 ? 'U konce garáží zpomal a zahni doleva.' : 'Ujeď hlídce směrem ke garážím.');
      return;
    }
    const gap=distance(bmw,FOREST);
    if (!plan && gap<210) { plan=true; speech.play('door'); }
    if (gap>80) {
      mission.hint('Pokračuj podél zahrad až k lesu.');
    } else if (gap>8.5) {
      mission.hint('Drž se vpravo a zastav u značky před mostkem.');
    } else if (!outOfSight(tail.car,bmw)) {
      mission.hint('Ještě tě vidí. Popojeď doprava za roh domku.');
    } else if (Math.cos(bmw.heading-FOREST.h)<.75) {
      mission.hint('Srovnej auto přídí k mostku.');
    } else if (!still(bmw)) {
      mission.hint('Brzdi! Vystup a hned běž ke kufru.');
    } else {
      target(null);
      parkingPoint={x:bmw.x,z:bmw.z};
      phase='stop';
      mission.hint(hurry);
    }
  }

  function cover(dt) {
    if (distance(bmw,parkingPoint)>1.65 || !still(bmw)) {
      if (!countdown && game.car===bmw) { phase='drive'; return; }
      return fail('BMW se rozjelo. Než vystoupíš, úplně zastav.');
    }
    if (!countdown && game.car===bmw) {
      mission.hint(hurry);
      return;
    }
    if (!countdown) { speech.play('hide'); countdown=16; }
    countdown-=dt;
    const ready=phase==='shut' && trunk.closed;
    if (!ready && countdown<=0) return fail('Hlídka tě našla. Zavři za sebou kufr včas.');
    if (ready) shutter+=dt;
    // He heads back to the fork after the false lead. A quick player
    // shortens the wait, a late one can still get caught with the lid up.
    if (ready || countdown<=13) {
      if (tail.arrive(bmw,dt)) {
        if (!ready) return fail('Hlídka tě našla. Nech dveře otevřené a zavři za sebou kufr.');
        search=inspection(ctx,bmw,tail.car);
        phase='search';
        mission.hint('Ani hnout. Počkej, až odběhnou oba.');
        return;
      }
    }
    const time=' · '+Math.max(1,Math.ceil(countdown))+' s';
    if (game.car===bmw) mission.hint(hurry+time);
    else if (phase==='stop') {
      if (player.doorAnim?.veh===bmw && player.doorAnim.outside) mission.hint('Hned se pohni!'+time);
      else if (doorOpen(bmw)<.9) mission.hint('Zavřel jsi dveře. Nasedni a při výstupu hned běž.'+time);
      else mission.hint(atBoot(player,bmw)?'E / Akce · Otevři kufr'+time:'Utíkej za zadní nárazník.'+time);
    } else if (phase==='lid') {
      if (!atBoot(player,bmw)) mission.hint('Vrať se za BMW.'+time);
      else mission.hint((trunk.openWide?'E / Akce · Schovej se do kufru':'Kufr se otevírá…')+time);
    } else if (phase==='inside') {
      mission.hint((trunk.seated?'E / Akce · Zavři za sebou kufr':'Lezeš do kufru…')+time);
    } else mission.hint('Zůstaň potichu. Hlídka se vrací.');
  }

  function escape() {
    if (chased && arrived(bmw)) {
      phase='service';
      speech.play('ultimatum','wait');
      mission.hint('Vystup u dílny a počkej na Kubu.');
      return;
    }
    if (game.car!==bmw) {
      mission.hint(chased ? 'Vrať se k BMW a dovez ho do servisu.' : 'Vrať se k otevřeným dveřím a odjeď.');
      target(bmw,'Terezino BMW');
      return;
    }
    if (bmw.ignition==='off') {
      mission.hint('Nastartuj · podrž F nebo tlačítko motoru.');
      return;
    }
    if (!chased && Math.abs(bmw.speed)>1.8 && distance(leftAt,bmw)>2.4) {
      chased=true;
      speech.play('driving','laugh');
    }
    if (!chased) { mission.hint('Vyjeď přes mostek dřív, než se vrátí.'); return; }
    target(SERVICE,SERVICE.label);
    if (distance(leftAt,bmw)>125) tail.dispose();
    if (distance(bmw,SERVICE)<65) mission.hint('Zajeď mezi přístřešek a dílnu. Zastav u značky.');
    else if (distance(leftAt,bmw)<120) mission.hint('Přes mostek a rovně po polní cestě.');
    else mission.hint('Dovez BMW do servisu ve Starém Hradišti.');
  }

  function use() {
    if (disposed || ended || !ctx.active) return false;
    if (phase==='safe') {
      trunk.release();
      phase='out';
      return true;
    }
    if (phase==='search' || phase==='shut' || phase==='out') return true;
    if (phase==='inside') {
      if (trunk.seated) { trunk.close(); phase='shut'; }
      return true;
    }
    if (game.car || !atBoot(player,bmw)) return false;
    // This car's rear action takes priority over the hunting inventory.
    if (phase==='stop' && !player.doorAnim && doorOpen(bmw)>=.9) {
      trunk.open();
      phase='lid';
    } else if (phase==='lid' && trunk.openWide) {
      trunk.hide();
      phase='inside';
    } else if (phase==='escape' || phase==='meet' || phase==='drive') {
      mission.hint('K volantu se dostaneš zleva.');
    } else if (phase==='service') mission.hint('Počkej u BMW na Kubu.');
    return true;
  }

  function update(dt) {
    if (disposed || ended || !ctx.active) return;
    if (bmw.damage>=1 || bmw.gone || bmw.sinking || !bmw.mesh.parent) return fail('BMW už do servisu nedojede.');
    if (ctx.vitals?.down?.()) return fail('Nedostal ses do servisu.');
    dawn?.tick(dt);
    if (game.car!==bmw && distance(game.car ?? player.pos,bmw)>95)
      return fail('Nechal jsi Terezino BMW za sebou.');
    speech.update();
    trunk.update(dt,tail.car);
    if (phase==='meet' || phase==='drive') drive(dt);
    else if (phase==='search') {
      if (search.advance(dt,speech)) {
        phase='safe';
        mission.hint('Jsou pryč. E / Akce · Vylez z kufru.');
      }
    } else if (phase==='out') {
      if (!trunk.openWide) return;
      trunk.emerge();
      trunk.close();
      search.dispose();
      search=null;
      leftAt={x:bmw.x,z:bmw.z};
      storyCars.offer(bmw);
      phase='escape';
      escape();
    } else if (phase==='escape') escape();
    else if (phase==='service') {
      if (!arrived(bmw)) { phase='escape'; return; }
      if (game.car!==bmw && distance(game.car ?? player.pos,bmw)>=12) {
        target(bmw,'Terezino BMW');
        return mission.hint('Vrať se k BMW u dílny. Kuba je na cestě.');
      }
      if (!player.inCar && !game.car && !player.doorAnim && distance(player.pos,bmw)<12 && speech.idle) {
        ended=true;
        mission.complete();
      } else mission.hint(player.inCar?'Vystup u dílny.':'Počkej u BMW na Kubu.');
    } else if (phase!=='safe') cover(dt);
  }
  function afterCamera() {
    if (!disposed && !ended && ctx.active) trunk.shot(search,shutter);
  }
  try { begin(); } catch (e) { dispose(); throw e; }
  return {update,use,afterCamera,dispose};
}
