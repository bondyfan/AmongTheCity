import { el } from '../panel.js';
import { kc } from '../prices.js';
import { setMoney } from '../wallet.js';
import { FINISH, distance } from '../../server-city/races/course.js';
import { hasWelcomeRace, retryOrganizerBet, settleOrganizerBet, returnToWelcome } from '../welcome/return.js';
import { warmSpeech } from '../welcome/kuba/speech.js';
import { button, racePanel } from './panels.js';
import { ghostLabels } from './labels.js';
import { raceWorld } from './world.js';
import { finishOrder } from './timing.js';
import { createOrganizerDriver, organizerFinishMs } from './organizer-driver.js';
import { createOrganizerFinale } from './organizer-finale.js';
import { resultLine } from './organizer-speech.js';

export function startOrganizerRace(choice, env) {
  const {scene,world,game,worldMap,spawn,traffic,camera,radio,starter,lockFinish,cancel}=env;
  const {start,countdown}=starter;
  const driver=createOrganizerDriver({scene,world,game,traffic,camera});
  const draw=raceWorld(scene,world), labels=ghostLabels();
  const panel=racePanel('Na Dubinu!');
  const hud=el('div','db-hud panel'), readout=el('div');
  const goal=el('strong'), stake=el('small','db-personal');
  const task=el('span');
  readout.append(task,goal,stake);
  hud.append(readout,button('Závod · E',menu));
  const before={};
  let stage, car, opponent, finale, bet=choice.organizerBet, elapsed, generation=0;

  function menu() {
    if (document.body.dataset.panelOpen || stage==='finale' || stage==='leaving') return;
    const racing=stage==='drive';
    if (!racing) start.interrupt();
    const message=racing ? 'Závod běží dál. '+(bet.stake
      ? 'Když ho vzdáš, přijdeš o '+kc(bet.stake)+'.' : 'Když ho vzdáš, mise zůstane rozehraná.')
      : 'Ještě se nestartovalo. Můžeš odejít bez ztráty peněz.';
    const row=el('div','db-actions');
    const turn=generation;
    row.append(button('Pokračovat',()=>panel.close(),true),
      button(racing?'Vzdát závod':'Zpět k nádraží',()=>{
        if (!panel.isOpen || turn!==generation) return;
        if (racing) finish('forfeit');
        else cancel();
      }));
    panel.body.replaceChildren(el('p','db-note',message),row);
    panel.open();
  }

  function reset() {
    const turn=++generation;
    stage='wait';
    finale?.dispose();
    finale=null;
    panel.close();
    start.reset(turn===1);
    warmSpeech('draw',resultLine('loss',bet.stake),resultLine('forfeit',bet.stake));
    task.textContent=bet.mission ? 'Počkej na výstřel' : 'Poraz pořadatele';
    goal.textContent='Lidl · 4,4 km';
    stake.textContent=bet.stake ? 'Sázka '+kc(bet.stake) : 'O postup bez sázky';
    document.body.append(hud,countdown);
    worldMap.setWaypoint(FINISH.x,FINISH.z);
    elapsed=0;
    traffic.reset();
    car=spawn(car);
    driver.reset(car);
    // The label and the map use the real car. Never give it to the replay
    // renderer, which would add a second, translucent vehicle over the BMW.
    opponent=[{name:'Pořadatel',pose:driver.car,personal:false}];
    traffic.advance(0,car);
    Promise.resolve(choice.soundtrack).catch(()=>null).then(track=>{
      if (turn!==generation || stage!=='wait') return;
      try { start.tune(car,track); }
      catch { radio.stop(true); }
      stage='count';
    });
  }
  function leave(finished) {
    if (stage!=='finale') return false;
    if (!returnToWelcome(finished)) {
      if (hasWelcomeRace()) return false;
      // Another tab changed the save. Do not overwrite it or trap the
      // driver behind a receipt that can no longer resume this checkpoint.
      location.assign(location.pathname);
    }
    // Keep the opaque last frame mounted until the document really goes.
    stage='leaving';
    return true;
  }
  function retry(amount) {
    if (stage!=='finale') return false;
    const next=retryOrganizerBet(amount);
    if (!next) return false;
    choice.organizerBet=bet=next;
    try { reset(); }
    catch (error) { cancel(error); return false; }
    return true;
  }
  function finish(outcome) {
    if (stage!=='drive') return;
    stage='finale';
    panel.close();
    lockFinish();
    start.finish(true);
    radio.stop(true);
    hud.remove();
    countdown.remove();
    labels();
    draw(null);
    worldMap.setWaypoint(null);
    car.speed=driver.car.speed=0;
    const result=settleOrganizerBet(outcome);
    // Mirror only the committed balance in this disposable HUD and any retry.
    if (result) setMoney(result.balance);
    const turn=generation;
    finale=createOrganizerFinale({
      scene,world,game,camera,playerCar:car,rivalCar:driver.car,result,
      onRetry:amount=>turn===generation && retry(amount),
      onContinue:()=>turn===generation && leave(true),
      onLeave:()=>turn===generation && leave(false),
    });
  }
  function dispose() {
    generation++;
    stage='leaving';
    finale?.dispose();
    driver.dispose();
    panel.close();
    panel.root.remove();
    hud.remove();
    countdown.remove();
    start.finish(true);
    radio.stop(true);
  }
  try { reset(); }
  catch (error) { dispose(); throw error; }
  return {
    menu, dispose,
    get prepared() { return stage==='count'; },
    get locked() { return stage!=='drive'; },
    get finished() { return stage==='finale' || stage==='leaving'; },
    get rivalCar() { return driver.car; },
    get mapGhosts() { return stage==='drive' ? opponent : null; },
    showGrid() { start.ready(car,false); },
    updateTraffic(dt) {
      if (stage!=='drive') return;
      if (game.car!==car) return finish('forfeit');
      const previous=elapsed;
      elapsed+=dt*1000;
      if (bet.mission && previous<6000 && elapsed>=6000) task.textContent='Poraz pořadatele';
      traffic.advance(elapsed,car);
      driver.step(dt,elapsed,car);
      const crossing=organizerFinishMs(before,car,previous,elapsed);
      const outcome=finishOrder(crossing,driver.finishMs);
      if (outcome) return finish(outcome);
      if (car.damage>=1) return finish('forfeit');
      before.x=car.x;
      before.z=car.z;
      // Navigation already reports road distance. Show straight-line
      // metres only on the approach, when the finish gate is in view.
      const metres=distance(car.x,car.z);
      const destination=metres<310 ? 'Lidl · '+Math.round(metres)+' m' : 'Lidl na Dubině';
      if (goal.textContent!==destination) goal.textContent=destination;
      if (elapsed>=750 && countdown.textContent) countdown.textContent='';
    },
    ghostView(view,dt) {
      if (stage==='finale') {
        finale.update(dt);
        finale?.compose(view);
      } else if (stage==='drive') {
        draw(car);
        labels(view,car,opponent);
      }
    },
    update() {
      if (this.finished) return;
      if (game.car!==car || car.damage>=1) {
        if (stage==='drive') finish('forfeit');
        else cancel(Error('Auto není připravené ke startu.'));
        return;
      }
      if (stage==='drive') return start.fans(car,[],elapsed);
      if (!start.ready(car,stage==='count')) return;
      if (!hasWelcomeRace()) return cancel(Error('Uložená hra se změnila.'));
      before.x=car.x;
      before.z=car.z;
      if (bet.mission) task.textContent='Brzdi před zatáčkou';
      stage='drive';
    },
  };
}
