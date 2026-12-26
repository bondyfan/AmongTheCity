import { xAt, zAt, yaw } from '../../../miru-ultra/life/walks.js';
import { BUILDING_OVERRIDES } from '../../../building-overrides.js';
import { walkers } from '../walkers.js';
import { ease } from '../cut.js';
import { flock } from './flock.js';

const gate = BUILDING_OVERRIDES.find(site=>site.id==='zelena-brana');
const start = 195;

export function createShot({ctx,root,ground,mobile,reduced}) {
  const {world} = ctx;
  const [gx,gz] = gate.at;
  const cast = walkers(root,mobile);
  let birds;
  function dispose() { birds?.dispose(); cast.dispose(); }
  try {
    const y = ground(xAt(start,0),zAt(start,0));
    const top = world.terrain.heightAt(gx,gz)+gate.top;
    birds = flock(root,ground,start+5.25);
    root.userData.gate = gate.at;
    const paths = [
      ['f08',0,.66,3.68],['m07',15,-1.89,-1.42],['f01',23,2.05,1.16],
      ['m01',23.53,1.24,1.16],['m03',5,-5.7,1.18],['f03',9,6.73,-1.28],
      ['m04',32,-.86,-1.18],['f09',33.27,-1.74,-1.18],
    ].map(([id,u,v,speed])=>{
      const step=cast.add(id);
      return t=>{
        const a=start+u+speed*t, x=xAt(a,v), z=zAt(a,v);
        step(x,ground(x,z)+.01,z,yaw(speed,0),Math.abs(speed),t);
      };
    });
    return {
      sample(t) {
        for (const walk of paths) walk(t);
        birds.sample(t);
        const p = reduced ? .45 : t/3.85;
        const lift = reduced ? .63 : ease(t,.47,3.71);
        const u=start-1.96+p*12.36, v=-.77+lift*.82;
        const x=xAt(u,v), z=zAt(u,v), h=y+.57+lift*2.62;
        // Tilt along the real sight line so the tower is framed above the
        // runner. Never interpolate look-at points hundreds of metres apart.
        const angle=Math.atan2(gz-z,gx-x)+.092*(1-lift);
        const slope=(1-lift)*.028+lift*(top-h)*.68/Math.hypot(gx-x,gz-z);
        return {
          eye:[x,h,z],target:[x+Math.cos(angle)*14,h+slope*14,z+Math.sin(angle)*14],
          fov:47-16*lift,
        };
      },dispose,
    };
  } catch (error) { dispose(); throw error; }
}
