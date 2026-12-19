import { eat } from './vitals.js';
import { aisleWalk } from './flight-aisle.js';
import { fittings } from './flight-fittings.js';
import { boardingQueue, cabinService } from './flight-crew.js';
import { STAIRS, STAIRS_FOOT_X } from './airliner-layout.js';
import { flightCamera } from './flight-camera.js';

export function onboard(plane, player, say, sound, seat = '14A') {
  const row = parseInt(seat);
  const cam = flightCamera(row),
    walk = aisleWalk(seat),
    queue = boardingQueue(plane.group);
  let belt = false,
    free = false,
    food = false,
    service = null,
    served = false,
    walking = false;
  let inspecting = false;
  let pieces,
    time = 0,
    shake = 0,
    wasSeated = false,
    wasFree = false;
  function reset() {
    belt = free = food = inspecting = served = walking = wasSeated = wasFree = false;
    queue.dispose();
    service?.dispose();
    service = null;
    cam.walk(false);
    walk.reset();
  }
  function update(dt, seq, cabin, trip, visible, cruise) {
    const { phase, m } = seq;
    time += dt;
    if (visible && !pieces) pieces = fittings(plane.group, row);
    if (phase === 'stand' && ['boarding', 'aboard', 'seated'].includes(trip.state)) {
      const c = Math.cos(m.heading),
        s = Math.sin(m.heading);
      const dx = player.pos.x - m.x,
        dz = player.pos.z - m.z;
      queue.update(dt, Math.hypot(dx * c - dz * s - STAIRS_FOOT_X, dx * s + dz * c - STAIRS.zCentre), cabin.aboard());
    }
    const inCruise = phase === 'cruise';
    free = (inCruise && cruise.t > 6 && !cruise.descent) || (phase === 'parked' && seq.open);
    if (cabin.seated && !wasSeated && !belt) cam.lap();
    if (inCruise && free && !wasFree)
      say(
        'Palubní průvodčí',
        'Můžete si odepnout pás. Za chvíli budeme podávat oběd. Toaleta je vzadu za řadou 30.',
        7,
        true
      );
    if (free && phase === 'parked' && !wasFree) {
      cam.lap();
      say('Palubní průvodčí', 'Dveře jsou otevřené. Odepněte si pás a vystupte předními dveřmi.', 5, true);
    }
    wasFree = free;
    wasSeated = cabin.seated;
    if (inCruise && free && !served && !service && cabin.seated && cruise.t > 10) service = cabinService(plane.group, row);
    if (
      service?.update(dt, cabin.seated, !free || walking, () => {
        served = food = true;
        inspecting = false;
        if (cam.mode === 'seat' && !cam.aimed) cam.service();
        say('Palubní průvodčí', 'Kuřecí maso s rýží a pomerančový džus. Dobrou chuť!', 4);
      })
    ) {
      service.dispose();
      service = null;
    }
    if (!free) food = false;
    if (walking && !cabin.busy && cam.mode !== 'aisle') cam.walk(true);
    const progress =
      cruise?.k ??
      (phase === 'stand' || phase === 'doors' || phase === 'taxiOut' || phase === 'takeoff' || phase === 'climb'
        ? 0
        : 1);
    pieces?.update(visible, cabin.seated && cam.inside, belt, food, walk.door, trip, free, progress);
    // Airframe motion and acceleration felt by the passenger are distinct.
    shake = m.onGround
      ? Math.min(1, m.speed / 55)
      : inCruise
        ? 0.13 + 0.46 * Math.pow(Math.sin(time * 0.158), 12)
        : 0.35;
    if (inCruise) {
      plane.group.rotation.z += 0.024 * Math.sin(time * 0.26) + 0.005 * Math.sin(time * 1.98);
      plane.group.rotation.x += 0.006 * Math.cos(time * 0.58);
    }
  }
  function action(cabin, phase) {
    if (walking && !cabin.busy) return walk.action();
    if (!cabin.seated) return '';
    if (food && !cam.aimed) return inspecting ? 'Sníst oběd a uklidit stolek' : 'Podívat se na oběd';
    if (cam.aimed && (!belt || free)) return belt ? 'Odepnout pás' : 'Zapnout pás';

    if (free && !belt) return 'Vstát ze sedadla';
    return '';
  }
  function use(cabin, phase) {
    if (walking && !cabin.busy) {
      const cmd = walk.use();
      if (cmd === 'sit') {
        walking = false;
        cam.walk(false);
        walk.reset();
        cabin.sit();
      }
      if (cmd === 'open') cam.turn(walk.inside ? Math.PI / 2 : -Math.PI / 2, -0.18);
      if (cmd === 'wash') {
        cam.turn(0, -0.8);
        sound.chime();
        say('WC', 'Ruce umyté. Otevři dveře a vrať se k sedadlu.', 3);
      }
      return true;
    }
    if (!cabin.seated) return cabin.busy;
    if (food && !cam.aimed) {
      if (!inspecting) {
        inspecting = true;
        cam.meal();
      } else {
        food = false;
        eat(45);
        cam.reset();
      }
    } else if (cam.aimed && (!belt || free)) {
      food = inspecting = false;
      belt = !belt;
      sound.click(belt);
      if (belt) cam.reset();
      else cam.forward();
    } else if (!belt && free) {
      walking = phase === 'cruise';
      cam.reset();
      cabin.rise();
    } else if (!belt || free) cam.lap();
    else say('Palubní průvodčí', 'Zůstaňte prosím připoutaní, dokud nezhasne kontrolka.', 3);
    return true;
  }
  function status(cabin, phase, trip) {
    if (walking && !cabin.busy) {
      const n = walk.row || 30;
      const task = walk.open
        ? walk.inside
          ? 'W vyjít z WC'
          : 'W vstoupit na WC'
        : walk.inside
          ? 'WC · E dveře a umyvadlo'
          : walk.z > 11.55
            ? 'WC · dveře po pravé straně letadla'
            : 'Řada ' + n + '   ·   ' + seat + ' ' + (n > row ? 'vpředu' : n < row ? 'vzadu' : 'u okna') + '   ·   WC za řadou 30';
      return [task, free ? 'WASD chůze · myš rozhlížení' : 'Klesání · vrať se na ' + seat + ' a připoutej se'];
    }
    if (!cabin.seated)
      return cabin.busy
        ? [trip.seat, cabin.stage === 'rising' || cabin.stage === 'shuffle-out' ? 'Vstáváš' : 'Usedáš']
        : null;
    let title = belt ? (free ? 'Pás lze odepnout' : 'Připoutáno') : free ? 'Pás odepnutý' : 'Zapni pás na klíně';
    if (phase === 'stand' && belt) title = 'Čekáme na ostatní cestující';
    if (phase === 'parked' && !free) title = 'Vyčkej na přistavení schodů';
    const keys = cam.mode === 'window' ? 'A/D strana · O zpět' : 'O okénko';
    const help = food
      ? 'Palubní servis'
      : (!belt && !free) || (belt && free)
        ? 'U zaměřit pás  ·  E ' + (belt ? 'odepnout' : 'zapnout')
        : 'U pás';
    return [trip.seat + '   ·   ' + title, keys + '   ·   C kamera   ·   ' + help];
  }
  return {
    reset,
    update,
    action,
    use,
    status,
    get ready() {
      return queue.ready && belt;
    },
    get belted() {
      return belt;
    },
    get walking() {
      return walking;
    },
    get camera() {
      return cam;
    },
    resume(view) {
      queue.seatAll();
      belt = true;
      cam.reset();
      if (view === 'window' || view === 'starboard') cam.window(view === 'starboard');
      if (view === 'chase') cam.toggle();
    },
    pose(dt, input, cabin) {
      if (cabin.seated) cam.side(input?.moveX);
      if (cabin.posePlayer(dt)) return true;
      if (!walking) return false;
      const inside = walk.inside;
      const distance = walk.move(dt, input, cam.yaw, service?.limit);
      if (!inside && walk.inside) cam.turn(-2.12, -1.05);
      if (inside && !walk.inside) cam.turn(0, -0.12);
      cam.step(distance);
      cabin.walkAisle(walk, cam.yaw, distance, dt);
      return true;
    },
    frame(camera, dt, drag, ground) {
      return cam.frame(camera, dt, drag, plane.group, ground, walk, shake);
    },
    dispose() {
      reset();
      pieces?.dispose();
    },
  };
}
