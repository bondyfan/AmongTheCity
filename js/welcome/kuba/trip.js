import { directions, distance, FARE, guidance, PALAC, PAVEMENT, roadCue, STATION, toStation } from './route.js';
import { hullContains } from '../../carhull.js';
import { peekSpeedLine, speedKmh, speedLine, warningSpeed } from './speed.js';
import { missionCredit, missionPassed } from '../../mission-passed.js';
import { handOff } from '../next/departure.js';
import { canInteract } from '../activity.js';
import { conversation } from '../story/m2/invite.js';
import { cleanStart, isPursued, watchPolice } from '../police-rule.js';
import { PICKUP_RADIUS, speed, stopped, suitableDriver, wreck } from './pickup.js';
import { missionStart, returnToStart, stopMissionDeath } from '../mission-return.js';
import { clearFailure, failureOpen } from '../../mission-failed.js';
import { clearWalk, releaseFailed } from './walk-away.js';

export { FARE };
export const OFFER_AT = 120;
const RING = 12;
const RETURN_TIME = 30;
const DROP_RADIUS = 3.8;

function controllable(ctx) {
  const { player:p,game:g } = ctx;
  return p && !ctx.vitals.down() && !p.ragdoll && !p.boarding && !p.exiting &&
    !p.vault && p.held==null && !p.bike && !g.jet && !g.heli && !ctx.trains?.riding &&
    (!p.inCar || g.car===p.inCar) && (!g.mode || g.mode==='play');
}

// Career saves the driver on foot beside the car. A passenger saved in
// transit waits at that same checkpoint for a fresh boarding.
function meetAgain(ctx) {
  const { x,z } = ctx.player.pos;
  const spot = { x:x+1.5,z };
  const y = ctx.player.y;
  for (let i=0;i<4;i++) {
    if (!ctx.world.collide(spot,.42,{interior:true,yLo:y+.3,aboveY:y+.3})) break;
  }
  return spot;
}

function queuedBehind(car,traffic) {
  const c = Math.cos(car.heading), s = Math.sin(car.heading);
  for (const other of traffic?.cars ?? []) {
    const dx = other.x-car.x, dz = other.z-car.z, ahead = -dx*s-dz*c;
    if (ahead>1 && ahead<15 && Math.abs(dx*c-dz*s)<2 && Math.abs(other.speed)<.5 &&
        Math.abs((other.y ?? car.y)-car.y)<1.6) return true;
  }
  return false;
}

export function trip(ctx,{ incoming, passenger, display, notify, passed = missionPassed, mobile = false,
  speak, warmSpeech, isSpeaking, stopSpeech }) {
  const state = ctx.state.kuba, nav = directions(ctx);
  let call, hud, kuba, vehicle, last, hp, hold = 0, retryAt = 0;
  let queued = 0, speeding = 0, hurtUntil = 0, mapUntil = 0;
  let voice, handsFree = false, quietUntil = 0, blocked = false;
  let disposed = false, exiting = false, invitation, invited = false;
  let pickup = PALAC, waiting = PAVEMENT;
  let police, expected = !!state.enRoute;
  let ringingOrigin;
  let returnBy = null, returnPoint = null;
  // Older saves timed the trip from the call. A player can now take a detour.
  delete state.deadline;
  if (ctx.phase==='kuba' || state.enRoute) state.origin ??= missionStart(ctx);
  if (state.picked && !state.outcome && ctx.phase==='kuba') {
    pickup = waiting = meetAgain(ctx);
  }

  // Keep the small list with the existing campaign checkpoints. Never queue
  // a turn behind a conversation: it may be behind the car by then.
  const heard = new Set(Array.isArray(state.heard) ? state.heard : []);
  function say(id) {
    handsFree = false;
    const take = id==='speed' ? speedLine(ctx.roadLaw.limit) : id;
    voice = speak?.(id,{take,done:()=>{ quietUntil = ctx.elapsed+.55; }});
  }
  function hintOnce(id,key = id) {
    if (!speak || heard.has(key) || ctx.elapsed<quietUntil || isSpeaking?.()) return false;
    heard.add(key);
    state.heard = [...heard];
    say(id);
    return true;
  }
  function onRoad(dt,car,near,cue) {
    const fast = speedKmh(car)>=warningSpeed(ctx.roadLaw?.limit);
    speeding = fast && !car.air && !car.airborne && !ctx.wanted?.stars?.() ? speeding+dt : 0;
    queued = near>60 && stopped(car) ? queued+dt : 0;
    if (cue && hintOnce(cue)) return;
    if (ctx.elapsed<hurtUntil && hintOnce('hurt')) return;
    if (speeding>=.5 && hintOnce('speed')) return;
    if (queued>=8 && !heard.has('traffic')) {
      queued = 7; // check the queue once a second while stopped
      if (queuedBehind(car,ctx.traffic) && hintOnce('traffic')) return;
    }
    if (!cue && !heard.has('map') && nav.active && near>220 && speed(car)>2 &&
        (distance(car,pickup)>45 || ctx.navigation?.offRoute>15) && hintOnce('map'))
      mapUntil = ctx.elapsed+6;
  }

  function cleanup() {
    ringingOrigin = null;
    police?.dispose();
    police = null;
    returnBy = returnPoint = null;
    invitation?.stop();
    invitation = null;
    invited = false;
    if (handsFree) stopSpeech?.();
    voice?.stop();
    voice = null;
    handsFree = false;
    call?.dispose();
    hud?.dispose();
    kuba?.dispose();
    nav.clear();
    call = hud = kuba = vehicle = null;
  }
  function defer(outcome,message) {
    if (disposed || state.outcome==='delivered') return false;
    const replay = state.paid && ctx.state.next.completed;
    const failed = ctx.phase==='kuba' && outcome==='missed';
    const origin = state.origin;
    state.outcome = replay ? 'delivered' : outcome;
    delete state.picked;
    delete state.enRoute;
    expected = false;
    if (failed) {
      releaseFailed(ctx,cleanup);
      ctx.finishPickup?.();
    } else cleanup();
    pickup = PALAC;
    waiting = PAVEMENT;
    exiting = false;
    hold = retryAt = 0;
    queued = speeding = hurtUntil = mapUntil = quietUntil = 0;
    blocked = false;
    heard.clear();
    delete state.heard;
    last = hp = null;
    ctx.setPhase(replay ? 'life' : 'explore');
    delete state.origin;
    if (failed) stopMissionDeath(ctx);
    ctx.save();
    if (failed) notify(message, undefined, {
      ctx,
      restore() {
        clearWalk(ctx);
        returnToStart(ctx,origin);
      },
      retry:() => retryRide(origin),
    });
    else if (replay && message) notify('Opakování ukončeno', 'Kampaň zůstává dohraná.');
    else if (message) notify(message, mobile ? 'Trasu ke Kubovi najdeš ve Zprávách.' : 'P · Zprávy · Navigovat ke Kubovi');
    return true;
  }
  // The replay scene may already have unmounted in life. The next update
  // mounts a fresh passenger with the paid flag and the original ending.
  function retryRide(origin) {
    if (ctx.state.kuba !== state || !['explore','life'].includes(ctx.phase)) return;
    delete state.outcome;
    state.origin = origin ?? missionStart(ctx);
    if (origin?.call && !state.paid && ctx.navigateToKuba?.()) {
      expected = state.enRoute = true;
    } else ctx.setPhase('kuba');
    ctx.save();
  }
  const miss = text => defer('missed',text);

  function checkPolice() {
    if (!police && failureOpen()) clearFailure();
    police ??= watchPolice(ctx.wanted, () => {
      if (ctx.phase==='explore' && state.enRoute) {
        // The promised ride has a live attempt even before the encounter.
        // Pass it through the same failure path without mounting a pickup.
        ctx.setPhase('kuba');
      }
      if (ctx.phase==='kuba') miss('Hledá tě policie.');
    });
    return police.check();
  }

  function postpone() {
    const old = call;
    call = null;
    old?.dispose();
    expected = false;
    state.awaitClean = true;
    delete state.called;
    ctx.save();
    return false;
  }

  function decide(accepted,reason) {
    if (disposed || !call || ctx.phase!=='explore') return;
    if (reason==='wanted' || isPursued(ctx.wanted)) return postpone();
    delete state.awaitClean;
    if (!accepted) return defer('declined','Kuba · Odvoz odložen');
    if (!controllable(ctx)) {
      miss('Hovor s Kubou byl přerušen.');
      return false;
    }
    handsFree = ctx.navigateToKuba();
    if (handsFree) {
      // Only a personal promise starts police supervision on the way.
      // The Maps and Messages actions also set a pin, but never do this.
      state.enRoute = true;
      delete state.outcome;
      state.origin = ringingOrigin ?? missionStart(ctx);
      if (state.origin) state.origin.call = true;
      if (checkPolice()) return false;
      ctx.save();
    }
    return handsFree;
  }

  function newCall() {
    ringingOrigin = isPursued(ctx.wanted) ? null : missionStart(ctx);
    // A delayed answer from a closed handset must not accept its successor.
    const own = incoming(ctx,(...args) => call === own && decide(...args));
    call = own;
  }

  function onMyWay() {
    call?.dispose();
    call = null;
    expected = !state.awaitClean;
    if (expected) ctx.onKubaLocation?.(ctx.worldMap?.waypoint);
  }

  function startPickup() {
    if (disposed || ctx.phase !== 'explore' || !canInteract(ctx) || !controllable(ctx)) return false;
    if (!cleanStart(ctx) || (state.enRoute && checkPolice())) return false;
    expected = false;
    call?.dispose();
    call = null;
    delete state.awaitClean;
    delete state.enRoute;
    delete state.outcome;
    state.origin ??= missionStart(ctx);
    ctx.setPhase('kuba');
    if (checkPolice()) return false;
    // Let the waiting encounter release its pin first. drive() takes
    // ownership on the next frame and remembers the player's own route.
    ctx.save();
    return true;
  }

  function begin() {
    if (disposed || ctx.phase!=='explore' || state.outcome==='delivered' || call?.talking) return false;
    if (!canInteract(ctx) || !controllable(ctx) || state.enRoute || (state.awaitClean && !call)) return false;
    if (!call) newCall();
    if (!call.answer()) return false;
    if (!Number.isFinite(state.called)) {
      state.called = ctx.elapsed;
      ctx.save();
    }
    return true;
  }

  function offer() {
    if (state.enRoute) { checkPolice(); return; }
    const pursued = isPursued(ctx.wanted);
    if (call && pursued && !state.awaitClean) {
      state.awaitClean = true;
      ctx.save();
    }
    if (call?.talking) {
      if (!controllable(ctx)) {
        if (state.awaitClean) return postpone();
        miss('Hovor s Kubou byl přerušen.');
      }
      return;
    }
    const available = canInteract(ctx) && controllable(ctx);
    const callback = state.awaitClean && !call;
    if (callback) {
      if (pursued || !available) return;
      delete state.awaitClean;
      delete state.outcome;
      delete state.called;
    } else if (state.outcome || expected) return;
    if (Number.isFinite(state.called)) {
      // Reloading during the ring leaves one message instead of a second call.
      if (!call?.ringing || !available || ctx.elapsed-state.called>=RING) {
        if (state.awaitClean) return postpone();
        miss('Kuba · Zmeškaný hovor');
      }
      return;
    }
    if (!available || (!callback && ctx.elapsed<OFFER_AT)) return;
    if (pursued) state.awaitClean = true;
    state.called = ctx.elapsed;
    ctx.save();
    newCall();
    call.show();
  }

  function target() {
    if (returnPoint) return returnPoint;
    if (vehicle) return toStation(vehicle);
    return pickup;
  }

  function waitForDriver(dt) {
    if (returnBy == null) {
      returnBy = ctx.elapsed + RETURN_TIME;
      hold = queued = speeding = 0;
      invitation?.stop();
      invitation = null;
      voice?.stop();
      mapUntil = 0;
    }
    const remaining = Math.ceil(returnBy-ctx.elapsed);
    if (remaining<=0) return miss('Jízda skončila. Kuba už nemohl čekat.');
    kuba.update(dt,false);
    if (!returnPoint || distance(returnPoint,vehicle)>2) {
      returnPoint = { x:vehicle.x, z:vehicle.z, y:vehicle.y };
      nav.point(returnPoint);
    }
    hud ??= display(ctx);
    const action = ctx.game.car ? 'Přesedni zpátky za volant' : 'Vrať se za volant';
    hud.update(returnPoint,action+' · '+remaining+' s do konce jízdy',null,true);
  }

  function delivered() {
    // Stamp the outcome BEFORE the synchronous wallet listeners fire. Save
    // both fields and the balance together, even if the walk is cut short.
    if (state.outcome || checkPolice()) return;
    police.dispose();
    state.outcome = 'delivered';
    delete state.origin;
    delete state.heard;
    ctx.setPhase('station');
    nav.clear();
    hud?.dispose();
    hud = null;
    const pay = !state.paid;
    state.paid = true;
    const train = !ctx.state.next.completed && ctx.state.next.transfer !== 'done';
    if (train) ctx.state.next.transfer = 'train';
    const amount = missionCredit(ctx.wallet,pay ? FARE : 0,'Kuba · odvoz na nádraží');
    const saved = ctx.save({passed:true});
    // On a replay the driver can go straight back to the organizer.
    if (!train) speak?.('thanks');
    passed('Hoď mě na nádraží',{amount, detail:saved === false ? 'Postup se nepodařilo uložit.' :
      train ? 'Další mise · Jedna zastávka' : 'Vystup a oslov pořadatele u aut.'});
  }

  function drive(dt) {
    if (checkPolice()) return;
    const { player,game,vitals } = ctx;
    const pos = game.car ?? player.pos;
    if (handsFree && !isSpeaking?.()) handsFree = false;
    if (vitals.down() || player.ragdoll || vitals.hp()<=0)
      return miss('Jsi zraněný. Kuba počká u Paláce.');
    if (player.held!=null) return miss('Zadržela tě policie. Jízda končí.');
    if (last && distance(last,pos)>45) return miss('Po změně polohy byla jízda zrušena.');
    last ??= {};
    last.x = pos.x;
    last.z = pos.z;
    if (vehicle && wreck(vehicle)) return miss('Auto je zničené. Kuba dál nepojede.');
    if (vehicle && hp-vitals.hp()>=1) hurtUntil = ctx.elapsed+2;
    hp = vitals.hp();
    if (vehicle && !exiting && (kuba.body.inCar!==vehicle || vehicle.seats?.[1]!==kuba.body))
      return miss('Kuba už není v autě. Jízda skončila.');
    if (!ctx.active) { hold = queued = speeding = 0; hud?.hide(); return; }

    // At the marked stop both people may get out. Elsewhere only the
    // original driver's seat resumes the trip, even if another car is near.
    const atStop = vehicle && !game.car && !player.inCar && stopped(vehicle) &&
      distance(vehicle,STATION)<=DROP_RADIUS && distance(player.pos,vehicle)<8;
    const car = atStop ? vehicle : game.car;
    if (vehicle && !exiting && !atStop &&
        (car!==vehicle || player.inCar!==vehicle || player.seat!==0)) return waitForDriver(dt);
    if (returnBy!=null) {
      returnBy = returnPoint = null;
      if (!atStop) say('reboard');
    }
    const dest = vehicle ? STATION : pickup;
    const goal = target();
    nav.point(goal);
    hud ??= display(ctx);
    const show = text => hud.update(dest,text,vehicle ? null : kuba?.body);
    const near = distance(atStop ? vehicle : pos,dest);
    if (!kuba && near<150) {
      kuba = ctx.takePickupPassenger?.() ?? passenger(ctx,waiting);
      if (state.picked) warmSpeech?.('reboard','blocked');
      else warmSpeech?.('door','pickup','blocked');
    }
    if (exiting) {
      if (!stopped(vehicle) || distance(vehicle,STATION)>DROP_RADIUS)
        return miss('Rozjel ses během vystupování. Jízda se ruší.');
      kuba.update(dt,false);
      if (!kuba.body.exiting) delivered();
      else show('Počkej, než Kuba vystoupí');
      return;
    }
    const body = kuba?.body;
    if (body && !vehicle && !body.boarding && car && speed(car)>3 && Math.abs(car.y-body.y)<1.5 &&
        hullContains(car,body.pos.x,body.pos.z,.24)) return miss('Srazil jsi Kubu. Jízda se ruší.');
    if (body?.boarding && (body.boarding.veh!==car || !suitableDriver(player,car,body) ||
        wreck(car) || !stopped(car))) {
      body.cancelBoarding();
      retryAt = ctx.elapsed+1;
      blocked = false;
    }
    const boarding = !!body?.boarding;
    if (body && (near<150 || vehicle)) kuba.update(dt,false);
    if (checkPolice()) return;
    if (body?.boarding) return show('Ještě stůj, Kuba nastupuje');
    if (!vehicle && body?.inCar) {
      if (body.inCar!==car || car.seats?.[1]!==body) return miss('Kuba už není v autě. Jízda skončila.');
      vehicle = body.inCar;
      const firstPickup = !state.picked;
      state.picked = true;
      nav.point(toStation(pos));
      hold = 0;
      blocked = false;
      say(firstPickup ? 'pickup' : 'reboard');
      const warning = heard.has('speed') ? [] : [peekSpeedLine(ctx.roadLaw?.limit)];
      warmSpeech?.('map','traffic',...warning,'hurt','turn','access','left','park','thanks');
      ctx.save();
      return hud.update(STATION,guidance(null,toStation(pos)),null);
    }
    if (boarding) {
      retryAt = ctx.elapsed+2;
      blocked = true;
    }
    const radius = vehicle ? DROP_RADIUS : PICKUP_RADIUS;
    const gap = vehicle || !body ? near : distance(body.pos,pos);
    const suitable = atStop || suitableDriver(player,car,body);
    const approach = !vehicle && !state.picked && near<36 && suitable && !wreck(car) &&
      Math.abs(car.y-body.y)<1.6;
    const cue = vehicle && near>radius ? roadCue(car,goal) : null;
    if (gap>radius || !suitable || !stopped(car)) blocked = false;
    if (invitation && (!stopped(car) || near>radius)) {
      invitation.stop();
      invitation = null;
      hold = 0;
    }
    if (vehicle && near>radius) onRoad(dt,car,near,cue);
    if (approach && !blocked) hintOnce('door');
    let hint;
    if (car && wreck(car)) hint = 'Auto je zničené. Najdi jiné.';
    else if (!car) hint = mobile ? 'Nastup do auta s volným místem' : 'E · Nastup do auta s volným místem';
    else if (!suitable) hint = 'Sedni za volant auta s volným místem';
    else if (near>radius && vehicle) hint = !cue && nav.active && ctx.elapsed<mapUntil ?
      (mobile ? 'Telefon · Mapy' : 'M · Zobraz trasu na mapě') : guidance(cue,goal);
    else if (gap>radius) hint = state.picked ? 'Kuba čeká, vrať se pro něj' :
      approach ? 'Zastav u Kuby a nech vpravo místo' : 'Vyzvedni Kubu u Paláce';
    else if (!vehicle && (!body || Math.abs(car.y-body.y)>1.6))
      hint = 'Přijeď blíž ke Kubovi na chodníku';
    else if (Math.abs(car.y-ctx.world.walkY(car.x,car.z))>1.6)
      hint = 'Zastav na úrovni ulice';
    else if (!stopped(car) || player.doorAnim) hint = 'Zastav a chvíli stůj';
    else if (retryAt>ctx.elapsed && !blocked) hint = 'Počkej na Kubu';
    if (hint) { hold = 0; return show(hint); }
    if (blocked) {
      show('Uvolni místo u pravých dveří');
      hintOnce('blocked',vehicle ? 'exitBlocked' : 'blocked');
      if (retryAt>ctx.elapsed) return;
    } else show(vehicle ? 'Zůstaň stát pro výstup' : 'Počkej na Kubu');
    hold += dt;
    if (hold<.7) return;
    if (vehicle && ctx.speakClip && !invited && !ctx.state.next.completed && ctx.state.next.transfer !== 'done') {
      invitation ??= conversation(ctx.speakClip);
      if (!invitation.step(dt)) return show('Ještě chvilku stůj · ' + (mobile ? 'Akce' : 'E') + ' přeskočit');
      invited = true;
      invitation = null;
    }
    hold = 0;
    if (vehicle) exiting = kuba.leave();
    blocked = vehicle ? !exiting : !kuba.board(car,true);
    if (blocked) retryAt = ctx.elapsed+(vehicle ? 1.5 : 1);
  }

  return {
    get ringing() { return !!call?.ringing; },
    get expected() { return expected; },
    // Before his body streams in, use his pavement spot, not the road GPS.
    kubaPosition: () => disposed || state.outcome ? null : kuba ? kuba.position() : waiting,
    get waitingForReboard() { return ctx.phase==='kuba' && !!state.picked && (!vehicle || !!returnPoint); },
    get waitingInCar() { return !!returnPoint; },
    answer() { return !!call?.ringing && begin(); },
    use() {
      if (!invitation || disposed || checkPolice() || !ctx.active) return false;
      invitation.stop();
      return true;
    },
    begin, onMyWay, startPickup,
    checkAttempt: () => police?.check() ?? false,
    target,
    route() {
      if (disposed || ctx.phase!=='kuba') return false;
      nav.point(target(),true);
      return true;
    },
    cancel() {
      return !disposed && ctx.phase==='kuba' && (checkPolice() || defer('declined','Odvoz odložen'));
    },
    update(dt) {
      if (disposed || state.outcome==='delivered') return;
      if (ctx.phase==='explore') offer();
      else if (ctx.phase==='kuba') drive(dt);
    },
    afterCamera(dt) { hud?.frame(dt); },
    dispose() {
      disposed = true;
      if (kuba && state.outcome==='delivered' && ctx.phase==='station') {
        handOff(ctx,kuba);
        kuba = null;
      }
      cleanup();
    },
  };
}
