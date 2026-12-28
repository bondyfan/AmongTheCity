import { Group } from 'three';
import { aerial } from './camera.js';
import { convoy } from './cars.js';
import { streetTime } from './motion.js';
import { traces } from './traces.js';
import { clearJunction } from './traffic.js';

// Tile 0_-1, the junction outside the apartment seen in the window shot.
// The last 55 m of Palackého give the local axes for the entire take.
const X = 342.5, Z = -243.7;
const bearing = Math.atan2(22.2,50.3);
const c = Math.cos(bearing), s = Math.sin(bearing);

export function createShot({ctx,root,ground,mobile,reduced}) {
  const stage = new Group();
  const base = ground(X,Z);
  stage.name = 'pursuit/junction';
  stage.rotation.y = bearing;
  stage.position.set(X,base,Z);
  root.add(stage);

  const point = (x,y,z) => [X+c*x+s*z,base+y,Z-s*x+c*z];
  // Use the tyre surface, including the intersection pad and road grade.
  // CityWorld reuses the result object. Keep only the scalar height.
  function floor(x,z) {
    const u = X+c*x+s*z, v = Z-s*x+c*z;
    const world = ctx.world;
    const near = world?.terrain?.heightAt?.(u,v) ?? base;
    const h = world?.surfaceY?.(u,v,near+1)?.y;
    return (Number.isFinite(h) ? h : ground(u,v)) - base;
  }
  const assets = new Set();
  const traffic = clearJunction(ctx,X,Z);
  function own(asset) { assets.add(asset); return asset; }
  let closed = false;
  function dispose() {
    if (closed) return;
    closed = true;
    traffic.restore();
    stage.removeFromParent();
    for (const asset of assets) asset.dispose();
    assets.clear();
  }
  try {
    const levels = [floor(-119,0),floor(0,0),floor(-2,50)];
    const cars = convoy(stage,floor,own,reduced);
    const effects = traces(stage,cars.wheels,floor,own,mobile,reduced);
    // Both neighbours are hard cuts. Keep the aerial moving even when
    // the title footage is unavailable and the station flight follows.
    function sample(t,from,to) {
      if (closed) return;
      t = Math.max(0,Math.min(10.2,t));
      const time = streetTime(t);
      cars.sample(time);
      effects(time);
      traffic.frame();
      return aerial(t,ctx.camera?.aspect || (mobile ? .46 : 16/9),point,levels,reduced);
    }
    return { sample, dispose };
  } catch (error) {
    dispose();
    throw error;
  }
}
