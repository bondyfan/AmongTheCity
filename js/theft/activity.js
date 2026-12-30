import { unlock } from '../carlocks.js';
import { dry } from '../fuel.js';
import { stopped } from '../ignition.js';
import { delivery, puzzleSeed, streetVehicle, theftTarget, tierOf, toolName } from './access.js';
import { canSearch, searchCabin } from './cabin.js';
import { workAtDoor } from './motion.js';

// The city, witnesses, impacts and remote ownership keep ticking beneath
// a puzzle. A callback belongs to one attempt, not to the current nearest car.
export function createTheftActivity(host, { createTrade, createSecurity, lock, start }) {
  const { player, notify, enabled, driving } = host;
  const security = createSecurity(host);
  const trade = createTrade({ ...host, ...delivery(host,security), tierOf });
  const tier = car => security.tier(car,tierOf(car));
  const present = car => !!(enabled() && streetVehicle(car) && car !== host.loan() &&
    car.mesh?.parent && host.vehicles.cars.has(car) && !host.claimed(car) && !host.driverless.active.has(car));
  const canTry = car => present(car) && theftTarget(car) && security.canAttempt(car);
  const seated = car => driving() === car && player.inCar === car && car.seats?.[0] === player &&
    !player.doorAnim && !player.exiting && stopped(car);
  let current = null, search = null, focus = null, disposed = false;

  function valid(a) {
    const { car, phase } = a;
    if (disposed || current !== a || !present(car) || !host.ready() || host.health() < a.health ||
        player.ragdoll || player.held || player.vault || !security.canAttempt(car) ||
        a.tier !== tier(car)) return false;
    if (phase === 'start') return seated(car) && car.ignition === 'off' && car.theftAccess === 'open' && !dry(car);
    return !player.inCar && !player.boarding && !player.exiting && !player.bike &&
      host.parked().includes(car) && theftTarget(car) &&
      Math.hypot(car.x-a.x,car.z-a.z) < .24 && Math.abs(player.y-a.py) < .7 &&
      Math.hypot(player.pos.x-a.px,player.pos.z-a.pz) < .45;
  }

  function missing(level,phase) {
    return 'Chybí ' + toolName(level,phase) + ' · Mobil › Kontakty › Roman';
  }

  function atDoor(car) {
    if (!canTry(car)) return null;
    const level = tier(car);
    const tool = trade.toolFor(level,'lock');
    if (!tool) return missing(level,'lock');
    const extra = !trade.toolFor(level,'start') ? ' · Start vyžaduje ' + toolName(level,'start') : '';
    return '<kbd>E</kbd> ' + (level === 5 ? 'Dekódovat zámek' : 'Použít paklíč') + ' · ' + level + '/5' + extra;
  }

  function inCar(car) {
    if (car?.theftAccess !== 'open' || !seated(car) || dry(car) || car.damage >= 1) return '';
    const level = tier(car);
    const hint = trade.toolFor(level,'start') ? 'Podrž <kbd>F</kbd> pro start bez klíče' : missing(level,'start');
    return hint + (!security.protectedCar(car) && canSearch(host.bag,car) ? ' · <kbd>B</kbd> prohledat' : '');
  }

  function running(car) {
    if (car.theftAccess !== 'starting' || car.ignition !== 'running') return;
    car.theftAccess = 'started';
    security.event(car,'drive');
    trade.success(car,'start');
  }

  function finish(a,result) {
    if (a !== current) return;
    const { car, phase } = a;
    const ok = result === 'success' && !a.broken && valid(a) && security.authorized(car) &&
      trade.toolFor(a.tier,phase) === a.tool;
    current = null;
    host.resetInput();
    host.orientation(false);
    try { a.report?.(ok ? 'success' : a.broken ? 'broken' : 'cancel', a.mistakes); }
    catch (error) { console.warn('Dílna:',error); }
    if (!ok) {
      security.event(car,'cancel');
      if (result === 'success') notify('Vůz už není dostupný.');
      else if (result === 'fail' && !a.broken) notify('Pokus se nezdařil.');
      return;
    }
    if (phase === 'lock') {
      unlock(car);
      car.theftAccess = 'open';
      car.ignition = 'off';
      security.event(car,'unlock');
      trade.success(car,phase);
      notify(security.protectedCar(car) ? 'Odemčeno · Vůz hráče, jen dočasná jízda.' :
        car.stationPatrol ? 'Odemčeno · Nastup a použij startovací zařízení.' :
        'Odemčeno · Nastup nebo se podívej do kufru.');
    } else {
      car.theftAccess = 'starting';
      const edge = host.turn(car);
      if (edge === 'start') running(car);
      else if (edge !== 'crank') {
        car.theftAccess = 'open';
        security.event(car,'cancel');
      }
    }
  }

  function begin(car,phase,door) {
    const level = tier(car), tool = trade.toolFor(level,phase);
    if (!tool) { notify(missing(level,phase)); return; }
    if (current || search || disposed) return;
    const a = current = { car, phase, door, tool, tier:level, x:car.x, z:car.z, age:0, mistakes:0,
      health:host.health(), px:player.pos.x, py:player.y, pz:player.pos.z, view:{blend:0} };
    if (!valid(a)) { current = null; return; }
    host.resetInput();
    security.event(car,phase === 'lock' ? 'attempt' : 'ignition');
    host.orientation(true);
    try {
      a.panel = (phase === 'lock' ? lock : start)({
        tier:level, skill:trade.skill, tool, carName:host.carName(car), seed:puzzleSeed(car,phase),
        onMistake({severity}) {
          if (a.broken || !valid(a)) return false;
          a.mistakes++;
          security.event(car,'mistake',severity);
          a.broken = trade.mistake(tool,severity) === false;
          return !a.broken;
        },
        onFinish:result => finish(a,result),
      });
    } catch (error) {
      finish(a,'cancel');
      console.error('Minigame:',error);
      notify('Minihru se nepodařilo otevřít.');
      return;
    }
    // An optional observer must never close, resolve or invalidate a puzzle.
    try { a.report = trade.observeAttempt?.(a.panel?.card, { phase, tool, tier:level }); }
    catch (error) { console.warn('Dílna:',error); }
  }

  // This is reached on the second visit to the handle. End boarding first
  // so the car is collidable again and a patrol can still arrest the player.
  function handle(car) {
    const b = player.boarding;
    if (!car._lockTried || b?.veh !== car || !b.door || b.seat !== 0 ||
        !enabled() || !streetVehicle(car)) return false;
    player.cancelBoarding();
    if (!canTry(car)) notify('Vůz už není dostupný.');
    else begin(car,'lock',b.door);
    return true;
  }

  function ignition(car) {
    if (car.theftAccess !== 'open') return false;
    if (present(car) && seated(car) && !dry(car) && security.canAttempt(car)) begin(car,'start');
    return true;
  }

  function inspect(car) {
    if (!car.theftAccess && !security.protectedCar(car)) return false;
    if (security.protectedCar(car)) { notify('Tohle auto patří jinému hráči.'); return true; }
    const check = () => present(car) && seated(car) && host.ready() && !security.protectedCar(car);
    if (!check()) { notify('Kradené auto nelze koupit. Prohledej ho ze sedadla řidiče při stání.'); return true; }
    if (current || search) return true;
    host.resetInput();
    const panel = searchCabin(host,car,check,() => { search = null; host.resetInput(); });
    if (panel) search = { panel, check };
    return true;
  }

  function cancel() {
    current?.panel?.close();
    search?.panel.close();
  }

  function step(dt) {
    if (disposed) return;
    security.step(dt);
    trade.step(dt);
    if (current && !valid(current)) cancel();
    if (search && !search.check()) cancel();
    if (current?.door) {
      current.age += dt;
      workAtDoor(player,current);
      focus = current.view;
      focus.blend = Math.min(1,focus.blend + dt*3);
    } else if (focus) {
      focus.blend = Math.max(0,focus.blend - dt*4);
      if (!focus.blend || player.inCar || !enabled()) focus = null;
    }
  }

  return { handle, ignition, running, inspect, step, cancel, atDoor, inCar, attachWorkshop:trade.attachWorkshop,
    get busy() { return !!(current || search); },
    get focus() { return focus; },
    dispose() {
      disposed = true;
      cancel();
      trade.dispose?.();
      security.dispose();
    },
  };
}
