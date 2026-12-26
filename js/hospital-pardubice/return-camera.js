// Seconds of visible simulation. The walk finishes just as we come plumb
// over the apron. The eye stays on the street side until below the canopy.
const overhead = 3.75, tilt = 3.97, front = 5.72, turn = 6.05, back = 8.85;
export const returnDuration = firstPerson => back + (firstPerson ? .83 : 0);

function smooth(t) {
  return t <= 0 ? 0 : t >= 1 ? 1 : t*t*(3-2*t);
}
export const enterEyes = time => smooth((time - back) / .83);
export const facingEntrance = time => time < turn + 1.2;

function frame(camera, x, z, y, yaw, radius, height, aim) {
  camera.position.set(x + Math.sin(yaw)*radius, y + height, z + Math.cos(yaw)*radius);
  // lookAt with world up has no bearing directly overhead. Keep the entrance
  // at the top of the image even on frames with exactly zero radius.
  camera.rotation.set(-Math.atan2(height-aim, radius), yaw, 0, 'YXZ');
}

export function returnCamera(camera, player, outside, heading, time, compact) {
  const {x,z} = outside;
  const y = player.y;
  const yaw = heading - Math.PI;
  if (time <= tilt) {
    const t = Math.min(1,time/overhead);
    const height = 10.5 + (compact ? 70 : 125)*Math.pow(1-t,2.25);
    const reach = height * (compact ? .5 : .74)*(1-smooth((t-.42)/.58));
    frame(camera,x,z,y,yaw,reach,height,1.24);
  } else if (time < front) {
    const angle = Math.PI*.5*smooth((time-tilt)/(front-tilt));
    frame(camera,x,z,y,yaw,5.25*Math.sin(angle),1.62 + 8.88*Math.cos(angle),1.48-.24*Math.cos(angle));
  } else {
    orbit(camera,player,heading,(time-turn)/(back-turn));
  }
}

// The follow camera is computed as usual in main. Ease the final part of
// the arc into its actual position, after wall, zoom and canopy limits.
export function orbit(camera, player, heading, t) {
  if (t >= 1) return;
  const yaw = heading - Math.PI*(1-smooth(t));
  const radius = 5.25 - 2.4*smooth(t*2.15);
  const blend = smooth((t-.68)/.32);
  const {x,z} = player.pos;
  const eye = camera.position;
  eye.set(
    eye.x*blend + (x + Math.sin(yaw)*radius)*(1-blend),
    eye.y*blend + (player.y + 1.62)*(1-blend),
    eye.z*blend + (z + Math.cos(yaw)*radius)*(1-blend));
  const aim = 1.48 - .45*smooth(t*2) + .47*blend;
  camera.lookAt(x,player.y+aim,z);
}
