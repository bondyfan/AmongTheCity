import { barMaterial } from './obsluha/cast.js';
import { station } from './obsluha/service.js';

// A studio without an explicit anchor still has the club counter's collider.
// The restaurant counter is shorter and has a different seating plan.
function clubCounter(solids) {
  const slab=solids?.find(b=>b.y0===0 && b.y1===1.14 &&
    Math.abs(b.x1-b.x0-5.74)<.001 && Math.abs(b.z1-b.z0-.78)<.001);
  return slab && {x:(slab.x0+slab.x1)/2,z:(slab.z0+slab.z1)/2};
}

// The hall owns the clock, the interaction at the counter and the shared cast.
export function makeNightBar({T,root,clock,solids,nightCounter=clubCounter(solids)}) {
  if(!nightCounter)return {step(){},dispose(){}};
  const bar=new T.Group();
  bar.name='Noční obsluha';
  bar.position.set(nightCounter.x,0,nightCounter.z);
  bar.rotation.y=nightCounter.yaw??0;
  bar.visible=false;
  root.add(bar);
  const stations=[];
  let material,disposed=false;
  return {
    step(t,{x,y=0,z},show) {
      if(disposed)return;
      const poolGallery=x>=16.3 && z>=-3.2;
      bar.visible=(y<2.42 || poolGallery) && x>=-7 && x<=29 && z>=-12 && z<=10.55;
      if(!bar.visible)return;
      if(!material) {
        material=barMaterial(T,clock);
        for(let i=0;i<2;i++)stations.push(station(T,bar,material,i));
      }
      for(const pair of stations)pair.step(t,show);
    },
    dispose() {
      if(disposed)return;
      disposed=true;
      for(const pair of stations)pair.dispose();
      material?.dispose();
      bar.clear();
      bar.removeFromParent();
    }
  };
}
