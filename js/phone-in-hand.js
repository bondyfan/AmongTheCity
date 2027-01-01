import { CanvasTexture, LinearFilter, MathUtils, Mesh, MeshBasicMaterial, PlaneGeometry, Quaternion, SRGBColorSpace, Vector3 } from 'three';
import { pocketPhone } from './dashboard.js';
import { phoneDisplay } from './dashboard-phone.js';
import { pose, linkArm } from './first-person/arms.js';
import { PhoneGrip } from './phone-grip.js';

const { smoothstep, lerp } = MathUtils;
const p = new Vector3(), q = new Quaternion(), ray = new Vector3(), direction = new Vector3();
const wristTurn = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), .26)
  .multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), .25));
const grips = new WeakMap();

function build(canvas) {
  const mesh = pocketPhone();
  mesh.name = 'Mobil v ruce';
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.generateMipmaps = false;
  map.minFilter = LinearFilter;
  const glass = new Mesh(new PlaneGeometry(phoneDisplay.w, phoneDisplay.h),
    new MeshBasicMaterial({ map, toneMapped: false, alphaTest: .5 }));
  glass.name = 'Displej mobilu';
  mesh.add(glass);
  return { mesh, glass, map };
}

function firstPersonGrip(mesh, arm, lift, sway, camera, interiors) {
  const { hand, size } = arm;
  const t = smoothstep(lift, .16, 1);
  const narrow = MathUtils.clamp((980 - (globalThis.innerWidth ?? 1280)) / 260, 0, 1);
  mesh.position.set(.19 - (.244 + narrow*.08)*t, -.51 + .473*t + sway, -.175 - .135*t);
  mesh.rotation.set(-1.07 + .89*t, -.48 + .55*t, -.23 + .20*t, 'YXZ');
  ray.copy(mesh.position).applyQuaternion(camera.quaternion);
  const distance = ray.length();
  const wall = interiors.traceImpact(camera.position, ray.normalize(), distance + .06);
  if (wall) mesh.position.multiplyScalar(MathUtils.clamp((wall.distance - .06)/distance, .62, 1));
  const weight = smoothstep(lift, 0, .22);
  p.set(.028, -.062, .002).applyQuaternion(mesh.quaternion).add(mesh.position);
  hand.position.lerp(p, weight);
  hand.quaternion.slerp(q.copy(mesh.quaternion).multiply(wristTurn), weight);
  pose(arm);
  hand.morphTargetInfluences[6] = weight;
  linkArm(arm, p.set(.185*size, -.215, .035));
}

// On a failed character download the procedural body exposes real joints
// instead of a skinned hand socket. Its gait writes a fresh pose each step.
function proceduralGrip(mesh, parts, lift, sway) {
  const { armR, elbowR } = parts;
  const t = smoothstep(lift, .17, 1);
  armR.rotation.set(.63*t, .12*t, -.12*t);
  elbowR.rotation.x = .18 + 1.87*t;
  mesh.rotation.set(-1.1 + .68*t, -.22, -.06, 'YXZ');
  mesh.quaternion.premultiply(q.copy(armR.quaternion).multiply(elbowR.quaternion).invert());
  mesh.position.set(-.045, .052 + sway, -.076).applyQuaternion(mesh.quaternion);
}

// Only this client owns the device. It is never stored on a network pose,
// an avatar template, the shared dashboard material, or a peer's vehicle.
export class Handheld {
  lift = 0;
  time = 0;
  release() {
    if (this.owner) this.owner.state.phoneGrip = null;
    this.owner = null;
    this.device?.mesh.removeFromParent();
  }
  reset() {
    this.release();
    this.lift = 0;
  }
  advance(dt, open, allowed) {
    if (!allowed) {
      if (this.lift) this.reset();
      return;
    }
    this.time += dt;
    this.lift = MathUtils.clamp(this.lift + dt * (open ? 2.15 : -3.1), 0, 1);
    if (!this.lift) this.release();
  }
  // Bring the eye over the right shoulder only from a rear view. Keep the
  // orbit, collision-safe chase target and FOV preference intact on release.
  shoulder(camera, player, interiors) {
    const mix = smoothstep(this.lift, .08, .95);
    if (!mix || !player._cit?.headTop) return 0;
    const { mesh, pos } = player;
    p.copy(camera.position).sub(mesh.position).applyQuaternion(q.copy(mesh.quaternion).invert());
    if (p.z <= 0 || p.z < Math.abs(p.x)) return 0;
    p.set(.273, (player._cit.headTop - .095)*mesh.scale.y, .127).applyQuaternion(mesh.quaternion).add(mesh.position);
    ray.set(pos.x, p.y, pos.z);
    const length = ray.distanceTo(p);
    if (interiors.traceImpact(ray, direction.subVectors(p, ray).normalize(), length + .05)) return 0;
    camera.position.lerp(p, mix);
    q.setFromAxisAngle(ray.set(1,0,0), -.54).premultiply(mesh.quaternion);
    camera.quaternion.slerp(q, mix);
    return mix;
  }
  pose(phone, player, first, camera, interiors) {
    const cit = player._cit;
    if (!this.lift || (!first && !cit?.parts.handR)) return this.reset();
    if (!this.device) {
      if (!phone.isOpen) return this.reset();
      this.device = build(phone.display);
    }
    const { mesh, glass, map } = this.device;
    const owner = !first && cit.human ? cit : null;
    const parent = first ? first.root : cit.parts.handR;
    if (mesh.parent !== parent) {
      this.release();
      this.owner = owner;
      parent.add(mesh);
      mesh.layers.mask = glass.layers.mask = parent.layers.mask;
    }
    mesh.visible = this.lift > .23;
    glass.visible = phone.isOpen && this.lift > .36;
    if (glass.visible && phone.display && this.version !== phone.revision) {
      this.version = phone.revision;
      map.needsUpdate = true;
    }
    const sway = .003*Math.sin(this.time*2.7) + .008*Math.min(1,player.speed/3)*Math.cos(player.walkT*2);
    if (first) firstPersonGrip(mesh, first.rig.arms[1], this.lift, sway, camera, interiors);
    else if (!cit.human) proceduralGrip(mesh, cit.parts, this.lift, sway);
    else {
      if (!grips.has(cit)) grips.set(cit, new PhoneGrip(cit));
      const grip = cit.state.phoneGrip = grips.get(cit);
      grip.hold(mesh, this.lift, sway);
    }
  }
}
