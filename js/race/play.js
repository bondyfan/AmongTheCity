import { el } from '../panel.js';
import { FINISH, LIMIT, distance, formatTime, validTrace } from '../../server-city/races/course.js';
import { begin } from './client.js';
import { button, racePanel, finishContent } from './panels.js';
import { saveFinish } from './finish.js';
import { ghostField, sameRun, spectate } from './ghosts.js';
import { ghostLabels } from './labels.js';
import { chaseCamera, spectatorHud } from './spectator.js';
import { drivingClock, personalRecord, record, sample } from './timing.js';
import { raceWorld } from './world.js';
import { raceStartScene } from './start-scene.js';

export function startRace({name,rival,personal}, {scene,world,game,worldMap,spawn,ranked,traffic,camera}) {
  const draw=raceWorld(scene,world);
  const field=ghostField(name,rival), labels=ghostLabels();
  let live=[], watch, watchHud, chase;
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
  const start=raceStartScene(scene,world,camera,countdown);
  const panel=racePanel('Na Dubinu!');
  let stage, car, clock, trace, ticket, generation=0, lastMs=0;
  function updateGhostLabel() {
    const best=pb.best;
    own.hidden=!showPersonal || !best;
    own.textContent=own.hidden ? '' : '● Tvůj duch · '+formatTime(best.ms);
    const same=sameRun(best,rival);
    target.hidden=(same || (!own.hidden && !rival)) && !!ticket;
    target.classList.toggle('db-rival',!!rival && !!ticket);
  }
  personal?.then(run=>{
    if (pb.offer(run) && stage!=='watch' && stage!=='end') updateGhostLabel();
  });
  const exit=()=>location.assign(location.pathname);
  const actions=()=>{
    const row=el('div','db-actions');
    row.append(button('Jet znovu',reset,true),button('Hlavní menu',exit));
    return row;
  };
  function menu() {
    if (document.body.dataset.panelOpen) return;
    if (stage==='watch') return results();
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
    stopWatching();
    panel.close();
    if (car && game.car!==car) {
      // Recovery from an ejection or water needs a fresh player as well.
      history.replaceState(history.state,'',location.pathname+'#dubina'+(rival?'/'+rival.id:''));
      location.reload();
      return;
    }
    const turn=++generation;
    stage='wait'; ticket=null; trace=[]; lastMs=0; clock=drivingClock();
    start.reset(turn===1);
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
    // Request the one-use ticket before starting the clock. Network delay
    // never counts against the driver. Offline practice still works.
    (ranked ? begin() : Promise.resolve({})).then(result=>{
      if (turn===generation) ticket=result.ticket;
    }).catch(()=>{}).finally(()=>{
      if (turn!==generation || stage!=='wait') return;
      if (!ticket) target.textContent=ranked ? 'Trénink bez připojení' : 'Trénink · chybí data provozu';
      updateGhostLabel();
      stage='count';
    });
  }
  function stopWatching() {
    if (watch) {
      watchHud.close();
      car.mesh.visible=true;
      watch=watchHud=chase=null;
    }
    live=[];
    labels();
    draw(null);
  }
  function results() {
    stage='end';
    stopWatching();
    panel.open();
  }
  function finish(reason) {
    if (stage==='end' || stage==='watch') return;
    stage='end';
    panel.close();
    car.speed=0;
    countdown.textContent='';
    labels();
    own.hidden=target.hidden=true;
    options.textContent='Výsledek · E';
    worldMap.setWaypoint(null);
    if (!reason && !validTrace(trace)) reason='Záznam má neplatnou polohu nebo dlouhý výpadek. Čas se nezapsal.';
    caption.textContent=reason?'Nedokončeno':'Tvůj čas v cíli';
    panel.setTitle(reason?'Nedokončeno':'Cíl · Na Dubinu!');
    const previous=pb.best;
    const display=finishContent(panel.body,lastMs,sameRun(rival,previous) ? null : rival,reason,actions(),previous);
    if (reason) return results();
    // Keep this attempt's opponents even after replacing the personal best.
    const remaining=field(lastMs,previous,showPersonal);
    pb.offer({name,ms:lastMs,trace});
    saveFinish(display,name,ticket,trace);
    if (!remaining.length) return results();
    stage='watch';
    watch=spectate(remaining,clock,lastMs);
    chase=chaseCamera();
    watchHud=spectatorHud(watch,lastMs,pb.best.ms,results,reset);
    car.mesh.visible=false;
    draw(watch.current.pose,watch.active,watch.current);
  }
  reset();
  return {
    menu,
    get locked(){ return stage!=='drive'; },
    get spectatorFocus(){ return watch?.current.pose; },
    get mapGhosts(){ return stage==='drive' ? live : null; },
    ghostView(camera,dt) {
      if (stage==='watch') {
        chase(camera,watch.current,dt);
        draw(watch.current.pose,watch.active,watch.current);
        watchHud.update();
      } else if (stage==='drive') {
        live=field(lastMs,pb.best,showPersonal);
        draw(car,live);
        labels(camera,car,live);
      }
    },
    updateTraffic(dt) {
      if (stage==='watch') {
        watch.advance(dt);
        if (!watch.current) return results();
        traffic.advance(watch.ms,car);
        return;
      }
      if (stage!=='drive' || game.car!==car) return;
      // One time for the traffic, both ghosts, the HUD and the saved trace.
      lastMs=clock.advance(dt);
      traffic.advance(lastMs,car);
    },
    update() {
      start.fans(watch?.current?.pose ?? car,watch?.active ?? live);
      if (stage==='end' || stage==='watch') return;
      if (game.car!==car || car.damage>=1) return finish('Auto už nemůže pokračovat. Zkus nový start.');
      if (stage==='wait' || stage==='count') {
        if (!start.ready(car,stage==='count')) return;
        trace.push(sample(car,0));
        stage='drive';
      }
      if (lastMs>=750 && countdown.textContent) countdown.textContent='';
      timer.textContent=formatTime(lastMs);
      caption.textContent='Lidl · '+Math.round(distance(car.x,car.z))+' m vzdušně';
      if (rival && lastMs>=rival.ms && target.dataset.done!=='1') {
        target.textContent=rival.name+' už je v cíli';
        target.dataset.done='1';
      }
      if (lastMs>LIMIT) return finish('Vypršel limit 10 minut.');
      if (record(trace,car,lastMs)) return finish();
    }
  };
}
