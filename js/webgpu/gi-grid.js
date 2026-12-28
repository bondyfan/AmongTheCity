import { Box3, Sphere, Vector3 } from 'three';

// One metre voxels, probes in the centres of 3 x 3 x 3 blocks. Anchor the
// lattice to the map, never the view direction or the floating origin.
export const cells = [96,48,96];
export const spacing = 3;
export const probes = cells.map(x=>x/spacing);
const extent = new Vector3(...cells);
const below = new Vector3(cells[0]/2,12,cells[2]/2);
const clamp = x=>Math.max(0,Math.min(1,x));

export class ProbeGrid {
  bounds = new Box3();
  captureBounds = new Box3();
  sphere = new Sphere();
  next = new Vector3();
  step = new Vector3();
  origin = new Vector3();
  tick = 0;
  active = false;

  prepare({camera,settings,sky,climate,damage=0},now) {
    const eye = camera.position;
    const strength = settings.globalIllumination && settings.shadows && sky.sun.castShadow
      ? clamp((.97-sky.nightK)*3) : 0;
    this.refresh = false;
    this.strength = strength;
    if (!strength) {
      this.active = false;
      return;
    }
    const next = this.next.copy(eye).sub(below).divideScalar(spacing).round().multiplyScalar(spacing);
    const jump = next.distanceToSquared(this.bounds.min)>12*12;
    // A stationary camera can see a wall disappear or return on repair.
    // Discard the old indirect light once per change, not per moving shard.
    const reset = !this.active || jump || damage!==this.damage || Math.abs(this.day-sky.nightK)>.15 ||
      Math.abs(this.sun-sky.sunI)>.6 || Math.abs(this.snow-climate.snow)>.2;
    this.refresh = reset || this.tick%8===0 || now-this.last>=150 ||
      next.distanceToSquared(this.bounds.min)>=36;
    this.step.set(0,0,0);
    if (this.refresh) {
      if (!reset) this.step.subVectors(next,this.bounds.min).divideScalar(spacing);
      this.bounds.min.copy(next);
      this.bounds.max.addVectors(next,extent);
      // Conservative margin for voxel edges and floating origin conversion.
      this.captureBounds.copy(this.bounds).expandByScalar(2);
      this.last = now;
      this.damage = damage;
      this.day = sky.nightK;
      this.sun = sky.sunI;
      this.snow = climate.snow;
    }
    this.origin.subVectors(this.bounds.min,eye);
    this.phase = reset ? -1 : (this.tick%4);
    this.active = true;
    this.tick = reset ? 1 : this.tick+1;
  }

  pack(out,offset) {
    this.origin.toArray(out,offset);
    out[offset+3] = this.strength;
    this.step.toArray(out,offset+4);
    out[offset+7] = this.phase ?? -1;
  }

  intersects(o,worldSphere) {
    if (!this.refresh || o.isSprite || o.isSkinnedMesh || o.material?.transparent ||
        o.material?.isMeshBasicMaterial || o.material?.userData?.grassFade ||
        o.material?.isShaderMaterial || o.geometry.attributes.skinIndex) return false;
    if (worldSphere) return worldSphere.radius>=.55 && this.bounds.intersectsSphere(worldSphere);
    const g = o.isInstancedMesh ? o : o.geometry;
    if (!g.boundingSphere) g.computeBoundingSphere();
    const sphere = this.sphere.copy(g.boundingSphere).applyMatrix4(o.matrixWorld);
    return sphere.radius>=.55 && this.bounds.intersectsSphere(sphere);
  }
}
