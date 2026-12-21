import * as THREE from 'three';
import { hash32, rnd01 } from './birdsites.js';

// A few loose feathers carry on past the strike, opening up and fluttering
// down much more slowly than the body. One extra draw only while visible.
const CAP = 36;
const pose = new THREE.Object3D(), tint = new THREE.Color();

function quills() {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([
    0,0,-.045, -.012,.004,-.016, .009,.003,-.016,
    -.009,.003,.021, .01,.004,.021, 0,0,.041, 0,0,-.014, 0,0,.023,
  ], 3));
  geo.setIndex([0,1,6,0,6,2, 1,3,7,1,7,6, 6,7,4,6,4,2, 3,5,7,7,5,4]);
  geo.computeVertexNormals();
  const mesh = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({side: THREE.DoubleSide}), CAP);
  mesh.name = 'Peří';
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.count = 0;
  return mesh;
}

export class BirdScatter {
  constructor(owner) {
    this.owner = owner;
    this.plumes = [];
  }

  scatter(b, contact) {
    const focus = this.owner._ears;
    if (!focus || Math.hypot(b.x-focus.x, b.z-focus.z) > 125) return;
    if (!this.mesh) {
      this.mesh = quills();
      this.owner.scene.add(this.mesh);
    }
    const count = contact ? 3 : 6;
    if (this.plumes.length + count > CAP) this.plumes.splice(0, this.plumes.length + count - CAP);
    const floor = contact ? b.y - .06 * b.sp.size : this.owner.groundY(b.x, b.z);
    for (let i=0; i<count; i++) {
      const rand = k => rnd01(hash32(b.seed * 1e6, i, k));
      const phase = rand(1) * Math.PI * 2;
      const speed = (.65 + rand(2) * 2.8) * (contact ? .6 : 1);
      const size = (.58 + rand(3) * .63) * Math.sqrt(b.sp.size);
      this.plumes.push({
        x: b.x, y: b.y, z: b.z, age: 0, phase, size, floor,
        dx: .43*b.vx + speed*Math.sin(phase), dz: .43*b.vz + speed*Math.cos(phase),
        dy: (contact ? .5 : 1.25) + rand(4)*1.75,
        ttl: .92 + 1.28*rand(5), tint: i % 3 === 0 ? 0xddd2bb : b.tint,
      });
    }
  }

  update(dt) {
    if (!this.mesh) return;
    let n=0;
    for (const p of this.plumes) {
      p.age += dt;
      if (p.age >= p.ttl) continue;
      const drift = (1-Math.exp(-p.age*2.9))/2.9;
      const wave = p.phase + p.age*8;
      const sway = .12*Math.min(p.age*4,1);
      const y = p.y + (p.dy+1.4)*drift - 1.4*p.age;
      if (y <= p.floor) continue;
      pose.position.set(p.x+p.dx*drift+sway*Math.sin(wave),y,p.z+p.dz*drift+sway*Math.cos(wave));
      pose.rotation.set(Math.sin(wave)*.85, p.phase+p.age*4, wave*.75);
      pose.scale.setScalar(p.size * Math.min(1, (p.ttl-p.age)*3));
      pose.updateMatrix();
      this.mesh.setMatrixAt(n,pose.matrix);
      this.mesh.setColorAt(n,tint.setHex(p.tint));
      this.plumes[n++] = p;
    }
    this.mesh.visible = n > 0;
    this.plumes.length = this.mesh.count = n;
    if (n) {
      this.mesh.instanceMatrix.needsUpdate = true;
      this.mesh.instanceColor.needsUpdate = true;
    }
  }

  dispose() {
    this.plumes.length = 0;
    if (!this.mesh) return;
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh.dispose();
    this.mesh = null;
  }
}
