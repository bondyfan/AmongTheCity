import { parkingLines } from './prologue-dialogue.js';
import { storyRecording } from './audio.js';
import { makeCitizen } from './citizen.js';
import { seatAnchor } from './vehicles.js';
import { setPassenger } from './cardoor.js';
import { SIT_DROP, seatX } from './seating.js';
import { storyHud } from './prologue-hud.js';
import { storyLights } from './prologue-lights.js';
import { waymark } from './prologue-marker.js';
import { vasekHouse, house, doorAt } from './prologue-house.js';
import { tableScene } from './prologue-table.js';
import { storyClock } from './prologue-clock.js';
import { retry, besideCar } from './story-retry.js';
import { atHouse, walkHome } from './prologue-walk.js';

// The Pardubice half of part one. Vašek waits by his estate car in front of
// the station; they talk, he gets in, and the player drives him home to
// Dražkovická 119. There they go inside, sit down at the kitchen table, and
// the film says what the job is (js/prologue-table.js).
//   talk → drive → walk (to the door) → fade → table → over
// Nothing spoken is skipped or waited for: the lines follow one another.
export function meetVasek(car, scene, world, map, complete, player, fail) {
  const friend = makeCitizen({ uid: 'vasek', jacket: 0x525f4d, archetype: 'man' });
  const hud = storyHud(),
    lights = storyLights(scene),
    mark = waymark(scene, hud);
  let stage = 'talk',
    line = -1,
    ready = false,
    near = false,
    set = null,
    film = null,
    far = 1, // metres to the house when the drive began
    fade = 0,
    over = false;
  const { x: sx, z: sz, facing } = besideCar(car);
  friend.group.position.set(sx, world.terrain.heightAt(sx, sz), sz);
  friend.group.rotation.y = facing;
  scene.add(friend.group);
  map.setWaypoint(car.x, car.z);
  let voice, walk, pin, loss;
  const distance = (p) => Math.hypot(player.pos.x - p.x, player.pos.z - p.z);
  function point(at, label) {
    if (pin?.label === label && Math.hypot(pin.x - at.x, pin.z - at.z) < 2) return;
    pin = { x: at.x, z: at.z, label };
    mark.set({ ...pin, y: world.heightAt(at.x, at.z) }, label);
    map.setWaypoint(at.x, at.z);
  }
  // The talk at the car runs by itself once he walks up, and goes on while
  // he gets in and drives: nothing waits for a key. After his first line
  // Vašek takes the passenger seat and the car is the player's.
  function aboard() {
    ready = true;
    friend.sitPose(1, 1);
    car.seats ??= [];
    car.seats[1] = friend;
    setPassenger(car, friend);           // the glass shows him in the other seat
    const p = seatAnchor(car, 1);
    car.mesh.add(friend.group);
    friend.group.position.set(seatX(p.x), p.y - SIT_DROP, p.z);
    friend.group.rotation.y = 0;
  }
  function speak() {
    voice?.stop();
    if (line === 0 && !ready) aboard();
    if (++line >= parkingLines.length || stage === 'table' || over) {
      hud.say();
      return;
    }
    const [id, who, text, role] = parkingLines[line];
    hud.say(who, text);
    // whoever says it moves their mouth for about as long as the line takes to say
    const talker = role === 'friend' ? friend : player._cit;
    talker?.talk?.(0.3 + text.length * 0.062);
    const at = line;
    const on = () => {
      if (line === at && !over) speak();
    };
    let timer = 0;
    voice = storyRecording(id, {
      level: 1.7,
      end: () => { talker?.talk?.(0); setTimeout(on, 450); },
      // no recording yet: leave the caption up for as long as it reads
      missing: () => {
        timer = setTimeout(on, 1300 + text.length * 62);
      },
    });
    const stop = voice.stop;
    voice.stop = () => {
      clearTimeout(timer);
      stop();
    };
  }
  // Both of them have arrived in the estate. Walk the last few metres together.
  function toDoor() {
    stage = 'walk';
    if (car.seats?.[1] === friend) car.seats[1] = null;
    setPassenger(car, null);
    scene.add(friend.group);
    walk = walkHome(friend, player, car, world, set.door);
    point(set.door, 'Vchod');
  }
  hud.button.onclick = () => api.use(player);
  hud.skip.onclick = () => api.skip();
  const talking = () => (stage === 'talk' || stage === 'drive') && line >= 0 && line < parkingLines.length;
  const api = {
    car,
    get ready() {
      return ready;
    },
    get finished() {
      return over;
    },
    use() {
      if (film?.running) return film.use();
      if (stage === 'walk' && walk.canEnter()) {
        stage = 'fade';
        fade = 0;
        hud.action();
        hud.veil(true);
        return true;
      }
      return false;
    },
    // T after a failed mission: the talk at the car is said, and he is in his
    // seat; at the table, the film is over.
    skip() {
      if (!retry.on || over) return false;
      if (film?.running) return film.skip();
      if (!talking()) return false;
      voice?.stop();
      friend.talk?.(0);
      player._cit?.talk?.(0);
      if (!ready) aboard();
      line = parkingLines.length;
      hud.say();
      return true;
    },
    update(player_, dt = 0.016) {
      if (over) return;
      if (stage === 'talk' || stage === 'drive' || stage === 'walk') {
        const wreck = stage !== 'walk' && (car.damage >= 1 || car.gone || car.sinking || !car.mesh.parent);
        if (wreck || !friend.group.parent || (stage !== 'walk' && ready && car.seats?.[1] !== friend)) {
          stage = 'lost';
          loss = wreck ? 'estate' : 'vasek';
          line = parkingLines.length;
          voice?.stop();
          hud.say();
          hud.offer();
          hud.action();
          mark.set(null);
          map.setWaypoint(null);
          hud.guide('Mise selhala', wreck ? 'Vaškův kombík je na odpis' : 'Ztratil jsi Vaška',
            fail ? 'Zpátky do Kolína' : 'Ukonči tuto část v Nastavení · Kampaně a zkus ji znovu.');
        }
      }
      if (stage === 'lost') {
        // Let the water simulation finish the escape before parking the
        // estate back at the station under the regular failure card.
        if (loss && !car.sinking) {
          fail?.(loss);
          loss = null;
        }
        return;
      }
      hud.offer(retry.on && (film?.running || talking()) ? (film?.running ? 'Přeskočit film' : 'Přeskočit rozhovor') : '');
      if (stage === 'talk') {
        storyClock.flow(dt, 20.7);
        near = !player.inCar && distance({ x: sx, z: sz }) < 4.8;
        if (near && line < 0) speak();
        if (!ready) {
          friend.group.position.y = world.terrain.heightAt(sx, sz);
          if (near) friend.group.rotation.y = Math.atan2(sx - player.pos.x, sz - player.pos.z);
        }
        const dist = Math.round(distance(car));
        hud.guide(
          'Pardubice • parkoviště',
          ready ? 'Sedni si za volant Vaškova kombíku' : 'Najdi Vaška u kombíku',
          ready ? 'Přistup k autu a stiskni E' : dist + ' m',
        );
        return;
      }
      const left = distance(house.kerb);
      if (!set && left < 320 && world.terrain.ready(house.x, house.z)) set = vasekHouse(scene, world);
      if (stage === 'drive') {
        if (set && atHouse(player, car, house.kerb)) return toDoor();
        if (player.inCar !== car) {
          point(car, 'Vaškův kombík');
          hud.guide('Pardubice', 'Vrať se k Vaškovi do kombíku', Math.round(distance(car)) + ' m');
          return;
        }
        point(house.kerb, 'Dražkovická 119');
        // the evening goes by on the way: ten o'clock as they pull up
        storyClock.to(20.7 + (22 - 20.7) * Math.min(1, Math.max(0, 1 - left / far)));
        const close = left < 26;
        hud.guide(
          'Pardubice',
          close ? 'Zastav a vystup' : 'Odvez Vaška domů',
          'Dražkovická 119 · ' + (left < 950 ? Math.round(left / 10) * 10 + ' m' : (left / 1000).toFixed(1).replace('.', ',') + ' km'),
        );
      } else if (stage === 'walk') {
        const waiting = walk.step(dt);
        if (waiting) point(friend.group.position, 'Vašek');
        else point(set.door, 'Vchod');
        hud.guide('Dražkovická 119', waiting ? 'Vašek na tebe čeká' :
          distance(set.door) < 2.6 && !walk.canEnter() ? 'Počkej na Vaška' : 'Dojdi s Vaškem ke dveřím');
        // the porch lamp is one of the story's two real lights
        const lamp = doorAt(0.6, -0.7);
        lights.b.color.setHex(0xffd9a6);
        lights.b.distance = 9;
        lights.b.decay = 1.6;
        lights.b.intensity = 7;
        lights.b.position.set(lamp.x, set.ground + 2.2, lamp.z);
        hud.action(walk.canEnter() ? 'Vejít' : '');
      } else if (stage === 'fade') {
        if ((fade += dt) > 0.95) {
          stage = 'table';
          storyClock.to(22);
          mark.set(null);
          map.setWaypoint(null);
          hud.guide('', '', '');
          film = tableScene({
            scene,
            world,
            player,
            hud,
            lights,
            set,
            friend,
            done: () => {
              // part one is over: he is back on the street, and it is saved
              const p = doorAt(0, -1.8);
              Object.assign(player.pos, p);
              player.y = world.heightAt(p.x, p.z);
              // facing his door, so the camera comes back out on the street side
              player.heading = -Math.PI / 2;
              player.mesh.position.set(p.x, player.y, p.z);
              player._stand();
              friend.group.visible = false;
              storyClock.release();
              over = true;
              complete('done');
            },
          });
        }
      } else if (stage === 'table') film.update(dt);
    },
    // The film at the table owns the camera and the body while it runs.
    frameCamera(camera, dt) {
      if (film?.running) return film.camera(camera, dt);
      mark.frame(camera, dt, player.pos.x, player.pos.z);
      return false;
    },
    posePlayer(dt) {
      return film?.running ? film.pose(dt) : false;
    },
    // a film has the camera and the body (js/main.js: no fists meanwhile)
    get filming() {
      return !!film?.running;
    },
    get seated() {
      return false;
    },
    // True once, when he takes the wheel with Vašek aboard: the drive begins.
    driving(c) {
      if (c !== car || !ready || stage !== 'talk') return false;
      stage = 'drive';
      far = Math.max(60, distance(house.kerb));
      hud.say();
      hud.action();
      point(house.kerb, 'Dražkovická 119');
      return true;
    },
    // The campaign ended or started again: everything of this half goes.
    close() {
      over = true;
      voice?.stop();
      film?.dispose();
      if (car.seats?.[1] === friend) car.seats[1] = null;
      setPassenger(car, null);
      friend.dispose();
      set?.dispose();
      mark.dispose();
      map.setWaypoint(null);
      lights.dispose();
      hud.close();
    },
  };
  return api;
}
