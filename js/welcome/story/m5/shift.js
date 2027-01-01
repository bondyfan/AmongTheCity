import { CABINET, DESK, DOOR, KEYS, LOOKOUT, dist, exposed, inside, local, sweep } from './layout.js';
import { HIDEOUT } from './site.js';
import { dialogue } from './lines.js';
import { isPursued } from '../../police-rule.js';

const ESCAPE_TIME = 50;
const USE = 'E / Akce · ';

// Keep the BMW in the bay, clear of the residential road to its west.
// Leave the player a choice of stalls when ordinary parked cars are present.
export function parked(car) {
  const x=car.x-HIDEOUT.x, z=car.z-HIDEOUT.z;
  const c=Math.cos(HIDEOUT.h), s=Math.sin(HIDEOUT.h);
  return Math.abs(x*c-z*s)<3.35 && Math.abs(x*s+z*c)<9.7 &&
    Math.hypot(car.speed,car._lat ?? 0)<.42 && !car.airborne && !car.air;
}

export function nightShift(ctx,mission,view) {
  const {player,game,wanted} = ctx;
  const {car,plate,tags} = view;
  const voice = dialogue(mission);
  const onFoot=()=>!game.car && !player.inCar && !player.boarding && !player.exiting && !player.bike;
  const driving=()=>game.car===car && player.inCar===car && player.seat===0;
  let stage='meet', age=0, time=0, risk=0, beam=0, opening=0, warned=false;
  let ended=false, escaped=false, timer=0, stopped=0, advised=false, note='', pin;
  let inspected=null, overhead=false, shot=null;
  const alert=()=>stage==='flee' || stage==='drive' || stage==='end';
  const open=()=>stage!=='meet' && stage!=='sneak';
  const clear=()=>!isPursued(wanted);
  // The right key triggers a police report. A star before that is a
  // blown approach, including a report just before pressing E at the keys.
  function compromised() {
    if (!alert() && !clear()) end('Policie tě odhalila u haly.');
    if (stage==='drive' && !view.aboard()) end('Kuba už není v BMW.');
    return ended;
  }
  const close=point=>onFoot() && dist(point,player.pos)<2.05;
  const changes=(point,label)=>{
    if (pin && point && dist(point,pin)<.5 && label===pin.label) return;
    pin=point && {x:point.x,z:point.z,label};
    mission.target(point,label);
  };
  function hint(text) {
    if (note===text) return;
    note=text;
    mission.hint(text);
  }
  function enter(next) { stage=next; age=0; }
  function paper(name) {
    inspected=name;
    view.paper(name);
  }
  function end(why) {
    if (ended) return;
    ended=true;
    if (why) mission.fail(why);
    else mission.complete();
  }
  function keyIndex() {
    if (!onFoot()) return -1;
    let best=-1, d=2.05;
    for (let i=0;i<KEYS.length;i++) {
      const gap=dist(KEYS[i],player.pos);
      if (gap<d) { d=gap;best=i; }
    }
    return best;
  }

  function interior() {
    if (!inside(local(player.pos))) {
      changes(DOOR,'Vchod do haly');
      return hint('Vejdi do haly pod zvednutými vraty');
    }
    if (stage==='papers') {
      changes(CABINET,'Skříň s doklady');
      return hint(close(CABINET) ? USE+'Prohledej šanony' : 'Najdi doklady k BMW ve skříni');
    }
    if (!voice.idle && inspected) {
      return hint(({plates:'Prohlédni si seznam ze závodu',drivers:'Přečti si poznámku u svého čísla',photo:'Zapamatuj si žlutý štítek'})[inspected]);
    }
    if (stage==='drivers' || stage==='photo') {
      changes(DESK,'Dispečink');
      if (stage==='drivers') return hint(close(DESK) ? USE+'Prohlédni stůl' : 'Prohledej stůl na dispečinku');
      return hint(close(DESK) ? USE+'Otoč fotku' : 'Vrať se k fotce na stole');
    }
    changes(KEYS[1],'Klíče');
    const i=keyIndex();
    hint(i<0 ? 'Podle dokladů najdi klíč · '+plate : USE+'Vzít klíč '+tags[i]+' · BMW '+plate);
  }

  function stealth(dt,p) {
    changes(DOOR,'Vrata 05');
    const caught=exposed(p,beam);
    risk=Math.max(0,risk+(caught ? dt : -dt*2.7));
    if (risk>=1.35) return end('Kamera tě zachytila. Využij stín za bednami.');
    if (caught) {
      opening=0;
      if (risk>.32 && !warned && voice.idle) {
        warned=true;
        voice.add('back');
      }
      return hint('Kamera · '+Math.round(risk/1.35*100)+' % · Pryč ze světla!');
    }
    if (!onFoot()) return hint('K vratům se přibliž pěšky');
    if (!close(DOOR)) {
      opening=0;
      return hint('K vratům 05 přes stín za bednami · Vyhni se světlu');
    }
    if (!opening) return hint(USE+'Zvedni vrata mimo světlo');
    opening+=dt;
    if (opening<.85) return hint('Vydrž u vrat ve stínu…');
    enter('papers');
    view.foley('house-door');
    interior();
  }

  function unlock() {
    enter('flee');
    paper(null);
    car.unlocked=true;
    car._lockTried=false;
    ctx.storyCars.offer(car);
    view.foley('key-pick');
    view.alarm();
    voice.interrupt('alarm');
    changes(car,'Červené BMW');
  }
  function getaway(dt) {
    if (!escaped) {
      timer+=dt;
      if (driving() && dist(car,DOOR)>64) escaped=true;
      else if (timer>ESCAPE_TIME) return end('Ostraha uzavřela areál. S BMW musíš hned pryč.');
    }
    const left=escaped ? '' : ' · '+Math.ceil(ESCAPE_TIME-timer)+' s';
    if (stage==='drive') stopped=parked(car) && clear() ? stopped+dt : 0;
    if (!driving()) {
      if (dist(player.pos,car)>140) return end('Nechal jsi BMW i Kubu za sebou.');
      if (stage==='drive' && stopped>=.85 && onFoot()) {
        changes(car,'BMW');
        hint(dist(player.pos,car)<3.5 ? USE+'Zamkni BMW na noc' : 'Vrať se zamknout BMW');
        return;
      }
      if (!player.inCar && !player.boarding && !player.exiting) ctx.storyCars.offer(car);
      changes(car,'Červené BMW');
      return hint((player.inCar ? 'Vystup a přesedni do BMW' : 'Nastup do červeného BMW')+left);
    }
    if (!view.aboard()) {
      if (dist(car,LOOKOUT)>14) return end('Ujel jsi Kubovi.');
      return hint('Zastav, Kuba nastupuje'+left);
    }
    if (stage==='flee') {
      enter('drive');
      voice.add('hide');
    }
    changes(HIDEOUT,HIDEOUT.label);
    if (player.doorAnim) return hint('Počkej na dovření dveří'+left);
    if (stopped>=.85) return hint('Vystup a zamkni BMW na noc');
    if (car.ignition==='off') return hint('Nastartuj · Podrž F nebo tlačítko motoru'+left);
    if (car.ignition==='cranking') return hint('Drž startér, než motor naskočí'+left);
    if (!escaped) return hint('Vyjeď z areálu na Průmyslovou'+left);
    if (!clear()) {
      if (wanted.searching?.()) return hint('Zůstaň mimo dohled · Počkej, až hvězdy zhasnou');
      if (!advised && voice.idle) { advised=true; voice.add('turnOff'); }
      return hint('Ztrať hlídku · Zatáčej za budovami');
    }
    hint(dist(car,HIDEOUT)<28 ? 'Zastav v zálivu u lesa mimo silnici' : 'Ukryj BMW na noc · Hůrka u lesa');
  }

  function use() {
    if (ended || !ctx.active || !onFoot()) return false;
    if (compromised()) return true;
    const pos=player.pos, p=local(pos);
    if (stage==='meet' && close(LOOKOUT)) {
      enter('sneak');
      voice.add('car','watch');
      changes(DOOR,'Vrata 05');
      return true;
    }
    if (!alert() && dist(pos,car)<3.4) {
      ctx.hint?.('BMW je zamčené. Klíče jsou v hale.');
      return true;
    }
    if (stage==='sneak' && close(DOOR) && p.v>0) {
      if (!exposed(p,beam) && !opening) opening=.001;
      return true;
    }
    if (stage==='end' && dist(pos,car)<3.5) return true;
    if (stage==='drive' && stopped>=.85 && clear() && parked(car) && dist(pos,car)<3.5) {
      if (!view.lock()) { hint('Popojeď, ať Kuba může otevřít dveře'); return false; }
      enter('end');
      changes(null);
      hint('BMW je v bezpečí · Promluv si s Kubou');
      voice.add('knew','answer','number');
      return true;
    }
    if (!inside(p)) return false;
    if (stage==='papers' && close(CABINET)) {
      paper('plates');
      voice.add('papers','list');
      enter('drivers');
      return true;
    }
    if (stage==='drivers' && close(DESK)) {
      if (!voice.idle) { hint('Prohlédni si seznam ze závodu'); return true; }
      paper('drivers');
      voice.add('drivers','turn');
      enter('photo');
      return true;
    }
    if (stage==='photo' && close(DESK)) {
      if (!voice.idle) { hint('Přečti si poznámku u svého čísla'); return true; }
      paper('photo');
      voice.add('silver','garage','match');
      enter('keys');
      return true;
    }
    if (stage==='keys' && keyIndex()>=0) {
      if (!voice.idle) { hint('Zapamatuj si žlutý štítek'); return true; }
      if (tags[keyIndex()]===plate) unlock();
      else { paper('plates'); voice.add('other'); }
      return true;
    }
    return false;
  }

  function update(dt) {
    if (ended) return;
    if (player.held!=null || ctx.vitals?.down?.()) return end('Kuba tě ztratil. Zkus to znovu u haly.');
    if (compromised()) return;
    if (!ctx.active) { view.pause(true); return; }
    view.pause(false);
    if (car.damage>=1 || car.sinking || car.gone || !car.mesh.parent) return end('BMW je zničené.');
    const pos=game.car ?? player.pos, p=local(pos);
    const d=dist(pos,DOOR);
    if (!alert() && d>145) return end('Opustil jsi areál bez BMW.');
    time+=dt;
    age+=dt;
    beam=sweep(time);
    const waiting=stage==='end' && (!onFoot() || dist(pos,car)>6);
    if (!waiting) voice.step();
    if (inspected && voice.idle && age>3) paper(null);
    if (stage==='meet') {
      changes(LOOKOUT,'Kuba');
      hint(!onFoot() ? 'Zaparkuj a vystup u haly' : close(LOOKOUT) ? USE+'Oslov Kubu' : 'Dojdi ke Kubovi u červeného BMW');
    } else if (stage==='sneak') stealth(dt,p);
    else if (!alert()) interior();
    else if (stage!=='end') getaway(dt);
    else if (waiting) {
      if (dist(pos,car)>140) return end('Nechal jsi Kubu u BMW.');
      changes(car,'Kuba u BMW');
      hint('Kuba na tebe čeká. Vrať se k BMW.');
    } else {
      changes(null);
      hint('BMW je v bezpečí · Promluv si s Kubou');
      if (voice.idle && view.outside()) return end();
    }
    if (ended) return;
    const cutaway=onFoot() && open() && (inside(p) || (Math.abs(p.u)<2.2 && p.v>=0 && p.v<.85));
    const previous=shot;
    shot=null;
    if (cutaway) shot='inside';
    else if (stage==='sneak' && age<4.2 && close(LOOKOUT)) shot='arrival';
    else if (stage==='end' && onFoot() && dist(pos,car)<4) shot='last';
    else if (onFoot() && stage!=='meet' && Math.abs(p.u)<8 && p.v>=0 && p.v<10.5) shot='yard';
    if (previous && !shot) ctx.storyCars.camReset?.();
    overhead=cutaway;
    view.frame({dt,time,beam,seen:risk>0,open:open(),alarm:alert(),overhead,d,stage});
  }
  return {
    allowsPursuit: () => stage==='flee' || stage==='drive',
    update,use,
    afterCamera() {
      if (!ended && ctx.active && shot) view.camera(player.pos,shot,age);
    },
    dispose() {
      ended=true;
      voice.stop();
      if (shot) ctx.storyCars.camReset?.();
      mission.target(null);
    },
  };
}
