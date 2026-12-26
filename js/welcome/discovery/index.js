import { Group, Mesh, MeshBasicMaterial } from 'three';
import { SPAWN } from '../../config.js';
import { ChatBubbles } from '../../chatbubbles.js';
import { getSettings } from '../../settings.js';
import { keeper } from './keeper.js';
import { makeBall } from './ball.js';

// Jan Perner square, beside the bin at (23.8,-118.9).
// The other side of the player leads to the loan car.
const START = {x:20.9,z:-115.55}, STOP = {x:22.63,z:-119.12};
const EXIT = {x:2,z:-112};
const distance = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);

// The granite in pardubice-forecourt.js is laid above the terrain. Use its
// own frame and thickness on this patch for the ball, feet AND falling joints.
// The city's walk surface remains authoritative on the adjacent footpaths.
function forecourt(world) {
  const length = Math.hypot(1,.018);
  const walkY = (x,z) => {
    const y = world.walkY(x,z);
    const v = ((x-20.8)*.018-(z+91.5))/length;
    if (v<0 || v>27.8 || !world.terrain) return y;
    return Math.max(y,world.terrain.heightAt(x,z)+.196);
  };
  return {walkY,footing:{heightAt:walkY},collide:world.collide.bind(world),
    interiors:world.interiors,stores:world.stores};
}

function clearPass(world) {
  const floor = world.walkY(START.x,START.z);
  for (let i=0; i<=10; i++) {
    const x = START.x+(STOP.x-START.x)*i/10, z = START.z+(STOP.z-START.z)*i/10;
    const y = world.walkY(x,z);
    if (!Number.isFinite(y) || Math.abs(y-floor)>.45 ||
        world.collide({x,z},i ? .2 : .65,{interior:true,aboveY:y+.3})) return false;
  }
  return true;
}

// Borrow just the car's lamp geometry. No changes to its lights, locks,
// driver or blink state, even if the player gets in during a flash.
function unlockFlash(car) {
  const {indicator,body} = car.mesh.userData;
  const lamps = new Group();
  lamps.name = 'welcome-indicators';
  const amber = new MeshBasicMaterial({color:0xffa01b,toneMapped:false,
    polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-3});
  for (const sign of [-1,1]) {
    const lamp = new Mesh(indicator.near,amber);
    lamp.scale.x = sign;
    lamp.renderOrder = 1;
    lamps.add(lamp);
  }
  (body ?? car.mesh).add(lamps);
  return {car,lamps,dispose() { lamps.removeFromParent(); amber.dispose(); }};
}

// The player's actual step is the kick, with a little help on passes back
// towards the speaker. Walking past, standing still or jumping is harmless.
function touch(player,prev,dt,ball,receiver) {
  const {pos} = player, p = ball.p;
  if (!player.grounded || player.vault || player.aimLock || player.held != null ||
      ball.height>.3 || Math.abs(player.y-p.y)>.46) return false;
  const dx = pos.x-prev.x, dz = pos.z-prev.z, step = Math.hypot(dx,dz);
  if (step < .25*dt || step > 14*dt+.05) return false;
  const ux = dx/step, uz = dz/step;
  const along = (p.x-prev.x)*ux+(p.z-prev.z)*uz;
  if (along <= 0 || Math.hypot(prev.x+ux*Math.min(along,step)-p.x,
      prev.z+uz*Math.min(along,step)-p.z) > .58) return false;
  const d = distance(p,receiver);
  const tx = (receiver.x-p.x)/d, tz = (receiver.z-p.z)/d;
  const speed = Math.min(10,5.6+step/dt*.8);
  if (tx*ux+tz*uz > .55) ball.kick(tx+.15*ux,tz+.15*uz,speed,2.4);
  else ball.kick(ux,uz,3.8,1.3);
  return true;
}

export function mount(ctx) {
  if (ctx.phase !== 'explore' || ctx.state.discovery.seen || ctx.elapsed > 4) return {};
  const root = new Group();
  root.name = 'welcome-discovery';
  const bubbles = new ChatBubbles(root,{maxDist:16,fadeDist:10});
  const prev = {};
  let actor, ball, flash, fall, done = false;
  let age = 0, stage = 'serve', time = 0;
  function enter(next) { stage = next; time = 0; }

  function dispose() {
    if (done) return;
    done = true;
    root.removeFromParent();
    bubbles.dispose();
    flash?.dispose();
    actor?.dispose();
    ball?.dispose();
    root.clear();
    actor = ball = flash = fall = null;
  }

  function update(dt) {
    if (done) return;
    const {game,player,world} = ctx;
    if (ctx.phase !== 'explore' || game.mode !== 'play' || !player || game.car || player.inCar ||
        player.boarding || player.bike || game.jet || game.heli || ctx.trains?.riding ||
        player.ragdoll || ctx.vitals?.down?.() || distance(player.pos,SPAWN)>12 ||
        ctx.elapsed>=25 || age>=23) return dispose();
    if (!ctx.active || !(dt>0)) {
      prev.x = player.pos.x; prev.z = player.pos.z;
      if (flash) flash.lamps.visible = false;
      return;
    }
    if (!actor) {
      if (ctx.elapsed>4 || distance(player.pos,SPAWN)>2.5) return dispose();
      if (!world?.walkY || !world.collide || !ctx.scene || !player.grounded) return;
      const court = forecourt(world);
      if (!clearPass(court)) return dispose();
      actor = keeper(root,court,START,STOP);
      ball = makeBall(root,court,{x:START.x+.26,z:START.z-.29});
      ctx.scene.add(root);
      ctx.state.discovery.seen = true;
      ctx.save();
    }
    age += dt;
    time += dt;
    const car = ctx.loanCar;
    if (flash && (car !== flash.car || age>=5.9 || stage!=='offer')) {
      flash.dispose();
      flash = null;
    }
    if (stage==='offer' && age>=5 && age<5.9 && car?.unlocked && car.mesh?.userData?.indicator?.near &&
        distance(player.pos,car)<8) {
      flash ??= unlockFlash(car);
      flash.lamps.visible = age<5.26 || (age>=5.45 && age<5.72);
    }

    ball.update(dt);
    const playerPos = player.pos, p = ball.p;
    const gap = distance(actor.p,p);
    if (stage === 'serve') {
      actor.pass(time);
      if (time>=.4) {
        ball.kick(STOP.x-p.x,STOP.z-p.z,undefined,1.85);
        enter('offer');
      }
    } else if (stage === 'offer') {
      if (time<.4) actor.pass(.4+time);
      else actor.wave(time-.4);
      if (gap>1 && touch(player,prev,dt,ball,actor.p)) enter('return');
      else if (time>=8.5) enter('fetch');
    } else if (stage === 'return') {
      actor.receive(p,gap,dt);
      if (gap<.65 && ball.height<.8) {
        fall = actor.stumble(ball);
        ball.kick(-1,-.28,3.3,1.55);
        enter('fall');
      } else if (time>1.3) enter('fetch');
    } else if (stage === 'fall') {
      if (fall(dt)) {
        fall = null;
        enter('thanks');
      }
    } else if (stage === 'thanks') {
      actor.face(playerPos,dt);
      actor.wave(time);
      if (time>=1.9) enter('fetch');
    } else {
      // Retrieve an ignored ball as well. Dribble along the empty pavement
      // towards the western end of the hall, away from both starting vehicles.
      if (gap<.68 && ball.speed<2.8) ball.kick(EXIT.x-p.x,EXIT.z-p.z,4.5,.75);
      actor.chase(p,dt);
      if (actor.p.x<4 || time>9) dispose();
    }
    prev.x = playerPos.x; prev.z = playerPos.z;
  }

  function afterCamera() {
    if (done || !actor) return;
    if (ctx.phase !== 'explore') return dispose();
    const items = [], s = getSettings(), {p,cit} = actor;
    const say = (text,t,duration) => {
      if (t>0 && t<duration) items.push({key:'pass',text,mood:'amused',
        x:p.x,y:p.y+cit.headTop+.18,z:p.z,a:Math.min(1,t*5,(duration-t)*4)});
    };
    if (ctx.active && s.chatter && s.chatBubbles) {
      if (stage === 'offer') say('Přihraješ?',time-.55,3.4);
      if (stage === 'thanks') say('To se nepočítá!',time,1.9);
    }
    bubbles.update(items,ctx.camera);
  }
  return {update,afterCamera,dispose};
}
