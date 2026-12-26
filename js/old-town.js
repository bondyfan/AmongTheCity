import { lanterns } from './old-town-lanterns.js';
import { cafes } from './old-town-cafes.js';
import { squareVisitors } from './old-town-visitors.js';
import { panorama } from './old-town-panorama.js';
import { oldTownLight } from './old-town-light.js';
import { updateSquare } from './staromak/square.js';

let current;
export function updateOldTown(scene, world, eye, night, pools, dt, enabled, settings, season, ms) {
  const d = Math.hypot(eye.x+95620,eye.z+6180);
  updateSquare(scene,world,d,settings,season,ms);
  if(current && (!enabled || d>320 || current.world!==world || current.scene!==scene)) {
    current.layers.forEach(layer=>layer.dispose());
    current=null;
  }
  if(!enabled || d>320 || !pools)return;
  if(!current && d<280 && world.terrain.ready(-95620,-6180)){
    current={world,scene,layers:[panorama(scene,world),oldTownLight(scene,pools),lanterns(scene,pools),cafes(scene,world),squareVisitors(scene,world)]};
  }
  const blend=Math.min(1,Math.max(0,(280-d)/130));
  current?.layers.forEach(layer=>layer.update(night,blend,dt,eye,settings));
}
