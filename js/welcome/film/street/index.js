import { Group, MathUtils, Quaternion, Vector3 } from 'three';
import { avatar } from '../../../characters/avatars.js';
import { actor } from './cast.js';
import { framing } from './framing.js';
import { bottle, cup, contacts, LIP, NECK, CUP_RIM, CUP_RADIUS } from './props.js';

const x = -4.4, z = -108;
const up = new Vector3(0,1,0), roll = new Vector3(0,0,1);
const { smoothstep, lerp } = MathUtils;

function play(a,b,glass,paper,shade,stepHeight) {
  const pos = new Vector3(), rim = new Vector3();
  const turn = new Quaternion(), tilt = new Quaternion();
  const y = (a.y+b.y)*.5;
  return t => {
    const ease = (start,end) => smoothstep(t,start,end);
    const beat = (start,peak,end) => ease(start,peak)-ease(peak,end);
    const drink = 1-ease(.38,.93);
    const grab = ease(.46,1.02)-ease(2.04,2.52);
    const tug = beat(1.05,1.41,1.78);
    const pull = beat(1.35,1.73,2.12);
    const brace = ease(1.22,1.84)-ease(2.05,2.54);
    const press = ease(1.28,1.76)-ease(2.04,2.49);
    const recoil = beat(1.95,2.34,3.04);
    const step = ease(2.12,2.59);
    const settle = ease(2.12,2.86);
    const weight = beat(2.48,2.66,3.09);
    shade.follow(step,stepHeight);
    const shrug = beat(2.44,2.83,3.38);
    const sip = ease(3.34,3.99)-ease(4.32,4.76);
    const breathe = Math.sin(t*3);
    const stop = .73*beat(1.05,1.21,1.4)+.48*beat(1.4,1.52,1.65)+.89*beat(1.68,1.84,2.05);
    const okay = .55*beat(2.4,2.64,2.83)+.89*beat(2.87,3.09,3.35);
    a.pose(.04*tug+.133*brace-.038*recoil, .018*tug+.046*brace,
      .075+.015*breathe+.078*tug+.17*brace-.086*recoil, .13*brace-.08*tug,
      .39*drink-.24*beat(.48,.95,1.39)-.09*stop-.14*ease(3.56,4.46), -.33*drink-.12-.1*ease(3.2,4.47),
      stop,0);
    b.pose(.046*grab-.092*recoil-.138*settle, .032*grab+.046*recoil+.046*weight+.025*settle,
      .06+.21*grab-.09*tug+.058*pull-.21*recoil-.019*breathe, -.12*grab+.13*recoil,
      -.23*(1-ease(.97,1.44))-.13*grab+.097*recoil-.16*shrug+.29*sip, -.21+.26*sip,
      okay, 1-ease(.93,1.09)+ease(1.98,2.19),step);

    // The lip is the fixed pivot while drinking. Then both wrists follow
    // different points of the moving bottle until the higher grip lets go.
    const tip = 1.59+.19*beat(0,.29,.55);
    glass.quaternion.setFromAxisAngle(up,-.47*drink)
      .multiply(tilt.setFromAxisAngle(roll,lerp(.055-.23*tug+.22*pull+.14*recoil,tip,drink)));
    rim.set(0,LIP,0).applyQuaternion(glass.quaternion);
    glass.position.set(-.064+.146*tug-.05*pull-.128*ease(1.94,2.5),
      y+1.215+.047*tug+.05*pull-.154*ease(1.94,2.68)+.01*breathe, .24+.06*pull)
      .lerp(a.lips().sub(rim),drink);
    a.front(glass.position,glass.quaternion);
    rim.set(0,NECK,0).applyQuaternion(glass.quaternion).add(glass.position);
    pos.set(.345+.15*recoil-.12*shrug+.12*settle,b.y+1.026+.14*recoil+.23*shrug,.27+.111*recoil)
      .lerp(rim,grab);
    turn.setFromAxisAngle(roll,1.04-.74*shrug-.55*recoil).slerp(glass.quaternion,grab);
    b.front(pos,turn);

    // Wrist behind a flat palm. Follow the moving coat until the push
    // finishes, then drop the hand and let the shoulders settle.
    pos.set(-.33-.05*recoil,a.y+.85+.085*pull,-.17).lerp(b.shoulder(),press);
    turn.setFromAxisAngle(roll,-2.61).slerp(b.coat(),press);
    a.back(pos,turn);

    paper.quaternion.setFromAxisAngle(roll,-.067-.06*recoil-.91*sip);
    rim.set(CUP_RADIUS,CUP_RIM,0).applyQuaternion(paper.quaternion);
    paper.position.set(.192+.135*grab+.134*recoil+.084*settle,b.y+1.172-.139*grab-.084*recoil+.064*shrug,
      -.096-.175*grab-.12*recoil).lerp(b.lips().sub(rim),sip);
    b.back(paper.position,paper.quaternion);
  };
}

export function createShot({ctx, root, reduced, mobile, ground}) {
  const stage = new Group();
  // pernerSquare draws the granite 196 mm above the terrain. The city's
  // collision surface at these coordinates can still be the bare terrain.
  const paving = (u,v)=>Math.max(ground(u,v),(ctx?.world?.terrain?.heightAt(u,v) ?? -Infinity)+.196);
  stage.position.set(x,paving(x,z),z);
  stage.rotation.y = Math.PI+.84;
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
      sample:()=>({eye:world(0,1.62,3).toArray(),target:world(0,1.34,-10).toArray(),fov:48}),
      dispose:()=>stage.removeFromParent(),
    };
  }
  const a = actor(stage,false,floor,left,mobile), b = actor(stage,true,floor,right,mobile);
  const glass = bottle(), paper = cup();
  const shade = contacts([...a.feet,...b.feet]);
  const foot = b.feet[0];
  stage.add(glass,paper,shade.mesh);
  const pose = play(a,b,glass,paper,shade,floor(foot.x+.315,foot.z+.058)-foot.y);
  const view = framing(world,ctx?.renderer?.domElement,mobile,reduced);
  let disposed = false;
  function sample(t) {
    pose(t);
    return view(t);
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    stage.removeFromParent();
    a.release();
    b.release();
    for (const prop of [paper,glass,shade.mesh]) {
      prop.geometry.dispose();
      prop.material.dispose();
    }
  }
  sample(0);
  return { sample, dispose };
}
