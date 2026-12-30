import { ease } from '../cut.js';
import { drives, HIT, streetTime } from './motion.js';

// One street clock, even across a cut. The lens widens all vertical views
// in portrait, so specify the desired film gate before handing it the view.
export function pursuitView(t, aspect, point, floor, reduced) {
  const time = streetTime(t);
  const [runner, first, second, last] = drives.map(drive => drive(time));
  const narrow = ease(1.55-aspect,0,1.05);
  function frame(name, eye, target, mm, stop, pull = 0) {
    const [x,y,z] = target;
    const height = floor(x,z);
    const gate = 20.25*Math.max(1,1.1/aspect);
    const angle = 360/Math.PI*Math.atan(gate/(2*mm));
    const fov = angle/(1 + .82*Math.max(0,1-aspect/1.6));
    const distance = Math.hypot(eye[0]-x,eye[1]-y,eye[2]-z) + pull;
    return {
      name, eye: point(eye[0],height+eye[1],eye[2]), target: point(x,height+y,z),
      fov, near:.15, far:255,
      focus:stop ? { distance, mm, stop } : null,
    };
  }
  if (reduced) {
    const x = (first.x+last.x)*.5, z = (first.z+last.z)*.5;
    return frame('overview',[x-20,48,z+9],[x,0,z],22);
  }
  if (t < 1.36) {
    // Compressed skyline. The BMW comes up on the camera car, patrols
    // stacked behind it. Hold the focus on the grille rather than the roof.
    const u = t/1.36, {x,z} = runner;
    return frame('approach',[x+34-13*u,1.52-.82*u,5.45-2*narrow],
      [x,.86,z-.54*(1-narrow)],182,1.8,-1.62);
  }
  if (t < 2.48) {
    // Drop to hub height alongside the first responding car.
    const u = (t-1.36)/1.12, {x,z} = first;
    return frame('intercept',[x+4.4-7.9*u,.58+.56*u,z+4.9+1.35*narrow],
      [x+.42,.8,z],29-4*narrow);
  }
  if (t < 3.76) {
    const u = (t-2.48)/1.28;
    return frame('pack',[last.x-14.8+1.6*u,10.6+2.6*u,last.z+8.6-5*narrow],
      [second.x-1.7,.76,second.z-1.2],23+4*narrow);
  }
  if (t < 5.16) {
    // The lens pans through the slide as the rear swings out.
    const u = (t-3.76)/1.4, {x,z} = runner;
    return frame('drift',[5.2-3*u,1.55-.86*u,13.3+9.2*u],
      [x+.54*(1-u),.88,z+.4],107-13*narrow,1.45,-.66);
  }
  if (t < 5.7) {
    const {x,z} = second;
    return frame('closing',[x-4.9,2.4,z+1.66],[first.x,.44,first.z],27);
  }
  if (t < 6.66) {
    // Keep the side impact in one take. A brief physical kick belongs
    // to the collision, after the sound mark, never before it.
    const age = Math.max(0,t-HIT);
    const kick = .16*Math.sin(56*age)*Math.exp(-9*age);
    const x = (first.x+second.x)*.5;
    return frame('impact',[-3.4+3.1*(t-HIT),6.95-1.6*(t-HIT),30.7],
      [x,.78+kick,(first.z+second.z)*.5],110-39*narrow,1.6,-.62);
  }
  if (t < 7.74) {
    const u = (t-6.66)/1.08;
    const x = (first.x+last.x)*.5, z = (second.z+last.z)*.5;
    return frame('spin',[x+1.6-4*u-12*narrow,16.3+2*u,z+7.5-5*narrow],
      [x,.4,z],20-3*narrow);
  }
  if (t < 8.72) {
    const {x,z} = last;
    return frame('escape',[3.8,1.02,36.8],[x,.88,z],143,1.65,-1.42);
  }
  // Leave with the surviving unit. Swing up above Hlaváčova, holding
  // both cars along the long axis of the frame on a phone.
  const u = (t-8.72)/1.48;
  const x = last.x, z = last.z;
  return frame('lift',[x+9+15*u*(1-narrow),7+44*u*u,z-12-10*u],
    [x,.75,z+4+20*u],24-5*u);
}
