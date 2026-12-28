import { el } from '../panel.js';
import { clearWelcomeRace, finishKubaRace, hasWelcomeRace, ORGANIZER_MS, returnToWelcome } from '../welcome/return.js';
import { kc } from '../prices.js';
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
import * as channel from '../social/channel.js';
import { liveDuel } from './duel.js';
import { duelResult } from './duel-result.js';

// Build the spectators away from the expensive fleet reset. No run,
// network ticket, audio cues or countdown until the actual grid is ready.
export function prepareRaceStarter(scene,world,camera,radio) {
  const countdown=el('div','db-count');
  return {countdown,start:raceStartScene(scene,world,camera,countdown,radio)};
}

export function startRace({name,rival:challenge,personal,soundtrack,live:match,kubaRace}, {scene,world,game,worldMap,spawn,ranked,traffic,camera,radio,starter}) {
  const rival=match ? null : challenge;
  const mission = kubaRace && !match;
  const goal = rival?.ms ?? ORGANIZER_MS;
  let duel=match ? liveDuel(match,channel) : null, updateResult;
  const draw=raceWorld(scene,world);
  const field=ghostField(name,rival), labels=ghostLabels();
  let live=[], watch, watchHud, chase;
  const pb=personalRecord();
  let showPersonal=true;
  const hud=el('div','db-hud panel');
  const timer=el('strong'), caption=el('span'), target=el('small');
  const options=button('Závod · E',menu);
  const readout=el('div');
  const own=el('small','db-personal');
  readout.append(caption,timer,own,target);
  if (mission && !rival) readout.append(el('small','db-personal','Pořadatel · '+formatTime(goal)));
  hud.append(readout,options);
  const {countdown,start}=starter ?? prepareRaceStarter(scene,world,camera,radio);
  document.body.append(hud,countdown);
  const panel=racePanel('Na Dubinu!');
  let stage, car, clock, trace, ticket, generation=0, lastMs=0;
  function updateGhostLabel() {
    const best=pb.best;
    own.hidden=!showPersonal || !best;
    own.textContent=own.hidden ? '' : '● Tvůj duch · '+formatTime(best.ms);
    if (duel) {
      target.hidden=false;
      target.style.color='#ff947c';
      target.textContent=duel.reason ? 'Sólo · '+duel.reason :
        duel.theirs ? duel.name+' v cíli · '+formatTime(duel.theirs) : 'Živě · '+duel.name;
      return;
    }
    target.style.color='';
    const same=sameRun(best,rival);
    target.hidden=(same || (!own.hidden && !rival)) && !!ticket;
    target.classList.toggle('db-rival',!!rival && !!ticket);
  }
  personal?.then(run=>{
    if (pb.offer(run) && stage!=='watch' && stage!=='end') updateGhostLabel();
  });
  const exit=()=>{
    duel?.close();
    clearWelcomeRace();
    location.assign(location.pathname);
  };
  const actions=(finished=false)=>{
    const row=el('div','db-actions');
    if (hasWelcomeRace()) {
      const back=button(finished?'Pokračovat ve městě':'Zpět k nádraží',()=>{
        duel?.close('Duel ukončen.');
        if (!returnToWelcome(finished)) back.replaceWith(el('span','db-note','Návrat se nezdařil. Pokračuj z hlavního menu.'));
      },finished);
      row.append(back);
    }
    const attempt=generation;
    row.append(button(duel?'Jet sólo':'Jet znovu',()=>{ if (generation===attempt) reset(); },true),button('Hlavní menu',exit));
    return row;
  };
  function menu() {
    if (document.body.dataset.panelOpen) return;
    if (stage==='watch') return results();
    if (stage==='count' || stage==='wait') start.interrupt();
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
    if (generation) {
      duel?.close();
      duel=updateResult=null;
    }
    stopWatching();
    panel.close();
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
    const entry=ranked ? begin().catch(()=>({})) : {};
    Promise.all([entry,Promise.resolve(soundtrack).catch(()=>null)]).then(([result,track])=>{
      if (turn!==generation || stage!=='wait') return;
      ticket=result.ticket;
      try { start.tune(car,track); }
      catch {
        if (track) { try { radio.enter(car); } catch {} }
        track=null;
      }
      if (!ticket) target.textContent=ranked ? 'Trénink bez připojení' : 'Trénink · chybí data provozu';
      if (soundtrack && !track) caption.textContent='Speed nelze přehrát · autorádio';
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
    start.finish(!!reason);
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
    const report = mission && !reason;
    const result = report ? finishKubaRace(lastMs,goal) : null;
    const buttons = actions(!reason && (!report || !!result));
    const display=finishContent(panel.body,lastMs,sameRun(rival,previous) ? null : rival,reason,buttons,previous);
    if (report) {
      let text = 'Výsledek mise se nepodařilo uložit. Zkus jízdu znovu.';
      if (result) {
        const score = result.won ? 'Výhra' : lastMs === goal ? 'Remíza' : 'Prohra';
        text = 'První jízda · ' + score + (result.prize ? ' · +' + kc(result.prize) : '');
        if (!rival) text += ' · Pořadatel ' + formatTime(goal);
        if (result.returnFailed) text += ' Pokračuj z hlavní nabídky.';
      }
      buttons.before(el('div','db-mission-result',text));
    }
    if (reason) {
      duel?.close('Duel nedokončen.');
      return results();
    }
    if (duel) updateResult=duelResult(panel.body,duel);
    // Keep this attempt's opponents even after replacing the personal best.
    const remaining=field(lastMs,previous,showPersonal,duel);
    pb.offer({name,ms:lastMs,trace});
    saveFinish(display,name,ticket,trace,duel?.finish(lastMs));
    if (!remaining.length) return results();
    stage='watch';
    watch=spectate(remaining,clock,lastMs,duel?.closed ? null : duel);
    chase=chaseCamera();
    watchHud=spectatorHud(watch,lastMs,pb.best.ms,results,reset,duel);
    car.mesh.visible=false;
    draw(watch.current.pose,watch.active,watch.current);
  }
  reset();
  return {
    menu,
    // Keep the existing starter in its unarmed waiting pose on approach.
    // Only update() can pass true to ready() and begin the intro.
    showGrid(){ start.ready(car,false); },
    get prepared(){ return stage==='count'; },
    get locked(){ return stage!=='drive'; },
    get spectatorFocus(){ return watch?.current.pose; },
    get mapGhosts(){ return stage==='drive' ? live : null; },
    ghostView(camera,dt) {
      if (stage==='watch') {
        chase(camera,watch.current,dt);
        draw(watch.current.pose,watch.active,watch.current);
        watchHud.update();
      } else if (stage==='drive') {
        live=field(lastMs,pb.best,showPersonal,duel);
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
      duel?.drive(car,lastMs);
    },
    update() {
      duel?.tick();
      updateResult?.();
      start.fans(watch?.current?.pose ?? car,watch?.active ?? live,watch?.ms ?? lastMs);
      if (stage==='end' || stage==='watch') return;
      if (game.car!==car || car.damage>=1) return finish('Auto už nemůže pokračovat. Zkus nový start.');
      if (stage==='wait' || stage==='count') {
        if (duel && stage==='count' && (duel.closed || !ticket)) {
          return finish(duel.reason || 'Chybí platný startovní lístek pro duel.');
        }
        if (!start.ready(car,stage==='count',duel)) return;
        trace.push(sample(car,0));
        live=field(0,pb.best,showPersonal);
        stage='drive';
      }
      if (lastMs>=750 && countdown.textContent) countdown.textContent='';
      timer.textContent=formatTime(lastMs);
      caption.textContent='Lidl · '+Math.round(distance(car.x,car.z))+' m vzdušně';
      if (duel && (duel.reason || duel.theirs) && target.dataset.done!=='1') {
        updateGhostLabel();
        target.dataset.done='1';
      }
      if (rival && lastMs>=rival.ms && target.dataset.done!=='1') {
        target.textContent=rival.name+' už je v cíli';
        target.dataset.done='1';
      }
      if (lastMs>LIMIT) return finish('Vypršel limit 10 minut.');
      if (record(trace,car,lastMs)) return finish();
    }
  };
}
