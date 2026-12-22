// The steel housings remain visible by day. Use the same runway layout as
// the night light sprites and keep the bank in one instanced draw.
import * as THREE from 'three';
import { lkpdLights } from './airport-lights-plan.js';
import * as plan from './airport-plan.js';

export function runwayFixtures() {
  const lamps = lkpdLights(plan).lights.filter(l => l.kind==='edge' || l.kind==='papi');
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1),
    new THREE.MeshLambertMaterial(), lamps.length*4);
  mesh.name = 'LKPD • runway edge fixtures';
  const pivot = new THREE.Object3D();
  const color = new THREE.Color();
  const {a,b} = plan.RUNWAY;
  pivot.rotation.y = -Math.atan2(b[1]-a[1],b[0]-a[0]);
  let loads = -1;
  function ground(terrain) {
    if(!terrain || loads === terrain._loads)return;
    loads = terrain._loads;
    let n=0;
    for(const light of lamps) {
      const {x,z,h} = light;
      const y = terrain.heightAt(x,z);
      if(!Number.isFinite(y))continue;
      const box = (bottom,w,height,d,hex) => {
        pivot.position.set(x,y+bottom+height*.5,z);
        pivot.scale.set(w,height,d);
        pivot.updateMatrix();
        mesh.setMatrixAt(n,pivot.matrix);
        mesh.setColorAt(n++,color.setHex(hex));
      };
      if(light.kind === 'edge') {
        box(-.05,.51,.119,.51,0x939390);
        box(.06,.099,h-.1,.099,0xe29d18);
        box(h-.07,.24,.065,.24,0x343b42);
        box(h-.005,.17,.121,.17,0xece7c9);
      } else {
        box(-.04,.92,.123,1.42,0x8e9193);
        box(.08,.14,h-.18,.14,0xd78c12);
        box(h-.149,.64,.26,.92,0xbfbfc1);
        box(h+.106,.7,.087,1.01,0xc54c29);
      }
    }
    mesh.count=n;
    mesh.instanceMatrix.needsUpdate=true;
    if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
    mesh.computeBoundingSphere();
  }
  return {mesh,ground,dispose(){
    mesh.removeFromParent();
    mesh.geometry.dispose();
    mesh.material.dispose();
    mesh.dispose();
  }};
}
