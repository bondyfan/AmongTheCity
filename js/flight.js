// Passenger flights between Pardubice, Prague, Liège and Mahé.
// Airport, boarding, cabin and flight simulation share one trip. A region
// change passes the ticket, clock, camera and optional skip to the far side.

import { makeAirliner } from './airliner.js';
import { makeAirstairs } from './airstairs.js';
import { Vector3 } from 'three';
import { EBLG } from './flight-lgg.js';
import { flightParty, cabinRows } from './flight-party.js';
import { AIRLINER, STAIRS, STAIRS_FOOT_X } from './airliner-layout.js';
import { newTrip, advance, crewCheck, reached, ROUTES, routesFrom, flightDuration, carryFor, tripFromCarry, skyHour } from './flight-trip.js';
import { flightSequence } from './flight-sequence.js';
import { LKPD, destinationOf, seychelles } from './flight-airports.js';
import { prague } from './flight-lkpr.js';
import { checkIn } from './flight-checkin.js';
import { flightAnnouncer } from './flight-announce.js';
import { terminalSteps } from './flight-terminal.js';
import { cabinPassenger } from './flight-cabin.js';
import { cruiseDeck } from './flight-cruise.js';
import { onboard } from './flight-onboard.js';
import { securityLane } from './flight-security.js';
import { reserved } from './flight-crew.js';
import { flightSound } from './flight-sound.js';
import { flightHud } from './flight-hud.js';
import { lines, phaseText } from './flight-lines.js';
import { flightPassengers } from './flight-passengers.js';
import { apronPath, nextOnApron } from './airport-apron.js';
import { sezPassage } from './flight-sez.js';
import { nowMs, overrideTod, setSoloTime, tod } from './worldclock.js';
import { CHUNK } from './config.js';
import { FRAME as LKPD_HALL } from './airport-plan.js';
import { chunkKey } from './geo.js';

// A compressed cruise, with a final cabin check before changing regions.
const K_STOP = .56;

/**
 * @param o { scene, world, player, map, sky, wallet, terminal, region, coop, home }
 *   region  { id, mahe (the SEZ description or null), enter(id, spawn, carry) or null }
 *   home    'LKPD' Pardubice, 'LKPR' Prague, 'SEZ' Mahé: where the parked aircraft waits
 *   storyBusy  () => true while a part of the campaign is under way (the desks then sell nothing)
 */
export function createFlight(o) {
  const { scene, world, player, map, wallet } = o;
  const ground = (x, z) => world.heightAt(x, z);
  // an airport's mapped taxiways, from its tiles as they stream in (js/flight-taxiways.js finds the routes)
  const roadsNear = (st) => {
    const idx = world.city?.chunkIndex;
    if (!st || !idx) return null;
    const seen = new Set(), out = [];
    const cx = Math.floor(st.x / CHUNK), cz = Math.floor(st.z / CHUNK), R = Math.ceil(2600 / CHUNK);
    for (let dx = -R; dx <= R; dx++) for (let dz = -R; dz <= R; dz++) {
      for (const r of idx.get((cx + dx) + ',' + (cz + dz))?.roads ?? []) {
        if (seen.has(r) || (r.t !== 'taxiway' && r.t !== 'taxilane' && r.t !== 'runway')) continue;
        const p = r.p?.[0];
        if (!p || Math.hypot(p[0] - st.x, p[1] - st.z) > 2600) continue;
        seen.add(r); out.push(r);
      }
    }
    return out;
  };
  const homeId = o.home ?? 'LKPD';
  const sez = seychelles(o.region?.mahe, () => roadsNear(o.region?.mahe?.stand));
  const prg = prague((st) => roadsNear(st));
  const homeAirport = homeId === 'SEZ' && sez ? sez : homeId === 'LKPR' ? prg : homeId === 'EBLG' ? EBLG : LKPD;
  const hud = flightHud(), sound = flightSound(), deck = cruiseDeck(scene);
  const pa = flightAnnouncer();
  const steps = homeAirport === LKPD ? terminalSteps() : null;
  let apron = null, pin = null, exiting = false;
  // WorldMap replaces the object on every selection, even at the same spot.
  // A cancellation, another destination or a followed player takes priority.
  const ownsPin = () => pin && pin === map.waypoint && !map.followUid;
  function clearPin() {
    if (ownsPin()) map.setWaypoint(null);
    pin = null;
    exiting = false;
  }
  function pointTo(target) {
    if (!target || !map?.setWaypoint || map.followUid) return;
    if (pin && pin.x === target.x && pin.z === target.z) return;
    map.setWaypoint(target.x, target.z);
    pin = map.waypoint;
  }
  const sezWay = homeAirport !== LKPD ? sezPassage(player, world, hud, homeAirport, clearPin) : null;
  const plane = makeAirliner(), stairs = makeAirstairs();
  const passengerPoint = new Vector3();
  plane.group.name = 'Let • dopravní letadlo OK-ATC';
  scene.add(plane.group);
  plane.group.add(stairs.group);
  plane.group.rotation.order = 'YXZ';
  let people;
  const security = securityLane(homeId, scene, o.terminal, sezWay, say);
  let board = onboard(plane, player, say, sound);
  let cam = board.camera, seat = '14A', party = null, ticks = 0, duration = 148;
  const online = () => !!o.net?.()?.uid;
  function assign(name) {
    trip.seat = name;
    if (seat === name) return;
    board.dispose();
    seat = name;
    board = onboard(plane, player, say, sound, name);
    cam = board.camera;
    cabin = cabinPassenger(player, name);
  }
  let trip = newTrip(), route = null, dest = null, seq = flightSequence(homeAirport, ground);
  const storyBusy = () => !!o.storyBusy?.();
  const desks = checkIn({ player, wallet, say: (...a) => say(...a), steps, passage: sezWay, terminal: o.terminal, pa, homeId,
    online, storyBusy, getTrip: () => trip, setTrip: (t) => { trip = t; },
    sold(r, shared) {
      route = r;
      duration = flightDuration(r);
      ticks = 0;
      party = shared && online() ? flightParty(o.net(), r.dir, nowMs()) : null;
      assign(party?.seat ?? r.seat);
      said.clear();
      board.reset();
      security.reset();
      clearPin();
      pointTo(security.target(player.pos, trip));
      const departure = Object.assign(Object.create(homeAirport), { outbound:r.outbound });
      seq = flightSequence(departure, ground, seq.m);
    } });
  const destOf = (r) => destinationOf(r, o.region?.mahe, roadsNear);
  let cabin = cabinPassenger(player);
  let montage = null, said = new Set(), sayT = 0, guideT = 0, done = 0, depTod = null, arrTod = null;

  function say(who, what, secs = 7, chime = false) {
    hud.say(who, what);
    sayT = secs;
    if (chime) sound.chime();
  }
  const once = (key, fn) => { if (!said.has(key)) { said.add(key); fn(); } };

  function syncPlane(dt) {
    const s = seq.state, m = seq.m;
    plane.group.position.set(m.x, m.y, m.z);
    plane.group.rotation.set(m.pitch, m.heading, m.roll);
    plane.setGear(m.gear);
    plane.setFlaps(m.flaps);
    plane.setDoor(s.door);
    // the stair truck backs away from the door and is gone
    stairs.group.visible = s.stairs > 0.01;
    stairs.group.position.set(-(1 - s.stairs) * 14, 0, 0);
    const night = o.sky?.nightK ?? 0;
    plane.setLights({ nav: true, beacon: s.beacon, strobe: s.strobe, landing: s.landing, logo: night > 0.3,
      cabin: seq.phase === 'cruise' && night > 0.5 ? 0.35 : 1, t: performance.now() / 1000 });
    plane.update(dt, { n1: m.n1 });
  }
  // Ground collision at the stand. In cruise the aisle owns local motion.
  function poseForCabin() {
    const walk = seq.phase === 'stand' || seq.phase === 'parked';
    cabin.setPose(seq.m, seq.state.stairs > 0.99, seq.state.door > 0.95,
      seq.phase === 'parked' && reached(trip, 'flying') ? null : crewCheck(trip), walk);
  }

  // ---- the passenger's E -------------------------------------------------------
  function use() {
    if (board.use(cabin,seq.phase)) return true;
    if (cabin.aboard() && cabin.nearSeat() && trip.state === 'aboard') {
      cabin.sit();
      trip = advance(trip, 'sit').trip;
      return true;
    }
    const next = security.use(player.pos, trip);
    if (next) { trip = next; return true; }
    return desks.use(player.pos);
  }

  function skip(agreed = false) {
    if (trip.state === 'seated' && party && !party.state.group && board.ready) {
      party = null;
      say('Kapitán', 'Pokračuješ samostatně.', 4);
      return;
    }
    if (trip.state !== 'flying' || arriving || montage?.handed || seq.phase === 'parked') return;
    if (party && !agreed) { party.vote(); return; }
    if (['final','landing','taxiIn'].includes(seq.phase)) {
      seq.park();
      waitForGround();
      return;
    }
    if (!montage) startMontage(true);
    montage.skip = true;
    montage.t = duration;
  }

  function startMontage(skip=false) {
    depTod = tod();
    dest = destOf(route);
    arrTod = skyHour(route, depTod, 1);
    montage = { t:0, k:0, skip, descent:false };
    if (skip) return;
    seq.cruise();
    deck.show(true);
    say('Kapitán', lines.climbing(route), 6, true);
  }
  function montageStep(dt) {
    if (montage.handed) return;
    const c=montage;
    if (!c.descent && c.t >= duration-22) {
      c.descent=true;
      if (!c.skip) say('Kapitán','Připravujeme se na klesání. Vraťte se prosím na svá místa a zapněte si pásy.',8,true);
    }
    if (c.skip || c.t < duration-10 || (cabin.seated && board.belted &&
      (!party || nowMs() >= party.state.descentAt))) c.t+=dt;
    const k=Math.min(1,c.t/duration);
    c.k=k;
    if (route.via && k>=K_STOP && !c.skip) once('dxb',()=>say('Kapitán','Míjíme Dubaj a pokračujeme '+route.toward+'.',5));
    // Ease the time zone into the sky instead of snapping the sun three hours.
    const blend=Math.max(0,Math.min(1,(k-.36)/.39));
    const hour=depTod+(route.hours*k+route.tzShift*blend*blend*(3-2*blend))/24;
    overrideTod(hour-Math.floor(hour));
    hud.trip(route,k,K_STOP,route.hours*k,skyHour(route,depTod,k));
    deck.update(dt,seq.m,o.sky,scene.fog?.color,k,route.dest==='sez',c.t,!!route.via);
    if (c.t>=duration && !c.out) {
      c.out=true;
      hud.veil(true,route.toName,c.skip?'Přílet':lines.approach(route,dest));
    }
    if (c.t>=duration+1.25) { c.handed=true; handOff(); }
  }

  function handOff() {
    const r = route.region;
    const carry = carryFor(trip, { dep: depTod, arr: arrTod, view: cam.savedView, party:party?.carry(), skip: montage.skip });
    if (o.region?.enter && !dest.placeholder) {
      // another page: the far side reads this back (resume) and lands us
      o.region.enter(r, route.spawn, { flight: carry });
      return;
    }
    land(dest.airport,carry.skip);
  }
  // The far side's final approach. The black card stays up until the ground
  // under the aircraft has streamed in (at most eight seconds), the way the
  // campaign's skipped train waits for Pardubice.
  function land(airport,skip) {
    montage = null;
    deck.show(false);
    hud.trip(null);
    overrideTod(arrTod);
    seq.arrive(airport);
    if (skip) seq.park();
    waitForGround();
    if (!skip) once('final', () => { say('Kapitán', lines.landing(route, arrTod, dest?.placeholder), 9, true); pa.say('descent-' + route.dest, { where: 'cabin' }); });
  }
  function waitForGround() {
    hud.veil(true,route.toName,seq.phase==='parked'?'Přílet':lines.approach(route,dest),true);
    world.city?.ensureTiles?.(seq.m.x, seq.m.z)?.catch?.(() => {});
    world.terrain?.ensure?.(seq.m.x, seq.m.z);
    arriving = 8;
  }
  let arriving = 0;
  const groundReady = () => (world.terrain?.ready?.(seq.m.x, seq.m.z) ?? true) && (world.built?.has?.(chunkKey(seq.m.x, seq.m.z)) ?? true);
  /** The far side of a page switch: put the passenger in the assigned seat on final. */
  function resume(c) {
    const t = tripFromCarry(c);
    if (!t) return false;
    trip = t; route = ROUTES[t.dir]; depTod = c.dep; arrTod = c.arr;
    duration = flightDuration(route);
    party = c.party?.group?.uids?.includes(o.net?.()?.uid) ? flightParty(o.net(), t.dir, nowMs(), c.party) : null;
    ticks = 0;
    assign(t.seat);
    dest = destOf(route);
    seq = flightSequence(dest.airport, ground);
    land(dest.airport,c.skip);
    board.resume(c.view);
    cabin = cabinPassenger(player, t.seat);
    poseForCabin();
    cabin.seatNow();
    return true;
  }

  // ---- every frame ------------------------------------------------------------
  // The taxi, rotation and rollout use fixed steps against the common
  // departure timestamp. Different frame rates must not separate the crew.
  function simulate(dt, now) {
    if (!party?.start || seq.phase === 'stand' || seq.phase === 'parked') {
      if (montage) montageStep(dt); else seq.update(dt);
      return;
    }
    const due = Math.floor((now-party.start)*.03);
    const count = Math.min(300, due-ticks);
    if (count<=0) return;
    ticks+=count;
    if (montage) { montageStep(count/30); return; }
    for (let i=0;i<count;i++) seq.update(1/30);
  }
  function update(dt) {
    const now = nowMs();
    if (party) {
      const ready = party.state.leg ? arriving<=0 || groundReady() || arriving<=dt
        : trip.state === 'seated' && cabin.seated && board.ready;
      party.update(now, ready, !!montage?.descent && cabin.seated && board.belted, cabin.busy || cabin.seated);
      if (trip.seat !== party.seat) assign(party.seat);
      if (party.skipped(now)) skip(true);
    }
    if (arriving > 0) {
      // behind the black card the aircraft waits on final for the ground to arrive
      arriving = Math.max(.001, arriving-dt);
      if ((groundReady() || arriving<=.001) && (!party || now >= party.start)) {
        arriving = 0;
        hud.veil(false);
      }
    } else simulate(dt,now);
    syncPlane(dt);
    poseForCabin();
    const cabinOn = cam.inside && (cabin.aboard() || cabin.busy || board.walking ||
      nearDoor() || (player.y > seq.m.y + .15 && Math.hypot(player.pos.x - seq.m.x, player.pos.z - seq.m.z) < 19));
    const windowView = cam.mode === 'window';
    plane.setCabin(cabinOn, windowView);
    board.update(dt,seq,cabin,trip,cabinOn && !windowView,montage);
    const showPeople = cabinOn && !windowView && reached(trip, 'boarding') && trip.state !== 'done';
    if (showPeople) people ??= flightPassengers(plane.group,
      party ? [...reserved, ...cabinRows.map(n=>n+'A')] : [...reserved,seat]);
    people?.show(showPeople);
    const at = player.pos;
    sezWay?.update(dt, apron?.[1] ?? stairsFoot());
    desks.tick(dt);
    pa.update(dt, { inside: !!world.airport?.covered(at.x, at.z), aboard: cabin.aboard(), near: paNear(at) });
    security.update(dt,at,o.sky?.nightK??0,trip);
    if (trip.state === 'boarding' && cabin.aboard()) {
      trip = advance(trip, 'aboard').trip;
      clearPin();
      say('Palubní průvodčí', lines.welcome(trip), 7);
      // Existing cabin audio explicitly mentions Dubai and a ten-hour trip.
      if (route.via) pa.say('welcome-' + route.dest, { where: 'cabin' });
    }
    if (cabin.crewLine && !cabin.aboard() && nearDoor()) once('crew' + trip.state, () => say('Palubní průvodčí', cabin.crewLine, 6));
    // seated: the doors close and the flight begins
    if (trip.state === 'seated' && cabin.seated && board.ready && seq.phase === 'stand' && (!party || now>=party.start)) {
      trip = advance(trip, 'depart').trip;
      seq.begin();
      say('Kapitán', lines.aboard(route), 9, true);
      pa.say('doors', { where: 'cabin' });
      o.terminal?.setGate(trip.gate, false);
    }
    if (seq.phase === 'taxiOut') once('taxi', () => { say('Palubní rozhlas', lines.taxi, 6); if (route.via && route.from !== 'LGG') pa.say('takeoff-' + route.dest, { where: 'cabin' }); });
    if (seq.phase === 'climb' && !montage) {
      const ratio = Math.max((seq.m.y - seq.state.rwDep.y) / 900, seq.state.t / 70);
      deck.climb(dt, seq.m, o.sky, ratio);
      if (ratio >= 1) startMontage();
    }
    if (seq.phase === 'parked' && reached(trip, 'flying') && trip.state === 'flying' && seq.state.t > 3) {
      trip = advance(trip, 'land').trip;
      say('Palubní rozhlas', lines.arrived(route, dest), 9, true);
      pa.say('arrived-' + route.dest, { where: 'cabin' });
    }
    if (trip.state === 'arrived' && !cabin.busy && !cabin.aboard() && !onStairs()) finish();
    // hearing it: inside it is a muffled rush, outside the whole machine
    const inside = cabin.aboard() && cam.inside ? 1 : cabin.aboard() ? 0.6 : 0;
    const near = Math.hypot(at.x - seq.m.x, at.z - seq.m.z) < 600;
    if (near || cabin.aboard()) sound.update(seq.m.n1, seq.m.speed, inside, seq.m.reverse ?? 0);
    else sound.stop();
    if (arrTod != null && !montage && trip.state !== 'done') overrideTod((arrTod += dt / 86400));
    if (done > 0 && (done -= dt) <= 0) hud.guide('', '', '');
    if ((sayT -= dt) <= 0 && sayT > -1) hud.say();
    if ((guideT -= dt) <= 0) { guideT = 0.2; refresh(); }
  }
  // how far the airport's loudspeakers are: the hall's at Pardubice, the desk's, the door's or the stand's elsewhere
  const paNear = (at) => Math.min(...[homeAirport.stand, steps ? LKPD_HALL : sezWay?.deskFront, sezWay?.airside]
    .filter(Boolean).map((q) => Math.hypot(at.x - q.x, at.z - q.z)));
  const nearDoor = () => Math.hypot(player.pos.x - seq.m.x, player.pos.z - seq.m.z) < 26 && player.y > seq.m.y + 1.5;
  const onStairs = () => Math.hypot(player.pos.x - seq.m.x, player.pos.z - seq.m.z) < 24 && player.y > seq.m.y + 0.4;

  function finish() {
    trip = advance(trip, 'leave').trip;
    hud.pass(null);
    hud.guide(dest?.placeholder ? 'Letiště Pardubice' : route.toName, lines.welcomeTo(route, dest), lines.welcomeHelp(route, dest));
    party = null;
    people?.dispose();
    people = null;
    done = 8;
    board.reset();
    // the hour the window ended on becomes the world's (solo; co-op keeps the shared clock)
    if (!o.coop?.() && arrTod != null) setSoloTime(arrTod);
    overrideTod(null);
    arrTod = null;
    clearPin();
    exiting = !!sezWay;
  }

  function refresh() {
    const at = player.pos;
    const info=board.status(cabin,seq.phase,trip);
    if (info && party && trip.state==='seated') info[0] += '   ·   ' + party.waiting;
    hud.cabin(info,cam.aimed,cabin.seated && cam.lookingDown);
    const showPass=route && !info && !['done','none','flying','arrived'].includes(trip.state);
    hud.pass(showPass?trip:null, route, phaseText(trip,seq.phase), desks.when());
    let action=board.action(cabin,seq.phase);
    if (!cabin.busy && !board.walking) {
      action=cabin.aboard() && cabin.nearSeat() && trip.state==='aboard' ? 'Sednout si na '+trip.seat
        : security.action(at,trip) || desks.action(at);
    }
    hud.action(action);
    hud.offer(trip.state==='flying' && seq.phase!=='parked' && !arriving ? party?.offer ?? 'Přeskočit let'
      : party && trip.state==='seated' && !party.state.group && board.ready && party.count>1 ? 'Odletět samostatně' : '');
    if (done > 0) return;
    if (info || montage || (storyBusy() && (trip.state === 'none' || trip.state === 'done'))) { hud.guide('', '', ''); return; }
    const inHall = world.airport?.concourse?.covered(at.x,at.z);
    const byHall = inHall || (sezWay?.deskFront && Math.hypot(at.x - sezWay.deskFront.x, at.z - sezWay.deskFront.z) < 55
      && (!sezWay.airside || Math.hypot(at.x - sezWay.airside.x, at.z - sezWay.airside.z) > 30));
    const zone = steps ? steps.zone(at.x, at.z)
      : byHall ? 'landside'
        : sezWay?.airside && Math.hypot(at.x - sezWay.airside.x, at.z - sezWay.airside.z) < 120 ? 'apron' : null;
    const g = security.guide(trip) ?? lines.guide(trip, seq.phase, zone, route ?? routesFrom(homeId)[0], homeId);
    hud.guide(...g);
    // Streaming an airport near a road must never start a route to check-in.
    // Only a ticket starts guidance, with a separate walk out after landing.
    if (pin && !ownsPin()) return clearPin();
    if (exiting) {
      // The airside door may still be streaming when the passenger gets off.
      if ((!pin && map?.waypoint) || map?.followUid || (apron && zone !== 'apron')) clearPin();
      else if (apron) pointTo(nextOnApron(apron, at, false));
    } else if (pin) {
      if (trip.state === 'boarding') pointTo(apron ? nextOnApron(apron, at, true) : stairsFoot());
      else pointTo(security.target(at, trip) ?? steps?.target(trip, trip.gate));
    }
  }
  function stairsFoot() {
    const m = seq.m, c = Math.cos(m.heading), s = Math.sin(m.heading);
    const lx = STAIRS_FOOT_X - 1.5, lz = STAIRS.zCentre;
    return { x: m.x + lx * c + lz * s, z: m.z - lx * s + lz * c };
  }

  // A tap is equivalent to using E.
  hud.button.onclick = () => use();
  hud.skip.disabled = true; // T alone is deliberate, never a stray click on the HUD
  hud.guide('', '', '');

  return {
    use, skip, update, resume,
    packet() {
      if (!party) return;
      const fly = { ...party.state };
      if (cabin.aboard() || board.walking) {
        const {x,z,heading:h} = seq.m, dx=player.pos.x-x, dz=player.pos.z-z;
        fly.pose = [+(dx*Math.cos(h)-dz*Math.sin(h)).toFixed(3),
          +(dx*Math.sin(h)+dz*Math.cos(h)).toFixed(3), +(player.heading-h).toFixed(3), +cabin.seated];
      }
      return { fly };
    },
    anchor(uid, fly) {
      const pose = fly?.pose;
      if (!Array.isArray(pose) || !party?.includes(uid,fly) || pose.length !== 4 ||
        !pose.every(Number.isFinite) || Math.abs(pose[0])>2 || Math.abs(pose[1])>20) return null;
      // Match the crew mesh's drop onto the cushion, including bank and pitch.
      const pos = passengerPoint.set(pose[0], AIRLINER.floorY-(pose[3]===1 ? .28 : 0), pose[1])
        .applyQuaternion(plane.group.quaternion).add(plane.group.position);
      return {x:pos.x, y:pos.y, z:pos.z, heading:seq.m.heading+pose[2], seated:pose[3]===1,
        attitude:plane.group.quaternion, yaw:pose[2]};
    },
    /** Seychelles: where the terminal's door toward the stand is (js/flight-life.js finds it). */
    setAirside(p) {
      if (!sezWay || sezWay.airside === p) return;
      sezWay.setAirside(p);
      apron = p ? apronPath(homeAirport,p) : null;
    },
    toggleView() { return cabin.seated ? cam.toggle() : false; },
    look(key) {
      if (!cabin.seated) return;
      if (key === 'KeyO') cam.window(); else cam.lap();
      guideT=0;
    },
    get belted() { return board.belted; },
    get walking() { return board.walking; },
    get view() { return cam.mode; },
    get aboard() { return cabin.aboard() || board.walking; },
    get flying() { return seq.phase !== 'stand' && seq.phase !== 'parked'; },
    get busy() { return trip.state !== 'none' && trip.state !== 'done'; },
    /** The seat has the body: seated in 14A, or shuffling along the row to or
     *  from it (js/main.js keeps the fists down meanwhile). */
    get cabinBusy() { return cabin.busy || board.walking; },
    get phase() { return seq.phase; },
    get trip() { return trip; },
    get plane() { return seq.m; },
    frameCamera(camera, dt, drag) {
      if (cabin.busy && !cabin.seated) return cam.movingSeat(camera,plane.group,cabin.transition);
      if (!cabin.seated && !board.walking) return false;
      const shot = board.frame(camera,dt,drag,ground);
      if (shot) world.islandFlightView?.(camera.position);
      return shot;
    },
    posePlayer(dt,input) { return board.pose(dt,input,cabin); },
    hooks: {
      inside: (x, z, y) => cabin.inside(x, z, y),
      carrying: (x, z) => cabin.carrying(x, z),
      floor: (x, z, maxY) => cabin.floor(x, z, maxY),
      collide: (pos, r, opts) => cabin.collide(pos, r, opts) || (opts?.interior && (security.collide(pos,r,trip) || steps?.collide(pos,r,trip))) || false,
    },
    /** The departure boards' rows at this airport (js/flight-life.js hands them to the terminal). */
    boardRows() { return desks.boardRows(seq.phase); },
    get home() { return homeId; },
    /** The desk's sale without its list (for a harness): `dir` a key of ROUTES. */
    book(dir, shared = online()) { return desks.buy({ route: dir, shared }); },
    get schedule() { return desks.schedule; },
    dispose() {
      desks.close();
      pa.dispose();
      sound.stop();
      deck.dispose();
      hud.close();
      if (!trip || trip.state === 'done' || trip.state === 'none') overrideTod(null);
      security.dispose();
      board.dispose();
      people?.dispose();
      scene.remove(plane.group);
      plane.dispose();
      stairs.dispose();
      clearPin();
    },
  };
}
