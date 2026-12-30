// ---- resolve.js: clip or game, joint by joint -----------------------------------
//
// One person's pose for this frame. js/characters/human.js owns the body; this
// file owns the decision described at the top of that one:
//
//   1. What the body is basically doing (standing, moving, sitting on a bench)
//      picks a recorded pose: two gaits blended by speed, an idle or a fidget,
//      a seated loop. No recording for it (a car seat, a ragdoll): no clip.
//   2. The game's joints are read. Where they still hold the base the owner
//      last asked for, the clip stands. Where something moved them since (a
//      hand out to a door, a vault, a pistol raised, the campaign's own
//      keyframes), that joint takes the game's angle: added on top of the clip
//      while the difference is small, replacing it once it is large.
//   3. A one-off recording the owner asked for this step (a punch, a flinch,
//      a fall: js/characters/actlayer.js) is laid over the upper body or the
//      whole of it.
//   4. A change of clip cross-fades from the pose that was showing.
//
// All quaternions are flat x, y, z, w; slots are js/characters/skeletonmap.js.

import * as THREE from 'three';
import { SLOT, SLOT_COUNT } from './skeletonmap.js';
import { deltasFromJoints, deltasOf, solve, worldOf } from './retarget.js';
import { sampleClip, mixLocals } from './clipbank.js';
import { sampleWalk, turnClip } from './walker-posture.js';
import { idleAt } from './animset.js';
import { roleClip } from './avatars.js';
import { talking } from './mouth.js';
import { upperMask, mixWorld, ACT_LINGER } from './actlayer.js';

// standing: a fidget may start in about four windows of ten; a recorded one runs up to twelve seconds
const IDLE = { period: 24, chance: 0.4 };
const NONE = [];
const OWN_FULL = 0.35;        // radians off the base at which a joint is wholly the game's
const LEGS = [SLOT.hips, SLOT.upperLegL, SLOT.upperLegR, SLOT.lowerLegL, SLOT.lowerLegR];
const ARM = { L: [SLOT.upperArmL, SLOT.lowerArmL, SLOT.handL], R: [SLOT.upperArmR, SLOT.lowerArmR, SLOT.handR] };
const PALM_DOWN = [];
for (const side of [-1,1]) PALM_DOWN[side<0 ? SLOT.handL : SLOT.handR] =
  new THREE.Quaternion().setFromEuler(new THREE.Euler(.32,side*1.24,0));
const smooth = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const _ia = {};
const _a = new THREE.Quaternion(), _b = new THREE.Quaternion(), _c = new THREE.Quaternion();
const _m = new THREE.Matrix4(), _v = new THREE.Vector3(), _s = new THREE.Vector3(), _one = new THREE.Vector3(1, 1, 1);
const _hA = [0, 0, 0], _hB = [0, 0, 0];
const SCR = new Map();
function scratch(n) {
  let s = SCR.get(n);
  if (!s) SCR.set(n, s = { A: new Float32Array(n * 4), B: new Float32Array(n * 4), W: new Float32Array(n * 4), out: new Float32Array(n * 4) });
  return s;
}
const D = new Float32Array(SLOT_COUNT * 4), CD = new Float32Array(SLOT_COUNT * 4), F = new Float32Array(SLOT_COUNT * 4);
const has = new Uint8Array(SLOT_COUNT), own = new Float32Array(SLOT_COUNT);

/**
 * av: the avatar. J: the game's joints. st: the body's state (human.js):
 * kind, phase, v, sitK, seed, far. hold: { L, R } hands with a job.
 */
export function makeResolver(av, J, st, hold) {
  const rig = av.rig, n = rig.n;
  const cur = new Float32Array(n * 4), prev = new Float32Array(n * 4);
  cur.set(rig.restQ);
  const base = new Float32Array(SLOT_COUNT * 4);     // the joints as the last base call left them
  const force = new Float32Array(SLOT_COUNT);        // a hand with a job is the game's all the time
  for (const sd of ['L', 'R']) if (hold?.[sd]) for (const s of ARM[sd]) force[s] = 1;
  const baseBody = [0, 0, 0], hip = [0, 0, 0], prevHip = [0, 0, 0], lastHip = [0, 0, 0];
  let key = null, fade = 1, fadeDur = 0.25, lastNow = 0, moved = false, sit;

  const sitClip = () => (sit === undefined ? (sit = roleClip(av, 'sit')) : sit);

  /** The owner asked for a plain base: remember the joints as they stand. */
  const setBase = (kind) => {
    st.kind = kind;
    st.airWeight = 0;
    if (st.far) return;
    deltasFromJoints(J, base, has);
    baseBody[0] = J.body.position.x; baseBody[1] = J.body.position.y; baseBody[2] = J.body.position.z;
  };

  // the recorded pose for what the body is doing, into S.A / _hA; returns its key or null
  const clipPose = (S, now) => {
    const k = st.kind;
    if (k === 'move' && av.gaits.length) {
      sampleWalk(st, S, _hA, _hB);
      return 'move';
    }
    if (k === 'sit') {
      const c = sitClip();
      if (c) {
        sampleClip(c, now + st.seed % 97, S.A, _hA);
        if (st.sitK < 1 && av.idles[0]) {
          sampleClip(av.idles[0], now, S.B, _hB);
          mixLocals(S.A, S.B, S.A, smooth(st.sitK), n * 4);
          for (let c2 = 0; c2 < 3; c2++) _hA[c2] = _hB[c2] + (_hA[c2] - _hB[c2]) * smooth(st.sitK);
        }
        return 'sit';
      }
    }
    if (k === 'idle' || k === 'move') {
      // somebody standing and speaking talks with their hands: a recorded gesture loop
      if (!st.calm && talking(st, now) && av.talks?.length) {
        const c = av.talks[st.seed % av.talks.length];
        sampleClip(c, now + (st.seed % 13), S.A, _hA);
        return 'talk';
      }
      const r = idleAt(st.seed, now, av.idles, st.calm ? NONE : av.fidgets, IDLE, _ia);
      if (r.clip) { sampleClip(r.clip, r.t, S.A, _hA); return r.fidget ? r.clip.name : 'idle'; }
    }
    return null;
  };

  /** This frame's pose into `cur`; returns the hips' offset in the avatar's own metres. */
  const resolve = (s) => {
    const now = performance.now() * 0.001;
    let dt = now - lastNow; lastNow = now;
    if (!(dt > 0)) dt = 0; else if (dt > 0.1) dt = 0.1;
    const S = scratch(n);
    const ck = clipPose(S, now);
    if (ck && st.steering && (st.kind === 'idle' || (st.kind === 'move' && !st.posture)))
      turnClip(rig, S, st.steering);
    const bp = J.body.position;
    deltasFromJoints(J, D, has);
    let out = S.out;
    moved = false;
    if (!ck) {
      solve(rig, D, has, out);
      hip[0] = bp.x / s; hip[1] = bp.y / s; hip[2] = bp.z / s;
      moved = true;
    } else if (st.airWeight > 0) {
      // Blend once for the whole skeleton. A knee crossing its walk angle
      // mid-flight must not briefly hand the shin back to the running clip.
      const w = st.airWeight;
      solve(rig, D, has, out);
      if (w < 1) mixLocals(out, S.A, out, w, n * 4);
      hip[0] = _hA[0] + (bp.x / s - _hA[0]) * w;
      hip[1] = _hA[1] + (bp.y / s - _hA[1]) * w;
      hip[2] = _hA[2] + (bp.z / s - _hA[2]) * w;
      moved = true;
    } else {
      let any = false;
      // Retain the recorded torso and head motion. Use the chair pose for
      // the lap and legs so the hands and knees fit the same rested thighs.
      const bench = st.kind==='sit' && st.bench ? smooth(st.sitK) : 0;
      for (let i = 0; i < SLOT_COUNT; i++) {
        own[i] = 0;
        if (!has[i]) continue;
        const o = i * 4;
        let d = D[o] * base[o] + D[o + 1] * base[o + 1] + D[o + 2] * base[o + 2] + D[o + 3] * base[o + 3];
        if (d < 0) d = -d;
        const ang = d >= 1 ? 0 : 2 * Math.acos(d);
        const w = ang > 1e-3 ? smooth(ang / OWN_FULL) : 0;
        if (w > 0) moved = true;
        own[i] = w > force[i] ? w : force[i];
        if (bench && (i===SLOT.hips || i>=SLOT.upperArmL)) {
          const arm=i<SLOT.upperLegL && i!==SLOT.hips;
          own[i]=Math.max(own[i],arm ? smooth(st.sitK*1.9) : bench);
        }
        if (own[i] > 0) any = true;
      }
      const dx = bp.x - baseBody[0], dy = bp.y - baseBody[1], dz = bp.z - baseBody[2];
      if (dx * dx + dy * dy + dz * dz > 1e-8) { any = true; moved = true; }
      if (!any) {
        out = S.A;
        hip[0] = _hA[0]; hip[1] = _hA[1]; hip[2] = _hA[2];
      } else {
        worldOf(rig, S.A, S.W);
        deltasOf(rig, S.W, CD);
        for (let i = 0; i < SLOT_COUNT; i++) {
          if (!has[i]) continue;
          const o = i * 4;
          if (!(own[i] > 0)) { F[o] = CD[o]; F[o + 1] = CD[o + 1]; F[o + 2] = CD[o + 2]; F[o + 3] = CD[o + 3]; continue; }
          // what the game added since its base, laid over the clip…
          _a.fromArray(D, o); _b.fromArray(base, o).conjugate(); _c.fromArray(CD, o);
          _b.premultiply(_a).multiply(_c);
          if (bench && PALM_DOWN[i] && !force[i]) _a.multiply(PALM_DOWN[i]);
          // …giving way to the game's own angle as the difference grows
          _b.slerp(_a, own[i]).toArray(F, o);
        }
        solve(rig, F, has, out, null, S.A);
        let ho = 0;
        for (const i of LEGS) if (own[i] > ho) ho = own[i];
        hip[0] = _hA[0] + dx / s; hip[1] = _hA[1] + dy / s; hip[2] = _hA[2] + dz / s;
        hip[0] += (bp.x / s - hip[0]) * ho; hip[1] += (bp.y / s - hip[1]) * ho; hip[2] += (bp.z / s - hip[2]) * ho;
      }
    }
    // the one-off layer: what the owner asked for in the last quarter second
    const act = st.act;
    let actKey = null;
    st.actOn = false;
    if (act && act.clip && act.w > 0 && (act.hold || now - act.at < ACT_LINGER)) {
      sampleClip(act.clip, act.t, S.B, _hB);
      if (out !== S.out) { S.out.set(out.subarray(0, n * 4)); out = S.out; }
      // the legs' share: 'upper' none, 'full' all, or a number between (a
      // guard takes the recording's bent knees while standing, not walking)
      const legs = act.mask === 'full' ? 1 : act.mask === 'upper' ? 0 : +act.mask || 0;
      const w = act.w > 1 ? 1 : act.w;
      let mask = null;
      if (legs < 1) {
        const up = av.upMask ??= upperMask(rig);
        mask = legs > 0 ? (st.actMask ??= new Float32Array(n)) : up;
        if (legs > 0) for (let i = 0; i < n; i++) mask[i] = up[i] + (1 - up[i]) * legs;
      }
      mixWorld(rig, out, out, S.B, w, mask);
      if (legs > 0) for (let c = 0; c < 3; c++) hip[c] += (_hB[c] - hip[c]) * w * legs;
      st.actOn = true;
      if (act.w > 0.5) actKey = act.clip.name;
    }
    const nk = actKey ? 'act:' + actKey : ck ?? 'proc';
    if (nk !== key) {
      if (key !== null) {
        prev.set(cur); prevHip[0] = lastHip[0]; prevHip[1] = lastHip[1]; prevHip[2] = lastHip[2];
        // into and out of a punch is quick: a fist does not drift there
        const quick = nk.startsWith('act:') || (key && key.startsWith('act:'));
        fade = 0; fadeDur = quick ? (act?.fade ?? 0.08) : nk === 'proc' || key === 'proc' ? 0.16 : 0.28;
      }
      key = nk;
    }
    if (fade < 1) {
      fade = Math.min(1, fade + dt / fadeDur);
      const w = smooth(fade);
      mixLocals(cur, prev, out, w, n * 4);
      for (let c = 0; c < 3; c++) hip[c] = prevHip[c] + (hip[c] - prevHip[c]) * w;
    } else cur.set(out.subarray(0, n * 4));
    // Small independent breathing and gaze cycles only in an unclaimed idle.
    // Keep soles planted, leave authored actions and dialogue in control.
    if (ck === 'idle' && !st.calm && !moved && !st.actOn && !hold) {
      const cycle = now * (1.24 + (st.seed % 37) * .013) + st.seed;
      const chest = rig.slotBone[SLOT.chest], head = rig.slotBone[SLOT.head];
      if (chest >= 0) {
        // Short bursts of shivering build gradually. Stay off the legs and
        // the physics driver, and never blend into a weapon or seat pose.
        const tremor = st.chill ? .015 * st.chill * Math.sin(now * 37) * Math.max(0, Math.sin(now * 3.2)) : 0;
        const a = .006 * Math.sin(cycle) + tremor;
        _a.fromArray(cur, chest * 4).multiply(_b.set(Math.sin(a), 0, 0, Math.cos(a))).toArray(cur, chest * 4);
      }
      if (head >= 0) {
        const a = .036 * Math.sin(.49 * cycle) * Math.sin(.87 * cycle);
        _a.fromArray(cur, head * 4).multiply(_b.set(0, Math.sin(a), 0, Math.cos(a))).toArray(cur, head * 4);
      }
    }
    lastHip[0] = hip[0]; lastHip[1] = hip[1]; lastHip[2] = hip[2];
    return hip;
  };

  /** Put `obj` (a child of the body's group) on a bone, in the game's joint frame. */
  const socket = (fig, slot, s, obj) => {
    const i = rig.slotBone[slot];
    if (i < 0) return;
    _m.fromArray(fig, i * 16).decompose(_v, _a, _s);
    _a.multiply(_b.fromArray(rig.C, i * 4).conjugate());
    obj.matrix.compose(_v.multiplyScalar(s), _a, _one);
    obj.matrixWorldNeedsUpdate = true;
  };

  return {
    cur, resolve, socket, sitClip, base: setBase,
    cut() { key = null; fade = 1; },
    /** True when nothing but a recorded clip is showing, so the baked far body can stand in. */
    canFar() { return st.kind !== 'proc' && !moved && !st.actOn; },
    get key() { return key; },
  };
}
