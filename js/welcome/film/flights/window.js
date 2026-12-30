import { Vector3 } from 'three';
import { departure } from '../kitchen/tracking.js';
import { descent } from '../cut.js';
import { kitchenWindow } from '../kitchen/casement.js';
import { pursuitFocus } from '../pursuit/focus.js';
import { alley } from './alley.js';
import { tabby } from './tabby.js';
import { ease, mix, point, track } from './paths.js';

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

  if (from.tracking) {
    // Continue along +X past the kitchen. Keep the bins on the far
    // side of the lens and turn only the animal towards the new approach.
    animal.rotation.y=stage.rotation.y-1.18;
    const [dx,dz,pan]=departure, seconds=descent.duration;
    const path=[
      [0,start.toArray(),[dx*seconds,0,dz*seconds]],
      [.32,[3.54,h+3.89,-9.6],[3.1,-6,-9.6]],
      [.66,[4.62,h+1.43,-12.97],[3.65,-5.7,-6.84]],
      [.87,[5.42,h+.53,-13.79],[3.65,-2.14,-1.7]],
      [1,[5.83,h+.378,-13.96],[2.25,-.32,-.87]],
    ];
    const aim=[
      [0,[Math.atan2(-look.x,look.z),Math.asin(look.y)],[-pan*seconds,0]],
      [.32,[-1.48,-.55],[-3.97,-1.13]],
      [.53,[-1.929,-.63],[-.65,.28]],
      [.76,[-1.98,-.315],[-.07,1.66]],
      [1,[-2,-.072],[-.04,.21]],
    ];
    return {path,aim,matrix};
  }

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
  const focus=pursuitFocus(ctx.camera,root,mobile);
  const gaze=new Vector3();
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
    const progress=reduced ? .7/(3.8/4.8) : u;
    // The paper and the legacy camera use the original alley timeline.
    u=progress*(3.8/4.8);
    const rail=from.tracking ? progress : u;
    const {path,aim,matrix}=route;
    const aspect=ctx.camera?.aspect ?? (mobile ? .5 : 16/9);
    const narrow=1-ease(aspect,.48,1.15);
    const eye=point(track(path,rail));
    const [pan,tilt]=track(aim,rail);
    const yaw=pan;
    const dir=new Vector3(-Math.sin(yaw)*Math.cos(tilt),Math.sin(tilt),Math.cos(yaw)*Math.cos(tilt));
    if (access?.seal) access.seal.visible=false;
    cat.animal.visible=true;
    yard.sample(u);
    cat.pose(progress,reduced,ctx.sky);
    const aperture=from.tracking && !reduced ? ease(progress,.55,.88) : 0;
    if (!aperture) focus.set(null);
    if (u===0) return {...from,interior:false};
    const far=mix(from.far ?? 14,185,ease(u,0,.24));
    const street=mix(59-2*narrow,33,ease(u,.48,.76));
    const fov=mix(from.fov,street,ease(u,0,.28));
    const target=eye.clone().add(dir).applyMatrix4(matrix);
    eye.applyMatrix4(matrix);
    if (aperture) {
      // Pull focus continuously onto the animated eyes. Depth is measured
      // along the lens axis even while looking down into the street.
      const distance=cat.gaze(gaze).sub(eye).dot(dir.subVectors(target,eye).normalize());
      const mm=10.125/Math.tan(fov*Math.PI/360);
      focus.set(distance>.2 ? {distance,mm,stop:2.8/aperture} : null);
    }
    return {
      target:target.toArray(),eye:eye.toArray(),interior:false,far,fov,
    };
  }
  function hide() {
    focus.dispose();
    if (!cat.animal.visible) return;
    cat.animal.visible=false;
    yard.hide();
    kitchenWindow(ctx)?.restore();
  }
  return {sample,hide,dispose(){hide();yard.dispose();cat.dispose();}};
}
