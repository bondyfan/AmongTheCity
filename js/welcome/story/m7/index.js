import { SERVICE } from '../m6/site.js';
import { seatAnchor } from '../../../vehicles.js';
import { setDriver } from '../../../cardoor.js';
import { releaseCar } from '../car-release.js';
import { waitingCar } from '../waiting.js';
import { fill } from '../../../fuel.js';
import { SIT_DROP, seatX } from '../../../seating.js';
import { dressFarm } from '../../../heist-sets.js';
import { dist } from '../../../heist-route.js';
import { resources, dialogue } from './shared.js';
import { garageVisit } from './garage.js';
import { meetingSpot, jarda, tails, bays, deckHeight, ground, beside } from './route.js';
import { actor, crossing, defence, photograph } from './scenes.js';
import { pursuit } from './pursuit.js';
import { rideAudio } from './ride-audio.js';

export const start = { ...SERVICE };

function workshop(ctx) {
  const occupied = [ctx.game.car,ctx.loanCar,...ctx.parked].filter(c=>c && dist(c,start)<35);
  const bay = bays.find(b => dist(ctx.player.pos,b)>2.6 &&
    occupied.every(c => dist(c,b) > (c.len ?? 5)*.5+2.55));
  const [shop,kuba] = meetingSpot(occupied) ?? [];
  if (bay && shop) return {bay,shop,kuba};
}

export function stage(ctx) {
  const spot = workshop(ctx);
  if (!spot) return;
  const {bay,shop,kuba} = spot;
  const road = resources(), story = resources();
  const clear = () => { road.clear(); story.clear(); };
  try {
    const friend = actor(ctx,'Kuba',kuba,road.own);
    const mechanic = actor(ctx,'Tereza',shop,story.own);
    const car = ctx.storyCars.addCar('octaviaCombi',bay.x,bay.z,bay.h,0x217577);
    return waitingCar(ctx,{car,at:shop,spot,friend,mechanic,road,story,
      update() {
        for (const person of [friend,mechanic]) {
          const p = person.group.position, to = ctx.player.pos;
          person.group.rotation.y = Math.atan2(p.x-to.x,p.z-to.z);
          person.walk(0,0);
        }
      },
    },clear);
  } catch (error) {
    clear();
    throw error;
  }
}

export function mount(ctx,mission) {
  const { player, world, storyCars:host, camera } = ctx;
  const story = resources(), road = resources(), farm = resources(), insert = resources();
  const speech = dialogue(mission);
  const walking = () => !player.inCar && !ctx.game.car && !player.boarding && !player.exiting && !player.bike;
  const near = (p,r) => walking() && dist(player.pos,p) <= r;
  const hint = text => mission.hint(text);
  let state = 'shop', age = 0, ended = false, disposed = false;
  let friend, mechanic, farmer, mechanicCar, chase, props, shot, visit;
  let directing = false;
  let waiting = false;
  let bay, suvs, deck, shop, kuba;
  const action = globalThis.document?.getElementById?.('action-hint');
  let priorVisibility;
  function direct(on) {
    if (directing === on) return;
    directing = on;
    if (action) {
      if (on) priorVisibility = action.style.visibility;
      action.style.visibility = on ? 'hidden' : priorVisibility;
    }
    if (!on) ctx.camReset();
  }
  function enter(next, objective, dest, label) {
    state = next;
    age = 0;
    mission.target(dest ?? null,label);
    hint(objective);
  }
  function fail(reason) {
    if (ended) return;
    ended = true;
    mission.fail(reason);
  }

  function vehicle(kind,p,color,own) {
    const car = host.addCar(kind,p.x,p.z,p.h,color);
    own(() => releaseCar(ctx,mission,car));
    car.story = true;
    car._lockDraw = 1;
    return car;
  }

  function prepare() {
    // Keep an arriving car intact, including a car parked across the exit.
    const cast = mission.waiting?.take();
    const spot = cast?.spot ?? workshop(ctx);
    if (!spot) return fail('Před servisem není místo. Zaparkuj vedle dílny a zkus to znovu.');
    ({bay,shop,kuba}=spot);
    if (cast) {
      ({friend,mechanic,car:mechanicCar}=cast);
      road.own(cast.road.clear);
      story.own(cast.story.clear);
      story.own(() => releaseCar(ctx,mission,mechanicCar));
      mechanicCar._lockDraw = 1;
    } else {
      friend = actor(ctx,'Kuba',kuba,road.own);
      mechanic = actor(ctx,'Tereza',shop,story.own);
      mechanicCar = vehicle('octaviaCombi',bay,0x217577,story.own);
    }
    fill(mechanicCar,18);
    mechanicCar.seats = [mechanic];
    suvs = tails.map(p => vehicle('compactSUV',p,0x101215,road.own));
    for (const c of suvs) c._litT = Infinity;
    deck = deckHeight(world);
    crossing(ctx,road.own,deck);
    enter('shop','Promluv s Terezou u dílny · E / Akce',shop,'Tereza');
  }

  function board() {
    const car = mechanicCar;
    const p = seatAnchor(car,0);
    (car.mesh.userData.body ?? car.mesh).add(mechanic.group);
    mechanic.group.position.set(seatX(p.x),p.y-SIT_DROP,p.z);
    mechanic.group.rotation.y = 0;
    mechanic.sitPose(1,1);
    setDriver(car,{jacket:mechanic.look.jacket,cit:mechanic});
    car.unlocked = true;
    car.ignition = 'running';
    enter('board','Nasedni k Tereze do zeleného kombíku · E / Akce',beside(car,1.7),'Spolujezdec');
  }

  function startRide() {
    props = defence(ctx,road.own);
    chase = pursuit(ctx,bay,mechanicCar,suvs,deck,props,speech.play,hint,fail);
    road.own(rideAudio(ctx,mechanicCar,suvs,() => directing));
    enter('ride','Sleduj černá SUV za sebou');
    speech.play('shortcut','switch');
  }

  function arrive() {
    road.clear();
    chase = props = null;
    mechanicCar.steer = 0;
    mechanicCar.speed = 0;
    const set = dressFarm(ctx.scene,world);
    farm.own(() => set.dispose());
    farmer = actor(ctx,'Jarda',jarda,farm.own);
    enter('farm','Vystup a ukaž Jardovi fotku z haly · E / Akce',jarda,'Jarda');
  }

  function lendCar() {
    mechanicCar.seats[0] = null;
    setDriver(mechanicCar,null);
    ctx.scene.add(mechanic.group);
    const p = beside(mechanicCar,-1.7,.1);
    mechanic.group.position.set(p.x,ground(world,p.x,p.z),p.z);
    mechanic.standPose();
    host.offer(mechanicCar);
    state = 'city';
    visit = garageVisit(ctx,mission);
    story.own(visit.dispose);
  }

  function face(body,toward,dt) {
    const {position:p,rotation:r} = body.group;
    const turn = Math.atan2(p.x-toward.x,p.z-toward.z)-r.y;
    r.y += Math.atan2(Math.sin(turn),Math.cos(turn)) * Math.min(1,dt*7);
    body.talk?.(speech.line?.who === body.group.name ? .25 : 0);
    body.walk(0,0);
  }

  function use() {
    if (!ctx.active || ended) return false;
    if (state === 'shop' && near(shop,3.8)) {
      enter('truth','Cos mi neřekl?');
      speech.play('report','what','debt','confess','sorry','silence','getin');
      return true;
    }
    if (state === 'ride' && player.inCar === mechanicCar) {
      chase.drop();
      return true;
    }
    if (state === 'farm' && near(jarda,3.2)) {
      enter('photo','Fotka z haly · Mercedes 017');
      speech.play('farm','mirror','doors','borrow');
      return true;
    }
    return visit?.use() ?? false;
  }

  function update(dt) {
    if (ended || !(dt > 0) || !ctx.active) return;
    if (state !== 'city') {
      if (mechanicCar.damage >= 1 || mechanicCar.gone || mechanicCar.sinking || !mechanicCar.mesh.parent)
        return fail('Přišel jsi o Terezino auto.');
      if (mechanicCar.seats?.[0] !== mechanic || !mechanic.group.parent)
        return fail('Ztratil jsi Terezu.');
      if ((state === 'shop' || state === 'truth' || state === 'board') && !friend.group.parent)
        return fail('Kuba zmizel od dílny.');
      if ((state === 'farm' || state === 'photo') && !farmer.group.parent)
        return fail('Ztratil jsi Jardu na statku.');
      if (state !== 'ride' && dist(ctx.game.car ?? player.pos,mechanicCar)>120)
        return fail('Nechal jsi Terezu s kombíkem za sebou.');
    }
    // Let the current line finish, but keep the next line, the photo and
    // the keys for the player who is actually standing with the speakers.
    if (state === 'truth' || state === 'photo') {
      const byShop = state === 'truth', at = byShop ? shop : jarda;
      if (!near(at,waiting ? 4 : 6)) {
        face(byShop ? friend : farmer,player.pos,dt);
        if (byShop) face(mechanic,player.pos,dt);
        if (!waiting) mission.target(at,byShop ? 'Tereza' : 'Jarda');
        waiting = true;
        hint(byShop ? 'Kuba a Tereza čekají. Vrať se k dílně.' : 'Jarda čeká. Vrať se k němu s fotkou.');
        return;
      }
      if (waiting) {
        waiting = false;
        mission.target(null);
        hint(byShop ? 'Cos mi neřekl?' : 'Fotka z haly · Mercedes 017');
      }
    }
    age += dt;
    speech.update(dt);
    switch (state) {
      case 'shop':
      case 'truth':
        face(friend,speech.line?.who==='Tereza' ? shop : player.pos,dt);
        face(mechanic,speech.line?.id==='debt' ? kuba : player.pos,dt);
        if (state === 'shop') hint(!walking() ? 'Vystup a dojdi k Tereze' : 'Promluv s Terezou u dílny · E / Akce');
        else if (speech.idle) board();
        break;
      case 'board':
        face(friend,player.pos,dt);
        if (player.inCar === mechanicCar && !player.doorAnim && player.seat === 1) startRide();
        break;
      case 'ride':
        if (player.inCar !== mechanicCar || player.seat !== 1) return fail('Přišel jsi o Terezino auto.');
        mechanic.talk?.(speech.line ? .25 : 0);
        mechanic.sitPose(1,1);
        if (chase.tick(dt) && !ended) arrive();
        break;
      case 'farm':
      case 'photo':
        face(farmer,player.pos,dt);
        if (state === 'farm') {
          hint(player.inCar ? 'Vystup u stodoly · E / Akce' : 'Ukaž Jardovi fotku z haly · E / Akce');
          break;
        }
        if (speech.line?.id === 'mirror' && !shot) shot = photograph(ctx,insert.own);
        if (speech.line?.id !== 'mirror' && shot) { insert.clear(); shot = null; }
        if (speech.idle) lendCar();
        break;
      case 'city': {
        if (farmer && dist(player.pos,jarda)>120) {
          farm.clear();
          farmer = null;
          mechanic.group.visible = false;
        }
        visit.update(dt);
        break;
      }
    }
  }

  function afterCamera() {
    if (visit) {
      direct(false);
      return visit.afterCamera();
    }
    if (ended || !ctx.active || waiting) return direct(false);
    let cut = false;
    if (state === 'ride') {
      cut = chase.camera(camera);
      props.faceCamera();
    } else if (state === 'truth' && near(shop,5)) {
      const id = speech.line?.id;
      if (id === 'getin') {
        const a = suvs[0];
        camera.position.set(a.x+2.7,a.y+1.15,a.z+5.7);
        camera.lookAt(a.x,a.y+1,a.z);
      } else {
        const p = speech.line?.who==='Kuba' || id==='silence' ? kuba : shop;
        const y = ground(world,p.x,p.z);
        const side = player.pos.x<p.x ? 1 : -1;
        camera.position.set(p.x + side*1.16,y+1.60,p.z-1.64);
        camera.lookAt(p.x,y+1.47,p.z);
      }
      cut = true;
    } else if (state === 'photo' && near(jarda,5)) {
      if (shot) shot(Math.min(1,(age-4)/8));
      else {
        const p = farmer.group.position;
        camera.position.set(p.x+2.25,p.y+1.62,p.z+.9);
        camera.lookAt(p.x,p.y+1.43,p.z);
      }
      cut = true;
    }
    direct(cut);
  }

  function dispose() {
    if (disposed) return;
    disposed = ended = true;
    speech.stop();
    insert.clear();
    road.clear();
    farm.clear();
    story.clear();
    direct(false);
  }
  try { prepare(); } catch (error) { dispose(); throw error; }
  const kubaPosition = () => friend?.group.parent ? friend.group.position : null;
  return {kubaPosition,update,use,afterCamera,dispose,allowsPursuit:()=>state==='ride'};
}
