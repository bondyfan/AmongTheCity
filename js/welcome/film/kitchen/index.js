import { rim } from './rim.js';
import { bounce } from './lighting.js';
import * as T from 'three';
import { child, grandmother } from './actors.js';
import { portions } from './room.js';
import { stoveAction } from './stove.js';
import { ease, group, studio } from './studio.js';
import { flatVisit } from './flat.js';
import { finishes } from './finishes.js';
import { kitchenWindow, registerWindow } from './casement.js';
import { hockey, supper } from '../cut.js';
import { courtyard } from './courtyard.js';
import { hockeyRoom } from './hockey.js';
import { tracking } from './tracking.js';
import { frame } from './camera.js';
import { windowsill } from './windowsill.js';

export function createShot({ctx,root,reduced,mobile,extended}) {
  const stage=group(root,'Panel flat');
  const flat=flatVisit(ctx.world.interiors,stage,root);
  if(!flat) { stage.removeFromParent(); return; }
  const art=studio(mobile);
  art.finishes=finishes(art);
  const ride=extended && !reduced;
  let fan,cook,gran,first,second,table,sill,shadows,dropRim,closed=false;

  // Keep rain on the street side of the opening. The window flight
  // disables this local depth mask as soon as the lens leaves the room.
  const seal=art.mesh(stage,'Rain screen',art.plane,
    art.paint({transparent:true,opacity:0,depthWrite:true,colorWrite:false}));
  seal.renderOrder=39;
  seal.rotation.y=Math.PI;
  const releaseWindow=registerWindow(ctx,flat,stage,seal,art,ride);
  const access=kitchenWindow(ctx), at=new T.Vector3();
  function sample(t) {
    if(closed || !Number.isFinite(t)) return;
    const pane=access.open();
    if(!pane) return;
    const clock=T.MathUtils.clamp(t,-hockey.duration,supper.end-supper.start);
    // Keep the cooking and the children's run continuous across the two
    // shortened pauses between lines, including a seek from rehearsal.
    t=ride ? 1.61+1.4*Math.max(-1,clock)+.3*ease(clock,1.06,1.43)+.19*ease(clock,1.83,2.2)
      : T.MathUtils.clamp(t,0,6.8);
    if(!cook) {
      if(ride) fan=hockeyRoom(art,courtyard(art,stage,pane).room,mobile);
      table=portions(art,stage,flat.unit);
      sill=windowsill(art,stage,flat.unit,pane,reduced);
      cook=stoveAction(art,stage,reduced,flat.unit);
      gran=grandmother(art,stage,reduced);
      first=child(art,stage,'boy',reduced,table);
      second=child(art,stage,'girl',reduced,table);
      dropRim=rim(art,stage,flat.unit);
      shadows=bounce(art,stage,flat.unit,table,gran);
    }
    seal.visible=true;
    seal.scale.set(pane.w,pane.h,1);
    seal.position.set(pane.x,pane.y,pane.z);
    fan?.sample(clock+hockey.duration);
    sill(t);
    gran.sample(t,cook(t));
    // Bring both children out from behind the curtain in time to answer.
    first.sample(t,ride ? t+.98 : t);
    second.sample(t,ride ? t+.78 : t);
    shadows();
    // Read the aspect only. The director owns all camera transforms.
    const narrow=1-ease(ctx.camera?.aspect ?? (mobile ? .46 : 16/9),.47,1.25);
    const view=ride ? tracking(clock+hockey.duration,narrow,pane) : frame(t,reduced,narrow,flat.unit,pane,table);
    for(const key of view.room ? ['eye','target','room'] : ['eye','target']) {
      view[key]=at.fromArray(view[key]).applyMatrix4(stage.matrix).toArray();
    }
    return view;
  }
  function dispose() {
    if(closed) return;
    closed=true;
    fan?.dispose();
    dropRim?.();
    for(const c of [gran,first,second]) c?.dispose();
    releaseWindow();
    flat.dispose();
    stage.removeFromParent();
    art.dispose();
  }
  return { sample, dispose };
}
