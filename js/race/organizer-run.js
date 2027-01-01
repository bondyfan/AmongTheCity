import { el } from '../panel.js';
import { kc } from '../prices.js';
import { setMoney } from '../wallet.js';
import { distance } from '../../server-city/races/course.js';
import { hasWelcomeRace, retryOrganizerBet, settleOrganizerBet, returnToWelcome } from '../welcome/return.js';
import { isPursued, watchPolice } from '../welcome/police-rule.js';
import { warmSpeech } from '../welcome/kuba/speech.js';
import { button, racePanel } from './panels.js';
import { ghostLabels } from './labels.js';
import { raceWorld } from './world.js';
import { finishOrder } from './timing.js';
import { createOrganizerDriver, organizerFinishMs } from './organizer-driver.js';
import { organizerWaypoint } from './organizer-waypoint.js';
import { createOrganizerFinale } from './organizer-finale.js';
import { resultLine } from './organizer-speech.js';

export function startOrganizerRace(choice, env) {
  if (isPursued(env.wanted)) throw Error('Hledá tě policie.');
  const {scene,world,game,worldMap,spawn,traffic,camera,radio,starter,lockFinish,cancel}=env;
  const {start,countdown}=starter;
  const driver=createOrganizerDriver({scene,world,game,traffic,camera});
  const waypoint=organizerWaypoint(worldMap);
  const draw=raceWorld(scene,world), labels=ghostLabels();
  const panel=racePanel('Na Dubinu!');
  const hud=el('div','db-hud panel'), readout=el('div');
  const goal=el('strong'), stake=el('small','db-personal');
  const task=el('span');
  readout.append(task,goal,stake);
  hud.append(readout,button('Závod · E',menu));
  const before={};
  let stage, car, opponent, finale, bet=choice.organizerBet, elapsed, generation=0;
  let pending=null, disposed=false, police;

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
    police?.dispose();
    if (bet.mission) police=watchPolice(env.wanted,()=>{
      // Before the starting shot the bet is cancellable without a loss.
      // Once racing, use the same receipt and return path as a forfeit.
      if (stage==='drive') finish('forfeit');
      else if (stage==='wait' || stage==='count') cancel(Error('Hledá tě policie.'));
    });
    pending=null;
    finale?.dispose();
    finale=null;
    panel.close();
    start.reset(turn===1);
    warmSpeech('draw',resultLine('loss',bet.stake),resultLine('forfeit',bet.stake));
    task.textContent=bet.mission ? 'Počkej na výstřel' : 'Poraz pořadatele';
    goal.textContent='Lidl · 4,4 km';
    stake.textContent=bet.stake ? 'Sázka '+kc(bet.stake) : 'O postup bez sázky';
    document.body.append(hud,countdown);
    waypoint.start();
    elapsed=0;
    traffic.reset();
    car=spawn(car);
    driver.reset(car);
    // The label and the map use the real car. Never give it to the replay
    // renderer, which would add a second, translucent vehicle over the BMW.
    opponent=[{name:'Pořadatel',pose:driver.car,personal:false}];
    traffic.advance(0,car);
    Promise.resolve(choice.soundtrack).catch(()=>null).then(track=>{
      if (turn!==generation || stage!=='wait' || police?.check()) return;
      try { start.tune(car,track); }
      catch { radio.stop(true); }
      stage='count';
    });
  }
  function leave(finished) {
    if (stage!=='finale') return false;
    const pursuit = !finished && bet.mission && isPursued(env.wanted) ? env.wanted.snapshot?.() : null;
    if (!returnToWelcome(finished, [car, driver.car], pursuit)) {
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
    if (stage!=='finale' || isPursued(env.wanted)) return false;
    const next=retryOrganizerBet(amount);
    if (!next) return false;
    choice.organizerBet=bet=next;
    try { reset(); }
    catch (error) { cancel(error); return false; }
    return true;
  }
  function settle(outcome) {
    const result=settleOrganizerBet(outcome);
    // Mirror only the committed balance in this disposable HUD and any retry.
    if (result) setMoney(result.balance);
    return result;
  }
  function finish(outcome) {
    if (stage!=='drive') return;
    police?.dispose();
    stage='finale';
    panel.close();
    lockFinish(car,driver.car);
    start.finish(true);
    radio.stop(true);
    hud.remove();
    countdown.remove();
    labels();
    draw(null);
    waypoint.clear();
    const result=settle(outcome);
    // The race uses a disposable world. Show a failed mission only once
    // the real player and the original station save have been restored.
    if (result?.mission && (outcome==='loss' || outcome==='forfeit') && leave(false)) return;
    const turn=generation;
    finale=createOrganizerFinale({
      scene,world,game,camera,playerCar:car,rivalCar:driver.car,result,
      onRetry:amount=>turn===generation && retry(amount),
      onContinue:()=>turn===generation && leave(true),
      onLeave:()=>turn===generation && leave(false),
    });
  }
  function dispose() {
    if (disposed) return;
    disposed=true;
    police?.dispose();
    generation++;
    stage='leaving';
    waypoint.clear();
    finale?.dispose();
    finale=null;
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
    menu, dispose, syncWaypoint:waypoint.sync,
    onDown() {
      // A fatal contact in the crossing step beats the pending result.
      // Once paid, only close the scene and stop its speech.
      const outcome=this.finished ? null : stage==='drive' ? 'forfeit' : 'cancel';
      dispose();
      labels();
      draw(null);
      if (outcome) settle(outcome);
    },
    get prepared() { return stage==='count'; },
    get locked() { return stage!=='drive'; },
    get finished() { return stage==='finale' || stage==='leaving'; },
    get rivalCar() { return driver.car; },
    get mapGhosts() { return stage==='drive' ? opponent : null; },
    showGrid() { start.ready(car,false); },
    updateTraffic(dt) {
      if (stage!=='drive' || pending || game.car!==car) return;
      const previous=elapsed;
      elapsed+=dt*1000;
      if (bet.mission && previous<6000 && elapsed>=6000) task.textContent='Poraz pořadatele';
      traffic.advance(elapsed,car);
      driver.step(dt,elapsed,car);
      const crossing=organizerFinishMs(before,car,previous,elapsed);
      // Judge both crossings on this tick. update() runs after vitals has
      // seen the real velocities, including any impact with the BMW.
      pending=finishOrder(crossing,driver.finishMs);
      if (pending || car.damage>=1) return;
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
      if (this.finished || police?.check()) return;
      if (pending && game.car===car) return finish(pending);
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
