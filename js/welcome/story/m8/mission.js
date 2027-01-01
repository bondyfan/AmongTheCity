import { d11Locate } from '../../../d11.js';
import { parkMotion } from '../../../carcontrol.js';
import { isPursued } from '../../police-rule.js';
import { dialogue } from './lines.js';
import { start, distance, bays, keysAt, motorway, BERANKA, LOT, escapeRoute, GAP } from './road.js';
import { driver, pursuit } from './pursuit.js';
import { AUCTION } from './site.js';

const stopped = car => car && !car.air && !car.airborne && Math.hypot(car.speed, car._lat??0)<.42;
const lost = car => car && (car.damage>=1 || car.gone || car.sinking || (car.mesh && !car.mesh.parent));
const action = 'E / Akce';
const cutAvailable = (ctx,car) => stopped(car) && ctx.player.inCar===car && !ctx.player.doorAnim &&
  !ctx.player.exiting && !ctx.player.boarding && distance(car,start)<155 && !car.trailer;

export function run(ctx,mission,set,tilesReady) {
  const {world, player, game} = ctx;
  const speech = dialogue(mission);
  const tags = bays(Math.floor(Math.random()*3));
  const shoulder = motorway(GAP,4.92);
  const parked = game.car ?? ctx.career?.ownedVehicle?.() ?? ctx.loanCar;
  let stage='meet', age=0, elapsed=0, dead=false, ended=false;
  let bait, escape, cutCar, convoy, selected, chase, lastPin, gpsKm, clue, shot, filming=false;
  let pinTime=0, bad=0, delay=0, stuck=0, warpFailed=false, hud='', lastFetch=0;
  const here = () => game.car || player.pos;
  const walking = () => !game.car && !player.inCar && !player.boarding && !player.exiting &&
    !player.doorAnim && !player.bike && !game.heli && !game.jet && !ctx.trains?.riding;
  const active = () => !dead && !ended && ctx.active;
  const enter = name => { stage=name; age=0; };
  function hint(value) {
    if (hud!==value) mission.hint(hud=value);
  }
  function mark(at,name) {
    mission.target(at,name);
    lastPin=at;
    pinTime=0;
  }
  function fail(why) {
    ended=true;
    mission.fail(why);
  }
  function dropBait() {
    set.clearMeet();
    if (bait) set.drop(bait);
    bait=null;
  }
  function dispose() {
    if (dead) return;
    dead=true;
    try { speech.dispose(); }
    finally {
      if (filming) ctx.camReset?.();
      set.dispose(mission);
    }
  }

  // This is an opt-in time cut at the meet, while driving the same car.
  // Never finish a pending transfer after the player moved, got out or
  // cancelled. The shoulder sits outside the two through lanes.
  function transfer() {
    const {x,z,h}=shoulder;
    if (game.car!==cutCar || !cutAvailable(ctx,cutCar)) {
      enter('gps');
      return;
    }
    // The streamer still follows the player in Pardubice. It can already
    // have evicted the distant buildings before our next update. State 3
    // retains the indexed road and its shoulder. Never place on flat y=0.
    const city=world.city;
    const tile=city.tileAt?.(Math.floor(x/city.tile),Math.floor(z/city.tile));
    const roadReady=tile?.state===3 || tilesReady(city,x,z,85);
    const ready = roadReady && world.terrain.ready(x,z);
    if (!ready && age<34) {
      if (age-lastFetch>1) {
        lastFetch=age;
        if (roadReady) world.terrain.ensure(x,z,450);
        else if (tile?.state===0) city.ensureTiles(x,z)?.catch?.(()=>{});
      }
      return;
    }
    if (!ready || [...ctx.vehicles.cars].some(c=>distance(c,shoulder)<10)) {
      warpFailed=true;
      enter('gps');
      ctx.hint?.('Přesun není dostupný. Pokračuj podle mapy.');
      return;
    }
    const y=world.surfaceY(x,z).y;
    parkMotion(cutCar);
    Object.assign(cutCar,{x,z,y,heading:h});
    cutCar.dryStart={x,z,y,heading:h};
    cutCar.mesh.position.set(x,y,z);
    cutCar.mesh.rotation.y=h;
    player.pos.x=x;
    player.pos.z=z;
    player.heading=h;
    player.y=y;
    ctx.career?.transferred?.();
    ctx.camReset();
    dropBait();
    enter('gps');
    mark(null);
  }

  function radar(dt) {
    const p=here(), d=distance(p,BERANKA);
    const road=d11Locate(p.x,p.z);
    const west=road?.cw==='W' && Math.abs(road.off)<8;
    if ((west && road.km<=4.16 && road.km>2.9) || d<570) {
      dropBait();
      enter('signal');
      speech.add('lost','beranka');
      mark(BERANKA,'Beranka · parkoviště kamionů');
      hint('Výpadek GPS · sjeď na Beranku směr Praha');
      return;
    }
    if (west && road.km<81) {
      // The beacon ticks forward between fixes. If the driver falls behind
      // it stays on the next stretch instead of skipping past the services.
      gpsKm=Math.max(3.59,Math.min(road.km-.19,Math.max(road.km-.58,(gpsKm??road.km-.31)-dt*.028)));
    }
    if (!lastPin || (west && gpsKm && pinTime>4 && distance(lastPin,motorway(gpsKm))>75)) {
      mark(motorway(gpsKm??GAP),'GPS · červená Fabia');
    }
    if (bait && escape) {
      const pose=escape.step(dt,Math.min(12,set.limit(bait)));
      set.move(bait,pose);
      if (escape.left<.1 || distance(p,bait)>170) dropBait();
    }
    if (!game.car) hint('Nasedni do svého auta · sleduj GPS na D11');
    else if (!warpFailed && cutAvailable(ctx,game.car))
      hint(action+' · přeskočit cestu na D11, nebo vyjeď po svém');
    else if (west && gpsKm) hint('GPS · Fabia '+Math.round((road.km-gpsKm)*1000)+' m před tebou');
    else hint('GPS · sleduj Fabii po D11 směr Praha');
  }

  function nearby() {
    if (!walking() || !convoy) return;
    return convoy.find(row=>distance(row.keys,player.pos)<2.65);
  }
  function inspect() {
    const row=nearby();
    if (bad>0) return hint('Tohle číslo nesedí · za sklem bylo 47');
    if (!walking()) hint('Zaparkuj a vystup u tří bílých kamionů');
    else if (row) hint('Klíče č. '+row.bay.number+' · '+action+' · vybrat kamion');
    else hint('Prohlédni si klíče na zadních dveřích · hledej číslo ze skla');
    const key=row?.keys ?? (walking() ? convoy[1].keys : BERANKA);
    if (key!==lastPin) mark(key,row?'Klíče':'Beranka · kamiony');
  }
  function tail(dt) {
    const truck=selected.car;
    const limit=set.limit(truck);
    const result=chase.step(dt,truck,here(),limit);
    set.move(truck,result.pose);
    if (distance(here(),BERANKA)>230 && convoy.length>1) {
      for (const row of convoy) if (row!==selected) set.drop(row.car);
      convoy=[selected];
    }
    if (distance(truck,AUCTION)<160) set.garage();
    if (result.failure) return fail(result.failure);
    stuck=limit<.4 && !result.arrived ? stuck+dt : 0;
    if (stuck>65) return fail('Kamion zůstal zablokovaný.');
    if (result.warn && !speech.busy && !result.arrived) speech.add(result.warn);
    if (result.arrived && stopped(game.car)) {
      enter('finish');
      mark(AUCTION,AUCTION.label);
      hint('Černý Most · vjezd do dražby');
      speech.add('ramp','auction');
      return;
    }
    // GPS is gone. No moving pin gives the truck away. If the driver
    // starts to lose it, Kuba marks only the last place it was seen.
    if (result.far && !lastPin) mark({x:truck.x,z:truck.z},'Naposledy spatřen');
    if (!result.far && lastPin) mark(null);
    hint(!game.car ? 'Zpátky do auta, kamion odjíždí!' : stuck>4 ? 'Kamion čeká · drž odstup' : result.hint);
  }

  function step(dt) {
    if (lost(bait)) return fail('Přišel jsi o červenou Fabii s lokátorem.');
    // The D11 leg uses the beacon. Only following the identified truck
    // requires keeping out of sight, until we have found the auction.
    if (stage==='ready' || stage==='tail') {
      if (lost(selected.car)) return fail('Přišel jsi o kamion č. 47. Stopa končí tady.');
    }
    if (stage==='inspect' && lost(convoy.find(row=>row.bay.number===LOT)?.car))
      return fail('Kamion č. 47 už není na parkovišti.');
    switch (stage) {
      case 'meet':
        bait=set.meet();
        if (!bait) {
          if (age>15) return fail('Na parkovišti není místo pro návnadu.');
          return hint('Uvolni místo na konci parkoviště');
        }
        enter('brief');
        mark(bait,'Červená Fabia');
        speech.add('plates','yellow','lot','bait');
        hint(walking() ? 'Prohlédni si štítek za sklem červené Fabie' : 'Vystup u červené Fabie');
        break;
      case 'brief':
      case 'arm':
        set.brief(elapsed,speech.cue);
        if (stage==='brief' && speech.cue!=='bait' && speech.busy) break;
        if (stage!=='arm') enter('arm');
        hint(!walking() ? 'Vystup u červené Fabie' :
          distance(player.pos,bait)<3.35 ? action+' · zapnout lokátor pod sedačkou' : 'Dojdi k červené Fabii');
        break;
      case 'armed':
        hint(game.car ? 'Počkej, až vyrazí' : 'Nasedni do auta a počkej, až vyrazí');
        if (game.car && !speech.busy && !player.doorAnim) {
          enter('steal');
          speech.add('gone','fix');
          mark(null);
        }
        break;
      case 'steal':
        if (set.steal(bait,age)) {
          escape=driver(escapeRoute(bait));
          enter('gps');
          radar(dt);
        }
        break;
      case 'gps': radar(dt); break;
      case 'transfer': transfer(); break;
      case 'signal':
        if (distance(here(),BERANKA)<190 && world.terrain.ready(BERANKA.x,BERANKA.z)) {
          convoy=tags.map(bay=>({bay,car:set.truck(bay),keys:keysAt(bay)}));
          enter('inspect');
          speech.add('keys');
          inspect();
        }
        break;
      case 'inspect': inspect(); break;
      case 'ready':
        if (!game.car) return hint('Vrať se za volant a sleduj vybraný kamion');
        if (distance(game.car,selected.car)>120) return hint('Vrať se k vybranému kamionu');
        hint('Vyčkej, až kamion vyjede · Nevzbuď pozornost policie');
        if (!speech.busy && !player.doorAnim && age>2) {
          chase=pursuit(selected.bay);
          set.depart(selected.car);
          mark(null);
          enter('tail');
        }
        break;
      case 'tail': tail(dt); break;
      case 'finish':
        if (!speech.busy && age>1) {
          ended=true;
          mission.complete();
        }
        break;
    }
  }
  function use() {
    if (!active()) return false;
    if (stage==='arm' && walking() && distance(player.pos,bait)<3.35) {
      enter('armed');
      mark(parked && distance(parked,start)<350 && parked.damage<1 ? parked : null,'Tvoje auto');
      return true;
    }
    if (stage==='gps' && !warpFailed && cutAvailable(ctx,game.car)) {
      cutCar=game.car;
      enter('transfer');
      lastFetch=0;
      hint('Načítám D11 · zůstaň stát');
      world.terrain.ensure(shoulder.x,shoulder.z,450);
      world.city.ensureTiles(shoulder.x,shoulder.z)?.catch?.(()=>{});
      return true;
    }
    if (stage!=='inspect') return false;
    const row=nearby();
    if (!row) return false;
    clue=row.car;
    delay=1.45;
    if (row.bay.number!==LOT) {
      if (!speech.busy && bad<=0) speech.add('wrong');
      bad=2.8;
      return true;
    }
    enter('ready');
    selected=row;
    mark(row.car,'Kamion č. 47');
    speech.add('follow');
    return true;
  }

  function afterCamera() {
    if (!active()) return;
    const camera=ctx.camera;
    if (!camera) return;
    shot=null;
    if (stage==='brief' && distance(here(),bait)<37 && (!game.car || stopped(game.car))) {
      if (speech.cue==='plates') shot=[bait,1.9-age*.13,1.62,-4.55,-1.18,1.27,-1.94];
      if (speech.cue==='yellow') shot=[bait,2.4,1.58,-3.7+Math.min(age,10)*.055,.3,1.11,-.36];
      if (speech.cue==='lot') shot=[bait,.62,1.68,-1.15,.387,1.097,-.367];
    } else if (stage==='steal' && distance(here(),bait)<18 && stopped(game.car)) {
      shot=[bait,-3.7,1.42,5.1-age*.3,-1.2,1.03,1.25];
    } else if (delay>0 && clue && walking()) {
      shot=[clue,.52,1.69,4.5,.4,1.64,3.83];
    } else if (stage==='inspect' && speech.cue==='keys' && distance(here(),BERANKA)<65 &&
        (walking() || stopped(game.car))) {
      shot=[convoy[1].car,-4.2,4.6,16.3,0,1.3,2.4];
    } else if (stage==='finish' && age<5.4 && stopped(game.car)) {
      shot=[selected.car,4.5-age*.29,2.2+age*.39,6.85,0,2.26,-6];
    }
    if (shot) {
      const [c,rx,ry,rz,tx,ty,tz]=shot, s=Math.sin(c.heading), k=Math.cos(c.heading);
      camera.position.set(c.x+k*rx+s*rz,c.y+ry,c.z-s*rx+k*rz);
      camera.lookAt(c.x+k*tx+s*tz,c.y+ty,c.z-s*tx+k*tz);
      camera.updateMatrixWorld();
      filming=true;
    } else if (filming) {
      filming=false;
      ctx.camReset?.();
    }
  }

  try { set.prepare(); }
  catch (error) { dispose(); throw error; }
  return {
    // The tracker can be followed openly until the trucks come into view.
    allowsPursuit: () => stage==='gps' || stage==='transfer' || stage==='signal',
    update(dt) {
      if (!dead && !ended && (stage==='ready' || stage==='tail') && isPursued(ctx.wanted))
        return fail('Policie tě prozradila při sledování kamionu.');
      if (!active()) return;
      age+=dt;
      elapsed+=dt;
      pinTime+=dt;
      bad-=dt;
      delay-=dt;
      step(dt);
      if (active()) speech.step(dt);
    },
    use, afterCamera, dispose,
  };
}
