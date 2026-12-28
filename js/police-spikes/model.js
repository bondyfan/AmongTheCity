import * as THREE from 'three';
import { parts } from '../police-gear-parts.js';

// The folding links and staggered steel teeth are one assembly. Scale only
// the moving span, anchored at the kerb where the case and beacons stay.
export function makeStrip() {
  const links = parts(), trim = parts();
  const black = 0x171b22, steel = 0xd7e2ea, yellow = 0xffc510;
  for (let i=0; i<12; i++) {
    const x = (i+.5)*.25 - 1.5;
    for (const sign of [-1,1]) {
      links.box(black,.39,.033,.053,x,.034+sign*.012,0,0,sign*.76);
      links.plate(steel,.054,.145,.05,x+sign*.058,.115,sign*.065,.005,.006,-sign*.016);
      links.box(i%2 ? black : yellow,.249,.058,.045,x,.036,sign*.147);
    }
    links.tube(yellow,.032,.02,x,.073,0);
  }
  // Weighted case and two striped delineators at the outer end, also
  // visible over the bonnet when the road itself is foreshortened.
  trim.box(black,.28,.18,.51,0,.09,0);
  trim.box(yellow,.30,.05,.53,0,.18,0);
  for (const z of [-.65,.65]) {
    trim.box(black,.32,.055,.32,0,.03,z);
    for (let i=0; i<5; i++) {
      const w = .22-.032*i;
      trim.plate(i%2 ? 0xf6fcff : 0xff5100,w,.135,w,0,.122+i*.135,z,w-.032,w-.032);
    }
    trim.tube(yellow,.057,.086,0,.774,z);
  }
  const group = new THREE.Group();
  group.name = 'Police spike strip';
  const span = new THREE.Mesh(links.geometry(),new THREE.MeshStandardMaterial({
    vertexColors:true, roughness:.5, metalness:.24,
  }));
  const caseMesh = new THREE.Mesh(trim.geometry(),new THREE.MeshStandardMaterial({
    vertexColors:true, roughness:.65,
  }));
  span.receiveShadow = caseMesh.receiveShadow = true;
  group.add(span,caseMesh);
  return {
    group,
    place(p) {
      group.position.set(p.x,p.y+.023,p.z);
      group.rotation.set(0,p.heading,p.roll,'YXZ');
      caseMesh.position.x = p.side*p.width/2;
    },
    extend(fraction) {
      span.scale.x = 2*Math.abs(caseMesh.position.x)*fraction/3;
      span.position.x = caseMesh.position.x*(1-fraction);
    },
    dispose() {
      group.removeFromParent();
      for (const mesh of group.children) {
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
    },
  };
}
