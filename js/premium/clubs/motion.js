import { poseGuest } from '../../clubs/dance.js';
import { gesturePose } from '../../characters/street-gestures.js';
import { PassingGesture } from '../../pedestrian-gesture.js';
import { atLounge, dances, gestures, lounges, programme } from './model.js';

const joints = ['torso', 'chest', 'head', 'armL', 'armR', 'elbowL', 'elbowR',
  'legL', 'legR', 'kneeL', 'kneeR', 'footL', 'footR'];
const axes = ['x', 'y', 'z'];

export function standing(ctx) {
  const { player: p, game, world, input } = ctx;
  return !!(p?.grounded && p.speed <= .2 && p._cit?.parts && !ctx.isBusy() && !ctx.inInterior?.() &&
    !game.car && !game.heli && !game.jet && !ctx.trains?.riding && !ctx.vitals?.down?.() &&
    !p.transitRide && !p.inCar && !p.boarding && !p.exiting && !p.ragdoll && p.held == null && !p.vault && !p.doorAnim &&
    !p.cover && !p.aimLock && !p.combatPose && !p.huntLoad && !ctx.hunting?.handsBusy &&
    !p.swimming && !p.bike && !ctx.waterPlay?.active && !ctx.footCombat?.armed &&
    !p._cit.state?.actOn && !input?.attackHeld && !input?.moveX && !input?.moveZ &&
    !world.clubs?.dancing && !world.clubs?.ride);
}

// Write the club's foot solver into a scratch pose. Its leg Euler order is
// different from the walker's. Neither that order nor the world position
// should change when a step interrupts a dance.
function danceTarget(j) {
  const parts = { body: { position: j.body.position.clone() } };
  for (const key of joints) {
    parts[key] = { rotation: j[key].rotation.clone().set(0, 0, 0), position: j[key].position };
  }
  return { role: 'dance', phase: 0, h: 0, rate: 1, seed: 1, c: { parts } };
}

export function createPose() {
  const edit = new PassingGesture();
  const hip = {};
  let dancer;
  function apply(cit, cue) {
    edit.restore();
    const j = cit?.parts;
    if (!cue || !j?.body || joints.some(key => !j[key])) return;
    if (cue.gesture) {
      gesturePose(edit, null, cit, { kind: cue.gesture, hand: 1, age: cue.age, turn: 0,
        duration: cue.seconds, attack: .22 });
      return;
    }
    if (!dancer || dancer.c.parts.kneeL.position !== j.kneeL.position) dancer = danceTarget(j);
    dancer.style = cue.dance;
    poseGuest(dancer, 0, cue.beat * 2 * Math.PI, .45, 0, 4, 4);
    const target = dancer.c.parts;
    for (const key of joints) {
      const r = target[key].rotation;
      if (r.order !== j[key].rotation.order) r.reorder(j[key].rotation.order);
      for (const axis of axes) edit.set(j[key], axis, r[axis], cue.weight);
    }
    hip.rotation = j.body.position;
    for (const axis of axes) edit.set(hip, axis, target.body.position[axis], cue.weight);
    hip.rotation = null;
  }
  return { apply, restore: () => { edit.restore(); dancer = null; } };
}

export function createMotion(ctx, session, rooms, now) {
  const playerPose = createPose();
  const others = new WeakMap();
  let solo, lastRun, lastCue, offDraw;

  // The rooms module can interpolate the remote walk later in the same tick.
  // Apply its club overlay after that walk but before WebGPU resolves the skin.
  function watchDraw() {
    const scene = ctx.scene, previous = scene.onBeforeRender;
    let active = true;
    function render() {
      previous?.apply(this, arguments);
      if (!active || ctx.signal?.aborted || ctx.graphicsApi !== 'webgpu') return;
      try { peers(); }
      catch (error) {
        active = false;
        console.warn('[clubs] Nepodařilo se zobrazit pohyb hosta.', error);
      }
    }
    scene.onBeforeRender = render;
    return () => {
      active = false;
      if (scene.onBeforeRender === render) scene.onBeforeRender = previous;
    };
  }

  function play(gesture, dance) {
    if (!standing(ctx) || session.booking?.ready || session.booking?.run?.dancing)
      return 'Zastav se pěšky, ukonči jiný pohyb a měj volné ruce.';
    const bpm = ctx.world.clubs?.near?.p?.bpm ?? 116;
    if (gesture ? !gestures.some(([id]) => id === gesture) : !Number.isInteger(dance) || !dances[dance])
      return 'Zvol pohyb.';
    solo = { gesture, dance, bpm, start: now(), seconds: gesture ? 2.4 : 16 * 60 / bpm };
  }

  function cancel() {
    offDraw?.();
    offDraw = null;
    solo = lastCue = lastRun = null;
    playerPose.restore();
  }

  function step() {
    const b = session.booking, run = b?.run;
    if (b?.ready || run?.dancing) {
      solo = null;
      const p = ctx.player;
      if (!standing(ctx) || !atLounge(ctx.world.clubs, lounges[b.venue], p.pos, p.y)) {
        if (b.ready) session.ready();
        if (run?.dancing) session.stopDance();
      }
    }
    lastRun = run;
    lastCue = run && programme(b.club, lounges[b.venue], now() - run.time);
    if (run?.ids.size) offDraw ??= watchDraw();
    else if (offDraw) { offDraw(); offDraw = null; }
    if (solo) {
      const { gesture, dance, start, seconds, bpm } = solo, age = (now() - start) / 1000;
      if (age >= seconds || age < 0 || !standing(ctx)) solo = null;
      else {
        playerPose.apply(ctx.player._cit, { gesture, dance, age, seconds, beat: age * bpm / 60,
          weight: Math.min(1, age * 4, (seconds - age) * 4) });
        return;
      }
    }
    if (run?.dancing && lastCue) playerPose.apply(ctx.player._cit, lastCue);
    else playerPose.restore();
  }

  function peers() {
    const b = session.booking;
    if (!lastCue || b?.run !== lastRun || !lastRun) return;
    for (const id of lastRun.ids) {
      const r = rooms.roomPeer(id);
      if (!r?.cit || !r.state || r.state.veh || r.seated || r.down || r.speed > .35 ||
          r.cit.group?.visible === false || !atLounge(ctx.world.clubs, lounges[b.venue], r, r.y)) continue;
      if (!others.has(r.cit)) others.set(r.cit, createPose());
      others.get(r.cit).apply(r.cit, lastCue);
      r.cit.group?.updateMatrixWorld(true);
    }
  }

  return { play, step, cancel, standing: () => standing(ctx), get active() { return !!(solo || lastRun); } };
}
