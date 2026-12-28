import { Vector3 } from 'three';
import { kitchenWindow } from '../kitchen/casement.js';
import { alley } from './alley.js';
import { tabby } from './tabby.js';
import { ease, mix, point } from './paths.js';

// Each key gives time, position and velocity in apartment coordinates.
// Cubic Hermite segments share their tangents, even when a cue is skipped.
function track(keys,u) {
  let i=1;
  while (u>keys[i][0]) i++;
  const [a,p,v]=keys[i-1], [b,q,w]=keys[i];
  const dt=b-a, t=(u-a)/dt;
  return p.map((x,j)=>mix(x,q[j],t*t*(3-2*t)) +
    dt*t*(1-t)*((1-t)*v[j]-t*w[j]));
}

function plan(access,from,ground,animal,yard) {
  const {stage}=access, matrix=stage.matrix.clone();
  const inverse=matrix.clone().invert();
  const start=point(from.eye).applyMatrix4(inverse);
  const look=point(from.target).applyMatrix4(inverse).sub(start).normalize();
  // The mapped block turns at x=-3.0. Stay on the courtyard side of
  // both walls. The window is already open throughout the family shot.
  if (start.z > -4.9) return;
  const anchor=new Vector3(6.96,0,-14.48).applyMatrix4(matrix);
  const road=ground(anchor.x,anchor.z);
  if (!Number.isFinite(road) || !access.open()) return;
  const h=road+.003-anchor.y;
  anchor.y=road+.003;
  animal.position.copy(anchor);
  animal.rotation.y=stage.rotation.y-2.27;
  yard.place(anchor,animal.rotation.y);

  // Peel away to the right, follow the bend to the service road, then
  // slow to the cat’s eye level. Cut before the camera passes its nose.
  const path=[
    [0,start.toArray(),[-9.6,0,-6]],
    [.22,[-1.28,start.y-.19,-8.34],[-2.8,-2,-18]],
    [.43,[-.34,h+2.81,-12.56],[14.5,-10.4,-19.5]],
    [.62,[3.53,h+.91,-15.08],[21.4,-5.7,-5.2]],
    [.74,[5.53,h+.45,-15.34],[12.6,-1.37,0]],
    [3.8/4.8,[6.04,h+.378,-15.33],[6,-.52,.17]],
  ];
  // Unwrap yaw around the jamb and finish on the turned head.
  const aim=[
    [0,[Math.atan2(-look.x,look.z),Math.asin(look.y)],[5.7,0]],
    [.27,[3,-.28],[6.9,-.65]],
    [.52,[4.49,-.31],[3.4,.77]],
    [.68,[4.98,-.21],[2.5,-.05]],
    [.74,[5.24,-.107],[3.7,.98]],
    [3.8/4.8,[5.455,-.072],[2.65,.34]],
  ];
  return {path,aim,matrix};
}

export function windowFlight(ctx,root,ground,mobile,reduced) {
  const yard=alley({ctx,root,ground,mobile,reduced});
  const cat=tabby(mobile);
  root.add(cat.animal);
  cat.animal.visible=false;
  let route;
  function sample(u,from) {
    if (!from) {
      hide();
      return null;
    }
    const access=kitchenWindow(ctx);
    if (route && !cat.animal.visible && !access?.open()) return null;
    if (!route && access) route=plan(access,from,ground,cat.animal,yard);
    if (!route) return null;
    u = reduced ? .7 : Math.min(3.8/4.8,u*(3.8/4.8));
    const {path,aim,matrix}=route;
    const aspect=ctx.camera?.aspect ?? (mobile ? .5 : 16/9);
    const narrow=1-ease(aspect,.48,1.15);
    const eye=point(track(path,u));
    const [pan,tilt]=track(aim,u);
    const yaw=pan;
    const dir=new Vector3(-Math.sin(yaw)*Math.cos(tilt),Math.sin(tilt),Math.cos(yaw)*Math.cos(tilt));
    if (access?.seal) access.seal.visible=false;
    cat.animal.visible=true;
    yard.sample(u);
    cat.pose(u/(3.8/4.8),reduced,ctx.sky);
    if (u===0) return {...from,interior:false};
    const far=mix(from.far ?? 14,185,ease(u,0,.24));
    const street=mix(59-2*narrow,33,ease(u,.48,.76));
    return {
      target:eye.clone().add(dir).applyMatrix4(matrix).toArray(),
      eye:eye.applyMatrix4(matrix).toArray(),interior:false,far,
      fov:mix(from.fov,street,ease(u,0,.28)),
    };
  }
  function hide() {
    if (!cat.animal.visible) return;
    cat.animal.visible=false;
    yard.hide();
    kitchenWindow(ctx)?.restore();
  }
  return {sample,hide,dispose(){hide();yard.dispose();cat.dispose();}};
}
