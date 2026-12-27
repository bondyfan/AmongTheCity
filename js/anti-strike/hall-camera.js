import { MathUtils,PerspectiveCamera,Quaternion,Vector3 } from 'three';
import { HALL } from './hall-site.js';
import { spawn } from './match-route.js';

const {smoothstep,lerp}=MathUtils;
const lens=new PerspectiveCamera(),target=new Vector3(),tilt=new Quaternion(),right=new Vector3(1,0,0);
export const hallOriginZ=64,eyeHeight=1.55,entryFov=67;

// Render only. Keep the walker, aim, multiplayer pose and city camera at
// their actual station. Move above the group, then meet the prepared lens.
export function projectionCamera(camera,tickets) {
  if(tickets?.phase!=='dream')return camera;
  const progress=tickets.progress;
  const index=tickets.party.players.indexOf(tickets.net.uid);
  if(index<0)return camera;
  const seat=spawn(index);
  // Use the short pause before the shared projection to look up at the
  // trusses. The capsule reader and its sign retract below the sightline.
  const orient=smoothstep(tickets.clock()-tickets.start,-440,610);
  const move=smoothstep(progress,.025,.85),settle=smoothstep(progress,.45,.855);
  lens.copy(camera,false);
  target.set(HALL.x+seat.z,HALL.y+eyeHeight,HALL.z+hallOriginZ-seat.x);
  lens.position.lerp(target,move);
  lens.position.y+=2.05*Math.sin(Math.PI*move);
  lens.quaternion.slerp(tilt.setFromAxisAngle(right,.175*(1-settle)),orient);
  lens.fov=lerp(camera.fov,entryFov,orient);
  // Avoid the local avatar. Keep the near plane short of the lower edge
  // of the deck (2.34 m at the final eye height and field of view).
  lens.near=lerp(camera.near,2.1,settle);
  lens.far=Math.max(360,camera.far);
  lens.updateProjectionMatrix();
  return lens;
}
