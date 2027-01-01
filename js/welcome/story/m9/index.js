import { storyRecording } from '../../../audio.js';
import { parkMotion } from '../../../carcontrol.js';
import { releaseCar } from '../car-release.js';
import { waitingCar } from '../waiting.js';
import { hullContains } from '../../../carhull.js';
import { tilesReady } from '../../../startplace.js';
import { passenger } from '../../kuba/passenger.js';
import { distance, PALAC } from '../../kuba/route.js';
import { AUCTION } from '../m8/site.js';
import { atDoor, barrier, homeSpace, line, local, outside, pillar, pursuit, ramp, still, stop } from './road.js';
import { auction, exitSet, tag, tailCars } from './set.js';
import { dialogue } from './dialogue.js';
import { card, morning, shotHud } from './ending.js';

export const start = AUCTION;

function lane(stall) {
  const {m,right}=local(stall);
  return m>0 && m<30 && right>-4 && right<6;
}

const blocked = (ctx,bay) => [...ctx.vehicles.cars].some(v=>distance(v,bay)<2.9+v.len/2);
const mercedes = (ctx,bay) => ctx.storyCars.addCar('mercedes',bay.x,bay.z,bay.h,0xb7bcc3);

export function stage(ctx) {
  const bay = ramp(5.2);
  if (distance(ctx.player.pos,bay)<2.7) return;
  // Free generated stalls without replacing the organizer's reservation.
  const lots = ctx.parkingLots;
  if (lots?.reserveBays) {
    const previous = lots.reservedBays;
    lots.reserveBays(lane)();
    lots.reservedBays = previous;
  }
  if (blocked(ctx,bay)) return;
  const car = mercedes(ctx,bay);
  try {
    const sticker = tag(car);
    return waitingCar(ctx,{car,sticker},sticker);
  } catch (error) {
    ctx.storyCars.removeCar(car);
    throw error;
  }
}

export function mount(ctx, mission) {
  const {world, player, game, storyCars, camera} = ctx;
  const speech=dialogue(mission), title=card(), gate=barrier(), hud=shotHud();
  let car, sticker, room, exit, kuba, alarm, chase, pursuers, releaseTime, anchor;
  let mode='meet', age=0, hold=0, retry=0, shouted=false, loadFailed=false, disposed=false, finished=false;
  let hint='', bay, lens, lastPos, releaseBays;
  function tell(text) {
    if (hint!==text) mission.hint(hint=text);
  }
  function stage(next) {
    mode=next;
    age=hold=0;
    anchor=undefined;
  }
  function fail(why) {
    finished=true;
    mission.fail(why);
  }
  function finish(decision) {
    finished=true;
    mission.complete(decision);
  }
  function cleanupRamp() {
    alarm?.stop();
    alarm=null;
    exit?.close();
    exit=null;
    releaseBays?.();
    releaseBays=null;
  }
  function releaseCamera() {
    if (!lens) return;
    camera.fov=lens.fov;
    camera.position.copy(lens.pos);
    camera.quaternion.copy(lens.q);
    camera.updateProjectionMatrix();
    lens=null;
    ctx.camReset();
  }
  function dispose() {
    if (disposed) return;
    disposed=true;
    hud?.close();
    speech.clear();
    title.close();
    room?.close();
    cleanupRamp();
    releaseCamera();
    pursuers?.close();
    releaseTime?.();
    kuba?.dispose();
    sticker?.();
    releaseCar(ctx,mission,car);
  }
  function park(at) {
    // A held service brake must not become reverse on the next physics step.
    const brake=car._brakeHold;
    parkMotion(car);
    if (brake && ctx.input.moveZ>0) car._brakeHold=true;
    car.x=player.pos.x=at.x;
    car.z=player.pos.z=at.z;
    car.heading=player.heading=at.h;
    car.mesh.position.set(car.x,car.y,car.z);
    car.mesh.rotation.set(0,at.h,0);
  }
  function freeze() {
    anchor ??= {x:car.x,z:car.z,h:car.heading};
    park(anchor);
  }
  function meet() {
    if (!car) {
      // Only generated, unclaimed parking stalls may be released here.
      if (!ctx.parkingLots?.reservedBays && !releaseBays) {
        releaseBays=ctx.parkingLots?.reserveBays(lane);
      }
      bay=ramp(5.2);
      const waiting = mission.waiting?.take();
      if (!waiting && blocked(ctx,bay)) {
        if (age>15) return fail('Výjezd je zablokovaný. Uvolni cestu u západní brány.');
        return tell('Uvolni místo u západního výjezdu z garáží');
      }
      car=waiting?.car ?? mercedes(ctx,bay);
      Object.assign(car,{story:true,unlocked:true,ignition:'running'});
      sticker=waiting?.sticker ?? tag(car);
      mission.target(bay,'Mercedes · 017');
      speech.play('keys');
    }
    if (game.car!==car) {
      if (distance(player.pos,start)>155) return fail('Odjel jsi z dražby.');
      return tell(game.car?'Vystup a najdi stříbrný Mercedes 017':'Nastup do Mercedesu 017 u západní brány · E / Akce');
    }
    freeze();
    if (player.doorAnim || speech.busy) return;
    mission.target(null);
    room=auction(ctx,car);
    stage('auction');
    speech.play('tag','auction','bid','reveal','boss','price','alarm');
    tell('Černý Most · Soukromá dražba v podzemí');
  }
  function sale() {
    freeze();
    if (speech.id==='price') tell('250 000 Kč a místo u pořadatele výměnou za Kubu');
    if (speech.id==='alarm' && !alarm) {
      alarm=storyRecording('villa-alarm',{level:.23,loop:true,hall:true});
      tell('Návnada 047 · Výjezd se otevírá');
    }
    if (speech.busy) return;
    room.close();
    room=null;
    releaseCamera();
    exit=exitSet(ctx);
    kuba=passenger(ctx,pillar);
    kuba.body.heading=bay.h+Math.PI/2;
    stage('choice');
    mission.target(stop,'Kuba · pravé dveře');
    speech.play('door');
    tell('Zastav u Kuby vpravo, nebo odjeď sám za 250 000 Kč');
  }
  function choice(dt) {
    const body=kuba.body;
    if (age>6 && alarm) { alarm.stop(); alarm=null; }
    if (body.boarding) {
      freeze();
      kuba.update(dt,false);
      if (!body.boarding && !body.inCar) {
        retry=1;
        hold=0;
        anchor=null;
        tell('Dveře jsou zablokované. Popojeď kousek.');
      }
      return;
    }
    kuba.update(dt,false);
    if (body.inCar===car) {
      if (body.doorAnim || speech.busy) return freeze();
      stage('escape');
      mission.target(outside,'Únik na D11');
      tell('Doleva na Chlumeckou · Ujeď černým BMW');
      chase=pursuit(stop);
      pursuers=tailCars(ctx.scene);
      speech.play('tail');
      return;
    }
    if (hullContains(car,body.pos.x,body.pos.z,.12)) return fail('Srazil jsi Kubu.');
    const {m,right}=local(car);
    if (Math.abs(right)>5 || m<.8 || m>line+3) return fail('Opustil jsi výjezd mimo závoru.');
    const gas=-(ctx.input.moveZ ?? 0);
    // Opposing keys cancel on the movement axis, but W is still held.
    const {keys,touch}=ctx.input;
    const pressed=!touch?.active && (keys?.has('KeyW') || keys?.has('ArrowUp'));
    const action=gate.step(car,gas,dt,pressed);
    if (action==='depart') {
      stage('alone');
      mission.target(null);
      cleanupRamp();
      freeze();
      speech.play('lost','message');
      tell('Odjel jsi bez Kuby');
      return;
    }
    if (action==='hold') park(ramp(line-2.7,right));
    if (action!=='approach') {
      hold=0;
      return tell(gate.ready?'Přidej plyn a zraď Kubu, nebo pro něj couvni':'Za závorou necháš Kubu · Pusť plyn, nebo couvni');
    }
    retry=Math.max(0,retry-dt);
    if (retry) return;
    if (atDoor(car,body.pos) && Math.abs(car.y-body.y)<.65) {
      const braking=gas<0 && car._brakeHold;
      hold=still(car)&&(braking || Math.abs(gas)<.1) ? hold+dt : 0;
      if (hold<.55 || speech.busy) return tell('Zůstaň stát pro Kubu, nebo pokračuj k závoře');
      if (!kuba.board(car)) {
        retry=1;
        hold=0;
        return tell('Nech víc místa u pravých dveří');
      }
      freeze();
      if (!shouted) speech.play('jump');
      shouted=true;
      return tell('Počkej, až Kuba zavře dveře');
    }
    hold=0;
    if (m>18) return tell('Couvni ke Kubovi, nebo odjeď sám za 250 000 Kč');
    if (m>12) return tell('Srovnej auto vedle Kuby · Nech vpravo místo');
    tell('Zastav u Kuby vpravo, nebo odjeď sám za 250 000 Kč');
  }
  function escape(dt) {
    const run=chase.step(car,dt);
    if (run.outcome==='jump') return fail('Během úniku jsi změnil polohu.');
    pursuers.move(run.cars);
    if (exit && distance(car,stop)>46) cleanupRamp();
    if (run.outcome==='caught') return fail('Pořadatelovi řidiči vás dostihli.');
    if (run.outcome==='free') {
      cleanupRamp();
      pursuers.close();
      pursuers=null;
      mission.target(null);
      stage('safe');
      speech.play('safe');
      return tell('Jsou pryč · Pro přesun do Pardubic zastav u kraje');
    }
    if (run.close>0) return tell('Přidej! Dostihnou vás za '+Math.ceil(7-run.close)+' s');
    if (run.gap) tell(run.gap>=70 ? 'Drž náskok a pokračuj ven z Prahy' :
      'Směr D11 · Získej náskok 70 m · Teď '+run.gap+' m');
  }
  function journey() {
    freeze();
    const {x,z}=PALAC;
    if (age>30) return fail('Okolí Paláce se nepodařilo načíst.');
    // The streamer still follows Prague until the cut. In state 3 the
    // destination's lanes are indexed but the buildings have been evicted.
    // Move under cover, then let the local streamer redraw the street.
    const city=world.city;
    const tile=city.tileAt?.(Math.floor(x/city.tile),Math.floor(z/city.tile));
    if (age<1.6 || !world.terrain.ready(x,z) || (tile?.state!==3 && !tilesReady(city,x,z,210))) return;
    const p=homeSpace(ctx.vehicles.cars);
    if (!p) return;
    car.y=player.y=world.surfaceY(p.x,p.z).y;
    park(p);
    car.dryStart={...p,y:car.y,heading:p.h};
    ctx.career.transferred();
    ctx.camReset();
    lastPos=null;
    releaseTime=morning();
    stage('arrive');
    mission.target(PALAC,'Palác · Pardubice');
    tell('Zastav s Kubou před Palácem');
  }
  function update(dt) {
    if (disposed || finished) return;
    room?.restore();
    if (player.held!=null || player.ragdoll || ctx.vitals?.down?.())
      return fail('Jízda skončila. Kuba na tebe čekal.');
    title.hide(!ctx.active);
    if (!ctx.active) {
      hud?.show(null);
      return;
    }
    dt=Math.min(.12,Math.max(0,dt));
    age+=dt;
    speech.step(dt);
    if (car && (car.damage>=1 || car.gone || car.sinking || !car.mesh.parent))
      return fail('Mercedes už není pojízdný.');
    if (mode==='meet') return meet();
    if (game.car!==car || player.inCar!==car || player.seat!==0)
      return fail('Opustil jsi Mercedes.');
    if (lastPos && distance(lastPos,car)>40) return fail('Změnil jsi polohu během mise.');
    lastPos={x:car.x,z:car.z};
    exit?.update(dt,age,mode!=='choice'||gate.open);
    if (mode==='auction') return sale();
    if (mode==='choice') return choice(dt);
    if (mode==='alone') {
      freeze();
      if (age>1.3 && kuba) { kuba.dispose(); kuba=null; }
      if (speech.id==='message') { title.show('message'); tell(''); }
      if (!speech.busy) finish('betray');
      return;
    }
    if (kuba.body.inCar!==car || car.seats?.[1]!==kuba.body) return fail('Kuba už není v autě.');
    kuba.update(dt,false);
    if (mode==='escape') return escape(dt);
    if (mode==='safe') {
      hold=still(car) ? hold+dt : 0;
      if (hold<.7 || speech.busy) return;
      stage('journey');
      title.show('journey');
      tell('');
      world.terrain.ensure(PALAC.x,PALAC.z,450);
      world.city.ensureTiles(PALAC.x,PALAC.z).catch(()=>{loadFailed=true;});
      return;
    }
    if (mode==='journey') {
      if (loadFailed) return fail('Trasu do Pardubic se nepodařilo načíst.');
      return journey();
    }
    if (mode==='arrive') {
      freeze();
      if (age>=1.45 && (tilesReady(world.city,PALAC.x,PALAC.z,210) || age>8)) {
        title.show(null);
        stage('palac');
      }
      return;
    }
    if (mode==='palac') {
      hold=distance(car,PALAC)<10 && still(car) && Math.abs(car.y-world.walkY(PALAC.x,PALAC.z))<1.6 ? hold+dt : 0;
      if (hold<.6) return;
      stage('station');
      mission.target(null);
      tell('');
      speech.play('station','again');
      return;
    }
    freeze();
    if (mode==='station' && !speech.busy) {
      stage('end');
      title.show('end');
    }
    if (mode==='end' && age>=3) finish('save');
  }
  function afterCamera() {
    if (finished || disposed || !ctx.active) return;
    const film=mode==='auction' || mode==='alone' || mode==='station';
    hud?.show(film || mode==='end' || mode==='journey' || mode==='arrive' ? 'film' :
      mode==='choice' ? 'choice' : null);
    if (!film) return;
    lens ??= {fov:camera.fov,pos:camera.position.clone(),q:camera.quaternion.clone()};
    const fov=mode==='auction'?46:52;
    if (camera.fov!==fov) {camera.fov=fov; camera.updateProjectionMatrix();}
    if (room) return room.shoot(speech.id,speech.age,age);
    const side=mode==='station'?1:-1;
    const x=car.x, y=car.y, z=car.z, c=Math.cos(car.heading), s=Math.sin(car.heading);
    const d=3.65+age*.16;
    camera.position.set(x+side*2.7*c-s*d,y+1.3+age*.056,z-side*2.7*s-c*d);
    camera.lookAt(x,y+.95,z);
  }
  function use() {
    // All boarding, including cancellation during the walk-up, is stock.
    return !!(ctx.active && !finished && !disposed && car && game.car===car &&
      mode!=='meet' && mode!=='escape' && mode!=='palac' && mode!=='safe');
  }
  const kubaPosition = () => kuba?.position() ?? room?.kubaPosition();
  return {kubaPosition,update,use,afterCamera,dispose,allowsPursuit:()=>mode==='escape'};
}
