import { Group } from 'three';
import { assembly } from './alley/model.js';
import { bay } from './alley/bay.js';
import { containers } from './alley/containers.js';
import { draught } from './alley/draught.js';

// window.js places the cat facing 2.27 radians left of the apartment
// frame. Recover that frame once, before the tabby leaves its mark.
const facing = -2.27;

function dress(slab,mobile) {
  const art=assembly(mobile);
  bay(art);
  containers(art);
  return art.finish(slab);
}

export function alley({ctx,root,ground,mobile,reduced}) {
  const yard=new Group(), slab=new Group();
  yard.name='Service alley';
  yard.visible=false;
  slab.name='Recycling bay';
  yard.add(slab);
  // Build during flight preparation. Attach only when the real window,
  // the ground and the animal's starting position have all been found.
  const map=dress(slab,mobile);
  const papers=draught(yard,mobile,reduced);
  let disposed=false;

  function place(anchor,yaw) {
    if (disposed) return;
    yard.position.copy(anchor);
    yard.rotation.y=yaw-facing;
    const c=Math.cos(yard.rotation.y), s=Math.sin(yard.rotation.y);
    function level(x,z) {
      const y=ground(anchor.x+c*x+s*z,anchor.z-s*x+c*z);
      return Number.isFinite(y) ? y-anchor.y : 0;
    }
    // A solid plinth spans the change from the raised road to the grass.
    // Tilt the complete set together to keep tyres and shadows on the slab.
    const left=level(-1.45,.95), right=level(4.1,.95);
    const slope=Math.max(-.045,Math.min(.045,(right-left)/5.55));
    slab.rotation.z=Math.atan(slope);
    slab.position.y=.078+Math.max(0,left+1.45*slope,right-4.1*slope,
      level(-1.45,2.77)+1.45*slope, level(1.33,2.77)-1.33*slope, level(4.1,2.77)-4.1*slope);
    papers.place(level);
    if (!yard.parent) root.add(yard);
  }

  function sample(u) {
    if (!yard.parent || disposed || !Number.isFinite(u)) return;
    papers.sample(u);
    yard.visible=true;
  }
  function hide() { yard.visible=false; }
  function dispose() {
    if (disposed) return;
    disposed=true;
    hide();
    yard.removeFromParent();
    yard.traverse(part=>{
      if (!part.isMesh) return;
      part.geometry.dispose();
      part.material.dispose();
    });
    map.dispose();
  }
  return {place,sample,hide,dispose};
}
