import { layers } from './clothes.js';
import { fabric } from './fabric.js';
import { makeScarf } from './winterwear.js';
import { jointsOf, fallingPose } from './fall-pose.js';
import { climate } from '../climate.js';
import { winterWear } from './winterwear.js';
import { styleHair } from './hair.js';
import { trimHG } from './hg-hair.js';
// ---- human.js: a downloaded person behind the citizen's interface ----------
//
// makeHuman() returns exactly what js/citizen.js makeCitizen() returns (group,
// walk, sitPose, standPose, ragdollPose, the combat four, parts, dispose), so
// the player, the pedestrians, the police and the campaign do not know which
// kind of body they hold. What differs is inside:
//
//   * The seventeen joints the game's moves are written for still exist, as an
//     invisible DRIVER (js/bodyjoints.js). The walk solver and every fixed pose
//     write onto them as before.
//   * The surface is a modelled human on its own skeleton, kept as flat arrays
//     (js/characters/skinpose.js). Each frame the body is on screen its pose is
//     RESOLVED: a recorded clip where the game has one (walking, standing,
//     sitting on a bench), the driver's pose carried across by
//     js/characters/retarget.js where it does not (a car door, a vault, an
//     arrest), and joint by joint in between. A joint the game moved away from
//     the plain base it last asked for belongs to the game: a little movement
//     is added on top of the clip, a large one replaces it.
//   * Past FAR_OUT metres the skinned mesh gives way to a baked one
//     (js/characters/farbody.js) and nothing here runs but a phase counter.
//
// Resolving happens in onBeforeRender, so a person behind the camera costs
// nothing. The sun's shadow pass of a frame therefore sees the pose of the
// frame before: one sixtieth of a second, on a shadow.

import * as THREE from 'three';
import { bodyDims } from '../bodyshape.js';
import { buildJoints } from '../bodyjoints.js';
import { makeGait } from '../gait.js';
import { makePoses } from '../poses.js';
import { addBlob, removeBlob, blobsIn } from '../groundblob.js';
import { FAR_OUT, FAR_IN, trackBody, untrackBody } from '../peopleshadows.js';
import { holdFor } from '../pedprops.js';
import { SLOT, SLOT_COUNT } from './skeletonmap.js';
import { deltasFromJoints } from './retarget.js';
import { figureMatrices, skinMatrices, skinMatricesMapped } from './skinpose.js';
import { advanceCycle, walkStyle } from './walk-cycle.js';
import { walkerPosture, walkDetail } from './walker-posture.js';
import { motionSet, retainHi, releaseHi, partGeometry, roleClip } from './avatars.js';
import { makeFarBody, farRow, writeWalkRows } from './farbody.js';
import { makeResolver } from './resolve.js';
import { addHandProp } from './props.js';
import { JAW_OPEN, setMouth, startTalk, mouthLevel } from './mouth.js';
import { makeFist, applyFist } from './fist.js';
import { makePlant, plant, stepDown } from './footplant.js';
import { hgDetail } from './hg-motion.js';
import { CROWD_MIN, crowdSurface } from './crowd-lod.js';
import { streetClothes } from './street-clothes.js';
import { streetCollar } from './street-collar.js';
import { ACT_LINGER } from './actlayer.js';

import { crowdMaterial } from '../liege/crowd.js';
const EMPTY_LAYERS = Object.freeze({});
const TAU = Math.PI * 2;
const _jq = new THREE.Quaternion(), _ja = new THREE.Quaternion(), _jv = new THREE.Vector3();
let _dummy = null;      // bones and inverses three's Skeleton wants to hold; never read

function skeletonFor(av) {
  if (!_dummy || _dummy.bones.length < av.rig.n) {
    const bones = [], inv = [];
    for (let i = 0; i < Math.max(96, av.rig.n); i++) { bones.push(new THREE.Bone()); inv.push(new THREE.Matrix4()); }
    _dummy = { bones, inv };
  }
  const sk = new THREE.Skeleton(_dummy.bones.slice(0, av.rig.n), _dummy.inv.slice(0, av.rig.n));
  sk.update = () => {};           // the matrices are written by resolve(), below
  return sk;
}

/**
 * av     an avatar (js/characters/avatars.js)
 * look   what makeCitizen takes: { archetype, uid, role, prop, propTint, height }
 * opts   { near: true } keeps the skinned mesh at any distance (the player,
 *        campaign people: their joints are posed by hand from far away too)
 *        { calm: true } stands without fidgets (a portrait in the creator)
 *        { head: avatar } wears another person's head (and hair) on this
 *        body: the character creator's choice. Such a body is always near.
 */
export function makeHuman(av, look = {}, { near = false, seed = Math.random(), unit = 1.4, head = null, calm = false, sharp: wantSharp = true } = {}) {
  motionSet(av);
  const H = look.height ?? av.height;
  const s = H / av.height;                       // this body against the modelled one
  // ---- the driver: the game's joints, sized off this skeleton ----
  const d = av.rig.dims;
  const D = bodyDims(av.sex === 'f' ? 'f30' : 'm30', H);
  D.s = { ...D.s, stoop: 0, hunch: 0, headUp: 0, crouch: 0 };
  Object.assign(D, { hipY: d.hipY * s, hipX: d.hipX * s, thigh: d.thigh * s, shin: d.shin * s, ankleY: d.ankleY * s,
    spineY: d.spineY * s, shoulderY: d.shoulderY * s, shoulderX: d.shoulderX * s, upper: d.upper * s, fore: d.fore * s,
    shoulderTopY: (d.neckY || d.shoulderY) * s });
  D.kneeY = D.hipY - D.thigh; D.elbowY = D.shoulderY - D.upper; D.wristY = D.elbowY - D.fore;
  const group = new THREE.Group(), body = new THREE.Group();
  group.add(body);
  body.visible = false;                           // joints only: nothing to draw, nothing to traverse
  const { J, collarL, collarR } = buildJoints(D, group, body);
  collarL.rotation.z = -0.06; collarR.rotation.z = 0.06;
  const prop = look.prop ?? null, hold = holdFor(prop, false);
  const gait = makeGait(J, D, { unit, seed, cane: false, carry: null, hold });
  const P = makePoses(J, { stoop: 0, hunch: 0, headUp: 0, reset: gait.reset });

  // ---- the surface ----
  const n = av.rig.n;
  // somebody else's head: this body without its own, and theirs on its bones
  const hg = head && head !== av ? partGeometry(head, 'head') : null, bg = hg ? partGeometry(av, 'body') : null;
  const mixed = !!(hg && bg);
  if (mixed) near = true;
  const complexion = look.crowd && av.hiUrl ? look.skin : null;
  const mesh = new THREE.SkinnedMesh(mixed ? bg : av.geometry,
    crowdMaterial(av.material,av.meta?.skin,complexion));
  const clothes=look.worn ? layers(look.worn) : EMPTY_LAYERS;
  const tailored=look.worn && fabric(av,clothes);
  if (tailored) mesh.material=tailored;
  mesh.streetClothes = streetClothes(av, look);
  const skeleton = skeletonFor(av);
  mesh.bindMode = 'detached';
  mesh.bind(skeleton, new THREE.Matrix4());
  const collar = streetCollar(av, mesh.streetClothes, skeleton);
  if (collar) mesh.add(collar);
  const coldOutfit=mesh.streetClothes?.winter;
  let wrap=null;
  mesh.scale.setScalar(s);
  mesh.castShadow = true;
  mesh.renderOrder = 1;
  mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, d.hipY, 0), 1.35 * av.height / 1.78);
  mesh.userData.far = false; mesh.userData.force = null; mesh.userData.shNear = true;
  group.add(mesh);
  trackBody(mesh);
  const shade = addBlob(group, mesh);
  // hands and head as the game knows them: a pistol, a lead, a phone hang here
  const socket = () => { const o = new THREE.Object3D(); o.matrixAutoUpdate = false; group.add(o); return o; };
  const handL = socket(), handR = socket();
  const carried = addHandProp(handR, prop, look.propTint, H / 1.78);
  const headS = socket();                        // what is worn on the head follows the drawn skull (js/heist-mask.js)

  const automatic = look.uid == null && !calm && !look.indoors && look.role !== 'police';
  const winter = clothes.hat || (automatic && (!coldOutfit || coldOutfit.hat)) ? winterWear(H,seed,clothes.hat?.color) : null;
  const scarf = clothes.scarf && makeScarf(av,skeleton,clothes,s);
  if (scarf) group.add(scarf);
  if (winter) headS.add(winter);
  let headMesh = null, headSk = null, headMap = null;
  if (mixed) {
    headSk = skeletonFor(head);
    headMesh = new THREE.SkinnedMesh(hg, head.material);
    headMesh.bindMode = 'detached';
    headMesh.bind(headSk, new THREE.Matrix4());
    headMesh.scale.setScalar(s);
    headMesh.castShadow = true; headMesh.renderOrder = 1;
    headMesh.boundingSphere = mesh.boundingSphere;
    group.add(headMesh);
    // their bones by name on ours (one family: the names are the same)
    headMap = head.rig.names.map((nm) => av.rig.names.indexOf(nm));
    if (wantSharp) retainHi(head);
  }

  const wearer = headMesh ?? mesh, original = wearer.geometry;
  let uncovered = original, hair = null, fitting = false, cut = null;
  function haircut(next, preview = false) {
    fitting = preview;
    if ((next || null) !== cut) {
      hair?.removeFromParent();
      cut = next || null;
      // The visible Ultra mesh may have a subdivided index buffer. The
      // salon always carves its foundation out of the original avatar.
      hair = cut && styleHair(mixed ? head : av, wearer, cut, original.drawRange.start);
      if (hair) group.add(hair);
      if (av.meta?.hg) {
        // Leave the active LOD available for motion and face morphs.
        wearer.hgCut = hair ? trimHG : null;
      } else {
        uncovered = hair?.userData.base ?? original;
        wearer.geometry = uncovered;
      }
    }
    if (winter && fitting) {
      winter.visible = false;
      wearer.geometry = uncovered;
    }
    if (hair) hair.visible = !winter?.visible && !st.far;
  }
  const capped = winter && partGeometry(mixed ? head : av, mixed ? 'cappedHead' : 'capped');
  const walkSeed = look.seed ?? (seed * 0x100000000);
  const posture = calm ? null : walkerPosture(av, look, walkSeed);
  // Players share the HG shoe correction, without adopting a pedestrian's
  // stance or stride. Scripted passengers can also have a uid.
  const playerFeet = !calm && look.uid != null && !look.archetype && !look.role && av.walkFeet
    ? { rig: av.rig, feet: av.walkFeet } : null;
  const st = { calm, kind: 'idle', posture, phase: posture?.start ?? seed, lastT: NaN, v: 0, sitK: 1, moveK: 0, far: false, frame: -1, t: 0, seed: (seed * 1e6) | 0,
    gait: {}, poseV: 0, playerFeet,
    style: look.uid == null && look.archetype && !look.role ? walkStyle(walkSeed, look.archetype, posture) : 0,
    act: null, actOn: false, fistW: 0, fistAt: 0 };
  // a one-off recording by role, looked up once per role for this body
  const acts = new Map();
  const actClip = (role) => { if (!acts.has(role)) acts.set(role, roleClip(av, role)); return acts.get(role); };
  const R = makeResolver(av, J, st, hold);
  const fig = new Float32Array(n * 16);
  let farB = null;

  let lastNow = 0, fall = null;
  let feet;
  const resolve = (frame, scene, camera, seated) => {
    if (st.frame === frame) return;
    st.frame = frame;
    if (coldOutfit) {
      if (climate.bare && !wrap && !st.far) {
        wrap=streetCollar(av,coldOutfit,skeleton,true);
        mesh.add(wrap);
      }
      if (wrap) wrap.visible=climate.bare;
      if (collar) collar.visible=!climate.bare && !mesh.streetClothes.activewear;
    }
    if (av.selectDetail && wantSharp && !st.far && camera) {
      const distance2 = dist2(mesh, camera);
      claim(near || distance2 < (sharp ? 20*20 : 16*16));
      const detail = mesh.hgDensity >= CROWD_MIN && !fall && !seated
        ? crowdSurface(av, uncovered, Math.min(distance2,mesh.hgRange2 ?? distance2), camera, mesh.hgDensity)
        : av.selectDetail(distance2, uncovered);
      if (detail !== uncovered) mesh.geometry = uncovered = detail;
    } else if (av.selectStreet && !st.far && camera) {
      const street = av.selectStreet(dist2(mesh,camera));
      if (street !== uncovered) mesh.geometry = uncovered = street;
    }
    if (fall) return;
    const hip = R.resolve(s);
    // the jaw, over whatever the body is doing: open as far as the voice is loud
    if (av.jaw >= 0) {
      const now = performance.now() * 0.001, dt = Math.min(0.1, Math.max(0, now - lastNow));
      lastNow = now;
      const open = mouthLevel(st, now, dt);
      if (open > 0) {
        _jq.fromArray(R.cur, av.jaw * 4).multiply(_ja.setFromAxisAngle(_jv.fromArray(av.jawAxis), -JAW_OPEN * open));
        _jq.toArray(R.cur, av.jaw * 4);
      }
    }
    // the fingers close over whatever pose that was (a punch, a guard)
    const grip = seated ?? st.phoneGrip;
    if (grip) applyFist(grip.fingers, R.cur, grip.curl);
    else if (st.fistW > 0 && performance.now() * 0.001 - st.fistAt < ACT_LINGER) applyFist(av.fist ??= makeFist(av.rig), R.cur, st.fistW);
    figureMatrices(av.rig, R.cur, hip, av.root, fig);
    grip?.fit(fig);
    upload();

    // Leave the driver, physics, hit tests and network pose untouched. The
    // game exposes the active scene and world even outside developer mode.
    const host = globalThis.__atc;
    if (!scene || host?.scene !== scene || !host.world?.interiors?.models || calm || st.far) return;
    const player = host.player, self = player?.mesh === group;
    const radius = host.settings?.preset === 'low' ? 7 : 12;
    const d2 = dist2(mesh,camera);
    if (self && player.exiting?.door && player.exiting.stepProgress > .15) {
      stepDown(feet ??= makePlant(av), av, mesh, fig, skeleton.boneMatrices, host.world, player.exiting);
      return;
    }
    const resting = !self && st.kind==='sit' && st.bench && d2 < radius*radius;
    // An upper-body street gesture leaves the gait and its foot locks intact.
    // The street probe sees the tarmac below a bus. During a crossing the
    // step animation owns foot height, then the moving deck carries the feet.
    const onDeck = self ? player.transitRide : group.userData.transitDeck;
    const canPlant = !onDeck && d2 < radius*radius && st.poseV < 3.9 &&
      (R.canFar() || (!st.actOn && !st.airWeight && host.peds?.reactions?.upper.has(st))) &&
      (R.key === 'idle' || R.key === 'move' || R.key === 'talk') &&
      (!self || (player.grounded && !player.jumped && !(player.landT >= 0) && !player.bike &&
        !player.inCar && !player.exiting && !player.boarding && !player.ragdoll && !player.doorAnim?.pull &&
        !player.vault && !player.aimLock && player.held == null && !host.waterPlay?.active && !player.swimming));
    if (canPlant || resting) {
      const w = Math.min(1,(radius-Math.sqrt(d2))/2, resting ? 1 : (3.9-st.poseV)/.9);
      const lift = plant(feet ??= makePlant(av),av,mesh,fig,skeleton.boneMatrices,headSk,st,host.world,w);
      // Visual attachments follow the torso. upload() starts fresh every pose.
      handL.matrix.elements[13] += lift*s;
      handR.matrix.elements[13] += lift*s;
      headS.matrix.elements[13] += lift*s;
    } else if (feet) feet.at = -1;
  };
  const upload = () => {
    skinMatrices(fig, av.inv, n, skeleton.boneMatrices);
    if (skeleton.boneTexture) skeleton.boneTexture.needsUpdate = true;
    if (headSk) {
      skinMatricesMapped(fig, head.inv, head.rig.n, headMap, headSk.boneMatrices);
      if (headSk.boneTexture) headSk.boneTexture.needsUpdate = true;
    }
    R.socket(fig, SLOT.handL, s, handL); R.socket(fig, SLOT.handR, s, handR);
    R.socket(fig, SLOT.head, s, headS);
    if (winter) {
      winter.visible = !fitting && !st.far && (!!clothes.hat || (climate.bare && st.kind !== 'sit'));
      wearer.geometry = winter.visible && capped ? capped : uncovered;
      if (hair) hair.visible = !winter.visible && !st.far;
    }
  };

  // this body's claim on the person's sharp texture, held while it is drawn near
  let sharp = false;
  const claim = (on) => { if (!wantSharp || on === sharp) return; sharp = on; if (on) retainHi(av); else releaseHi(av); };
  const setFar = (far) => {
    if (far === st.far) return;
    st.far = far;
    claim(!far && (!av.selectDetail || near));
    if (far && av.selectDetail) {
      mesh.geometry = uncovered = original;
      mesh.hgMotion = null;
    }
    if (far && !farB) {
      farB = makeFarBody(av);
      farB.mesh.streetClothes = mesh.streetClothes;
      farB.mesh.material = crowdMaterial(farB.mesh.material,av.meta?.skin,complexion,true);
      farB.mesh.scale.setScalar(s);
      farB.mesh.onBeforeRender = farBefore;
      group.add(farB.mesh);
    }
    mesh.visible = !far;
    if (hair) hair.visible = !far && !winter?.visible;
    if (winter && far) winter.visible = false;
    if (carried) carried.visible = !far;       // nobody sees a phone at sixty metres
    if (farB) farB.mesh.visible = far;
    mesh.userData.far = far;
    if (far) mesh.castShadow = false;
    else R.cut();                                // no cross-fade out of a pose nobody was computing
  };
  const dist2 = (o, camera) => {
    const e = o.matrixWorld.elements, c = camera.matrixWorld.elements;
    const dx = e[12] - c[12], dy = e[13] - c[13], dz = e[14] - c[14];
    return dx * dx + dy * dy + dz * dz;
  };
  const wantFar = (o, camera) => {
    if (fall) return false;
    const f = mesh.userData.force;
    if (f != null) return f;
    if (near || !R.canFar()) return false;
    const lim = st.far ? FAR_IN : FAR_OUT;
    return dist2(o, camera) > lim * lim;
  };
  if (av.meta?.hg && !mixed) {
    // The local player, network players and named actors stay independent
    // of spectator budgets. A dance floor opts in its own posed guests.
    if (!near && (!look.role || look.role==='adult')) mesh.hgAudience = 0;
    if (av.selectDetail) mesh.hgDetail = camera => fall ? null : hgDetail(mesh, av, st, dist2(mesh,camera), climate.wind);
  }
  mesh.onBeforeRender = function (renderer, scene, camera) {
    if (tailored) tailored.map=av.material.map;
    if (scene.isScene) blobsIn(scene);
    resolve(renderer.info.render.frame, scene, camera);
    if (wantFar(this, camera)) {
      setFar(true);
      farB.mesh.updateMatrixWorld(true);
    }
    // The scene traversal already visited the group's transforms. Refresh
    // the occupied sockets now, including remote rifles and headwear.
    else {
      if (handL.children.length) handL.updateMatrixWorld();
      if (handR.children.length) handR.updateMatrixWorld();
      if (headS.children.length) headS.updateMatrixWorld();
    }
  };
  function farBefore(renderer, scene, camera) {
    if (scene.isScene) blobsIn(scene);
    if (!wantFar(this, camera)) {
      setFar(false);
      // The hidden skin preceded this batch in the traversal. Supply it
      // immediately so the change of detail cannot cost a frame.
      mesh.updateMatrixWorld(true);
      return mesh;
    }
    if (st.gait.a && (st.kind === 'move' || (st.kind === 'idle' && st.steering?.idle < 1))) {
      writeWalkRows(av, st, farB.mesh.instanceColor, 0, walkDetail(dist2(this, camera), FAR_OUT));
      farB.mesh.instanceColor.needsUpdate = true;
      farB.mesh.userData.row = -1;
    } else farB.setRow(poseRow());
  }
  function poseRow(attribute, index) {
    if (attribute && st.kind === 'move' && st.gait.a) {
      writeWalkRows(av, st, attribute, index);
      return;
    }
    const now = performance.now() * 0.001;
    let clip = null, t = 0;
    if (st.kind === 'move') {
      const pick = st.gait.a;
      if (pick) { clip = pick.clip; t = st.phase * clip.dur; }
    } else if (st.kind === 'sit') { clip = R.sitClip(); t = now + st.seed; } else { clip = av.idles[0] ?? null; t = now + st.seed; }
    const row = clip ? farRow(av, clip, t) : 0;
    if (attribute) attribute.setXYZ(index, row, 0, 0);
    return row;
  }

  // Use the last displayed pose. Far bodies have only advanced the gait clock.
  function joints() {
    if (!fall && (st.frame < 0 || st.far)) resolve(st.frame + 1);
    mesh.updateWorldMatrix(true, false);
    return jointsOf(av.rig, fig, mesh.matrixWorld);
  }
  function beginFall(blow, world, floor, velocity) {
    const points = joints();
    setFar(false);
    const solver = fallingPose(av.rig, fig, mesh, group, points, blow, world, floor, velocity);
    if (!solver) return null;
    fall = solver;
    st.v = st.moveK = 0;
    mesh.boundingSphere.center.y = .55;
    mesh.boundingSphere.radius = 2.1;
    return dt => {
      const done = solver(dt);
      upload();
      if (done) fall = true; // hold skin matrices, release solver and contacts
      return done;
    };
  }
  function releaseFall() {
    if (!fall) return;
    fall = null;
    st.frame = -1;
    mesh.boundingSphere.center.y = d.hipY;
    mesh.boundingSphere.radius = 1.35 * av.height / 1.78;
    R.cut();
  }

  // ---- what the owner calls ----
  // walkT is the owner's stride phase (1.6 radians a metre); the clip's own
  // cycle advances with the DISTANCE that phase covered, over the stride the
  // recorded gait takes at this speed.
  const walk = (walkT, speedK, runK = 0, mps, backwards = false, sample) => {
    const scale = group.scale.x || 1;
    let v = (mps != null ? mps : speedK * unit) / scale;
    if (!(v > 0)) v = 0;
    advanceCycle(st, av.gaits, walkT, v, s, scale, runK, backwards, sample);
    // A tick can straddle a reversal with virtually zero net travel.
    // Keep the loaded foot and clip until the owner actually stops.
    const moving = (sample ? st.poseV : v) > 0.12 && speedK > 0.01;
    if (!st.far) { gait.walk(walkT, speedK, runK, sample?.speed ?? mps); P.stamp(); st.moveK = gait.state.move; } else st.moveK = moving ? 1 : 0;
    R.base(moving || st.moveK > 0.5 ? 'move' : 'idle');
  };
  const standPose = () => { P.standPose(); if (hold) { gait.hold(); P.stamp(); } st.lastT = NaN; st.poseV = 0; R.base('idle'); };
  const sitPose = (kk = 1, car = 1, steady = false, bench = null) => {
    P.sitPose(kk, car);
    st.bench = bench;
    if (bench && !hold) {
      // Bring the wrists down to the knees. Open the elbows a little
      // on the way down and back up to leave the legs room to fold.
      const brace=.29*Math.sin(Math.PI*kk);
      const angle=(bench.hem ? .88 : .76)*kk+brace;
      const side=.035*(st.seed&1 ? 1 : -1)*kk;
      J.elbowL.rotation.x=angle+side;
      J.elbowR.rotation.x=angle-side;
      J.armL.rotation.z+=.065*kk;
      J.armR.rotation.z-=.065*kk;
      P.stamp();
    }
    if (prop === 'phone' && hold && car < 0.5) { gait.hold(); P.stamp(); }
    st.sitK = kk; st.lastT = NaN;
    // a car seat is the game's own pose (the wheel, the pedals); a bench has a recording
    R.base(steady || car >= 0.5 ? 'proc' : 'sit');
  };
  const ragdollPose = () => { P.ragdollPose(); st.lastT = NaN; R.base('proc'); };
  standPose();
  if (look.cut) haircut(look.cut);
  // A body begins FAR unless it is one that never is: most people are born out
  // of sight, and a far body asks for no sharp texture and no pose. The first
  // frame it is drawn within reach it turns near, as any far body does.
  if (near) claim(true); else setFar(true);

  const dispose = () => {
    group.parent?.remove(group);
    untrackBody(mesh);
    removeBlob(shade);
    claim(false);
    if (headSk) { headSk.dispose(); if (wantSharp) releaseHi(head); }
    if (tailored) tailored.dispose();
    if (scarf) scarf.geometry.dispose();
    if (collar) collar.geometry.dispose();
    if (wrap) wrap.geometry.dispose();
    skeleton.dispose();
    farB?.dispose();
    body.clear(); group.clear();
  };
  const m = av.meta ?? {};
  const kHead = av.height / 1.78;
  return {
    group, walk, sitPose, ragdollPose, standPose, dispose, joints, beginFall, releaseFall,
    // Keep advancing the recorded stride underneath a full-body jump.
    airPose(weight) { P.standPose(); st.airWeight = weight; },
    haircut, get cut() { return cut; }, get fittingHair() { return fitting; },
    punchPose: P.punchPose, aimPose: P.aimPose, handsPose: P.handsPose,
    // Own both legs even when a knee passes through the idle clip's angle.
    kickPose(t, foot, move) { P.kickPose(t, foot, move); R.base('proc'); },
    look: { jacket: look.jacket ?? m.top ?? 0x4a5560, pants: look.pants ?? m.bottom ?? 0x2f3540, skin: complexion ?? m.skin ?? 0xd9a066, hair: m.hair ?? 0x3a2a1a },
    outfit: { arch: look.archetype ?? null, role: look.role ?? null, prop, propTint: look.propTint ?? null, avatar: av.id, fem: av.sex === 'f' },
    prop, hold, arch: { key: look.archetype ?? (av.sex === 'f' ? 'f30' : 'm30'), sex: av.sex, h: H },
    clothes, worn:look.worn ?? 0, headTop: H, avatar: av, headAvatar: head && head !== av ? head : av, human: true,
    // where the eyes and the lips are, in the head joint's own frame: the
    // campaign aims a camera at them (js/prologue-actor.js). The face itself
    // is the model's texture; nothing is drawn from these.
    eye: { x: 0.031 * s * kHead, y: (av.height - 0.118 * kHead) * s - J.head.position.y - J.chest.position.y - J.torso.position.y,
      z: -0.088 * s * kHead, lipY: (av.height - 0.185 * kHead) * s - J.head.position.y - J.chest.position.y - J.torso.position.y,
      surface: () => -0.088 * s * kHead },
    setLod(v) { mesh.userData.force = v === 'far' ? true : v === 'near' ? false : null; if (v) setFar(v === 'far'); },
    /** How open the mouth is, 0..1, for the next fifth of a second (the campaign calls it every frame). */
    mouth(level) { setMouth(st, level, performance.now() * 0.001); },
    /** Says something for this many seconds: the jaw works, and a body standing still gestures. */
    talk(seconds) { startTalk(st, seconds, performance.now() * 0.001); },
    /**
     * Lay a one-off recording over this body for the next frame drawn: the
     * clip of `role` (js/characters/avatars.js roles: fightJab, hitHead,
     * fallDown...) at `t` seconds, `w` of it (0..1), over the 'upper' body or
     * the 'full' one. Call it every step it should show; it lets go a quarter
     * second after the last call, unless `hold` keeps it (a body laid out
     * where it fell). `mask` may also be a number: the legs' share, 0..1.
     * Returns the clip's length in seconds, or 0 when this body has no such
     * recording (nothing is drawn then).
     */
    act(role, t, w = 1, mask = 'upper', fade = 0.08, hold = false) {
      const c = actClip(role);
      if (!c) return 0;
      const a = st.act ??= { clip: null, t: 0, w: 0, mask: 'upper', at: 0, fade: 0.08, hold: false };
      a.clip = c; a.t = t; a.w = w; a.mask = mask; a.fade = fade; a.hold = !!hold; a.at = performance.now() * 0.001;
      return c.dur;
    },
    /** Let go of the one-off recording at once (a body thrown by a car). */
    actStop() { if (st.act) { st.act.w = 0; st.act.hold = false; } st.fistW = 0; },
    /** The length of a role's recording on this body, in seconds (0: none). */
    actDur(role) { return actClip(role)?.dur ?? 0; },
    /** The travel a role's recording makes, figure metres { x, z } (+z backwards), or null. */
    actTravel(role) { const c = actClip(role); return c ? { x: c.tx ?? 0, z: c.tz ?? 0 } : null; },
    /** Close the hands, 0 open .. 1 a fist, for the next quarter second. */
    fist(w) { st.fistW = w; st.fistAt = performance.now() * 0.001; },
    /** What the body is playing right now: 'idle', 'move', 'sit', 'talk', a fidget's name, or 'proc'. */
    get clipKey() { return R.key; },
    /** Resolve now (tests, a still frame taken outside the render loop). */
    pose(frame = st.frame + 1, seated) { resolve(frame, null, null, seated); return R.cur; },
    state: st, gaitState: av.gaits.length ? st : gait.state, tris: av.tris, poseRow,
    parts: { body, torso: J.torso, chest: J.chest, head: J.head, pelvis: J.pelvis, cluster: mesh,
      armL: J.armL, armR: J.armR, legL: J.legL, legR: J.legR, elbowL: J.elbowL, elbowR: J.elbowR,
      kneeL: J.kneeL, kneeR: J.kneeR, footL: J.footL, footR: J.footR, handL, handR, headS },
  };
}

export { SLOT_COUNT, TAU };
