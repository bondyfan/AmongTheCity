import { DynamicDrawUsage, IcosahedronGeometry, InstancedMesh, MeshStandardMaterial,
  Object3D, Vector3 } from '../libs/three.module.js';

// Ordinary lit meshes take the same sun, shadows and local lights as the
// character. WebGPU only draws Points for a few special light sources.
const up = new Vector3(0,1,0), axis = new Vector3(), pose = new Object3D();

export class HitDrops {
  constructor(scene, name, limit) {
    this.pool = Array.from({length:limit}, () => ({
      p:new Vector3(), v:new Vector3(), life:0, car:null,
    }));
    this.next = this.live = 0;
    if (!scene) return;
    const mesh = this.mesh = new InstancedMesh(new IcosahedronGeometry(1,1),
      new MeshStandardMaterial({color:0x68101c, roughness:.76, depthWrite:false}), limit);
    mesh.name = name;
    mesh.receiveShadow = true;
    mesh.renderOrder = 3;
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    mesh.frustumCulled = mesh.visible = false;
    mesh.count = 0;
    scene.add(mesh);
  }

  take(radius, life, car = null) {
    const d = this.pool[this.next];
    this.next = (this.next+1) % this.pool.length;
    if (d.life <= 0) this.live++;
    d.radius = radius;
    d.life = life;
    d.car = car;
    d.x = car?.x;
    d.z = car?.z;
    d.floor = -Infinity;
    return d;
  }

  update(dt, camera) {
    if (!this.live || !(dt > 0)) return;
    const {mesh} = this;
    let count = 0;
    for (const d of this.pool) {
      if (d.life <= 0) continue;
      d.life -= dt;
      if (d.car) {
        d.p.x += d.car.x - d.x;
        d.p.z += d.car.z - d.z;
        d.x = d.car.x;
        d.z = d.car.z;
      }
      d.p.addScaledVector(d.v,dt);
      d.p.y -= 4.9*dt*dt;
      d.v.y -= 9.8*dt;
      if (d.life <= 0 || d.p.y < d.floor) {
        d.life = 0;
        d.car = null;
        this.live--;
        continue;
      }
      if (!mesh) continue;
      // Limit angular size in first person and taper away at the end.
      const eye = camera ? camera.position.distanceTo(d.p) : Infinity;
      if (eye < .14) continue;
      const r = Math.min(d.radius, eye*.007) * Math.min(1,d.life*16);
      pose.position.copy(d.p);
      pose.quaternion.setFromUnitVectors(up,axis.copy(d.v).normalize());
      pose.scale.set(r,r*(1+Math.min(.78,d.v.length()*.21)),r);
      pose.updateMatrix();
      mesh.setMatrixAt(count++,pose.matrix);
    }
    if (!mesh) return;
    mesh.count = count;
    mesh.visible = count > 0;
    if (count) mesh.instanceMatrix.needsUpdate = true;
  }

  reset() {
    for (const d of this.pool) { d.life = 0; d.car = null; }
    this.live = 0;
    if (this.mesh) {
      this.mesh.visible = false;
      this.mesh.count = 0;
    }
  }

  dispose() {
    this.reset();
    const {mesh} = this;
    if (!mesh) return;
    mesh.removeFromParent();
    mesh.dispose();
    mesh.geometry.dispose();
    mesh.material.dispose();
    this.mesh = null;
  }
}
