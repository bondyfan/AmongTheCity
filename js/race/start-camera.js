import * as THREE from 'three';
import { INTRO_MS } from './start-timing.js';

// Metres right and forward of the Octavia, on the station apron. Keep
// the starter's right shoulder in front of the gap between the two rows.
export const OFFICIALS=[[2.97,4.65],[3.64,1.93]];

// The live rig is solved before every call. Cut back to it before the
// last cue, without touching its dampers, zoom, projection or controls.
export function startCamera(camera) {
  const aim=new THREE.Vector3();
  function point(out,car,f,r,h) {
    const s=Math.sin(car.heading), c=Math.cos(car.heading);
    return out.set(car.x-f*s+r*c,car.y+h,car.z-f*c-r*s);
  }
  return (car,{intro,remaining})=>{
    if (remaining<=1190) return;
    const narrow=THREE.MathUtils.clamp((1.32-camera.aspect)/.92,0,1);
    const [right,forward]=OFFICIALS[0];
    const reel=intro/INTRO_MS;
    if (reel>.54) {
      // Skim the driver's headlight, following the chrome up to the driver.
      const k=(1-reel)/.46;
      point(camera.position,car,3.04+.76*k+.94*narrow,-1.98+1.91*k,.32+.44*k);
      point(aim,car,1.81,-.65+.55*k,.61+.26*k);
    } else if (reel>0) {
      // Reverse from the bonnet, opening up the forecourt and grandstand.
      const k=1-reel/.54;
      point(camera.position,car,2.25+1.44*k,-1.23+.82*k-.85*narrow,.68+.34*k);
      point(aim,car,3.14+.52*k+.9*narrow,3.55,1.11+.13*k);
    } else {
      // A low moving two-shot of face and pistol. Follow the lift, with
      // room between them for the numeral, even as the phone rotates.
      const k=Math.max(0,(3000-remaining)/1810);
      const up=THREE.MathUtils.smoothstep(k,.16,.91);
      const radius=1.13+.35*up+.69*narrow;
      const arc=.27+.52*k;
      point(camera.position,car,forward-radius*Math.cos(arc),right-radius*Math.sin(arc),1.42-.26*k);
      point(aim,car,forward-.12,right-.09-.09*narrow,1.42+.12*up);
    }
    camera.lookAt(aim);
  };
}
