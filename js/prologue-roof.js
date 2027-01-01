import * as THREE from 'three';
import { scenery } from './prologue-kit.js';
import { roofFrame, stationEntry } from './prologue-route.js';
import { groundFor } from './terrain.js';
import { chunkKey, pointInPolygon } from './geo.js';
import { dressRoof, dressDoor, dressLadder } from './prologue-roofset.js';
import { stepUp, plantStep, UP_TIME, DOWN_TIME } from './prologue-stepup.js';

// The roof scene. He stands a step back from the edge of the end wall, four
// storeys over the pavement; when the bank says no he climbs onto the coping.
// The film cuts round him: his back against the town, the
// drop under his shoes, his face in the light of the phone. When Vašek names
// the money he steps back down, and he leaves by the ladder.
const lerp = THREE.MathUtils.lerp;
const sin = Math.sin(roofFrame.h),
  cos = Math.cos(roofFrame.h);
// roof frame → world (x across the wall, z back along the roof)
export const world2 = (x, z) => ({ x: roofFrame.x + x * cos + z * sin, z: roofFrame.z - x * sin + z * cos });
// The height of the roof deck: the building's own top (its walls stand on
// groundFor), or the mapped storeys over the ground while its tile is on the way.
export function deckY(world) {
  const x = roofFrame.x + sin * 3,
    z = roofFrame.z + cos * 3;
  const home = world.city.chunkIndex.get(chunkKey(x, z))?.buildings?.find?.((b) => pointInPolygon(x, z, b.o));
  return home ? groundFor(home, world.terrain) + home.h : world.terrain.heightAt(roofFrame.x, roofFrame.z) + roofFrame.floors;
}

const LEDGE = { x: 0.55, z: 0.18, up: 0.6 },
  DECK = { x: 0.55, z: 1.2, up: 0.035 }; // a step back from the coping
// Offsets are (right, up, forward) from his eyes, as on the street.
const shots = {
  est: { cam: [6.8, 3.55, -6.9], to: [3.9, 2.1, -4.7], look: [-0.45, -1.15, 1.9], fov: 38, rate: 0.22 },
  drop: { cam: [0.53, 0.42, 0.24], to: [0.46, 0.61, 0.37], look: [0.12, -9, 2.35], fov: 52, rate: 0.3 },
  sms: { cam: [-.92, .08, 1.65], to: [-.67, .02, 1.27], look: [-.08, -.19, .13], fov: 36 },
  // These two shots dolly past the coping independently of his rising hips.
  step: { cam: [3.9, .18, -1.54], to: [3.3, .04, -.92], look: [-.25, 0, .1], fov: 40, rate: .46, fixed: true },
  ring: { cam: [5.6, 0.5, 1.6], to: [4.6, 0.35, 1.2], look: [0, -0.35, 0], fov: 34 },
  f0: { cam: [.61, .22, -1.4], to: [.48, .18, -1.12], look: [-.5, -1.3, 14], fov: 40 },
  f1: { cam: [0.3, 0.02, 1.1], to: [0.22, 0.03, 0.84], look: [0.02, -0.03, 0], fov: 33 },
  f2: { cam: [-1.9, 0.08, 0.5], to: [-1.5, 0.06, 0.62], look: [0, -0.05, 0.1], fov: 34 },
  f3: { cam: [-0.3, -0.02, 1.0], to: [-0.24, 0, 0.8], look: [0.02, -0.03, 0], fov: 33 },
  f4: { cam: [2.3, 1.6, -4.85], to: [1.9, 1, -3.6], look: [-.3, -.94, 1.6], fov: 38, rate: 0.2 },
  f5: { cam: [-0.42, 0.04, 0.9], to: [-0.36, 0.04, 0.72], look: [0.02, -0.02, 0], fov: 32 },
  f6: { cam: [-.44, .07, 1.03], to: [-.32, .06, .85], look: [-.052, -.038, 0], fov: 32 },
  f7: { cam: [-3.35, .9, 2.75], to: [-3, .71, 2.28], look: [-.34, .18, .05], fov: 38, fixed: true },
  f8: { cam: [.43, .2, -1.85], to: [.32, .14, -1.48], look: [.4, -2.4, 30], fov: 30, own: true },
  f9: { cam: [-.41, -.07, 1.86], to: [-.32, -.02, 1.38], look: [-.08, -.12, 0], fov: 34, own: true },
};

export function rooftop(scene, world, player, act, lights) {
  const deck = () => deckY(world);
  const group = new THREE.Group(),
    kit = scenery(group);
  group.name = 'Kolín • střecha bytového domu';
  group.rotation.y = roofFrame.h;
  group.position.set(roofFrame.x, deck(), roofFrame.z);
  dressRoof(kit);
  dressLadder(kit, group.position.y - world.terrain.heightAt(world2(-3.6, -1).x, world2(-3.6, -1).z));
  kit.finish();
  scene.add(group);
  const porch = new THREE.Group(),
    doorKit = scenery(porch);
  porch.name = 'Kolín • domovní dveře';
  porch.rotation.y = roofFrame.h;
  const wallFoot = world2(-1.1, -0.6);
  porch.position.set(roofFrame.x, world.terrain.heightAt(wallFoot.x, wallFoot.z), roofFrame.z);
  dressDoor(doorKit);
  doorKit.finish();
  scene.add(porch);
  // The lamp over the stair-head door: warm on his back, dark between scenes.
  const lamp = lights.b;
  const floor = { y: group.position.y - .1 };
  const visit = {
    lights: [lights.a, lamp],
    rooms: { fi: 0, model: { plan: {
      fr: { cx: roofFrame.x, cz: roofFrame.z, ux: cos, uz: -sin, vx: sin, vz: cos },
      floors: [floor], sH: 4.5,
    } } },
  };
  let previous;
  const eyes = new THREE.Vector3(),
    target = new THREE.Vector3(),
    anchor = new THREE.Vector3();
  // towards the station: where he turns once there is a train to catch
  const toStation = Math.atan2(-(stationEntry.x - roofFrame.x), -(stationEntry.z - roofFrame.z));
  let shot = '',
    shotAge = 0,
    step = 1, // 0 on the ledge, 1 down on the roof
    turn = 0;
  function offset(out, [r, u, f], base, h) {
    return out.set(base.x + Math.cos(h) * r - Math.sin(h) * f, base.y + u, base.z - Math.sin(h) * r - Math.cos(h) * f);
  }
  return {
    begin() {
      shot = '';
      shotAge = turn = 0;
      step = 1; // he begins a step back from the edge, thinking
      group.position.y = deck();
      floor.y = group.position.y - .1;
      if (scene.userData.interiorVisit !== visit) {
        previous = scene.userData.interiorVisit;
        scene.userData.interiorVisit = visit;
        lights.a.userData.room = lamp.userData.room = { u0: -4.8, u1: 4.8, v0: -1.5, v1: 11 };
      }
      lamp.position.set(world2(1.85, 7.3).x, group.position.y + 2.2, world2(1.85, 7.3).z);
      this.pose(0, { gesture: null });
    },
    // gesture, emotion, speech as the actor takes them; `down` steps him off
    // the coping and `face` turns him to the station.
    pose(dt, { gesture = null, emotion = false, speech = 0, down = false, face = false } = {}) {
      // up onto the coping and back down as a real step (js/prologue-stepup.js):
      // `step` is 0 on the ledge, 1 down on the roof, and moves at walking pace
      step = down ? Math.min(1, step + dt / DOWN_TIME) : Math.max(0, step - dt / UP_TIME);
      turn += ((face ? 1 : 0) - turn) * Math.min(1, dt * 1.8);
      const top = group.position.y,
        m = stepUp(1 - step),
        j = act.cit.parts;
      const x = lerp(DECK.x, LEDGE.x, m.forward),
        z = lerp(DECK.z, LEDGE.z, m.forward),
        heading = roofFrame.h + (toStation - roofFrame.h) * turn;
      const y = top + lerp(DECK.up, LEDGE.up, m.up) + m.dip;
      const p = world2(x, z);
      act.place(p.x, y, p.z, heading);
      player._stand();
      if (act.cit.human) act.cit.state.kind = 'proc';
      if (step > 0 && step < 1)
        plantStep(j, m, player.mesh.scale.y, DECK.z - LEDGE.z, LEDGE.up - DECK.up);
      const swing = m.walk === null ? 0 : .17*Math.sin(m.walk*2*Math.PI);
      j.armL.rotation.z = -.09 - .16 * m.arm;
      j.elbowL.rotation.x = .18 + .4 * m.arm;
      j.armR.rotation.z = .09;
      j.elbowR.rotation.x = .14;
      j.chest.rotation.y = Math.sin(act.age * .84) * .026;
      j.chest.rotation.x = -.025 + Math.sin(act.age * 1.48) * .012;
      j.torso.rotation.x += m.lean;
      j.armL.rotation.x += m.arm + swing;
      j.armR.rotation.x -= swing;
      // a man on a ledge leans a little into the air and back
      if (step < 0.02) j.torso.rotation.x += 0.035 * Math.sin(act.age * 0.7) - 0.03;
      act.perform(dt, { gesture, emotion, speech, light: gesture === 'read' ? .86 : .43, bow: gesture ? 0 : 0.3 * (1 - step) });
      lamp.color.setHex(0xffb873);
      lamp.distance = 9;
      lamp.decay = 1.7;
      lamp.intensity = 9;
    },
    camera(camera, dt, key) {
      const def = shots[key] ?? shots.est;
      act.eyes(eyes);
      if (key !== shot) {
        shot = key;
        shotAge = 0;
        if (def.fixed) {
          const p = world2(DECK.x, (DECK.z + LEDGE.z) / 2);
          anchor.set(p.x, group.position.y + 1.08, p.z);
        }
      }
      shotAge += dt;
      const t = 1 - Math.exp(-shotAge * (def.rate ?? 0.38)),
        breathe = Math.sin(act.age * 0.71) * 0.006;
      const mix = def.cam.map((v, i) => lerp(v, def.to[i], t));
      mix[1] += breathe;
      // shots keep the roof's own axes; `own` ones turn with him to the station
      const h = def.own ? player.heading : roofFrame.h;
      offset(camera.position, mix, def.fixed ? anchor : eyes, h);
      offset(target, def.look, def.fixed ? anchor : eyes, h);
      camera.lookAt(target);
      camera.near = 0.03;
      camera.fov = def.fov;
      camera.updateProjectionMatrix();
    },
    // The film is over: he stands on the felt, turned to the ladder's corner.
    handOver() {
      const p = world2(DECK.x, DECK.z),
        to = world2(-3.6, 0.9);
      act.place(p.x, group.position.y + DECK.up, p.z, Math.atan2(-(to.x - p.x), -(to.z - p.z)));
    },
    release() {
      if (scene.userData.interiorVisit !== visit) return;
      if (previous === undefined) delete scene.userData.interiorVisit;
      else scene.userData.interiorVisit = previous;
      previous = null;
      lights.a.intensity = lamp.intensity = 0;
      delete lights.a.userData.room;
      delete lamp.userData.room;
    },
    dispose() {
      this.release();
      kit.dispose();
      doorKit.dispose();
    },
  };
}
