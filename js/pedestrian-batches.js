// The same person at every distance. Far walkers only need their transform,
// hit volume and stride clock. Batch the game's baked skeleton poses by
// avatar. A nearby walker or someone who gets hit gets the full rig at the
// current gait phase, preserving the pedestrian object and network identity.
import * as THREE from 'three';
import { PLAYER_SCALE } from './config.js';
import { makeCitizen } from './citizen.js';
import { avatar, motionSet, peopleReady } from './characters/avatars.js';
import { castFor } from './characters/cast.js';
import { bodySpec } from './characters/civilian-body.js';
import { streetClothes } from './characters/street-clothes.js';
import { makeFarBody, farRow, writeWalkRows } from './characters/farbody.js';
import { advanceCycle, walkStyle } from './characters/walk-cycle.js';
import { walkerPosture, walkDetail } from './characters/walker-posture.js';
import { crowdMaterial } from './liege/crowd.js';

const idle = () => {};
const matrix = new THREE.Matrix4();
const BATCH_OUT = 25;

export function compactWalker(look) {
  if (!peopleReady()) return null;
  const av = avatar(castFor(look, look.seed)?.body);
  if (!av || !motionSet(av).gaits?.length) return null;
  const spec = bodySpec(look, av);
  const headTop = spec.height;
  const size = headTop / av.height;
  const posture = walkerPosture(av, spec);
  const c = {
    group: new THREE.Group(),
    compact: true,
    streetClothes: streetClothes(av, spec),
    avatar: av,
    headTop,
    size,
    spec,
    build: spec.build,
    look: { jacket: av.meta.top, pants: av.meta.bottom, skin: look.skin ?? av.meta.skin, hair: av.meta.hair },
    posture,
    phase: posture?.start ?? ((look.seed >>> 0) % 100003) / 100003,
    gait: {},
    style: walkStyle(look.seed, look.archetype, posture),
    v: 0,
    poseV: 0,
    lastT: NaN,
    dispose: idle,
    standPose: idle,
    sitPose: idle,
    ragdollPose: idle,
  };
  c.walk = (walkT, k, run, speed, backwards, sample) => {
    advanceCycle(c, av.gaits, walkT, speed / PLAYER_SCALE, size, PLAYER_SCALE, run, backwards, sample);
  };
  c.standPose = () => { c.v = c.poseV = 0; c.lastT = NaN; };
  return c;
}

function swap(p, next) {
  const c = p.cit;
  next.group.position.copy(c.group.position);
  next.group.rotation.copy(c.group.rotation);
  next.group.scale.copy(c.group.scale);
  p.mesh = next.group;
  p.animate = next.walk;
  p.sitPose = next.sitPose;
  p.standPose = next.standPose;
  p.ragdollPose = next.ragdollPose;
  p.dispose = next.dispose;
  p.talk = next.talk ?? null;
  p.cit = next;
  const dst = next.state ?? next, src = c.state ?? c;
  dst.steering = p.steering;
  if (src.gait?.a && dst.gait && p.steering?.idle > 0) Object.assign(dst.gait, src.gait);
  p.hand = next.parts?.handR;
  p.look = next.look;
  c.dispose();
}

export function detailWalker(scene, p) {
  if (!p.cit?.compact) return;
  const old = p.cit,
    c = makeCitizen(old.spec);
  if (c.state) c.state.phase = old.phase;
  c.spec = old.spec;
  swap(p, c);
  scene.add(c.group);
  if (old.v > 0) c.walk(p.walkT, 1, 0, old.v * PLAYER_SCALE, false, p.stride);
  else c.standPose();
}

function batch(scene, av, skin, n) {
  const source = makeFarBody(av);
  const material = crowdMaterial(source.mesh.material, av.meta.skin, skin, true);
  const mesh = new THREE.InstancedMesh(source.mesh.geometry, material, n);
  mesh.hgWalkers = av.crowdUrl;
  source.dispose();
  mesh.name = 'Chodci / ' + av.id;
  mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(3 * n), 3);
  mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.renderOrder = 1;
  mesh.count = 0;
  // Culling is per walker below. No automatic bounding sphere from last
  // frame's instances, especially after a rapid move across the map.
  mesh.frustumCulled = false;
  scene.add(mesh);
  return mesh;
}

export class WalkerBatches {
  constructor(scene) {
    this.scene = scene;
    this.batches = new Map();
  }
  begin() {
    for (const mesh of this.batches.values()) mesh.count = 0;
  }
  draw(p, fx, fz, view) {
    const d2 = (p.x - fx) ** 2 + (p.z - fz) ** 2;
    if (d2 < 18 ** 2 || !p.sch) {
      detailWalker(this.scene, p);
      return;
    }
    if (!p.cit.compact) {
      if (d2 < BATCH_OUT ** 2 || p.calm > 0 || !p.cit.spec || p.cit.state?.actOn) return;
      const next = compactWalker(p.cit.spec);
      if (!next) return;
      next.phase = p.cit.state?.phase ?? next.phase;
      const speed = p.cit.state?.kind === 'move' ? p.cit.state.v * PLAYER_SCALE : 0;
      swap(p, next);
      if (speed > 0) p.animate(p.walkT, 1, 0, speed, false, p.stride);
    }
    if (view) {
      const dx = p.x - view.x,
        dz = p.z - view.z;
      if (dx * view.dx + dz * view.dz < view.cos * Math.sqrt(dx * dx + dz * dz) - 3) return;
    }
    const c = p.cit,
      av = c.avatar;
    const skin = av.hiUrl ? c.spec.skin : null;
    const mesh = this.append(av, skin, PLAYER_SCALE * c.size, p.heading, p.mesh.position, c.streetClothes);
    if (c.gait.a && (c.v > 0 || c.steering?.idle < 1 || c.steering?.head))
      writeWalkRows(av, c, mesh.instanceColor, mesh.count - 1, walkDetail(d2, BATCH_OUT));
    else {
      const clip = av.idles[0] ?? av.gaits[0].clip;
      mesh.instanceColor.setXYZ(mesh.count - 1, farRow(av, clip, clip.dur * c.phase), 0, 0);
    }
  }
  // Venue actors keep their own rig and hit volume even outside close range.
  drawCitizen(c) {
    const {position, rotation, scale} = c.group;
    const mesh = this.append(c.avatar, null, scale.x * c.headTop / c.avatar.height, rotation.y, position);
    c.poseRow(mesh.instanceColor, mesh.count - 1);
  }
  append(av, skin, scale, heading, position, clothes = null) {
    // Both sports cuts share a mesh, distinct from the original trousers.
    const key = (skin ? av.id + ':' + skin : av.id) + (clothes?.activewear ? ':active' : '');
    let mesh = this.batches.get(key);
    if (!mesh || mesh.count >= mesh.instanceMatrix.count) {
      const old = mesh;
      mesh = batch(this.scene, av, skin, old ? old.count * 2 : 32);
      if (old) {
        mesh.instanceMatrix.array.set(old.instanceMatrix.array);
        mesh.instanceColor.array.set(old.instanceColor.array);
        mesh.instanceColor.walkers = old.instanceColor.walkers;
        mesh.instanceColor.clothes = old.instanceColor.clothes;
        mesh.count = old.count;
        old.removeFromParent();
        old.dispose();
      }
      this.batches.set(key, mesh);
    }
    matrix.makeRotationY(heading);
    matrix.multiplyScalar(scale);
    matrix.elements[15] = 1;
    matrix.setPosition(position);
    if (clothes || mesh.instanceColor.clothes) (mesh.instanceColor.clothes ??= [])[mesh.count] = clothes;
    mesh.setMatrixAt(mesh.count++, matrix);
    return mesh;
  }
  end() {
    for (const mesh of this.batches.values()) {
      mesh.visible = mesh.count > 0;
      if (mesh.visible) {
        mesh.instanceMatrix.needsUpdate = true;
        mesh.instanceColor.needsUpdate = true;
      }
    }
  }
  dispose() {
    for (const mesh of this.batches.values()) {
      mesh.removeFromParent();
      mesh.dispose();
    }
    this.batches.clear();
  }
}
