import * as THREE from 'three';
import { INTRO_MS } from './start-timing.js';

// Coordinates relative to the Octavia, in metres forward, right and up.
// updateCamera has already solved the current chase pose on this frame.
// Leave its rig, projection and inputs intact, including a resize mid-shot.
export function startCamera(camera) {
  const aim=new THREE.Vector3(), chase=new THREE.Vector3(), rotation=new THREE.Quaternion();
  function point(out,car,f,r,h) {
    const s=Math.sin(car.heading), c=Math.cos(car.heading);
    return out.set(car.x-f*s+r*c,car.y+h,car.z-f*c-r*s);
  }
  return (car,{intro,remaining})=>{
    if (remaining<=1200) return;
    const narrow=Math.max(0,1-camera.aspect/1.35);
    if (intro>1200) {
      // Slider across the headlamp and grille.
      const k=(INTRO_MS-intro)/1200;
      point(camera.position,car,3.55+k*.43+narrow,-1.62+k*1.52,.46+k*.34);
      point(aim,car,1.98,-.52+k*.49,.67+k*.12);
    } else if (intro) {
      // Reverse angle from beside the bonnet towards the station forecourt.
      const k=1-intro/1200;
      point(camera.position,car,2.97+.94*k,-.05-.61*k-2*narrow,.94+.36*k);
      point(aim,car,4.38+.21*k,3.45,1.39);
    } else {
      // Swing up past the rear quarter and settle exactly onto the live rig.
      chase.copy(camera.position);
      rotation.copy(camera.quaternion);
      const k=1-(remaining-1200)/1800;
      point(camera.position,car,-3.95-2*k-narrow,-2.62+2*k,1.1+k*1.55);
      point(aim,car,1.65-k,.36,.95);
      camera.lookAt(aim);
      const blend=k*k*(3-2*k);
      camera.position.lerp(chase,blend);
      camera.quaternion.slerp(rotation,blend);
      return;
    }
    camera.lookAt(aim);
  };
}
