import { directions, distance, guidance, PALAC, PAVEMENT, STATION, toStation } from './route.js';
import { hullContains } from '../../carhull.js';
import { handOff } from '../next/departure.js';

export const OFFER_AT = 120, LIMIT = 180, FARE = 850;
const RING = 12, CALLBACK = 14;
const DROP_RADIUS = 3.8;
const commercial = new Set(['bus','trolleybus','truck','semi','van']);
const wreck = car => car.damage>=1 || car.gone || car.sinking || !car.mesh?.parent;
const speed = car => Math.max(car.vGround ?? 0,Math.hypot(car.speed, car._lat ?? 0));
const stopped = car => speed(car)<.45 && Math.abs(car.yaw ?? 0)<.12 && !car.air && !car.airborne;

function controllable(ctx) {
  const { player:p,game:g } = ctx;
  return p && !ctx.vitals.down() && !p.ragdoll && !p.boarding && !p.exiting &&
    !p.vault && p.held==null && !p.bike && !g.jet && !g.heli && !ctx.trains?.riding &&
    (!p.inCar || g.car===p.inCar) && (!g.mode || g.mode==='play');
}

// Career saves the driver on foot beside the car. A passenger saved in
// transit waits at that same checkpoint for a fresh boarding, on the same clock.
function meetAgain(ctx) {
  const { x,z } = ctx.player.pos;
  const spot = { x:x+1.5,z };
  const y = ctx.player.y;
  for (let i=0;i<4;i++) {
    if (!ctx.world.collide(spot,.42,{interior:true,yLo:y+.3,aboveY:y+.3})) break;
  }
  return spot;
}

export function trip(ctx,{ incoming, passenger, display, notify }) {
  const state = ctx.state.kuba, nav = directions(ctx);
  let call, hud, kuba, vehicle, last, hp, goodbye = 0, hold = 0, retryAt = 0;
  let disposed = false, done = false, exiting = false;
  let pickup = PALAC, waiting = PAVEMENT;
  // A reload cannot launch a second audible call.
  let silent = Number.isFinite(state.called);
  if (state.picked && !state.outcome && ctx.phase==='kuba') {
    pickup = waiting = meetAgain(ctx);
  }

  function cleanup() {
    call?.dispose();
    hud?.dispose();
    kuba?.dispose();
    nav.clear();
    call = hud = kuba = vehicle = null;
  }
  function finish(outcome,message) {
    if (done || disposed) return;
    done = true;
    state.outcome = outcome;
    cleanup();
    ctx.setPhase('station');
    ctx.save();
    if (message) notify(message);
  }
  const miss = text => finish('missed',text);

  function decide(accepted) {
    if (disposed || done || ctx.phase!=='explore' || state.outcome) return;
    if (!accepted) return finish('declined','Kuba si zavolá taxi. Jeď si, kam chceš.');
    if (!controllable(ctx)) return miss('Jízda se ruší. Kuba si zavolá taxi.');
    call?.dispose();
    call = null;
    state.deadline = ctx.elapsed+LIMIT;
    ctx.setPhase('kuba');
    ctx.save();
  }

  function offer() {
    const free = controllable(ctx);
    if (call?.talking) {
      if (!free) miss('Hovor byl přerušen. Kuba si zavolá taxi.');
      return;
    }
    if (!ctx.active || !free || ctx.elapsed<OFFER_AT || ctx.phone?.isOpen) {
      if (call) { call.quiet(); silent = true; }
      return;
    }
    if (!Number.isFinite(state.called)) {
      state.called = ctx.elapsed;
      ctx.save();
    }
    const age = ctx.elapsed-state.called;
    if (age>=RING+CALLBACK) return finish('missed');
    call ??= incoming(ctx,decide);
    call.show(silent || age>=RING);
  }

  function delivered() {
    // Stamp the outcome BEFORE the synchronous wallet listeners fire. Save
    // both fields and the balance together, even if the walk is cut short.
    if (state.outcome) return;
    state.outcome = 'delivered';
    ctx.setPhase('station');
    nav.clear();
    hud?.dispose();
    hud = null;
    ctx.wallet.earn(FARE,'Kuba · odvoz na nádraží');
    ctx.save();
    notify('Kuba  ·  +850 Kč','„Díky! Ten týpek u aut pořádá závody na Dubinu. Jestli chceš jet, stav se za ním.“');
  }

  function drive(dt) {
    const { player,game,vitals } = ctx, car = game.car;
    const pos = car ?? player.pos;
    const left = state.deadline-ctx.elapsed;
    if (vitals.down() || player.ragdoll || vitals.hp()<=0)
      return miss('Jsi zraněný. Kuba si zavolá jiný odvoz.');
    if (player.held!=null) return miss('Zadržela tě policie. Jízda končí.');
    if (last && distance(last,pos)>45) return miss('Po změně polohy byla jízda zrušena.');
    last ??= {};
    last.x = pos.x;
    last.z = pos.z;
    if (vehicle && wreck(vehicle)) return miss('Auto je zničené. Kuba dál nepojede.');
    if (!Number.isFinite(left) || left<=0) return miss('Vlak odjel. Jízda skončila bez odměny.');
    if (vehicle && hp-vitals.hp()>=1) notify('„Jsi v pořádku? Jeď opatrně.“');
    hp = vitals.hp();
    if (vehicle && car!==vehicle && !exiting) return miss('Opustil jsi auto. Kuba si zavolá taxi.');
    if (!ctx.active) { hold = 0; hud?.hide(); return; }

    const dest = vehicle ? STATION : pickup;
    const goal = vehicle ? toStation(pos) : pickup;
    nav.point(goal);
    hud ??= display(ctx);
    const show = text => hud.update(dest,left,text,vehicle ? null : kuba?.body);
    const near = distance(pos,dest);
    if (!kuba && near<150) kuba = passenger(ctx,waiting);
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
    if (body?.boarding && (body.boarding.veh!==car || wreck(car) || !stopped(car))) {
      body.cancelBoarding();
      retryAt = ctx.elapsed+1;
    }
    const boarding = !!body?.boarding;
    if (body && (near<150 || vehicle)) kuba.update(dt,false);
    if (body?.boarding) return show('Ještě stůj, Kuba nastupuje');
    if (!vehicle && body?.inCar) {
      vehicle = body.inCar;
      const firstPickup = !state.picked;
      state.picked = true;
      nav.point(toStation(pos));
      hold = 0;
      ctx.save();
      if (firstPickup) notify('„Díky! Vezmi to po Palackého.“');
      return;
    }
    if (boarding) retryAt = ctx.elapsed+2;
    if (vehicle && (body.inCar!==vehicle || vehicle.seats?.[1]!==body))
      return miss('Kuba už není v autě. Jízda skončila.');

    const radius = vehicle ? DROP_RADIUS : 8;
    const suitable = car && player.inCar===car && player.seat===0 && !commercial.has(car.kind) &&
      !car.proxy && !car.service && !car.hotwire && (!car.seats?.[1] || car.seats[1]===body);
    let hint;
    if (car && wreck(car)) hint = 'Auto je zničené. Najdi jiné.';
    else if (!suitable) hint = 'Sedni za volant auta s volným místem';
    else if (near>radius) hint = vehicle ? guidance(pos,goal) :
      state.picked ? 'Kuba čeká, vrať se pro něj' : 'Vyzvedni Kubu u Paláce';
    else if (!vehicle && (distance(body.pos,car)>12.5 || Math.abs(car.y-body.y)>1.6))
      hint = 'Přijeď blíž ke Kubovi na chodníku';
    else if (Math.abs(car.y-ctx.world.walkY(car.x,car.z))>1.6)
      hint = 'Zastav na úrovni ulice';
    else if (!stopped(car) || player.doorAnim) hint = 'Zastav a chvíli stůj';
    else if (retryAt>ctx.elapsed) hint = 'Nech u pravých dveří místo';
    if (hint) { hold = 0; return show(hint); }
    hold += dt;
    show(vehicle ? 'Zůstaň stát pro výstup' : 'Počkej na Kubu');
    if (hold<.7) return;
    hold = 0;
    if (vehicle) {
      exiting = kuba.leave();
      if (!exiting) retryAt = ctx.elapsed+1.5;
    }
    else if (!kuba.board(car)) retryAt = ctx.elapsed+1;
  }

  return {
    update(dt) {
      if (disposed || done) return;
      if (state.outcome) {
        if (state.outcome==='delivered' && kuba) {
          if (!ctx.active) return;
          goodbye += dt;
          if (!kuba.update(dt,true) && goodbye<15) return;
        }
        finish(state.outcome);
      } else if (ctx.phase==='explore') offer();
      else if (ctx.phase==='kuba') drive(dt);
    },
    afterCamera(dt) { hud?.frame(dt); },
    use() { return !!call?.use(); },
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
