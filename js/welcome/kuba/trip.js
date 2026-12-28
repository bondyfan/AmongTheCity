import { directions, distance, FARE, guidance, PALAC, PAVEMENT, STATION, toStation } from './route.js';
import { hullContains } from '../../carhull.js';
import { handOff } from '../next/departure.js';

export { FARE };
export const OFFER_AT = 120;
const RING = 12;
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

export function trip(ctx,{ incoming, passenger, display, notify, mobile = false }) {
  const state = ctx.state.kuba, nav = directions(ctx);
  let call, hud, kuba, vehicle, last, hp, hold = 0, retryAt = 0;
  let queued = 0, mentionedTraffic = false;
  let disposed = false, exiting = false;
  let pickup = PALAC, waiting = PAVEMENT;
  // Older saves timed the trip from the call. A player can now take a detour.
  delete state.deadline;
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
  function defer(outcome,message) {
    if (disposed || state.outcome==='delivered') return false;
    const replay = state.paid && ctx.state.next.completed;
    state.outcome = replay ? 'delivered' : outcome;
    delete state.picked;
    cleanup();
    pickup = PALAC;
    waiting = PAVEMENT;
    exiting = false;
    hold = retryAt = 0;
    queued = 0;
    mentionedTraffic = false;
    last = hp = null;
    ctx.setPhase(replay ? 'life' : 'explore');
    ctx.save();
    if (replay) notify('Opakování ukončeno', 'Kampaň zůstává dohraná.');
    else if (message) notify(message, mobile ? 'Zavolej Kubovi zpátky ze Zpráv.' : 'P · Zprávy · Zavolat zpět');
    return true;
  }
  const miss = text => defer('missed',text);

  function decide(accepted) {
    if (disposed || !call || ctx.phase!=='explore') return;
    if (!accepted) return defer('declined','Kuba · „Jasně, ozvi se, až budeš moct.“');
    if (!controllable(ctx)) return miss('Hovor s Kubou byl přerušen.');
    call?.dispose();
    call = null;
    delete state.outcome;
    ctx.setPhase('kuba');
    nav.point(pickup);
    ctx.save();
    notify('Kuba · „Posílám ti polohu. Čekám na Palackého.“',
      mobile ? 'Trasu k Paláci najdeš v Mapách.' : 'M · Mapa s trasou k Paláci');
  }

  function begin() {
    if (disposed || ctx.phase!=='explore' || state.outcome==='delivered' || call?.talking) return false;
    if (!ctx.active || !controllable(ctx)) return false;
    call ??= incoming(ctx,decide);
    if (!call.answer()) return false;
    if (!Number.isFinite(state.called)) {
      state.called = ctx.elapsed;
      ctx.save();
    }
    return true;
  }

  function offer() {
    if (call?.talking) {
      if (!controllable(ctx)) miss('Hovor s Kubou byl přerušen.');
      return;
    }
    if (state.outcome) return;
    const available = ctx.active && controllable(ctx) && !ctx.phone?.isOpen;
    if (Number.isFinite(state.called)) {
      // Reloading during the ring leaves one message instead of a second call.
      if (!call?.ringing || !available || ctx.elapsed-state.called>=RING)
        miss('Kuba · Zmeškaný hovor');
      return;
    }
    if (!available || ctx.elapsed<OFFER_AT) return;
    state.called = ctx.elapsed;
    ctx.save();
    call = incoming(ctx,decide);
    call.show();
  }

  function target() {
    if (vehicle) return toStation(vehicle);
    return pickup;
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
    const pay = !state.paid;
    state.paid = true;
    if (pay) ctx.wallet.earn(FARE,'Kuba · odvoz na nádraží');
    ctx.save();
    notify(pay ? 'Kuba · +'+FARE+' Kč' : 'Kuba · Jsme na místě',
      '„Díky! Ten týpek u aut pořádá závody na Dubinu. Pojď, představím tě.“');
  }

  function drive(dt) {
    const { player,game,vitals } = ctx, car = game.car;
    const pos = car ?? player.pos;
    if (vitals.down() || player.ragdoll || vitals.hp()<=0)
      return miss('Jsi zraněný. Kuba počká u Paláce.');
    if (player.held!=null) return miss('Zadržela tě policie. Jízda končí.');
    if (last && distance(last,pos)>45) return miss('Po změně polohy byla jízda zrušena.');
    last ??= {};
    last.x = pos.x;
    last.z = pos.z;
    if (vehicle && wreck(vehicle)) return miss('Auto je zničené. Kuba dál nepojede.');
    if (vehicle && hp-vitals.hp()>=1) notify('„Jsi v pořádku? Jeď opatrně.“');
    hp = vitals.hp();
    if (vehicle && car!==vehicle && !exiting) return miss('Opustil jsi auto. Kuba se vrátí k Paláci.');
    if (!ctx.active) { hold = 0; hud?.hide(); return; }

    const dest = vehicle ? STATION : pickup;
    const goal = target();
    nav.point(goal);
    hud ??= display(ctx);
    const show = text => hud.update(dest,text,vehicle ? null : kuba?.body);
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
      if (firstPickup) notify('Kuba · „Vezmi to po Palackého.“',
        '„Dneska se jede z hlaváku na Dubinu. Na parkovišti vpravo uvidíš naše auta.“');
      return;
    }
    if (boarding) retryAt = ctx.elapsed+2;
    if (vehicle && (body.inCar!==vehicle || vehicle.seats?.[1]!==body))
      return miss('Kuba už není v autě. Jízda skončila.');

    // At a long queue, make it clear that the ride has no timer.
    if (vehicle && !mentionedTraffic) {
      queued = near > 60 && stopped(car) ? queued + dt : 0;
      if (queued >= 8) {
        queued = 0;
        const c = Math.cos(car.heading), s = Math.sin(car.heading);
        for (const other of ctx.traffic?.cars ?? []) {
          const dx = other.x-car.x, dz = other.z-car.z, ahead = -dx*s-dz*c;
          if (ahead>1 && ahead<15 && Math.abs(dx*c-dz*s)<2 && Math.abs(other.speed)<.5) {
            mentionedTraffic = true;
            notify('Kuba · „To je zas kolona. Klidně to objeď, já nespěchám.“');
            break;
          }
        }
      }
    }

    const radius = vehicle ? DROP_RADIUS : 8;
    const suitable = car && player.inCar===car && player.seat===0 && !commercial.has(car.kind) &&
      !car.proxy && !car.service && !car.hotwire && (!car.seats?.[1] || car.seats[1]===body);
    let hint;
    if (car && wreck(car)) hint = 'Auto je zničené. Najdi jiné.';
    else if (!car) hint = mobile ? 'Nastup do auta s volným místem' : 'E · Nastup do auta s volným místem';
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
    get ringing() { return !!call?.ringing; },
    get waitingForReboard() { return ctx.phase==='kuba' && !!state.picked && !vehicle; },
    answer() { return !!call?.ringing && begin(); },
    begin,
    target,
    route() {
      if (disposed || ctx.phase!=='kuba') return false;
      nav.point(target(),true);
      return true;
    },
    cancel() {
      return ctx.phase==='kuba' && defer('declined','Odvoz odložen');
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
