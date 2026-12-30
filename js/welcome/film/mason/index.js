import * as T from 'three';
import { byName, freeShots } from '../cut.js';
import { v } from './sculpt.js';
import { locate, pier, bore } from './wall.js';
import { hammer } from './drill.js';
import { mason } from './worker.js';
import { debris, START, STOP } from './debris.js';

const freeCut = freeShots.find(shot => shot.name === 'mason');
const ease = (t,a,b) => T.MathUtils.smoothstep(t,a,b);
function frame(t, reduced, aspect, origin) {
  // Slide past the tightening gloves into the flute. When the tool
  // backs out keep advancing along the west face into the AFI lift.
  const push = reduced ? .55 : ease(t,-.18,3.18);
  const lift = reduced ? 0 : ease(t,2.79,3.7);
  const narrow = Math.max(0,1-aspect/1.6);
  const target = v(-.236+.155*push+.026*lift+narrow*(-.014+.033*push),
    bore-.069+.052*push+.014*lift,0);
  const eye = v(-.579+.234*push+.047*lift,bore+.054-.082*push+.075*lift,
    .653-.275*push-.066*lift);
  const fov = 27.5-9.2*push+1.9*lift;
  // Account for the director's vertical FOV correction on narrow screens.
  const half = fov * Math.PI/360;
  const span = aspect * Math.tan(half*(1+narrow*.82));
  const width = 1.59-.28*push; // Include the trigger finger at first contact.
  eye.sub(target).multiplyScalar(Math.max(1,width*Math.tan(half)/span)).add(target);
  return {eye, view:{eye:eye.clone().add(origin).toArray(),target:target.add(origin).toArray(),fov}};
}
export function createShot({ctx, root, reduced, mobile, ground, extended}) {
  // Match the sound edit at real speed, including the first chips already in flight.
  const cut = extended && !reduced ? freeCut : byName.mason;
  const inPoint = cut.start - byName.mason.start;
  const duration = cut.end - cut.start;
  const stage = new T.Group();
  const site = locate(ctx,stage,ground);
  stage.name='mason-pernerka';
  const mat = new T.MeshBasicMaterial({vertexColors:true});
  const {hole,wall,shadow,powder} = pier(stage,mat,site);
  const drill = hammer(stage,mat);
  const pose = mason(stage,mat,drill);
  const spray = debris(stage,mobile,reduced);
  root.add(stage);
  let disposed = false;

  function sample(t) {
    if (disposed) return;
    t=inPoint+T.MathUtils.clamp(t,0,duration);
    const approach = 1-ease(t,0,START), pull = ease(t,STOP,3.20);
    const lower = ease(t,3.17,3.68);
    const press = ease(t,START-.155,START)*(1-ease(t,STOP-.185,STOP-.025));
    const hold = ease(t,.045,.42)*(1-ease(t,3.23,3.65));
    const drive = ease(t,START,START+.13)*(1-ease(t,STOP-.16,STOP));
    const rotation = T.MathUtils.clamp(t-START,0,STOP-START);
    const impact = drive*(.62*Math.sin(94*t)+.38*Math.sin(143*t))*(reduced ? .13 : 1);
    const feed = ease(t,START,STOP);
    const inspect = ease(t,3.12,3.66);
    const lean = ease(t,.06,1.01) - .62*ease(t,STOP,3.4) + .13*inspect + .038*drive*Math.sin(8*t);
    const kick = impact*.0058;
    const depth = .049*feed+.0027*drive*(1+impact);
    // Withdraw along the bore axis before lowering the live assembly.
    drill.tool.position.set(depth-.063*approach-.12*pull,bore-.018*approach-.058*lower,-.014*lower);
    drill.tool.rotation.set(approach*.03-.07*lower,.037*lower,.046*approach+kick-.11*lower);
    drill.grip(press,hold);
    drill.spin(rotation,STOP-START);
    const tip = drill.tool.position;
    const gap = Math.max(0,-tip.x);
    shadow.position.set(-.0023,tip.y-.155-gap*.77,tip.z-.09-gap*.47);
    shadow.material.opacity = 1-ease(gap,0,.14);
    shadow.visible = shadow.material.opacity>.01;
    const bite=ease(t,START,START+.115);
    hole.visible = t>START;
    hole.scale.setScalar(bite*(.74+.26*feed));
    powder.visible=hole.visible;
    powder.material.opacity=.19*bite+.67*ease(t,START+.09,STOP+.14);
    pose({lean,kick,inspect,breath:.004*Math.sin(4*t)});
    const {eye,view} = frame(t,reduced,ctx.camera?.aspect || 16/9,stage.position);
    const brightness = 1-.7*(ctx.sky?.nightK ?? 0);
    spray(t,eye,brightness);
    mat.color.setScalar(brightness);
    wall.material.color.setScalar(brightness);
    powder.material.color.setScalar(brightness);
    drill.tool.material.color.setScalar(brightness);
    return view;
  }

  function dispose() {
    if (disposed) return;
    disposed=true;
    stage.removeFromParent();
    const materials = new Set();
    stage.traverse(o => {
      if (!o.isMesh) return;
      if (o.isInstancedMesh) o.dispose();
      if (o.isSkinnedMesh) o.skeleton.dispose();
      o.geometry.dispose();
      materials.add(o.material);
    });
    for (const m of materials) {
      m.map?.dispose();
      m.dispose();
    }
  }
  return {sample,dispose};
}
