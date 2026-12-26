import { Vector3, Quaternion } from 'three';
import { ease, fallbackStart, filmEnd, handoffStart } from './cut.js';

// The game eases FOV from last frame's value. Give the walking rig its
// unmodified pose *before* it solves again, including on an early skip.
export function lens(camera) {
  const pos = new Vector3(), rotation = new Quaternion(), target = new Vector3();
  let fov, near, far, applied = false;
  function restore() {
    if (!applied) return;
    applied = false;
    camera.position.copy(pos);
    camera.quaternion.copy(rotation);
    camera.fov = fov;
    camera.near = near;
    camera.far = far;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }
  function frame(view, t) {
    pos.copy(camera.position);
    rotation.copy(camera.quaternion);
    fov = camera.fov;
    near = camera.near;
    far = camera.far;
    applied = true;
    const narrow = Math.max(0, 1 - camera.aspect / 1.6);
    const blend = ease(t, handoffStart, filmEnd - .05);
    camera.position.fromArray(view.eye);
    camera.lookAt(target.fromArray(view.target));
    camera.position.lerp(pos, blend);
    camera.quaternion.slerp(rotation, blend);
    const angle = Math.min(92, view.fov * (1 + narrow * .82));
    camera.fov = angle + (fov - angle) * blend;
    const cutNear = Math.min(near, t < 3.3 ? .28 : .045);
    camera.near = cutNear + (near - cutNear) * blend;
    if (view.far > camera.near) camera.far = Math.min(far, view.far);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }
  return { frame, restore };
}

export function validView(view) {
  const triple = a => a?.length === 3 && a.every(Number.isFinite);
  return Number.isFinite(view?.fov) && view.fov > 0 && view.fov < 150 &&
    triple(view.eye) && triple(view.target) && view.eye.some((v, i) => v !== view.target[i]);
}

// A real two-shot over the player's shoulder if the terminal set is absent.
export function shoulder(ctx, t, reduced) {
  const p = ctx.player, car = ctx.loanCar;
  const { x, z } = p.pos, y = p.y;
  const h = p.heading ?? 0;
  const s = Math.sin(h), c = Math.cos(h);
  const radius = 4.8 + (reduced ? 0 : 1.6 * (1 - ease(t, fallbackStart, filmEnd)));
  const share = car && Math.hypot(car.x - x, car.z - z) < 8 ? .44 : 0;
  return {
    eye: [x + radius * s - 1.7 * c, y + 2.45, z + radius * c + 1.7 * s],
    target: [x + (share ? (car.x - x) * share : 0), y + 1.08, z + (share ? (car.z - z) * share : 0)],
    fov: 51,
  };
}
