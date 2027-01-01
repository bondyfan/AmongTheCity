import { MOBILE } from '../../../../mobile.js';
import { toWorld, toLocal, DOOR_OPEN } from '../../../../traindeck.js';
import { fare } from '../../../../tickets.js';
import { distance } from '../../../kuba/route.js';
import { canInteract, phoneBusy } from '../../../activity.js';
import { board, entrance, departure, doors, nearest, onPlatform, passage, DESTINATION, ORIGIN } from './station.js';
import { connection, entitlement, here, open } from './connection.js';
import { pair } from './kuba.js';
import { guide } from './guide.js';
import { sprintHint } from './sprint.js';

const action = MOBILE ? 'Akce' : 'E';
const conversation = ['whose','races','why','curious'];

export function mount(ctx,mission,kuba) {
  const {player,trains,express} = ctx;
  const trip = {ready:false, train:null, sat:false, talked:false, fast:false};
  let hall = false, asked = false, announced, seat, spoke = 0, arrived = false, off = false;
  let current, ended = false, disposed = false, waiting = 0, stuck = 0, exit;
  let view, service, approach;
  const sprint = sprintHint(ctx);
  const walking = () => !player.inCar && !ctx.game.car && !player.bike && !player.transitRide &&
    !player.boarding && !player.exiting && !ctx.game.heli && !ctx.game.jet;
  function say(id) {
    const take = current = {age:0};
    take.clip = mission.say(id,() => { if (current === take) current = null; });
  }
  function stop() {
    current?.clip?.stop();
    current = null;
  }
  function fail(text) {
    ended = true;
    mission.fail(text);
  }
  function show(text,at,name,fast) {
    if (view) view.show(text,at,name,fast);
    else {
      mission.hint(text);
      mission.target(trains.riding ? null : at ?? null,name);
    }
  }
  function use() {
    if (disposed || ended || !canInteract(ctx) || !walking() || express.skipping) return false;
    if (trains.riding) return trains.riding === trip.train && trains.seatAction !== 'busy' && !!trains.use();
    if (!hall || entitlement(ctx,express.train) || !ctx.ticketScreen) return false;
    ctx.showPhone(ctx.ticketScreen);
    return ctx.phone.isOpen && ctx.phone.screen === ctx.ticketScreen;
  }
  function skip() {
    const t = trains.riding;
    if (!canInteract(ctx) || disposed || ended || !t || t !== trip.train || !express.canSkip()) return;
    if (!trip.talked) { trip.fast = true; return; }
    trip.fast = false;
    express.skip(express.fade).catch(() => {
      if (!disposed && !ended) ctx.hint('Zrychlení se nezdařilo. Pokračuj vlakem.');
    });
  }

  function station(dt) {
    const p = player.pos;
    const train = express.train;
    if (!walking()) return show('Vystup a jdi s Kubou do nádražní haly',entrance(p),'Hlavní vchod');
    if (!hall && distance(p,board)<6.5) hall = true;
    const dep = hall && departure(express,train);
    if (!hall) {
      const goal = entrance(p);
      if (goal !== board) approach = goal;
      kuba?.follow(dt,goal);
      return goal === board ? show('Najdi odjezdy nad schody do podchodu',goal,'Odjezdy') :
        show('Jdi s Kubou k hlavnímu vchodu',goal,'Hlavní vchod');
    }
    const cover = entitlement(ctx,train);
    trip.ready = !!cover;
    if (!trip.ready || !dep) kuba?.follow(dt,board);
    if (!trip.ready) {
      if (!asked) { say('ticket'); asked = true; }
      return show(action+' · Mobil → Jízdenky → Rychlík ('+fare('r')+' Kč)',board,'Odjezdy');
    }
    if (announced && !here(announced)) {
      say('missed');
      announced = null;
    }
    waiting = open(train) ? 0 : waiting+dt;
    if (waiting>225) return fail('Spoj do Prahy je odřeknutý. Zkus to znovu u nádraží.');
    if (!dep) return show('Podívej se na odjezdy do Prahy',board,'Odjezdy');
    const {platform,track} = dep;
    const route = 'R Praha · '+platform.n+'. nástupiště · kolej '+track;
    const turn = passage(ctx,platform,track);
    const door = open(train) && nearest(doors(train),p);
    kuba?.follow(dt,turn?.at ?? door?.outside);
    // On the last step the player's feet have already left the island,
    // but the train does not carry them until they cross the threshold.
    const gap = door && toLocal(door.f,p.x,p.z);
    const aligned = gap && Math.abs(gap.u-door.u)<.6 && gap.v*door.f.side < 4.3 &&
      gap.v*door.f.side > 0 && Math.abs(player.y-door.f.y)<1.9;
    if (door && train !== announced && (aligned || onPlatform(ctx) === platform)) {
      say('board');
      announced = train;
    }
    if (turn && !aligned) {
      const guest = cover === 'guest' && distance(p,board)<9;
      return show(guest ? 'Kuba má lístek i pro tebe · '+platform.n+'. nástupiště' : route,turn.at,turn.label);
    }
    const near = trains.nearestBoardable(p.x,p.z,7);
    const wrong = near && near !== train;
    if (!door) {
      const arriving = train?.nextStopName === ORIGIN && !train.halted;
      const status = wrong ? 'Tenhle vlak neber' : arriving ? 'Přijíždí' : 'Počkej na rychlík';
      return show(status+' · R Praha · kolej '+track);
    }
    show((wrong ? 'Jiný vlak · ' : '')+'Nastup dveřmi do R Praha · '+Math.ceil(train.dwellLeft)+' s',
      aligned ? door.inside : door.outside,'R Praha');
  }

  function ride(t,dt) {
    if (!trip.train) {
      if (t !== trip.boarded || !trip.ready) {
        if (!t.halted || t.stopName !== ORIGIN) return fail('Odjel jsi jiným vlakem. Kuba zůstal v Pardubicích.');
        const door = nearest(doors(t),player.pos);
        return show('Jiný vlak · vystup zpět na nástupiště',door?.outside,'Ven');
      }
      trip.train = t;
      seat = pair(t,trains._at);
      say('sit');
    }
    if (t !== trip.train) return fail('Kuba zůstal v rychlíku do Prahy.');
    if (trains.seated) trip.sat = true;
    kuba?.ride(dt,seat);
    const there = t.halted && t.stopName === DESTINATION;
    if (t.halted && t.station && !here(t) && !there) return fail('Minul jsi Přelouč.');
    if (there) arrived = true;
    if (arrived && !there) return fail('Nevystoupil jsi v Přelouči.');
    if (!t.hold && !express.skipping && !here(t) && !there && (t.speed<.1 || t.turning)) stuck += dt;
    else stuck = 0;
    if (stuck > 35 || t.flip || t.x < -13500) return fail('Rychlík nemůže pokračovat do Přelouče.');
    if (!trip.sat) {
      const sit = trains.seatAction;
      if (sit === 'busy') return show('Posaď se ke Kubovi');
      if (sit === 'sit') return show(action+' · Sedni si ke Kubovi');
      return show('Jdi uličkou k volnému místu',toWorld(seat.f,seat.seat,0),'Volné místo');
    }
    if (here(t)) return show('Počkej na odjezd · první zastávka Přelouč');
    if (!trip.talked && !current) {
      if (spoke < conversation.length) say(conversation[spoke++]);
      else trip.talked = true;
    }
    if (!there) {
      if (trip.fast && trip.talked) skip();
      if (express.skipping) return show('Jedete do Přelouče');
      // The doors can already be closed while the train is still stationary.
      // Display the shortcut only when its input handler can accept it.
      if (!express.canSkip()) return show('Příští stanice Přelouč');
      if (trip.fast) return show('Po rozhovoru zrychlíš cestu do Přelouče');
      return show(MOBILE ? 'Vystup na první zastávce · Přelouč' : 'Příští stanice Přelouč · N zrychlí jízdu',null,null,true);
    }
    if (!off && trip.talked) { say('off'); off = true; }
    if (trains.seated) return show('Přelouč · '+action+' vstát');
    if (t.closed >= DOOR_OPEN) return show('Přelouč · počkej na otevření dveří');
    const door = nearest(doors(t),player.pos);
    if (!door) return fail('V Přelouči se neotevřely dveře.');
    exit = door;
    const threshold = Math.abs(toLocal(door.f,player.pos.x,player.pos.z).u-door.u)<.46;
    // The station is solid. From the rear coaches the public footpath
    // passes the west end of the building, on the right as you step out.
    const hint = door.outside.x > -13037 ? 'Vystup a obejdi nádraží zprava' : 'Přelouč · vystup otevřenými dveřmi';
    show(hint,threshold ? door.outside : door.inside,'Výstup');
  }

  function update(dt) {
    if (disposed || ended) return;
    approach = null;
    service.update(dt);
    if (!ctx.active || phoneBusy(ctx) || player.boarding || player.exiting) {
      if (seat && trip.train && trains.riding === trip.train) kuba?.ride(dt,seat);
      return;
    }
    if (ctx.vitals?.down?.()) return fail('Kuba na tebe počká u nádraží.');
    if (current && (current.age+=dt)>12) stop();
    if (trains.riding) return ride(trains.riding,dt);
    if (trip.train) {
      if (arrived) {
        if (!trip.sat || !exit || !walking()) return fail('Nestihl jsi cestu s Kubou.');
        const {u,v} = toLocal(exit.f,player.pos.x,player.pos.z);
        if (Math.abs(u-exit.u)>3 || Math.abs(v)>8 || v*exit.f.side<1.3) return fail('Nevystoupil jsi na nástupiště.');
        kuba?.leave(exit);
        if (v*exit.f.side<2.66) {
          kuba?.follow(dt,exit.outside);
          return show('Sejdi ze schůdků na nástupiště',exit.outside,'Nástupiště');
        }
        ended = true;
        mission.complete();
        return;
      }
      if (!here(trip.train)) return fail('Kuba zůstal ve vlaku.');
      kuba?.leave(nearest(doors(trip.train),player.pos));
      trip.train = null;
      trip.boarded = null;
      trip.sat = false;
      stop();
    }
    station(dt);
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    sprint?.hide();
    service?.dispose();
    stop();
    view?.dispose();
  }
  try {
    if (typeof document !== 'undefined') view = guide(ctx,mission,skip);
    service = connection(ctx,trip);
  } catch (error) {
    dispose();
    throw error;
  }
  function afterCamera(dt) {
    view?.frame();
    sprint?.update(dt,approach);
  }
  return {update,use,afterCamera,dispose};
}
