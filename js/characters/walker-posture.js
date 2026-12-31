// A pedestrian carries one set of proportions through all levels of detail.
// The only clock is the existing stride, with the left foot ahead at phase 0.
import { Quaternion } from 'three';
import { entry, mix32 } from './cast.js';
import { SLOT } from './skeletonmap.js';
import { worldOf } from './retarget.js';
import { sampleClip, mixLocals } from './clipbank.js';
import { figureMatrices, skinMatrices } from './skinpose.js';
import { alignWalkFeet } from './walk-feet.js';

const layouts = new WeakMap();
const WAIST = 0, CHEST = 1, HEAD = 2, LEFT = 3, RIGHT = 5;

// Some rigs attach both thighs to the first spine bone. Bend only above
// the fork, so neither foot nor the distance covered by the clip changes.
function layoutFor(rig) {
  if (layouts.has(rig)) return layouts.get(rig);
  const { parent, slotBone: bone } = rig;
  const legs = new Set([rig.hips]);
  for (const slot of [SLOT.upperLegL, SLOT.upperLegR]) {
    for (let i = bone[slot]; i >= 0; i = parent[i]) legs.add(i);
  }
  const chest = bone[SLOT.chest];
  let waist = chest;
  while (parent[waist] >= 0 && !legs.has(parent[waist]) && waist !== bone[SLOT.spine]) waist = parent[waist];
  const pivots = [waist, chest, bone[SLOT.head], bone[SLOT.upperArmL], bone[SLOT.lowerArmL],
    bone[SLOT.upperArmR], bone[SLOT.lowerArmR]];
  const joints = pivots.map((i, part) => ({ i, part }))
    .filter(({ i, part }) => i >= 0 && !legs.has(i) && pivots.indexOf(i) === part);
  const layout = { rig, joints, split: waist !== chest };
  layouts.set(rig, layout);
  return layout;
}

const widths = new WeakMap();
const builds = { slim: -.4, regular: 0, broad: .58, full: 1 };

// Older models have no build tag. Measure the clothed torso once in the
// bind pose, excluding the outstretched arms and normalising by height.
function bodyWidth(av, build) {
  build ??= av.meta?.build ?? entry(av.id)?.build;
  if (Object.hasOwn(builds, build)) return builds[build];
  if (widths.has(av)) return widths.get(av);
  const { hipY, shoulderY, shoulderX } = av.rig.dims;
  const position = av.geometry.attributes.position;
  let half = 0;
  for (let i = 0; i < position.count; i++) {
    const h = (position.getY(i) - hipY) / (shoulderY - hipY);
    if (h < .05 || h > .54) continue;
    const x = Math.abs(position.getX(i));
    if (x < shoulderX * 1.38 && x > half) half = x;
  }
  const width = half ? Math.max(-.4, Math.min(1, (half / av.height - .101) / .025)) : 0;
  widths.set(av, width);
  return width;
}

export function walkerPosture(av, look, seed = look.seed) {
  if (look.uid != null || look.role || !look.archetype || seed == null) return null;
  const sample = salt => mix32(seed, 0x6200 + salt) / 4294967296;
  const age = look.archetype === 'm90' ? .06 : /^(m|f)60$/.test(look.archetype) ? .025 : 0;
  const reach = sample(6);
  const width = bodyWidth(av, look.build);
  return {
    layout: layoutFor(av.rig),
    feet: av.walkFeet,
    start: sample(0),
    width,
    clearance: .012 + .088 * Math.max(0, width) + .022 * sample(10),
    lean: .012 - .222 * sample(1) - age - .025 * width,
    tilt: .078 * (sample(2) - .5),
    sway: .012 + .027 * sample(3) + .014 * width,
    turn: .065 * (reach - .5) + .048 * (sample(4) - .5),
    gaze: .68 + .27 * sample(5),
    swing: .235 * (reach - .55),
    bias: .058 * (sample(7) - .5),
    bend: .17 * sample(8) - .04,
    lag: .36 * sample(9) - .18,
    // Keep the handles of a pram fixed and a phone close to the ear.
    freedom: look.prop === 'pram' ? 0 : look.prop === 'phone' ? .35 : 1,
  };
}

// Small extra turns in figure axes (forward is -Z). The shoulder follows
// the opposite foot, the forearm trails the upper arm. Let the recording
// take over smoothly as the walker breaks into a run.
const turns = Array.from({ length: 7 }, () => new Quaternion());
function turn(part, x, y, z) {
  turns[part].set(x * .5, y * .5, z * .5, 1).normalize();
}
function sampleTurns(p, phase, speed) {
  const u = Math.min(1, Math.max(0, (2.7 - speed) / .95));
  const weight = p.freedom * u * u * (3 - 2 * u);
  if (!weight) return false;
  const t = phase * Math.PI * 2;
  const stride = Math.cos(t - p.lag), transfer = Math.sin(t);
  const lean = weight * (p.lean + .009 * Math.sin(2 * t - p.lag));
  const roll = weight * (p.tilt + p.sway * transfer);
  const yaw = weight * (p.turn * stride + p.bias * .5);
  const lower = p.layout.split ? .64 : 1;
  turn(WAIST, lean * lower, yaw * lower, roll * lower);
  turn(CHEST, lean * (1 - lower), yaw * (1 - lower), roll * (1 - lower));
  turn(HEAD, -lean * p.gaze, -.7 * yaw, -.78 * roll);
  for (let side = -1; side <= 1; side += 2) {
    const arm = side < 0 ? LEFT : RIGHT;
    const swing = (p.swing * side + p.bias) * stride;
    const flex = p.bend + side * (.025 * transfer + p.bias);
    // Let the arms hang under gravity even when the shoulders are pitched.
    turn(arm, -.86 * lean + weight * (swing - .4 * flex), 0, -.85 * roll + side * weight * p.clearance);
    turn(arm + 1, weight * flex, 0, 0);
  }
  return true;
}

const parentQ = new Quaternion(), localQ = new Quaternion(), delta = new Quaternion(), lead = new Quaternion();

// Apply before the normal hand constraints, actions and cross-fades. Each
// turn is relative to the unmodified parent frame of the sampled clip.
function poseWalker(layout, local, world, steering, styled, feet, footWeight) {
  const turning = steering && (steering.head || steering.chest || steering.bank);
  if (!styled && !turning && !footWeight) return;
  const { rig, joints, split } = layout;
  worldOf(rig, local, world);
  if (footWeight) alignWalkFeet(feet, footWeight, local, world);
  if (!styled && !turning) return;
  for (const { i, part } of joints) {
    if (!styled && part > HEAD) continue;
    const parent = rig.parent[i];
    if (parent < 0) parentQ.copy(rig.topQ);
    else parentQ.fromArray(world, parent * 4);
    if (styled) lead.copy(turns[part]);
    else lead.identity();
    if (turning && part <= HEAD) {
      // Yaw above the hip fork. The stance foot continues to own the
      // ground while the eyes and shoulders lead the change of direction.
      const share = part === WAIST ? (split ? .6 : 1) : .4;
      const yaw = part === HEAD ? steering.head : steering.chest * share;
      const bank = part === HEAD ? -.7 * steering.bank : steering.bank * share;
      lead.premultiply(delta.set(0, .5 * yaw, .5 * bank, 1).normalize());
    }
    delta.copy(parentQ).conjugate().multiply(lead).multiply(parentQ);
    localQ.fromArray(local, i * 4).premultiply(delta).normalize().toArray(local, i * 4);
  }
}

export function turnClip(rig, S, steering) {
  if (steering && (steering.head || steering.chest || steering.bank))
    poseWalker(layoutFor(rig), S.A, S.W, steering, false);
}

// Interpolating skin matrices instead of joint angles can move a wrist by
// several centimetres. Sample the identical pose on both sides of each swap.
export function sampleWalk(st, S, hip, otherHip) {
  const { gait: g, phase, posture } = st;
  sampleClip(g.a.clip, phase * g.a.clip.dur, S.A, hip);
  if (g.b !== g.a && g.w > (posture ? 0 : .002)) {
    sampleClip(g.b.clip, phase * g.b.clip.dur, S.B, otherHip);
    mixLocals(S.A, S.A, S.B, g.w, S.A.length);
    for (let c = 0; c < 3; c++) hip[c] += (otherHip[c] - hip[c]) * g.w;
  }
  if (posture) poseWalker(posture.layout, S.A, S.W, st.steering,
    sampleTurns(posture, phase, st.poseV), posture.feet, g.footWeight);
  else if (st.playerFeet && g.footWeight) {
    worldOf(st.playerFeet.rig, S.A, S.W);
    alignWalkFeet(st.playerFeet.feet, g.footWeight, S.A, S.W);
  }
}

// Ease back to the cheap rows beyond the outer LOD boundary. The original
// clock and the personal choice of gait continue at every distance.
export function walkDetail(distanceSquared, boundary) {
  const u = Math.max(0, Math.min(1, (boundary + 22 - Math.sqrt(distanceSquared)) / 22));
  return u * u * (3 - 2 * u);
}

const scratch = new Map(), hip = [0, 0, 0], otherHip = [0, 0, 0];
export function poseDistantWalker(walk, out, start) {
  const { av, detail } = walk, n = av.rig.n;
  let S = scratch.get(n);
  if (!S) {
    S = { A: new Float32Array(n * 4), B: new Float32Array(n * 4), W: new Float32Array(n * 4),
      fig: new Float32Array(n * 16), skin: new Float32Array(n * 16) };
    scratch.set(n, S);
  }
  sampleWalk(walk, S, hip, otherHip);
  if (walk.rest) {
    sampleClip(av.idles[0], walk.idleTime, S.B, otherHip);
    poseWalker(walk.posture.layout, S.B, S.W, walk.steering, false);
    mixLocals(S.A, S.A, S.B, walk.rest, n * 4);
    for (let c = 0; c < 3; c++) hip[c] += (otherHip[c] - hip[c]) * walk.rest;
  }
  figureMatrices(av.rig, S.A, hip, av.root, S.fig);
  if (detail === 1) return skinMatrices(S.fig, av.inv, n, out, start);
  skinMatrices(S.fig, av.inv, n, S.skin);
  for (let i = 0; i < n * 16; i++) out[start + i] += (S.skin[i] - out[start + i]) * detail;
}
