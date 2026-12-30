import { MathUtils, Object3D, Quaternion, Vector3 } from 'three';

// Keep the moving gimbal separate from the flight and gun transforms. Only
// energised lamps enter the renderer, even if a wreck keeps its model alive.
export const searchlights = new WeakMap();
const down = new Vector3(0, -1, 0);
const goal = new Quaternion();
const direction = new Vector3();

export class Searchlight extends Object3D {
  constructor(scene, lamp) {
    super();
    this.name = 'Searchlight';
    this.lamp = lamp;
    this.aim = new Vector3();
    this.axis = new Vector3();
    this.power = 0;
    this.visible = lamp.visible = false;
    scene.add(this);
  }

  point(target, dt, power, tracking) {
    this.lamp.getWorldPosition(this.position);
    // Stabilise in world space so the rapid bank on a pass doesn't sweep
    // the spot off the road. Bound the servo speed on reacquisition.
    if (!this.visible || !power) this.aim.copy(target);
    else this.aim.lerp(target, 1 - Math.exp(-dt * (tracking ? 18 : 6)));
    direction.subVectors(this.aim, this.position);
    const distance = direction.length();
    if (!(distance > 1) || !Number.isFinite(distance)) return this.off();
    goal.setFromUnitVectors(down, direction.normalize());
    if (!this.visible || !power) this.quaternion.copy(goal);
    else this.quaternion.rotateTowards(goal, 2.4 * dt);
    this.axis.copy(down).applyQuaternion(this.quaternion);
    this.visible = true;
    // Zoom out in a low hover. At incidence the spot has a wider, elliptical
    // footprint automatically. Allow the far rim to reach sloping pavement.
    const radius = MathUtils.clamp(2.4 + distance * .037, 3, 7.5);
    this.scale.set(radius, distance, radius);
    this.reach = Math.min(224, distance * 1.34 + 9);
    this.power = power * (1 - MathUtils.smoothstep(distance, 155, 210));
    const scene = this.parent;
    this.lamp.visible = this.power > .001;
    if (this.lamp.visible) {
      if (!searchlights.has(scene)) searchlights.set(scene, new Set());
      searchlights.get(scene).add(this);
    } else this.unregister();
  }

  unregister() {
    const live = searchlights.get(this.parent);
    if (live?.delete(this) && !live.size) searchlights.delete(this.parent);
  }

  off() {
    this.power = 0;
    this.visible = this.lamp.visible = false;
    this.unregister();
  }

  dispose() {
    this.off();
    this.removeFromParent();
  }
}
