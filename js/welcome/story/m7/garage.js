import { playRecording, storyRecording } from '../../../audio.js';
import { dist } from '../../../heist-route.js';
import { garage, yard, ground } from './route.js';
import { doors, shutters } from './scenes.js';
import { dialogue, resources } from './shared.js';
import { workshop, cinema } from './workshop.js';

const travel = 'Jeď k řadě garáží Na Staré poště';
const inspect = 'Prohlédni si fotku zblízka · E / Akce';

export function garageVisit(ctx, mission, { returning = false } = {}) {
  const { player, camera } = ctx;
  const street = resources(), inside = resources(), speech = dialogue(mission);
  const film = cinema(ctx,street.own);
  const walking = () => !player.inCar && !ctx.game.car && !player.boarding && !player.exiting && !player.bike;
  const near = () => walking() && dist(player.pos,garage) < 5;
  let stage, age, doorHint, raise, room, knock, motor, ring, ended = false;
  if (returning && mission.waiting) {
    const prepared = mission.waiting.take();
    raise = prepared.raise;
    street.own(prepared.street.clear);
  }

  function step(next, hint = '') {
    stage = next;
    age = 0;
    mission.hint(hint);
  }

  function approach() {
    doorHint = 0;
    raise?.(0);
    mission.target(returning ? garage : yard, returning ? 'Vaškova garáž' : 'Na Staré poště');
    step('street',returning ? 'Vrať se k Vaškovým vratům' : travel);
  }

  function doorAtHand() {
    return doors.find(d => Math.abs(d.x-player.pos.x) <= 1.48 && d.z-player.pos.z >= 0 &&
      d.z-player.pos.z < 2.85);
  }

  function use() {
    if (ended || !ctx.active || !walking()) return false;
    if (stage !== 'street') {
      if (!near()) return false;
      if (stage === 'inspect') {
        step('recognise');
        // A driver who won the race before the train chapter was added
        // can ask about the third man without claiming to have met Kuba in Přelouč.
        if (ctx.state.next.transfer === 'done')
          speech.play('herken','wherefrom','together','trouble','origin');
        else speech.play('third','origin');
      }
      // Never board a car behind the camera during the conversation.
      return true;
    }
    const door = doorAtHand();
    if (!door || !raise) return false;
    knock?.stop();
    knock = playRecording('hit_metal',{level:.4});
    if (door.x !== garage.x) {
      doorHint = 3;
      mission.hint(door.blue ? 'Chybí bílý pruh. Zkus jiná vrata.' : 'Jarda říkal modrá vrata. Hledej dál.');
      return true;
    }
    mission.target(null);
    room = workshop(ctx,inside.own,returning);
    if (returning) {
      step('present','Na Staré poště · Současnost');
      speech.play('villa','tags','buyer','findhim');
    } else {
      step('opening','Na Staré poště · Vaškova garáž');
    }
    return true;
  }

  function leave() {
    speech.stop();
    knock?.stop();
    motor?.stop();
    ring?.stop(.16);
    film.release();
    inside.clear();
    room = knock = motor = ring = null;
  }

  function complete() {
    ended = true;
    mission.complete();
  }

  function update(dt) {
    if (ended || !(dt > 0) || !ctx.active) return;
    if (stage === 'street') {
      const d = dist(player.pos,yard);
      if (d < 65 && !raise) raise = shutters(ctx,street.own);
      if ((doorHint -= dt) > 0) return;
      if (d > 48) mission.hint(returning ? 'Vrať se k Vaškovým vratům' : travel);
      else if (!walking()) mission.hint('Vystup u garáží a najdi Vaškova vrata');
      else mission.hint(doorAtHand() ? 'Zaklepej · E / Akce' : 'Najdi modrá vrata s bílým pruhem');
      return;
    }
    if (!near()) {
      leave();
      approach();
      return;
    }
    age += dt;
    speech.update(dt);
    if (stage === 'opening') {
      raise(age/1.35);
      if (age >= 1.35) {
        step('case');
        speech.play('case','three');
      }
    } else if (stage === 'case' && speech.idle) {
      step('inspect',inspect);
    } else if (stage === 'recognise' && speech.idle) {
      step('closing');
      motor = storyRecording('garage-door',{level:.82});
    } else if (stage === 'closing') {
      const open = room.lower(age);
      raise(open);
      if (age >= 3.2) {
        step('kolin');
        ring = storyRecording('phone-ring',{level:.74});
      }
    } else if (stage === 'kolin' && age >= 4.1) {
      return complete();
    } else if (stage === 'present') {
      if (speech.idle) return complete();
      if (speech.line?.id === 'tags') mission.hint('Mercedes · 017');
      if (speech.line?.id === 'buyer') mission.hint('');
    }
    room.pose(speech.line, stage, age);
  }

  function afterCamera() {
    if (ended || !ctx.active) return film.release();
    if (stage === 'street') return film.street(!!raise && walking() && !!doorAtHand());
    if (!near()) return film.release();
    film.frame(stage,age);
    if (stage === 'opening') {
      const {x,z} = garage, y = ground(ctx.world,x,z-1);
      camera.position.set(x-1.03,y+1.54,z-4.7);
      camera.lookAt(x,y+1.2,z-.54);
    } else {
      room.shoot(speech.line,stage,age);
    }
  }

  function dispose() {
    ended = true;
    leave();
    street.clear();
  }

  approach();
  return { update, use, afterCamera, dispose };
}
