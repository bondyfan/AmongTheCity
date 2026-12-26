import * as T from 'three';
import { child, grandmother } from './actors.js';
import { portions } from './room.js';
import { stoveAction } from './stove.js';
import { ease, group, studio } from './studio.js';
import { flatVisit } from './flat.js';
import { finishes } from './finishes.js';

function frame(t,reduced,narrow,r) {
  const x=r-1.165;
  if(t<2.08) {
    const k=reduced ? .5 : ease(t,0,2.24);
    return {eye:[x-.515+.069*k,1.411,-.705-.107*k],target:[x,1.132,-.57],fov:26+10*narrow};
  }
  if(t<3.41) {
    const k=reduced ? .5 : ease(t,1.94,3.62);
    return {eye:[x+.363-.102*k,1.829,-1.835-.092*k],
      target:[x+.029,1.307+.048*k,-.724],fov:29+6*narrow};
  }
  // The door opens into the gap between the wardrobe and the worktop.
  const k=ease(t,3.47,6.6);
  const trail=reduced ? 0 : k;
  return {eye:[-1.162+.947*trail,1.401+.094*trail,-.199-.208*trail],
    target:[-.214+1.307*k,1.021-.164*k,-1.621-.486*k],fov:43-11*trail+11*narrow};
}

export function createShot({ctx,root,reduced,mobile,ground}) {
  const stage=group(root,'Panel flat');
  const flat=flatVisit(ctx.world.interiors,stage,root);
  if(!flat) { stage.removeFromParent(); return; }
  const art=studio(mobile);
  art.finishes=finishes(art);
  let cook,gran,first,second,closed=false;

  // The city's precipitation is camera-relative. Seal the interior in
  // depth after steam and before drops (order 40), inside their near fade.
  // Never toggle shared weather or depend on its state at the time of a skip.
  const seal=art.mesh(stage,'Rain screen',new T.PlaneGeometry(6,6),
    art.paint({transparent:true,opacity:0,depthWrite:true,colorWrite:false}));
  seal.renderOrder=39;
  const at=new T.Vector3(), forward=new T.Vector3(), normal=new T.Vector3(0,0,1);
  function sample(t) {
    if(closed || !flat.show()) return;
    if(!cook) {
      const table=portions(art,stage,flat.unit);
      cook=stoveAction(art,stage,reduced,flat.unit);
      gran=grandmother(art,stage,reduced);
      first=child(art,stage,'boy',reduced,table);
      second=child(art,stage,'girl',reduced,table);
    }
    gran.sample(t,cook(t));
    first.sample(t);
    second.sample(t);
    // Read the aspect only. The director owns all camera transforms.
    const narrow=1-ease(ctx.camera?.aspect ?? (mobile ? .46 : 16/9),.47,.84);
    const view=frame(t,reduced,narrow,flat.unit.span/2);
    at.fromArray(view.eye);
    forward.fromArray(view.target).sub(at).normalize();
    seal.position.copy(at).addScaledVector(forward,.585);
    seal.quaternion.setFromUnitVectors(normal,forward.negate());
    for(const key of ['eye','target']) {
      view[key]=at.fromArray(view[key]).applyMatrix4(stage.matrix).toArray();
    }
    return view;
  }
  function dispose() {
    if(closed) return;
    closed=true;
    for(const c of [gran,first,second]) c?.dispose();
    flat.dispose();
    stage.removeFromParent();
    art.dispose();
  }
  return { sample, dispose };
}
