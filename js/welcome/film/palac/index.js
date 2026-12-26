import { BASE, gates, worldAt } from '../../../palac/plan.js';
import { walkers } from '../walkers.js';
import { ease } from '../cut.js';
import { glaze } from './glass.js';

const door = gates[0];
function point(u,h,v) {
  const {x,z} = worldAt(door.u+u,door.v+v);
  return [x,BASE+h,z];
}

export function createShot({ctx,root,mobile,reduced,ground}) {
  const mall = ctx.world.interiors?.palac;
  if (!mall || mall.k.root.parent!==ctx.scene) return;
  root.userData.door = worldAt(door.u,door.v);
  // Warm the actual gallery at its outer streaming tier. The player remains
  // at the station, outside the range for visitors and moving escalators.
  if (!mall.ready) {
    mall.stream(root.userData.door,200,mall.detail);
    for (const {group} of mall.sections) group.visible=false;
  }
  const reveal = new Set();
  const cast = walkers(root,mobile);
  try {
    const routes = [
      ['f09','bag',.14,.72,1.28,.27],
      ['m05',null,.51,-.14,1.32,.27],
      ['f03',null,4.32,-1.69,-1.25,.25],
      ['m12','phone',5.13,-1.21,-1.16,.19],
      ['f01','bag',3.3,-8.4,.35,1.52],
      ['m01',null,2.38,-4.88,.08,-1.41],
      ['f08',null,5.43,6.85,-.16,-1.14],
      ['m03',null,4.59,7.44,-.16,-1.28],
      ['m07',null,4.6,-11.72,.1,1.27],
    ].map(([id,prop,u,v,du,dv])=>{
      const step = cast.add(id,prop);
      const [x,,z] = point(u,0,v), [x1,,z1] = point(u+du,0,v+dv);
      const speed = Math.hypot(du,dv), yaw = Math.atan2(x-x1,z-z1);
      return t=>{
        const px=x+(x1-x)*t, pz=z+(z1-z)*t;
        const level=mall.solid.floor(px,pz,BASE+1);
        step(px,(Number.isFinite(level) ? level : ground(px,pz))+.012,pz,yaw,speed,t);
      };
    });
    let restore;
    return {
      sample(t) {
        if (mall.k.root.parent!==ctx.scene || !mall.k.root.visible) return;
        restore ??= glaze(mall.k);
        // The main door faces zone 1. Leave the far shop interiors asleep.
        for (const {level,group} of mall.sections) {
          if (level!==0 || group.visible || (group.name.startsWith('Pasáž ') && group.name!=='Pasáž 1')) continue;
          reveal.add(group);
          group.visible=true;
        }
        for (const walk of routes) walk(t);
        // Back across Masarykovo náměstí to the start of Třída Míru
        // (994.5, -495.7). Clear the trolley wires before crossing the road.
        const p = reduced ? .63 : ease(t,-1.1,3.8);
        const narrow = Math.min(1,Math.max(0,1-ctx.camera.aspect));
        return {
          eye:[972.6+27.1*p,BASE+3.46+10.53*p,-514.6+19.4*p],
          target:point(-1.6-2.15*p,7.52+1.12*p,-2.36+3.91*p),
          fov:49.5-9.5*p+3*narrow,
          // The entire view ends at the two wings. Avoid uploading the
          // kilometre of town behind them on the first frame of the cut.
          far:185,
        };
      },
      dispose() {
        restore?.();
        for (const section of reveal) section.visible=false;
        cast.dispose();
      },
    };
  } catch (error) { cast.dispose(); throw error; }
}
