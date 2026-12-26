import { el } from '../panel.js';
import { FINISH, LIMIT, distance, formatTime, validTrace } from '../../server-city/races/course.js';
import { begin, publish } from './client.js';
import { button, racePanel, finishContent, errorText } from './panels.js';
import { drivingClock, personalRecord, record, sample } from './timing.js';
import { raceWorld } from './world.js';

export function startRace({name,rival,personal}, {scene,world,game,worldMap,spawn,ranked,traffic}) {
  const draw=raceWorld(scene,world,rival);
  const pb=personalRecord();
  let showPersonal=true;
  const hud=el('div','db-hud panel'), countdown=el('div','db-count');
  const timer=el('strong'), caption=el('span'), target=el('small');
  const options=button('Závod · E',menu);
  const readout=el('div');
  const own=el('small','db-personal');
  readout.append(caption,timer,own,target);
  hud.append(readout,options);
  document.body.append(hud,countdown);
  const panel=racePanel('Na Dubinu!');
  let stage, car, goAt, clock, trace, ticket, generation=0, lastMs=0;
  function updateGhostLabel() {
    const best=pb.best;
    own.hidden=!showPersonal || !best;
    own.textContent=own.hidden ? '' : '● Tvůj duch · '+formatTime(best.ms);
    const same=best && rival?.id && rival.id===best.id;
    target.hidden=!own.hidden && (same || !rival) && !!ticket;
    target.classList.toggle('db-rival',!!rival && !!ticket);
  }
  personal?.then(run=>{
    if (pb.offer(run)) updateGhostLabel();
  });
  const exit=()=>location.assign(location.pathname);
  const actions=()=>{
    const row=el('div','db-actions');
    row.append(button('Jet znovu',reset,true),button('Hlavní menu',exit));
    return row;
  };
  function menu() {
    if (document.body.dataset.panelOpen) return;
    if (stage!=='end') {
      panel.setTitle('Na Dubinu!');
      const line=el('p','db-note',stage==='drive'?'Čas závodu běží dál.':'Závod od hlavního nádraží k Lidlu na Dubině.');
      panel.body.replaceChildren(line,button('Pokračovat',()=>panel.close()),actions());
      if (pb.best) panel.body.append(button(showPersonal?'Skrýt mého ducha':'Zobrazit mého ducha',()=>{
        showPersonal=!showPersonal;
        updateGhostLabel();
        panel.close();
      }));
    }
    panel.open();
  }
  function reset() {
    panel.close();
    if (car && game.car!==car) {
      // Recovery from an ejection or water needs a fresh player as well.
      history.replaceState(history.state,'',location.pathname+'#dubina'+(rival?'/'+rival.id:''));
      location.reload();
      return;
    }
    const turn=++generation;
    stage='wait'; ticket=null; trace=[]; lastMs=0; clock=drivingClock();
    countdown.textContent='PŘÍPRAVA';
    caption.textContent='Na Dubinu! · 4,4 km';
    timer.textContent=formatTime(0);
    delete target.dataset.done;
    target.textContent=rival ? rival.name+' · '+formatTime(rival.ms) : 'Lidl · parkoviště';
    updateGhostLabel();
    options.textContent='Závod · E';
    worldMap.setWaypoint(FINISH.x,FINISH.z);
    traffic.reset();
    car=spawn(car);
    traffic.advance(0,car);
    draw(car,0,false,showPersonal && pb.best);
    // Request the one-use ticket before starting the clock. Network delay
    // never counts against the driver. Offline practice still works.
    (ranked ? begin() : Promise.resolve({})).then(result=>{
      if (turn===generation) ticket=result.ticket;
    }).catch(()=>{}).finally(()=>{
      if (turn!==generation || stage!=='wait') return;
      if (!ticket) target.textContent=ranked ? 'Trénink bez připojení' : 'Trénink · chybí data provozu';
      updateGhostLabel();
      goAt=performance.now()+3000;
      stage='count';
    });
  }
  function finish(reason) {
    if (stage==='end') return;
    stage='end';
    car.speed=0;
    countdown.textContent='';
    draw(car,lastMs,false);
    options.textContent='Výsledek · E';
    worldMap.setWaypoint(null);
    if (!reason && !validTrace(trace)) reason='Záznam má neplatnou polohu nebo dlouhý výpadek. Čas se nezapsal.';
    panel.setTitle(reason?'Nedokončeno':'Cíl · Na Dubinu!');
    const previous=pb.best;
    if (!reason) pb.offer({ms:lastMs,trace});
    const display=finishContent(panel.body,lastMs,rival?.id===previous?.id ? null : rival,reason,actions(),previous);
    panel.open();
    if (reason) return;
    if (!ticket) return display.message('Trénink. Čas se do žebříčku nezapsal.');
    const run={name,ticket,trace};
    async function send() {
      display.message('Ukládám čas a záznam jízdy…');
      try { display.success(await publish(run.name,run.ticket,run.trace)); }
      catch (e) { display.message(errorText(e),send); }
    }
    send();
  }
  reset();
  return {
    menu,
    get locked(){ return stage!=='drive'; },
    updateTraffic(dt) {
      if (stage!=='drive' || game.car!==car) return;
      // One time for the traffic, both ghosts, the HUD and the saved trace.
      lastMs=clock.advance(dt);
      traffic.advance(lastMs,car);
    },
    update() {
      if (stage==='end') return;
      if (game.car!==car || car.damage>=1) return finish('Auto už nemůže pokračovat. Zkus nový start.');
      if (stage==='wait') return;
      if (stage==='count') {
        const now=performance.now();
        if (document.hidden || document.body.dataset.panelOpen) goAt=now+3100;
        if (now<goAt) {
          countdown.textContent=String(Math.min(3,Math.ceil((goAt-now)/1000)));
          return;
        }
        trace.push(sample(car,0));
        stage='drive';
      }
      countdown.textContent=lastMs<750?'JEĎ!':'';
      timer.textContent=formatTime(lastMs);
      caption.textContent='Lidl · '+Math.round(distance(car.x,car.z))+' m vzdušně';
      if (rival && lastMs>=rival.ms && target.dataset.done!=='1') {
        target.textContent=rival.name+' už je v cíli';
        target.dataset.done='1';
      }
      if (lastMs>LIMIT) return finish('Vypršel limit 10 minut.');
      if (record(trace,car,lastMs)) return finish();
      draw(car,lastMs,true,showPersonal && pb.best);
    }
  };
}
