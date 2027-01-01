import { setHeadlights } from '../../../car-lights.js';
import { stopped } from '../../../ignition.js';
import { isPursued } from '../../police-rule.js';
import { bayPosition, STOP_HALF_LENGTH } from '../../../k-silu.js';
import { dialogue } from './dialogue.js';
import { seatedKuba } from './rider.js';
import { distance, makeRoute, SHELTER, underRoof } from './route.js';
import { HALL } from './site.js';

function trafficAhead(cars, p, y) {
  const c=Math.cos(p.h), s=Math.sin(p.h);
  let room=Infinity;
  for (const other of cars) {
    const dx=other.x-p.x, dz=other.z-p.z, ahead=-dx*s-dz*c;
    if (ahead<=0 || ahead>46 || Math.abs(other.y-y)>2 || other.gone) continue;
    if (Math.abs(dx*c-dz*s)>1.16+(other.wid??1.8)/2) continue;
    room=Math.min(room, ahead-5.3-(other.len??4.6)/2);
  }
  return Math.max(0,room);
}

export function drive(ctx,mission,van,kuba,view,mobile) {
  const road=makeRoute(), { marks }=road, voice=dialogue(mission);
  const pose=seatedKuba(ctx,van,kuba.body);
  const hideAt=marks.cover-69;
  const cues=[
    [64,'roundabout'],[535,'scratch','joke'],[marks.left-90,'left'],
    [marks.left+180,'teri'],[marks.left+660,'question','service'],[marks.right-35,'right'],
    [marks.gate-45,'hall'],
  ];
  const key=mobile?'Světla':'F';
  let phase='pickup', elapsed=0, away=0, near=0, behind=0, waiting=0;
  let at=0, truck=road.pose(0), speed=0, nextPin=0, lastHint='', boardWait=0, boardRetry=0;
  let nextCue=0, warning=0, patrolTime=0, watching=false, whispered=false, finished=false, shot=null;
  let patrol=null, askEngine=false;
  function hint(text) {
    if (text!==lastHint) mission.hint(lastHint=text);
  }
  function enter(name) {
    phase=name;
    elapsed=0;
  }
  function fail(text) {
    finished=true;
    mission.fail(text);
  }
  function locateVan() {
    mission.target(van,'Servisní dodávka');
    hint(ctx.game.car ? 'Vystup a přesedni do servisní dodávky' :
      'Nasedni do bílé dodávky · '+(mobile?'Akce':'E'));
  }
  function showBay() {
    view.guide?.(true);
    mission.target(SHELTER,'Žluté stání pod střechou');
    hint('Zpomal a zajeď vpravo do žlutého obdélníku');
  }

  // Wait for a blocked lane, brake before the sharp turns, and let a player
  // delayed by traffic gain ground. The truck never teleports back.
  function move(dt,limit) {
    const gap=distance(truck,van);
    const pace=Math.max(.44,Math.min(1,1-(gap-70)/120));
    const room=trafficAhead(ctx.traffic.cars,truck,van.y);
    waiting=room<2 ? waiting+dt : 0;
    const remaining=Math.max(0,limit-at);
    const target=Math.min(road.speed(at)*pace,Math.sqrt(6*remaining),Math.sqrt(9*room));
    const braking=target<speed-.25;
    speed=Math.max(speed-5*dt,Math.min(target,speed+2.7*dt));
    const step=Math.min(remaining,speed*dt,room);
    if (step<.001) speed=0;
    at+=step;
    truck=road.pose(at);
    view.place(truck,speed,step,dt,braking);
  }

  function follow(dt) {
    const first=phase==='tail';
    move(dt,first?marks.wait:road.length);
    const gap=distance(truck,van);
    if (gap<6.2) return fail('Narazil jsi do odtahovky.');
    if (first && at>=hideAt) {
      enter('hide');
      showBay();
      voice.say('hide');
      return;
    }
    // Let the long bed clear the entrance before offering that exact spot
    // to the player. Otherwise following the pin could trip the alarm.
    if (!first && at>=marks.gate+29) {
      enter('park');
      mission.target(HALL,'Zastav před halou');
      return;
    }

    near=gap<15 && speed>2 ? near+dt : Math.max(0,near-dt*1.5);
    behind=gap>140 ? behind+dt : 0;
    if (near>4) return fail('Řidič si vás všiml ve zpětném zrcátku.');
    if (behind>8 || gap>220) return fail('Odtahovka vám ujela.');
    if (waiting>45) return fail('Odtahovka uvízla v provozu. Zkus jízdu znovu.');
    if (at>=nextPin) {
      mission.target(truck,'Odtahovka');
      nextPin=at+18;
    }

    const tight=gap<20 && speed>2, far=gap>100;
    const label=tight?'Uber, všimne si tě' : far?'Přidej, odtahovka ujíždí' :
      waiting>2?'Kolona, nech mu místo' : 'Sleduj odtahovku ze vzdálenosti 20–80 m';
    hint(van.ignition==='off' ? 'Zastav a nastartuj · drž '+key : label+' · '+Math.round(gap/5)*5+' m');
    warning-=dt;
    if (nextCue<cues.length && at>=cues[nextCue][0]) {
      const [when,...ids]=cues[nextCue];
      if (!voice.busy || at-when>52) {
        if (!voice.busy) voice.say(...ids);
        nextCue++;
      }
    } else if (!voice.busy && warning<=0 && (tight || far)) {
      // At full pace leave three seconds for a warning to finish before
      // the next story line, especially the turn into cover.
      const next=Math.min(cues[nextCue]?.[0]??Infinity,first?hideAt:Infinity);
      if (next-at<=45) return;
      voice.say(tight?'close':'far');
      warning=14;
    }
  }

  function hide(dt) {
    move(dt,marks.wait);
    const inside=underRoof(van), parked=inside && stopped(van);
    const dark=van.headlights===false;
    const quiet=van.ignition==='off';
    if (phase==='hide') {
      if (distance(van,truck)<7 || distance(van,SHELTER)>210 || van.z>SHELTER.z+47)
        return fail('Hlídka vás zahlédla na silnici.');
      if (!parked) {
        const {v}=bayPosition(van);
        hint(inside?'Úplně zastav ve žlutém obdélníku':
          v<-STOP_HALF_LENGTH?'Minul jsi stání · vrať se do žlutého obdélníku':
          'Vpravo pod střechou · zastav ve žlutém obdélníku · '+Math.round(distance(van,SHELTER))+' m');
        return;
      }
      enter('patrol');
      mission.target(null);
      if (!dark) {
        voice.say('lights');
        askEngine=!quiet;
      } else if (!quiet) voice.say('engine');
    }
    view.guide?.(!parked);
    const safe=parked && dark && quiet;
    // The patrol turns in from Průmyslová. Test both switches on every
    // frame from the first line of sight to the rear bumper clearing us.
    patrolTime+=dt;
    patrol=view.pass(patrolTime*8,8);
    if (patrol && patrol.z<van.z+29) watching=true;
    if (watching && !safe) return fail('Hlídka si vás všimla v průjezdu.');
    if (!inside && distance(van,SHELTER)>22) return fail('Vyjel jsi přímo před hlídku.');
    // A quick driver may have already switched off during the first line.
    if (askEngine && !voice.busy) {
      askEngine=false;
      if (!quiet) voice.say('engine');
    }
    if (patrol && patrol.z<van.z-24 && watching) {
      enter('restart');
      voice.say('clear');
      mission.target(truck,'Odtahovka');
      return;
    }
    if (!parked) hint('Zastav ve žlutém obdélníku');
    else if (!dark) hint('Zhasni světla · krátce '+key);
    else if (!quiet) hint('Vypni motor · drž '+key+' při stání');
    else {
      hint('Zůstaň potichu, než hlídka projede');
      // Allow the short warning to finish before they are alongside.
      if (!voice.busy && !whispered && !watching && patrol && distance(van,patrol)>46) {
        voice.say('still');
        whispered=true;
      }
      if (patrol && patrol.z<van.z+42) shot='pass';
    }
  }

  function arrival(dt) {
    move(dt,road.length);
    if (distance(truck,van)<16) return fail('Přijel jsi moc blízko. Řidič vás poznal.');
    if (distance(HALL,van)>215) return fail('Ztratil jsi odtahovku u haly.');
    if (distance(HALL,van)>16 || !stopped(van)) {
      hint('Zastav u vjezdu k hale v Černé za Bory');
      return;
    }
    if (at<road.length-.1 || voice.busy) {
      hint('Počkej, kam odtahovka zajede');
      return;
    }
    enter('reveal');
    mission.target(null);
    hint('Sleduj červené BMW');
    voice.say('breakers','go','return');
  }

  function update(dt) {
    shot=null;
    if (finished) return;
    if (isPursued(ctx.wanted)) return fail('Policie vás odhalila při sledování odtahovky.');
    if (!ctx.active) return;
    if (ctx.vitals?.down?.()) return fail('Odvoz se nepodařil.');
    if (van.damage>=1 || van.gone || van.sinking || !van.mesh.parent)
      return fail('Servisní dodávka je mimo provoz.');
    voice.tick();
    elapsed+=dt;
    kuba.update(dt,false);
    const driving=ctx.game.car===van;
    const aboard=kuba.body.inCar===van;
    if ((aboard && van.seats?.[1]!==kuba.body) || (!aboard && phase!=='pickup'))
      return fail('Kuba už není v dodávce.');
    if (aboard) pose(dt,phase,truck,patrol,voice.line);
    if (phase==='pickup') {
      view.place(truck,0,0,dt,true);
      if (!driving && distance(ctx.game.car ?? ctx.player.pos,van)>120)
        return fail('Nechal jsi Kubu s dodávkou u Lidlu.');
      if (!aboard) {
        boardWait+=dt;
        if (!kuba.body.boarding && (boardRetry-=dt)<=0 && stopped(van)) {
          kuba.board(van);
          boardRetry=1;
        }
        if (boardWait>16 || distance(van,kuba.body.pos)>12) return fail('Kuba se nedostal do dodávky.');
      }
      if (!driving) return locateVan();
      if (!aboard || kuba.body.doorAnim || voice.busy) return hint('Počkej na Kubu');
      enter('spot');
      mission.target(truck,'Červené BMW');
      voice.say('bmw','follow');
      hint('Podívej se na odtahovku u výjezdu');
      return;
    }
    if (!driving) {
      if (phase==='patrol') return fail('Hlídka tě viděla vystoupit.');
      away+=dt;
      if (away>18 || distance(ctx.game.car ?? ctx.player.pos,van)>48) return fail('Nechal jsi Kubu v dodávce.');
      mission.target(van,'Servisní dodávka');
      return hint('Vrať se ke Kubovi do dodávky · '+Math.ceil(18-away)+' s');
    }
    if (away) {
      away=nextPin=0;
      if (van.headlights==null) setHeadlights(van,true);
      if (phase==='hide') showBay();
      else if (phase==='park') mission.target(HALL,'Zastav před halou');
      else mission.target(truck,'Odtahovka');
    }
    if (phase==='spot') {
      if (stopped(van) && elapsed<4.4) shot='bmw';
      if (elapsed<4 && distance(van,truck)>16) return;
      enter('tail');
    }
    if (phase==='hide' || phase==='patrol') return hide(dt);
    if (phase==='restart' || phase==='second') {
      if (patrolTime) {
        patrolTime+=dt;
        if (!view.pass(patrolTime*8,8)) patrolTime=0;
      }
      if (phase==='restart') {
        if (van.ignition!=='running') {
          hint(van.ignition==='cranking'?'Startuješ…':'Nastartuj · drž '+key+' při stání');
          view.place(truck,0,0,dt,true);
          return;
        }
        enter('second');
        nextPin=behind=near=0;
      }
    }
    if (phase==='park') return arrival(dt);
    if (phase==='reveal') {
      if (!stopped(van) || distance(van,HALL)>16) return fail('Odjel jsi od haly příliš brzy.');
      if (elapsed<4.4) shot='hall';
      if (!voice.busy) {
        finished=true;
        mission.complete();
      }
      return;
    }
    follow(dt);
  }

  return {
    begin() {
      setHeadlights(van,true);
      voice.say('win');
      locateVan();
    },
    update,
    afterCamera() {
      if (!ctx.active || finished) return;
      if (shot && ctx.game.car===van && stopped(van)) view.shot(shot,elapsed);
      view.roof?.();
    },
    dispose() { finished=true; voice.stop(); },
  };
}
