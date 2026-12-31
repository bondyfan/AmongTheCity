import * as THREE from 'three';
import { SITE } from './course.js';
import { sitePlan } from './site.js';
import { surface } from './surface.js';
import { scenery } from './scenery.js';

export function mountCircuit(scene,{terrain,mats}) {
  if(!terrain.ready(SITE.x,SITE.z) || !mats.flat)throw Error('Chybí terén autodromu.');
  const group=new THREE.Group(),plan=sitePlan(terrain);
  group.position.set(SITE.x,0,SITE.z);
  group.name='Autodrom Brno';
  function dispose() {
    group.removeFromParent();
    for(const child of group.children) {
      child.geometry.dispose();
      if(child.material===mats.flat)continue;
      child.material.map?.dispose();
      child.material.dispose();
    }
  }
  try {
    surface(group,plan,mats.flat);
    scenery(group,plan);
    scene.add(group);
    return {...plan,dispose};
  } catch(e) { dispose();throw e; }
}
