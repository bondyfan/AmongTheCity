import * as T from 'three';
import { v } from './sculpt.js';
import { locate, pier, bore } from './wall.js';
import { hammer } from './drill.js';
import { mason } from './worker.js';
import { debris, START, STOP } from './debris.js';

const ease = (t,a,b) => T.MathUtils.smoothstep(t,a,b);
function frame(t, reduced, aspect, origin) {
  // One continuous macro take. Slide past the support hand, track the
  // flute as it feeds, then hold the broken edge as the tool backs out.
  const push = reduced ? .55 : ease(t,-.21,2.77);
  const pull = reduced ? 0 : ease(t,2.83,3.83);
  const narrow = Math.max(0,1-aspect/1.6);
  const target = v(-.19+.106*push-.026*pull+narrow*.029,
    bore-.068+.054*push+.006*pull,0);
  const eye = v(-.646+.271*push-.122*pull,bore+.041-.075*push+.072*pull,
    .562-.188*push+.052*pull);
  const fov = 23-4.8*push+2*pull;
  // Account for the director's vertical FOV correction on narrow screens.
  const half = fov * Math.PI/360;
  const span = aspect * Math.tan(half*(1+narrow*.82));
  eye.sub(target).multiplyScalar(Math.max(1,1.31*Math.tan(half)/span)).add(target);
  return {eye, view:{eye:eye.clone().add(origin).toArray(),target:target.add(origin).toArray(),fov}};
}
export function createShot({ctx, root, reduced, mobile, ground}) {
  const stage = new T.Group();
  const site = locate(ctx,stage,ground);
  stage.name='mason-pernerka';
  const mat = new T.MeshBasicMaterial({vertexColors:true});
  const {hole,wall,shadow} = pier(stage,mat,site);
  const drill = hammer(stage,mat);
  const pose = mason(stage,mat,drill);
  const spray = debris(stage,mobile,reduced);
  root.add(stage);
  let disposed = false;

  function sample(t) {
    if (disposed) return;
    t=T.MathUtils.clamp(t,0,3.7);
    const approach = 1-ease(t,0,START), pull = ease(t,STOP,3.24);
    const lower = ease(t,3.17,3.68);
    const drive = ease(t,START,START+.08)*(1-ease(t,STOP-.06,STOP));
    const rotation = T.MathUtils.clamp(t-START,0,STOP-START);
    const impact = drive*(.62*Math.sin(94*t)+.38*Math.sin(143*t))*(reduced ? .13 : 1);
    const feed = ease(t,START,STOP);
    const lean = ease(t,.06,1.01) - .56*pull + .09*drive*Math.sin(8*t);
    const kick = impact*.005;
    const depth = .049*feed+.0027*drive*(1+impact);
    // Withdraw along the bore axis before lowering the live assembly.
    drill.tool.position.set(depth-.063*approach-.12*pull,bore-.018*approach-.035*lower,-.007*lower);
    drill.tool.rotation.set(approach*.03-.038*lower,0,.046*approach+kick-.095*lower);
    drill.spin(rotation);
    const tip = drill.tool.position;
    const gap = Math.max(0,-tip.x);
    shadow.position.set(-.0023,tip.y-.155-gap*.77,tip.z-.09-gap*.47);
    shadow.material.opacity = 1-ease(gap,0,.14);
    shadow.visible = shadow.material.opacity>.01;
    hole.visible = t>START;
    hole.scale.setScalar(ease(t,START,START+.13)*(.64+.36*feed));
    pose({lean,kick,breath:.004*Math.sin(4*t)});
    const {eye,view} = frame(t,reduced,ctx.camera?.aspect || 16/9,stage.position);
    spray(t,eye);
    const brightness = 1-.7*(ctx.sky?.nightK ?? 0);
    mat.color.setScalar(brightness);
    wall.material.color.setScalar(brightness);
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
