import { Group, Vector3 } from 'three';
import { avatar } from '../../../characters/avatars.js';
import { actor } from './cast.js';
import { framing } from './framing.js';
import { bottle, cup, coffeeSurface, contacts } from './props.js';
import { play, cupTrack } from './action.js';
import { spill } from './spill.js';

import { sweep, lead } from '../terminal/sweep.js';

export function createShot({ctx, root, reduced, mobile, ground, extended}) {
  const island = extended && !reduced;
  const x = island ? 28.45 : -4.4, z = island ? -135.05 : -108;
  const stage = new Group();
  // The island and the granite square have distinct paving heights.
  const thickness = island ? .185 : .196;
  stage.name = 'street-duo';
  const paving = (u,v)=>Math.max(ground(u,v),(ctx?.world?.terrain?.heightAt(u,v) ?? -Infinity)+thickness);
  stage.position.set(x,paving(x,z),z);
  stage.rotation.y = Math.PI+(island ? -.43 : .84);
  root.add(stage);
  const world = (u,h,v) => stage.localToWorld(new Vector3(u,h,v));
  const floor = (u,v) => {
    const p = world(u,0,v);
    return paving(p.x,p.z)-stage.position.y;
  };
  const left = avatar('m03') ?? avatar('m05'), right = avatar('m04') ?? avatar('m13');
  if (!left || !right) {
    // Keep the real square in view if the game couldn't load its people.
    return {
      sample:t=>island ? sweep(ctx,ground,t-lead,mobile) : ({eye:world(0,1.62,3).toArray(),target:world(0,1.34,-10).toArray(),fov:48}),
      dispose:()=>stage.removeFromParent(),
    };
  }
  let a, b, glass, paper, shade, disposed = false;
  function dispose() {
    if (disposed) return;
    disposed = true;
    stage.removeFromParent();
    a?.release();
    b?.release();
    for (const prop of [paper,glass,shade?.mesh]) {
      prop?.geometry.dispose();
      prop?.material.dispose();
    }
  }

  try {
    a = actor(stage,false,floor,left,mobile);
    b = actor(stage,true,floor,right,mobile);
    glass = bottle();
    paper = cup();
    const placeCup = cupTrack(b,reduced);
    const liquid = coffeeSurface(paper);
    const drops = spill(placeCup,floor,mobile);
    shade = contacts([...a.feet,...b.feet],drops);
    stage.add(glass,paper,shade.mesh);
    const pose = play(a,b,glass,paper,placeCup,reduced);
    const view = island ? t=>sweep(ctx,ground,t-lead,mobile) : framing(world,ctx?.renderer?.domElement,mobile,reduced);
    function sample(t) {
      pose(t);
      liquid(t);
      shade.follow(t);
      return view(t);
    }
    sample(0);
    return { sample, dispose };
  } catch (error) {
    dispose();
    throw error;
  }
}
