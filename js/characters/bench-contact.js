import {Vector3} from 'three';
import {readVertex} from './sole.js';
import {solveLeg,adjustSkin} from './leg.js';

const profiles=new WeakMap();
const point=new Vector3();

// The back of the trouser leg in the bind pose becomes the underside
// of the thigh when seated. Keep the outermost points in narrow strips
// from mid-thigh up to the waistband, once per avatar.
function profile(av) {
  const {hipY,thigh}=av.rig.dims, pos=av.geometry.attributes.position;
  const bins=new Map();
  for(let i=0;i<pos.count;i++) {
    const x=pos.getX(i)/thigh, y=(pos.getY(i)-hipY)/thigh;
    if (Math.abs(x)>.49 || y<-.79 || y>.29) continue;
    const bin=Math.floor(x*8)+16*Math.floor(y*24);
    const prev=bins.get(bin);
    if (prev==null || pos.getZ(i)>pos.getZ(prev)) bins.set(bin,i);
  }
  const ids=[...bins.values()];
  profiles.set(av,ids);
  return ids;
}

// Solve around the two planted shoes. Measure the actual clothed surface
// above the boards, not a fixed allowance from the hip joint. Use scratch
// skin matrices so the final correction reaches the visible body only once.
export function benchLift(state,av,skin,scale,level,depth) {
  const ids=profiles.get(av) ?? profile(av);
  const trial=state.trial ??= new Float32Array(skin.length);
  let lift=0;
  for(let j=0;j<2;j++) {
    for(const f of state.legs) solveLeg(f,lift,1);
    trial.set(skin);
    adjustSkin(trial,av.rig.n,lift,state.links);
    let bottom=Infinity;
    for(const id of ids) {
      readVertex(av.geometry.attributes,trial,id,point);
      const v=depth-point.z*scale;
      if (v>-.21 && v<.24) bottom=Math.min(bottom,point.y*scale);
    }
    if (!Number.isFinite(bottom)) break;
    const error=level-bottom;
    if (Math.abs(error)<.002) break;
    lift=Math.min(.09,Math.max(-.08,lift*scale+1.23*error))/scale;
  }
  return lift;
}
