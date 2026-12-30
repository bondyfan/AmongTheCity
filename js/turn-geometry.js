import { Frustum, Matrix4, Sphere } from '../libs/three.module.js';
import { geometryBuffers, vertexLayout } from './webgpu/geometry.js';

// Prepare the opposite view after the current view has been submitted.
// Only already loaded, static city surfaces qualify. Nothing here makes an
// object visible, calls a pose hook or changes the set of streamed chunks.
const budget = 128 * 1024 * 1024;
const maxUpload = 4 * 1024 * 1024;
const interval = 24;

export class TurnGeometry {
  rear = new Frustum();
  turn = new Matrix4();
  projection = new Matrix4();
  bounds = new Sphere();
  held = new Map();
  pending = [];
  next = 0;
  bytes = 0;

  plan(cache, camera, car, world) {
    this.next = cache.frame + interval;
    this.pending.length = 0;
    // An ordinary draw takes ownership of its own cache lifetime. Count
    // abandoned preloads until the normal cache eviction actually runs.
    for (const [g, item] of this.held) {
      if (cache.items.get(g) !== item.entry || item.entry.used !== item.frame) {
        this.bytes -= item.size;
        this.held.delete(g);
      }
    }

    this.turn.makeScale(-1, 1, -1).setPosition(2 * car.x, 0, 2 * car.z);
    this.projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(this.turn);
    this.rear.setFromProjectionMatrix(this.projection);
    const candidates = [];
    const consider = mesh => {
      if (!mesh.isMesh || mesh.isInstancedMesh || mesh.isSkinnedMesh || !mesh.frustumCulled) return;
      const g = mesh.geometry, a = g?.attributes;
      if (!g?.boundingSphere || !a?.surf || !a.normal || !a.color || !a.position || a.position.count < 4096) return;
      const sphere = this.bounds.copy(g.boundingSphere).applyMatrix4(mesh.matrixWorld);
      if (!this.rear.intersectsSphere(sphere)) return;
      const entry = cache.items.get(g);
      // Refresh before the ordinary 120-frame expiry, leaving a full scan
      // interval for a mesh that just went out of view.
      if (entry?.vertices && cache.frame - entry.used < 72) return;
      const size = entry?.vertices ? entry.vertices.size + (entry.indices?.size ?? 0)
        : a.position.count * vertexLayout.arrayStride + Math.ceil((g.index?.array.byteLength ?? 0) / 4) * 4;
      if (size > maxUpload) return;
      candidates.push({g, size, distance:sphere.center.distanceToSquared(camera.position)});
    };
    for (const group of world.built.values()) group?.traverseVisible(consider);
    candidates.sort((a,b) => a.distance - b.distance);
    for (const {g, size} of candidates) {
      const previous = this.held.get(g);
      const delta = size - (previous?.size ?? 0);
      if (this.bytes + delta > budget) continue;
      const entry = cache.get(g);
      this.bytes += delta;
      const item = {entry, size, frame:cache.frame};
      this.held.set(g, item);
      if (!entry.vertices) this.pending.push(g);
      if (this.pending.length === interval) break;
    }
    this.pending.reverse();
  }

  advance({cache, device}, {opening, player, world, camera}) {
    const car = !opening && player?.inCar;
    if (!car || !world?.built || !cache) {
      this.pending.length = 0;
      this.next = 0;
      return;
    }
    if (cache.frame >= this.next) this.plan(cache, camera, car, world);
    const g = this.pending.pop();
    if (!g) return;
    const item = this.held.get(g);
    // Replacement or disposal of a chunk invalidates its queued work.
    if (cache.items.get(g) !== item.entry || item.entry.vertices) return;
    try {
      geometryBuffers(device, item.entry, g);
    } catch (error) {
      // An optional allocation must not fail the current view. An actual
      // draw can request the geometry again through the normal upload path.
      item.entry.free();
      this.pending.length = 0;
      this.held.clear();
      this.bytes = 0;
      this.next = Infinity;
      console.warn('Turn geometry preload skipped', error);
    }
  }
}
